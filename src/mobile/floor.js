import { Group } from 'three';
import {
  MODULOS as catalog,
  medidasDe as dimensionsOf,
  criarModulo as createModel,
  compacta as compact,
} from '../assets/catalog.js';
import { comLeve as withLowDetail } from '../assets/furniture.js';
import { ESTILOS as styles } from '../assets/styles.js';
import { createFloorMeshes, isCeilingLight } from '../editor/floor-mesh.js';
import { createPlacement, isWallMounted, isSuspended } from '../editor/placement.js';
import { getStyle, setStyle } from '../rendering/materials/style-materials.js';
import { buildRoom, wallAt } from '../rendering/walls.js';

const models = new Map();
const MODEL_LIMIT = 220;
const LOW_DETAIL_BATCH_VERTICES = 28_000;
const wallNormals = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };

// Generated floors have already been checked for valid room and support references.
function floorPlacement(project) {
  const objects = new Map(project.objetos.map((object) => [object.id, object]));
  const rooms = new Map(project.salas.map((room) => [room.id, room]));
  const findObject = (id) => objects.get(id);
  function rootObject(object) {
    while (object.sobre) object = findObject(object.sobre);
    return object;
  }
  const roomOf = (object) => rooms.get(rootObject(object).sala);
  return {
    ...createPlacement({ getProject: () => project, findObject, roomOf }),
    findObject,
    roomOf,
    rootObject,
  };
}

function modelFor(object, style, lowDetail) {
  const key = JSON.stringify([object.modulo, object.medidas, object.materiais, style, lowDetail]);
  let model = models.get(key);
  if (model) models.delete(key);
  else {
    const build = () => createModel({ ...object, id: 'x' });
    const source = lowDetail ? withLowDetail(build) : build();
    source.name = object.modulo;
    model = compact(source, true);
  }
  models.set(key, model);

  if (models.size > MODEL_LIMIT) {
    const [oldKey, oldModel] = models.entries().next().value;
    models.delete(oldKey);
    oldModel.traverse((part) => part.geometry?.dispose());
  }
  const instance = model.clone();
  instance.userData.k = key; // The floor LOD worker shares simplified copies by model key.
  return instance;
}

function floorMeshes(project, quarter, lowDetail) {
  const placement = floorPlacement(project);
  const { findObject, roomOf, rootObject, bounds, openings, roomOpenings, worldTransform } =
    placement;
  const style = styles[project.estilo] ? project.estilo : 'atlas';
  const angle = Math.PI / 4 + (quarter * Math.PI) / 2;
  const cameraX = Math.sin(angle);
  const cameraZ = Math.cos(angle);

  function withFloorStyle(_project, _quarter, draw) {
    const previous = getStyle();
    if (previous === styles[style]) return draw();
    setStyle(style);
    try {
      return draw();
    } finally {
      setStyle(Object.keys(styles).find((id) => styles[id] === previous));
    }
  }

  function* createRooms(fullHeightOnly) {
    const group = new Group();
    group.name = 'casa';
    const allOpenings = openings();
    const stairs = new Map();
    if (project.predio && project.predio.andar !== 0)
      for (const object of project.objetos) {
        if (object.modulo !== 'escada-predio' || stairs.has(object.sala)) continue;
        const [left, right, , , near, far] = bounds(object);
        const room = roomOf(object);
        stairs.set(room.id, [left - room.x, right - room.x, near - room.y, far - room.y]);
      }
    for (const room of project.salas) {
      const mesh = buildRoom(
        {
          ...room,
          altura: project.comodo.altura,
          furo: stairs.get(room.id),
          laje: !!project.predio,
          soInteiras: fullHeightOnly,
        },
        roomOpenings(room, allOpenings),
        5,
      );
      mesh.name = 'sala_' + room.id;
      mesh.userData.sala = room.id;
      mesh.position.set(room.x / 100, 0, room.y / 100);
      group.add(mesh);
      yield;
    }
    return group;
  }

  const listWalls = (rooms) =>
    rooms.children.flatMap((room) =>
      room.children
        .filter((wall) => wall.muro)
        .map((wall) => ({
          chave: `${room.userData.sala}:${wall.muro.giro}`,
          H: wall.muro.H,
          paredes: [wallAt(wall, room.position.x, room.position.z)],
        })),
    );

  function wallsNearObject(object, room) {
    const [left, right, , , near, far] = bounds(object);
    return {
      0: near < room.y + 3,
      90: left < room.x + 3,
      180: far > room.y + room.profundidade - 3,
      270: right > room.x + room.largura - 3,
    };
  }

  function wallOf(object) {
    if (!isSuspended(object)) return null;
    const room = roomOf(object);
    if (isWallMounted(object)) return `${room.id}:${object.giro}`;
    const adjacent = wallsNearObject(object, room);
    const rotation = [object.giro, 0, 90, 180, 270].find((candidate) => adjacent[candidate]);
    return rotation === undefined ? null : `${room.id}:${rotation}`;
  }

  function facesCamera(rotation) {
    const [x, z] = wallNormals[rotation];
    return x * cameraX + z * cameraZ > 0.02;
  }

  function hasRoomBehind(room, rotation, distance) {
    const [x, z] = wallNormals[rotation];
    const left = room.x;
    const near = room.y;
    const right = left + room.largura;
    const far = near + room.profundidade;
    const diagonalX = !x && distance > 50 ? -cameraX * distance : 0;
    const diagonalZ = !z && distance > 50 ? -cameraZ * distance : 0;
    const minX = (x < 0 ? right : left - x * distance) + Math.min(0, diagonalX);
    const maxX = (x > 0 ? left : right - x * distance) + Math.max(0, diagonalX);
    const minZ = (z < 0 ? far : near - z * distance) + Math.min(0, diagonalZ);
    const maxZ = (z > 0 ? near : far - z * distance) + Math.max(0, diagonalZ);
    return project.salas.some(
      (other) =>
        other !== room &&
        other.x < maxX - 5 &&
        other.x + other.largura > minX + 5 &&
        other.y < maxZ - 5 &&
        other.y + other.profundidade > minZ + 5,
    );
  }

  const tallWall = (room, rotation) => facesCamera(rotation) && !hasRoomBehind(room, rotation, 260);

  function isVisible(object) {
    const root = rootObject(object);
    const room = roomOf(root);
    if (catalog[root.modulo].apoio === 'teto') return isCeilingLight(root);
    if (isWallMounted(root)) return tallWall(room, root.giro);
    if (!isSuspended(root)) return true;
    const adjacent = wallsNearObject(root, room);
    return [0, 90, 180, 270].every((rotation) => !adjacent[rotation] || tallWall(room, rotation));
  }

  function buildRooms(fullHeightOnly) {
    const steps = createRooms(fullHeightOnly);
    let step;
    do step = steps.next();
    while (!step.done);
    return step.value;
  }

  return createFloorMeshes({
    withFloorPreview: withFloorStyle,
    createRooms,
    buildRooms,
    listWalls,
    wallOf,
    findObject,
    worldTransform,
    acquireModel: (object) => modelFor(object, style, lowDetail),
    releaseModel: () => {}, // The model cache retains detached geometries for later floors.
    tallWall,
    facesCamera,
    hasRoomBehind,
    isVisible,
    batchVertexLimit: lowDetail ? LOW_DETAIL_BATCH_VERTICES : Infinity,
  });
}

export const preparaPiso = (project) => project;

export function lePiso(project) {
  const { worldTransform, collisionBoxes, bounds } = floorPlacement(project);
  return project.objetos.map((object) => ({
    o: object,
    ...worldTransform(object),
    d: dimensionsOf(object),
    caixas: collisionBoxes(object),
    lim: bounds(object),
  }));
}

export function desenhaPiso(project, quarter = 0, forGame = true, withWalls = false) {
  // The two-argument mobile form selects furniture detail.
  const detailOnly = arguments.length === 2 && typeof quarter === 'boolean';
  const turn = detailOnly ? 0 : quarter;
  const lowDetail = !detailOnly || quarter;
  return floorMeshes(project, turn, lowDetail).drawFloor(project, turn, forGame, withWalls);
}

export function adiantaPiso(project, quarter = 0, forGame = true) {
  return floorMeshes(project, quarter, true).prepareFloorMesh(project, quarter, forGame);
}

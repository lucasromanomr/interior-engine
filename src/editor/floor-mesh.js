import { Group } from 'three';
import {
  MODULOS as catalog,
  compacta as compact,
  paredesNaFrente as wallsInFront,
  Muros as Walls,
  muroEm as wallAt,
} from '../assets/catalog.js';
import { batchMeshesInSteps } from '../rendering/mesh-batching.js';
import { isSuspended } from './placement.js';

export function isCeilingLight(object) {
  const module = catalog[object.modulo];
  return (
    module.apoio === 'teto' && /^(plafon|pendente|lustre)/.test(module.papel?.[0] || object.modulo)
  );
}

export function createFloorMeshes({
  withFloorPreview,
  createRooms,
  buildRooms,
  listWalls,
  wallOf,
  findObject,
  worldTransform,
  acquireModel,
  releaseModel,
  tallWall,
  facesCamera,
  hasRoomBehind,
  isVisible,
  batchVertexLimit = Infinity,
}) {
  let cachedBase = null;

  function rootObject(object) {
    while (object.sobre) object = findObject(object.sobre);
    return object;
  }

  function placeModel(object, acquired) {
    const model = acquireModel(object);
    const transform = worldTransform(object);
    acquired.push(model);
    model.position.set(transform.x / 100, transform.z / 100, transform.y / 100);
    model.rotation.y = (transform.giro * Math.PI) / 180;
    return model;
  }

  function* buildGameFloor(project) {
    const scene = new Group();
    const ceiling = new Group();
    const rooms = yield* createRooms(true);
    const acquired = [];
    yield;

    const visible = [];
    const wallGroups = new Map();
    const wallOwners = new Map();
    const wallGroup = (key) => {
      if (!wallGroups.has(key)) wallGroups.set(key, new Group());
      return wallGroups.get(key);
    };
    Object.assign(scene.userData, { vistos: visible, donos: wallOwners });
    const walls = listWalls(rooms);
    for (const room of rooms.children) {
      yield;
      for (const mesh of [...room.children]) {
        if (!mesh.muro) continue;
        mesh.position.add(room.position);
        wallGroup(`m:${room.userData.sala}:${mesh.muro.giro}`).add(mesh);
      }
    }

    scene.add(rooms);
    for (const object of project.objetos) {
      const root = rootObject(object);
      const support = catalog[root.modulo].apoio;
      if (support === 'teto' && !isCeilingLight(root)) continue;
      if (support !== 'teto') visible.push(object.id);
      const key = wallOf(root);
      if (key) wallOwners.set(object.id, 'm:' + key);
      // Doors remain separate so the game can animate them.
      if (/^porta/.test(object.modulo)) continue;
      const model = placeModel(object, acquired);
      // Only openings scale with walls. Wall decor keeps its original height.
      const target =
        support === 'teto'
          ? ceiling
          : key
            ? wallGroup((support === 'abertura' ? 'm:' : 'd:') + key)
            : scene;
      target.add(model);
      yield;
    }

    const result = yield* batchMeshesInSteps(scene, true, batchVertexLimit);
    const parts = new Map();
    // Keep overhead fixtures out of the room's shadow pass in both camera modes.
    if (ceiling.children.length) {
      const lights = yield* batchMeshesInSteps(ceiling, true, batchVertexLimit);
      result.userData.teto = lights;
      lights.traverse((object) => {
        object.castShadow = false;
      });
      result.add(lights);
      yield;
    }
    for (const [key, group] of wallGroups) {
      yield;
      const mesh = yield* batchMeshesInSteps(group, true, batchVertexLimit);
      mesh.name = mesh.userData.muro = key;
      result.add(mesh);
      parts.set(key, mesh);
    }
    acquired.forEach(releaseModel);
    const wallSet = (result.userData.muros = new Walls(
      walls.map((wall) => {
        const key = 'm:' + wall.chave;
        return {
          ...wall,
          chave: key,
          objs: [{ o: parts.get(key), y: 0, b: 0 }],
          decoracao: parts.get('d:' + wall.chave),
        };
      }),
    ));
    // Reuse the wall foot to cover the gap when a wall is cut away.
    result.add(wallSet.g, wallSet.pes);
    return result;
  }

  function* buildVisitFloor(project, withWalls) {
    const groups = new Map();
    const roomBounds = project.salas.map((room) => ({
      id: room.id,
      r: [
        room.x / 100,
        room.y / 100,
        (room.x + room.largura) / 100,
        (room.y + room.profundidade) / 100,
      ],
    }));
    const front =
      withWalls &&
      [0, 1, 2, 3].map((quarter) => {
        const angle = Math.PI / 4 + (quarter * Math.PI) / 2;
        return wallsInFront(roomBounds, roomBounds, [Math.sin(angle), Math.cos(angle)]);
      });
    const groupFor = (wallKey) => {
      // Each bit identifies a quarter turn from which this wall remains upright.
      const key = 'g:' + front.map((view) => (view.baixas.has(wallKey) ? 0 : 1)).join('');
      if (!groups.has(key))
        groups.set(key, {
          chave: key,
          H: project.comodo.altura / 100,
          g: new Group(),
          paredes: [],
        });
      return groups.get(key);
    };
    const scene = new Group();
    const rooms = buildRooms(withWalls);
    const acquired = [];
    const ready = cachedBase?.project === project && cachedBase.mesh;
    const base = new Group();
    yield;

    for (const room of rooms.children) {
      const floorParts = room.children.filter((object) => !object.name.startsWith('parede_'));
      if (ready) {
        for (const part of floorParts) {
          room.remove(part);
          part.traverse((object) => object.geometry?.dispose());
        }
      } else {
        const shell = new Group();
        shell.position.copy(room.position);
        shell.quaternion.copy(room.quaternion);
        shell.add(...floorParts);
        base.add(shell);
      }
      const roomData = project.salas.find((item) => item.id === room.userData.sala);
      for (const wall of room.children) {
        if (!wall.name.startsWith('parede_')) continue;
        const rotation = wall.userData.giro;
        const keep =
          withWalls || tallWall(roomData, rotation)
            ? 0
            : facesCamera(rotation) || hasRoomBehind(roomData, rotation, 12)
              ? 2
              : 1;
        [...wall.children].forEach((part, index) => {
          part.visible = true;
          if (index === keep) return;
          wall.remove(part);
          part.geometry.dispose();
        });
      }
    }

    if (withWalls) {
      for (const room of rooms.children) {
        for (const wall of [...room.children]) {
          if (!wall.muro) continue;
          const group = groupFor(`${room.userData.sala}:${wall.muro.giro}`);
          group.paredes.push(wallAt(wall, room.position.x, room.position.z));
          wall.position.add(room.position);
          group.g.add(wall);
        }
      }
    }

    const visible = (scene.userData.vistos = []);
    scene.add(rooms);
    for (const object of project.objetos) {
      const root = rootObject(object);
      const hidden = withWalls
        ? catalog[root.modulo].apoio === 'teto' && !isCeilingLight(root)
        : !isVisible(object);
      if (hidden) continue;
      visible.push(object.id);
      const suspended = isSuspended(root);
      if (!suspended && ready) continue;
      const model = placeModel(object, acquired);
      const target = !suspended
        ? base
        : withWalls
          ? groupFor(`${root.sala}:${root.giro}`).g
          : scene;
      target.add(model);
      yield;
    }

    const result = compact(scene, true, batchVertexLimit);
    if (withWalls) {
      const walls = [...groups.values()].map(({ g, ...wall }) => {
        const mesh = compact(g, true, batchVertexLimit);
        mesh.name = mesh.userData.muro = wall.chave;
        result.add(mesh);
        return { ...wall, objs: [{ o: mesh, y: 0, b: 0 }] };
      });
      const wallSet = (result.userData.muros = new Walls(walls));
      result.userData.frente = front;
      result.add(wallSet.g);
    }
    // The floor and freestanding furniture are shared across camera angles.
    if (!ready) cachedBase = { project, mesh: compact(base, true, batchVertexLimit) };
    result.add(...(ready || cachedBase.mesh).clone().children);
    acquired.forEach(releaseModel);
    return result;
  }

  function drawFloor(project, quarter, forGame, withWalls, job, budget = 5) {
    return withFloorPreview(project, quarter, () => {
      const work = job || (forGame ? buildGameFloor(project) : buildVisitFloor(project, withWalls));
      const deadline = performance.now() + budget;
      do {
        const step = work.next();
        if (step.done) return step.value;
      } while (!job || performance.now() < deadline);
      return null;
    });
  }

  async function prepareFloorMesh(project, quarter, forGame) {
    const { cede: yieldToQueue } = await import('../workers/pool.js');
    const job = forGame ? buildGameFloor(project) : buildVisitFloor(project, true);
    let result;
    do {
      // Game construction runs once per frame, with at least 1 ms to make progress.
      const start = forGame ? await new Promise(requestAnimationFrame) : performance.now();
      const budget = forGame ? Math.max(1, Math.min(3, 15 - (performance.now() - start))) : 5;
      result = drawFloor(project, quarter, forGame, !forGame, job, budget);
      if (!forGame && !result) await yieldToQueue();
    } while (!result);
    return result;
  }

  return { drawFloor, prepareFloorMesh };
}

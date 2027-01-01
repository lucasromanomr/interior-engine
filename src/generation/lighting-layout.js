import {
  MODULOS as catalog,
  medidasDe as getDimensions,
  niveis as getSurfaces,
} from '../assets/catalog.js';
import {
  boxesOverlap,
  createObject,
  getCollisionBoxes,
  moduleDepth,
  moduleWidth,
  rotateOffset,
  wallPosition,
} from './placement-geometry.js';
import { RoomPlacement, matchesRole } from './room-placement.js';

const SWITCH_ID = 'modelo-il-interruptor';
const PANEL_ID = 'modelo-il-quadro-de-luz';
const LAMP_ID = 'modelo-il-abajur-de-linho';
const CEILING_ROLES = ['plafon', 'lustre', 'pendente', 'pendente-trio'];
const CEILING_POSITIONS = [
  [0.5, 0.5],
  [0.25, 0.5],
  [0.75, 0.5],
  [0.5, 0.25],
  [0.5, 0.75],
];

function registerDoor(object, placement, placements) {
  const rotation = object.giro;
  const offset = rotation % 180 ? object.y : object.x;
  const width = getDimensions(object).largura;
  placement.doors.push([rotation, offset, width]);

  // An opening belongs to one room in the saved floor, but both sides need clearance.
  const [dx, dy] = rotateOffset(0, -moduleDepth(object.modulo) / 2 - 13, rotation);
  const x = placement.room.x + object.x + dx;
  const y = placement.room.y + object.y + dy;
  for (const neighbor of placements.values()) {
    const { room } = neighbor;
    if (
      neighbor === placement ||
      !(x >= room.x && x <= room.x + neighbor.width && y >= room.y && y <= room.y + neighbor.depth)
    )
      continue;
    const neighborOffset = rotation % 180 ? y - room.y : x - room.x;
    const oppositeRotation = (rotation + 180) % 360;
    neighbor.reserveOpening(oppositeRotation, neighborOffset, width, 0, 214, false);
    // Switch placement uses wall-opening tuples instead of the pathfinding point.
    neighbor.doors.pop();
    neighbor.doors.push([oppositeRotation, neighborOffset, width]);
    break;
  }
}

function installWallFixture(placement, moduleId) {
  const tryAt = (rotation, offset) => {
    const [x, y] = wallPosition(rotation, offset, placement.width, placement.depth);
    return placement.tryPlacement(x, y, rotation, [[moduleId]]);
  };
  for (const [rotation, offset, width] of placement.doors) {
    for (const side of [1, -1]) {
      if (tryAt(rotation, offset + side * (width / 2 + moduleWidth(moduleId) / 2 + 9))) return true;
    }
  }
  for (const rotation of [0, 90, 180, 270]) {
    const span = rotation % 180 ? placement.depth : placement.width;
    for (let offset = moduleWidth(moduleId) / 2 + 8; offset < span; offset += 12) {
      if (tryAt(rotation, offset)) return true;
    }
  }
  return false;
}

function placeTableLamp(placement, children, append) {
  for (const [object] of placement.objects) {
    if (!matchesRole(object, 'criado-mudo', 'mesa-lateral') || children.has(object.id)) continue;
    const surface = getSurfaces(object)[0];
    if (!surface || surface[1] - surface[0] < 28 || surface[3] - surface[2] < 28) continue;
    const [left, right, front, back, elevation] = surface;
    const x = (left + right) / 2;
    const y = (front + back) / 2;
    const [dx, dy] = rotateOffset(x, y, object.giro);
    const lamp = createObject(LAMP_ID, object.x + dx, object.y + dy, object.giro);
    const [box] = getCollisionBoxes(lamp, placement.height);
    box[2] += elevation;
    box[3] += elevation;
    if (placement.collisionBoxes.some((existing) => boxesOverlap(box, existing))) continue;
    append({ ...createObject(LAMP_ID, x, y, 0), sobre: object.id, nivel: 0 });
    break;
  }
}

// Final pass for generated and prebuilt floors. Append only, without consuming RNG.
export function completeLightingLayout({ salas: rooms, objetos: objects, comodo: floor }) {
  if (!catalog[SWITCH_ID] || !catalog[PANEL_ID] || !catalog[LAMP_ID]) return;
  const height = floor.altura;
  const placements = new Map(
    rooms.map((room) => [
      room.id,
      new RoomPlacement({ ...room, w: room.largura, d: room.profundidade }, height),
    ]),
  );
  const children = new Map();
  const panels = new Set();
  const ids = new Set();
  for (const object of objects) {
    ids.add(object.id);
    if (object.sobre) {
      if (!children.has(object.sobre)) children.set(object.sobre, []);
      children.get(object.sobre).push(object);
    }
  }
  for (const object of objects) {
    const placement = placements.get(object.sala);
    if (!placement || !catalog[object.modulo]) continue;
    placement.objects.push([object]);
    placement.collisionBoxes.push(...getCollisionBoxes(object, height));
    for (const child of children.get(object.id) || []) {
      const elevation = getSurfaces(object)[child.nivel || 0]?.[4];
      if (elevation == null) continue;
      const [dx, dy] = rotateOffset(child.x, child.y, object.giro);
      placement.collisionBoxes.push(
        ...getCollisionBoxes(
          {
            ...child,
            x: object.x + dx,
            y: object.y + dy,
            giro: object.giro + child.giro,
            elevacao: elevation,
          },
          height,
        ),
      );
    }
    if (object.modulo === PANEL_ID) panels.add(placement.room.ap);
    if (catalog[object.modulo].apoio === 'abertura' && !(object.elevacao > 50)) {
      registerDoor(object, placement, placements);
    }
  }

  let sequence = 0;
  const append = (object) => {
    let id;
    do {
      id = 'luz' + ++sequence;
    } while (ids.has(id));
    objects.push({ id, ...object });
  };
  for (const placement of placements.values()) {
    const existingCount = placement.objects.length;
    const hasFixture = (role) => placement.objects.some(([object]) => matchesRole(object, role));
    if (!hasFixture(SWITCH_ID)) installWallFixture(placement, SWITCH_ID);
    if (!panels.has(placement.room.ap) && installWallFixture(placement, PANEL_ID))
      panels.add(placement.room.ap);
    if (!CEILING_ROLES.some(hasFixture)) {
      for (const [x, y] of CEILING_POSITIONS) {
        if (placement.tryPlacement(placement.width * x, placement.depth * y, 0, [['plafon', 0, 0]]))
          break;
      }
    }
    for (const [object] of placement.objects.slice(existingCount))
      append({ ...object, sala: placement.room.id });
    placeTableLamp(placement, children, append);
  }
}

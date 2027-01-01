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
import { RoomPlacement, matchesRole, modelIdsForRole } from './room-placement.js';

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

function reserveNeighborOpening(placement, rotation, offset, width, bottom, top) {
  // Keep the wall-opening tuple used by fixture placement instead of the pathfinding point.
  placement.reserveOpening(rotation, offset, width, bottom, top, false);
  if (bottom < 50) {
    placement.doors.pop();
    placement.doors.push([rotation, offset, width]);
  }
}

function registerOpening(object, placement, placements) {
  const rotation = object.giro;
  const offset = rotation % 180 ? object.y : object.x;
  const { largura: width, altura: height } = getDimensions(object);
  const bottom = object.elevacao || 0;
  if (bottom < 50) placement.doors.push([rotation, offset, width]);

  // A shared opening is serialized in one room, but both sides need clearance.
  const [wallX, wallY] = wallPosition(rotation, offset, placement.width, placement.depth);
  const [dx, dy] = rotateOffset(0, -12, rotation);
  const x = placement.room.x + wallX + dx;
  const y = placement.room.y + wallY + dy;
  for (const neighbor of placements.values()) {
    const { room } = neighbor;
    if (
      neighbor === placement ||
      !(x >= room.x && x <= room.x + neighbor.width && y >= room.y && y <= room.y + neighbor.depth)
    )
      continue;
    const neighborOffset = rotation % 180 ? y - room.y : x - room.x;
    reserveNeighborOpening(
      neighbor,
      (rotation + 180) % 360,
      neighborOffset,
      width,
      bottom,
      bottom + height,
    );
    break;
  }
}

function installWallFixture(placement, moduleId) {
  const halfWidth = moduleWidth(moduleId) / 2;
  const wallSpan = (rotation) => (rotation % 180 ? placement.depth : placement.width);
  const tryAt = (rotation, offset) => {
    if (offset < halfWidth || offset > wallSpan(rotation) - halfWidth) return false;
    const [x, y] = wallPosition(rotation, offset, placement.width, placement.depth);
    return placement.tryPlacement(x, y, rotation, [[moduleId]]);
  };
  for (const gap of [9, 5, 1, 13, 17, 21, 25, 29, 33]) {
    for (const [rotation, offset, width] of placement.doors) {
      const distance = width / 2 + halfWidth + gap;
      if (tryAt(rotation, offset + distance) || tryAt(rotation, offset - distance)) return true;
    }
  }
  for (const rotation of [0, 90, 180, 270]) {
    const end = wallSpan(rotation) - halfWidth;
    for (let offset = halfWidth; offset < end; offset += 2) {
      if (tryAt(rotation, offset)) return true;
    }
    if (tryAt(rotation, end)) return true;
    const axis = rotation % 180 ? 4 : 0;
    for (const box of placement.collisionBoxes) {
      if (tryAt(rotation, box[axis] - halfWidth) || tryAt(rotation, box[axis + 1] + halfWidth))
        return true;
    }
  }
  return false;
}

function installCeilingFixture(placement, moduleId) {
  const fixture = [[moduleId, 0, 0]];
  const { width, depth, height } = placement;
  const halfWidth = moduleWidth(moduleId) / 2;
  const halfDepth = moduleDepth(moduleId) / 2;
  const bottom = height - catalog[moduleId].medidas.altura;
  if (width < 2 * halfWidth || depth < 2 * halfDepth || bottom < 0) return false;
  if (CEILING_POSITIONS.some(([x, y]) => placement.tryPlacement(width * x, depth * y, 0, fixture)))
    return true;

  const xs = new Set([halfWidth, width - halfWidth]);
  const ys = new Set([halfDepth, depth - halfDepth]);
  for (const [left, right, low, high, near, far] of placement.collisionBoxes) {
    if (high <= bottom || low >= height) continue;
    xs.add(left - halfWidth).add(right + halfWidth);
    ys.add(near - halfDepth).add(far + halfDepth);
  }
  for (const x of xs) {
    if (x < halfWidth || x > width - halfWidth) continue;
    for (const y of ys) {
      if (y < halfDepth || y > depth - halfDepth) continue;
      if (placement.tryPlacement(x, y, 0, fixture)) return true;
    }
  }
  return false;
}

function placeTableLamp(placement, children, append) {
  if (
    placement.objects.some(
      ([object]) =>
        object.modulo === LAMP_ID ||
        children.get(object.id)?.some((child) => child.modulo === LAMP_ID),
    )
  )
    return;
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
export function completeLightingLayout(
  { salas: rooms, objetos: objects, comodo: floor },
  externalOpenings = [],
) {
  const height = floor.altura;
  const placements = new Map(
    (rooms || [{ ...floor, x: 0, y: 0 }]).map((room) => [
      room.id,
      new RoomPlacement({ ...room, w: room.largura, d: room.profundidade }, height),
    ]),
  );
  const children = new Map();
  const panels = new Set();
  const ids = new Set();
  const ceilingModels = modelIdsForRole('plafon').filter(
    (id) => catalog[id].arquivo && catalog[id].apoio === 'teto',
  );
  ceilingModels.push('plafon');
  for (const object of objects) {
    ids.add(object.id);
    if (object.sobre) {
      if (!children.has(object.sobre)) children.set(object.sobre, []);
      children.get(object.sobre).push(object);
    }
  }
  for (const object of objects) {
    if (object.sobre) continue;
    const placement = placements.get(object.sala);
    if (!placement || !catalog[object.modulo]) continue;
    placement.objects.push([object]);
    placement.collisionBoxes.push(...getCollisionBoxes(object, height));
    for (const child of children.get(object.id) || []) {
      if (!catalog[child.modulo]) continue;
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
    if (catalog[object.modulo].apoio === 'abertura') {
      registerOpening(object, placement, placements);
    }
  }
  for (const [id, rotation, offset, width] of externalOpenings) {
    reserveNeighborOpening(placements.get(id), rotation, offset, width, 0, 214);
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
    if (catalog[SWITCH_ID] && !hasFixture(SWITCH_ID)) installWallFixture(placement, SWITCH_ID);
    if (
      catalog[PANEL_ID] &&
      !panels.has(placement.room.ap) &&
      installWallFixture(placement, PANEL_ID)
    )
      panels.add(placement.room.ap);
    if (!CEILING_ROLES.some(hasFixture)) {
      for (const id of ceilingModels) if (installCeilingFixture(placement, id)) break;
    }
    for (const [object] of placement.objects.slice(existingCount))
      append(rooms ? { ...object, sala: placement.room.id } : object);
    if (catalog[LAMP_ID]) placeTableLamp(placement, children, append);
  }
}

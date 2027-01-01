import { medidasDe as getDimensions } from '../assets/catalog.js';
import {
  PLACEMENT_TOLERANCE,
  WALL_ROTATION,
  boxesOverlap,
  createObject,
  getCollisionBoxes,
  getFootprint,
  moduleDepth,
  rotateOffset,
} from './placement-geometry.js';

const OPENING_TYPES = {
  p: 'porta',
  v: 'passagem',
  b: 'porta-vidro',
  j: 'janela',
  c: 'janela-classica',
  a: 'janela-alta',
  '': 'porta',
};

function connectNeighbor(
  placement,
  placements,
  rotation,
  offset,
  width,
  bottom,
  top,
  source,
  report,
) {
  const { room } = placement;
  const wallX =
    rotation === 90 ? room.x : rotation === 270 ? room.x + placement.width : room.x + offset;
  const wallY =
    rotation === 0 ? room.y : rotation === 180 ? room.y + placement.depth : room.y + offset;
  const [dx, dy] = rotateOffset(0, -12, rotation);
  const neighbor = placements.find(
    (other) =>
      other !== placement &&
      wallX + dx >= other.room.x &&
      wallX + dx <= other.room.x + other.width &&
      wallY + dy >= other.room.y &&
      wallY + dy <= other.room.y + other.depth,
  );
  if (!neighbor) {
    if (bottom < 50 && !/entrada/.test(source)) placement.hasExit = true;
    return;
  }

  const neighborOffset =
    rotation % 180 ? room.y + offset - neighbor.room.y : room.x + offset - neighbor.room.x;
  const neighborSpan = rotation % 180 ? neighbor.depth : neighbor.width;
  if (neighborOffset - width / 2 < 0 || neighborOffset + width / 2 > neighborSpan) {
    report.push(`${room.nome}: ${source} não cabe na parede de ${neighbor.room.nome}`);
  }
  neighbor.reserveOpening((rotation + 180) % 360, neighborOffset, width, bottom, top, false);
  (placement.connections ||= []).push(neighbor.room.id);
  (neighbor.connections ||= []).push(room.id);
}

export function placeOpenings(placements, byId, externalOpenings, theme, report) {
  for (const placement of placements) {
    for (const source of placement.room.ab || []) {
      const [wall, rawOffset, type = 'porta', rawWidth, rawElevation] = source.split(':');
      const offset = +rawOffset;
      const width = +rawWidth || 0;
      const moduleId = OPENING_TYPES[type] || type;
      const rotation = WALL_ROTATION[wall];
      const options = width ? { L: width } : {};
      if (moduleId === 'porta') {
        options.folha = theme.mad;
        if (!width) options.L = 84;
      }
      if (rawElevation) options.e = +rawElevation;

      const halfDepth = moduleDepth(moduleId) / 2;
      const x =
        rotation === 90 ? halfDepth : rotation === 270 ? placement.width - halfDepth : offset;
      const y =
        rotation === 0 ? halfDepth : rotation === 180 ? placement.depth - halfDepth : offset;
      const opening = createObject(moduleId, x, y, rotation, options);
      const openingWidth = getDimensions(opening).largura;
      const bottom = opening.elevacao || 0;
      const top = bottom + getDimensions(opening).altura;
      const [minX, maxX, minY, maxY] = getFootprint(opening);
      const tolerance = PLACEMENT_TOLERANCE;
      if (
        minX < -tolerance ||
        maxX > placement.width + tolerance ||
        minY < -tolerance ||
        maxY > placement.depth + tolerance
      ) {
        report.push(`${placement.room.nome}: ${source} sai da parede`);
      }
      const [box] = getCollisionBoxes(opening, placement.height);
      if (placement.collisionBoxes.some((existing) => boxesOverlap(existing, box))) {
        report.push(`${placement.room.nome}: ${source} bate em outra abertura`);
      }
      placement.objects.push([opening, []]);
      placement.collisionBoxes.push(box);
      placement.reserveOpening(rotation, offset, openingWidth, bottom, top, true);
      connectNeighbor(
        placement,
        placements,
        rotation,
        offset,
        openingWidth,
        bottom,
        top,
        source,
        report,
      );
    }
  }
  for (const [id, rotation, offset, width] of externalOpenings) {
    byId[id].reserveOpening(rotation, offset, width, 0, 214, false);
  }
}

export function reportLayoutIssues(placements, byId, report) {
  const visited = new Set([placements[0].room.id]);
  const pending = [placements[0]];
  while (pending.length) {
    for (const id of pending.pop().connections || []) {
      if (visited.has(id)) continue;
      visited.add(id);
      pending.push(byId[id]);
    }
  }
  for (const { room } of placements) {
    if (!visited.has(room.id)) report.push(`${room.nome} sem ligação com a casa`);
  }
  if (!placements.some((placement) => placement.hasExit)) report.push('sem porta de entrada');

  for (let index = 0; index < placements.length; index++) {
    for (let previous = 0; previous < index; previous++) {
      const a = placements[index].room;
      const b = placements[previous].room;
      if (
        a.x < b.x + b.w + 9 &&
        b.x < a.x + a.w + 9 &&
        a.y < b.y + b.d + 9 &&
        b.y < a.y + a.d + 9
      ) {
        report.push(`${a.nome} encosta em ${b.nome}`);
      }
    }
  }
}

import { MODULOS as catalog } from '../../assets/catalog.js';

const CELL_CM = 10;
const WALL_CM = 5;
const NEIGHBOR_GAP_CM = 2 * WALL_CM + 3;
const WINDOW = /^(janela|window)(-|$)/;
const DOOR = /^(porta|door|passagem|passage)(-|$)/;

function isWindow(moduleId, definition) {
  // The wall builder cuts openings only for this support type.
  if (definition?.apoio !== 'abertura' || DOOR.test(moduleId)) return false;
  const roles = definition.papel || [];
  return (
    (WINDOW.test(moduleId) || roles.some((role) => WINDOW.test(role))) &&
    !roles.some((role) => DOOR.test(role))
  );
}

function exteriorSpans(room, rooms, edge, start, end) {
  const lateral = edge % 2;
  const normal = edge ^ 1;
  const outward = edge < 2 ? -1 : 1;
  const plane = room.footprint[normal];
  const blocked = [];

  // Compare intervals along the window so a neighbor at either end can shorten the opening.
  for (const other of rooms) {
    if (room === other) continue;
    const bounds = other.footprint;
    if (
      outward * (bounds[normal] - plane) <= 0 ||
      outward * (bounds[normal ^ 2] - plane) > NEIGHBOR_GAP_CM
    )
      continue;
    const min = bounds[lateral] - WALL_CM;
    const max = bounds[lateral + 2] + WALL_CM;
    if (min < end && max > start) blocked.push([min, max]);
  }
  blocked.sort((a, b) => a[0] - b[0]);

  const spans = [];
  let cursor = start;
  for (const [min, max] of blocked) {
    if (min > cursor) spans.push([cursor, min]);
    cursor = Math.max(cursor, max);
    if (cursor >= end) return spans;
  }
  spans.push([cursor, end]);
  return spans;
}

export function buildWindowLayout(project, originX, originY, originZ) {
  const roomHeight = project?.comodo?.altura ?? 0;
  const topY = originY + roomHeight / 100;
  const cellSize = CELL_CM / 100;
  const rooms = (project?.salas || []).map((room) => {
    const { id, x, y, largura, profundidade } = room;
    return {
      id,
      footprint: [x, y, x + largura, y + profundidade],
      bounds: [
        originX + x / 100,
        originZ + y / 100,
        originX + (x + largura) / 100,
        originZ + (y + profundidade) / 100,
      ],
      windows: [],
    };
  });
  if (!rooms.length)
    return {
      data: new Float32Array(4),
      width: 1,
      height: 1,
      gridHeight: 1,
      x0: originX,
      z0: originZ,
      cellSize,
      baseY: originY,
      topY,
      rooms: [],
    };

  const roomsById = new Map(rooms.map((room) => [room.id, room]));
  for (const object of project.objetos || []) {
    const definition = catalog[object.modulo];
    if (object.sobre || !isWindow(object.modulo, definition)) continue;
    const room = roomsById.get(object.sala);
    const edge = (((object.giro % 360) + 360) % 360) / 90;
    if (!room || !Number.isInteger(edge)) continue;

    // Placement keeps each opening's center in room-local coordinates, inset by half its depth.
    // Its wall hole is defined by the lateral position and rotation, just as in roomOpenings().
    const lateral = edge % 2;
    const offset = lateral ? object.y : object.x;
    const lateralOrigin = lateral ? originZ : originX;
    const halfWidth = (object.medidas?.largura ?? definition.medidas.largura) / 2;
    const center = room.footprint[lateral] + offset;
    const start = Math.max(room.footprint[lateral], center - halfWidth);
    const end = Math.min(room.footprint[lateral + 2], center + halfWidth);
    const elevation = object.elevacao ?? definition.elevacao ?? 0;
    const sill = Math.max(0, elevation);
    const top = Math.min(
      roomHeight - 1,
      elevation + (object.medidas?.altura ?? definition.medidas.altura),
    );
    if (!(end > start && top > sill)) continue;

    for (const [min, max] of exteriorSpans(room, rooms, edge, start, end)) {
      room.windows.push({
        edge,
        min: lateralOrigin + min / 100,
        max: lateralOrigin + max / 100,
        sill: originY + sill / 100,
        top: originY + top / 100,
      });
    }
  }

  const minX = Math.min(...rooms.map((room) => room.footprint[0]));
  const minZ = Math.min(...rooms.map((room) => room.footprint[1]));
  const maxX = Math.max(...rooms.map((room) => room.footprint[2]));
  const maxZ = Math.max(...rooms.map((room) => room.footprint[3]));
  const startX = Math.floor((minX - WALL_CM) / CELL_CM) * CELL_CM;
  const startZ = Math.floor((minZ - WALL_CM) / CELL_CM) * CELL_CM;
  const width = Math.ceil((maxX + WALL_CM - startX) / CELL_CM);
  const gridHeight = Math.ceil((maxZ + WALL_CM - startZ) / CELL_CM);
  const gridSize = width * gridHeight;
  const metadataSize = rooms.reduce((size, room) => size + 1 + 2 * room.windows.length, 0);
  const height = gridHeight + Math.ceil(metadataSize / width);
  const data = new Float32Array(width * height * 4);
  let cursor = gridSize;
  for (const room of rooms) {
    room.boundsIndex = cursor++;
    data.set(room.bounds, room.boundsIndex * 4);
    room.firstWindow = room.windows.length ? cursor : 0;
    for (const { edge, min, max, sill, top } of room.windows) {
      data.set([min, max, sill, top], cursor++ * 4);
      data[cursor++ * 4] = edge;
    }
  }

  // Cover the wall band first. A cell shared with a room interior belongs to the interior.
  // Exact room bounds let the shader distinguish wall fragments from interiors in edge cells.
  for (const padding of [WALL_CM, 0]) {
    for (const { footprint, boundsIndex, firstWindow, windows } of rooms) {
      const [left, near, right, far] = footprint;
      const col0 = Math.floor((left - padding - startX) / CELL_CM);
      const col1 = Math.ceil((right + padding - startX) / CELL_CM);
      const row0 = Math.floor((near - padding - startZ) / CELL_CM);
      const row1 = Math.ceil((far + padding - startZ) / CELL_CM);
      for (let row = row0; row < row1; row++) {
        const end = (row * width + col1) * 4;
        for (let i = (row * width + col0) * 4; i < end; i += 4) {
          data[i] = firstWindow;
          data[i + 1] = windows.length;
          data[i + 2] = boundsIndex;
          data[i + 3] = 1;
        }
      }
    }
  }

  return {
    data,
    width,
    height,
    gridHeight,
    x0: originX + startX / 100,
    z0: originZ + startZ / 100,
    cellSize,
    baseY: originY,
    topY,
    rooms: rooms.map(({ id, bounds, windows }) => ({ id, bounds, windows })),
  };
}

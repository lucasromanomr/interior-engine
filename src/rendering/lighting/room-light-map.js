// Each 20 cm texel stores daylight (R), electric light (G), and baked wall occlusion (B).
import * as T from 'three';
import { MODULOS } from '../../assets/catalog.js';
import { createLightingCircuits } from '../../game/lighting-circuits.js';

const WALL_OCCLUSION_RADIUS = 0.7;
// The session creates a new floor snapshot when its layout changes.
const wallOcclusionByFloor = new WeakMap();

function solidWallSpans(room, edge, openings) {
  // Edge order follows opening rotation: north, west, south, east.
  const acrossX = edge % 2;
  const plane = room.r[edge ^ 1];
  const start = room.r[acrossX];
  const end = room.r[acrossX + 2];
  const gaps = [];
  for (const opening of openings) {
    if (opening.roomId === room.id) {
      if (opening.edge !== edge) continue;
    } else {
      if ((opening.edge + 2) % 4 !== edge) continue;
      // Match the opposite wall across the same 10 cm gap used by room geometry.
      const separation = edge < 2 ? plane - opening.plane : opening.plane - plane;
      if (Math.abs(separation - 0.1) > 0.03 + 1e-9) continue;
    }
    if (opening.end <= start || opening.start >= end) continue;
    gaps.push(opening);
  }
  gaps.sort((a, b) => a.start - b.start);

  const spans = [];
  let cursor = start;
  for (const gap of gaps) {
    if (gap.start > cursor) spans.push([cursor, gap.start]);
    cursor = Math.max(cursor, gap.end);
  }
  if (cursor < end) spans.push([cursor, end]);
  return spans;
}

function wallOcclusion(normalDistance, alongWall, spans) {
  if (normalDistance >= WALL_OCCLUSION_RADIUS) return 0;
  let lateralDistance = WALL_OCCLUSION_RADIUS;
  for (const [start, end] of spans) {
    lateralDistance = Math.min(lateralDistance, Math.max(0, start - alongWall, alongWall - end));
  }
  const distance = Math.sqrt(normalDistance ** 2 + lateralDistance ** 2);
  const weight = Math.max(0, 1 - distance / WALL_OCCLUSION_RADIUS);
  return weight * weight * (3 - 2 * weight);
}

function bakeWallOcclusion(floor, x0, z0, width, height) {
  const cached = wallOcclusionByFloor.get(floor);
  if (cached) return cached;

  const rooms = new Map(floor.salas.map((room) => [room.id, room]));
  const openings = [];
  for (const item of floor.infos) {
    if (MODULOS[item.o.modulo].apoio !== 'abertura' || item.Y - floor.y > 0.05) continue;
    const room = rooms.get(item.o.sala);
    if (!room) continue;
    const edge = item.giro / 90;
    const center = edge % 2 ? item.Z : item.X;
    openings.push({
      roomId: room.id,
      edge,
      plane: room.r[edge ^ 1],
      start: center - item.L / 2,
      end: center + item.L / 2,
    });
  }

  const baked = new Uint8Array(width * height);
  for (const room of floor.salas) {
    const [left, near, right, far] = room.r;
    const [north, west, south, east] = [0, 1, 2, 3].map((edge) =>
      solidWallSpans(room, edge, openings),
    );
    for (let row = Math.ceil((near - z0) * 5 - 0.5); row < (far - z0) * 5 - 0.5; row++) {
      for (
        let column = Math.ceil((left - x0) * 5 - 0.5);
        column < (right - x0) * 5 - 0.5;
        column++
      ) {
        const x = x0 + (column + 0.5) / 5;
        const z = z0 + (row + 0.5) / 5;
        const side = Math.max(wallOcclusion(x - left, z, west), wallOcclusion(right - x, z, east));
        const front = Math.max(wallOcclusion(z - near, x, north), wallOcclusion(far - z, x, south));
        // A single dominant wall darkens the floor edge. Two walls deepen the corner.
        const strength = 0.55 * Math.max(side, front) + 0.45 * Math.min(side, front);
        const index = column + row * width;
        baked[index] = Math.max(baked[index], Math.round(255 * strength));
      }
    }
  }
  wallOcclusionByFloor.set(floor, baked);
  return baked;
}

export function iluminaAndar(floor, floorKey, levels) {
  const { rooms, setLevel } = createLightingCircuits(floor, floorKey, levels, MODULOS);
  const x0 = floor.ox - 1,
    z0 = floor.oz - 1;
  const width = Math.ceil((Math.max(...floor.salas.map((room) => room.r[2])) - x0 + 1) * 5);
  const height = Math.ceil((Math.max(...floor.salas.map((room) => room.r[3])) - z0 + 1) * 5);
  const bakedOcclusion = bakeWallOcclusion(floor, x0, z0, width, height);
  const data = new Uint8Array(width * height * 4);
  const texture = new T.DataTexture(data, width, height);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  const uv = new T.Vector4(x0, z0, 5 / width, 5 / height);

  function updateElectricChannel(circuit) {
    const samples = circuit.amostras;
    for (let i = 0; i < samples.length; i += 2) {
      data[samples[i]] = Math.round(circuit.nivel * samples[i + 1]);
    }
    texture.needsUpdate = true;
  }

  for (const circuit of rooms.values()) {
    const [left, near, right, far] = circuit.sala.r;
    circuit.cor = /cozinha|banheiro|serviço|escritório/i.test(circuit.sala.nome)
      ? '#fff1d9'
      : '#ffd599';
    circuit.potencia = Math.min(
      26,
      Math.max(9, ((right - left) * (far - near) * 1.45) / circuit.teto.length),
    );
    const samples = (circuit.amostras = []);
    for (let row = Math.ceil((near - z0) * 5 - 0.5); row < (far - z0) * 5 - 0.5; row++) {
      for (
        let column = Math.ceil((left - x0) * 5 - 0.5);
        column < (right - x0) * 5 - 0.5;
        column++
      ) {
        const x = x0 + (column + 0.5) / 5,
          z = z0 + (row + 0.5) / 5;
        const offset = 4 * (column + row * width);
        let daylight = 0,
          electric = 0;
        for (const opening of circuit.janelas) {
          const dx = Math.abs(x - opening.X),
            dz = Math.abs(z - opening.Z);
          const distance = opening.o.giro % 180 ? dx : dz;
          const lateral = Math.max(0, (opening.o.giro % 180 ? dz : dx) - opening.L / 2);
          daylight = Math.max(
            daylight,
            Math.min(1, (opening.L * opening.H) / 1.8) /
              (1 + 0.32 * distance * distance + 1.6 * lateral * lateral),
          );
        }
        for (const fixture of circuit.teto) {
          electric = Math.max(
            electric,
            1 / (1 + 0.28 * ((x - fixture.X) ** 2 + (z - fixture.Z) ** 2)),
          );
        }
        data[offset] = Math.round(255 * daylight);
        data[offset + 2] = bakedOcclusion[offset / 4];
        samples.push(offset + 1, 255 * electric);
      }
    }
    updateElectricChannel(circuit);
  }

  function changeLevel(circuit, level) {
    setLevel(circuit, level);
    updateElectricChannel(circuit);
  }

  return { salas: rooms, textura: texture, uv, muda: changeLevel };
}

import { medidasDe as getDimensions } from '../assets/catalog.js';
import { furnishRoom } from './furnishing.js';
import { placeOpenings, reportLayoutIssues } from './layout.js';
import { completeLightingLayout } from './lighting-layout.js';
import {
  boxesOverlap,
  createObject,
  getCollisionBoxes,
  wallPosition,
} from './placement-geometry.js';
import { RoomPlacement } from './room-placement.js';

const CURTAIN_ROOM_TYPES = ['sala', 'casal', 'bebe', 'solteiro', 'escritorio'];

function placeCurtains(placement, windows, theme) {
  if (!CURTAIN_ROOM_TYPES.includes(placement.room.tipo)) return;
  for (const window of windows) {
    const width = getDimensions(window).largura + 60;
    const rotation = window.giro;
    const offset = rotation % 180 ? window.y : window.x;
    const collisionBoxes = placement.collisionBoxes;
    // Temporarily clear the window bounds so its curtain can cover the opening.
    placement.collisionBoxes = collisionBoxes.filter(
      (box) => !boxesOverlap(box, getCollisionBoxes(window, placement.height)[0]),
    );
    for (const curtainWidth of [width, width - 20]) {
      const count = placement.objects.length;
      const span = rotation % 180 ? placement.depth : placement.width;
      if (offset - curtainWidth / 2 < 0 || offset + curtainWidth / 2 > span) continue;
      const [x, y] = wallPosition(rotation, offset, placement.width, placement.depth);
      placement.tryPlacement(x, y, rotation, [
        ['cortina', 0, undefined, 0, { L: curtainWidth, tecido: theme.cort || 'linho' }],
      ]);
      if (placement.objects.length > count) break;
    }
    placement.collisionBoxes = [...collisionBoxes];
  }
}

function generateLayout({
  nome: name,
  H: height = 260,
  tema: theme,
  salas: rooms,
  externos: externalOpenings = [],
  rnd: random = null,
  falta: omissionChance = 0,
}) {
  const usedModels = new Set();
  const width = Math.max(...rooms.map((room) => room.x + room.w));
  const depth = Math.max(...rooms.map((room) => room.y + room.d));
  const byId = {};
  const placements = rooms.map((room) => {
    const placement = new RoomPlacement(room, height);
    Object.assign(placement, { random, omissionChance, styles: theme.estilos, usedModels });
    byId[room.id] = placement;
    return placement;
  });
  const report = [];
  placeOpenings(placements, byId, externalOpenings, theme, report);
  reportLayoutIssues(placements, byId, report);

  const objects = [];
  let sequence = 0;
  for (const placement of placements) {
    const windows = placement.objects
      .filter(([object]) => /^janela(-classica)?$/.test(object.modulo))
      .map(([object]) => object);
    const roomTheme = { ...theme, ...placement.room.t };
    furnishRoom(placement, roomTheme);
    placeCurtains(placement, windows, roomTheme);
    if (placement.failures.length)
      report.push(`${placement.room.nome}: faltou ${placement.failures.join(', ')}`);

    for (const [object, children] of placement.objects) {
      const id = 'c' + ++sequence;
      objects.push({ id, sala: placement.room.id, ...object });
      for (const [moduleId, x, y, rotation = 0, surfaceIndex = 0, options] of children) {
        objects.push({
          id: 'c' + ++sequence,
          sobre: id,
          nivel: surfaceIndex,
          ...createObject(moduleId, x, y, rotation, options),
        });
      }
    }
  }

  const house = {
    versao: 3,
    estilo: 'atlas',
    nome: name,
    comodo: {
      largura: width,
      profundidade: depth,
      altura: height,
      piso: 'carvalho',
      parede: 'claro',
    },
    salas: rooms.map((room) => ({
      id: room.id,
      nome: room.nome,
      x: room.x,
      y: room.y,
      largura: room.w,
      profundidade: room.d,
      piso: room.piso,
      parede: room.parede,
    })),
    objetos: objects,
  };
  completeLightingLayout(house, externalOpenings);
  return { rel: report, casa: house };
}

export { generateLayout as gera, completeLightingLayout as completaIluminacao };

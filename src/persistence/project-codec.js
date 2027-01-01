import { MODULOS, niveis } from '../assets/catalog.js';
import { ESTILOS, PISOS, PAREDES } from '../assets/styles.js';

// Original [x, y, rotation, elevation] followed by the replacement [x, y, elevation].
const LEGACY_ATLAS_ORIGINS = {
  'atlas-bancada-solda': [0, 3.6, 0, 0, 0, 3.5, 0],
  'atlas-controle-1': [-66.9, 6.4, 0, 0, -66.9, 6.3, 0],
  'atlas-bancada-oficina': [26.0, 128.0, 90, 0, 26.1, 128.0, 0],
  'atlas-aereo-oficina': [30.0, 130.0, 90, 214.9, 30.0, 130.5, 214.9],
  'atlas-aereo-mesa': [348.0, 130.0, 270, 214.9, 348.0, 130.5, 214.9],
  'atlas-aereo-tv': [189.0, 32.5, 0, 214.9, 189.0, 25.0, 214.9],
  'atlas-aereo-ar-1': [84.5, 225.5, 180, 214.9, 93.5, 233.5, 214.9],
  'atlas-aereo-ar-2': [294.5, 225.5, 180, 214.9, 285.5, 233.5, 214.9],
  'atlas-canto-1': [22.0, 233.5, 180, 195.6, 31.0, 232.5, 195.6],
  'atlas-canto-2': [22.0, 24.5, 0, 195.6, 31.0, 26.0, 195.6],
  'atlas-canto-3': [356.0, 24.5, 0, 213.0, 347.0, 26.0, 213.0],
  'atlas-canto-4': [356.0, 233.5, 180, 213.0, 347.0, 232.5, 213.0],
};
const VALID_ID = /^[\w-]{1,40}$/;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const bounded = (value, min, max, fallback) =>
  Number.isFinite(value) ? clamp(value, min, max) : fallback;

function migrateAtlasOrigins(project) {
  for (const item of project.versao < 3 ? project.objetos : []) {
    const origin =
      Object.hasOwn(LEGACY_ATLAS_ORIGINS, item?.modulo) && LEGACY_ATLAS_ORIGINS[item.modulo];
    if (
      origin &&
      Math.abs(item.x - origin[0]) < 0.06 &&
      Math.abs(item.y - origin[1]) < 0.06 &&
      item.giro === origin[2] &&
      Math.abs((item.elevacao || 0) - origin[3]) < 0.06
    ) {
      item.x = origin[4];
      item.y = origin[5];
      if (origin[6]) item.elevacao = origin[6];
    }
  }
}

function sanitizeRooms(rooms) {
  const seen = new Set();
  const result = [];
  for (const room of rooms.slice(0, 160)) {
    if (!room || typeof room.id !== 'string' || !VALID_ID.test(room.id) || seen.has(room.id))
      continue;
    seen.add(room.id);
    result.push({
      id: room.id,
      nome: String(room.nome || 'Cômodo').slice(0, 40),
      x: bounded(room.x, -6000, 6000, 0),
      y: bounded(room.y, -6000, 6000, 0),
      largura: bounded(room.largura, 80, 6000, 300),
      profundidade: bounded(room.profundidade, 80, 6000, 300),
      piso: PISOS.includes(room.piso) ? room.piso : 'carvalho',
      parede: PAREDES.includes(room.parede) ? room.parede : 'areia',
      ...(Number.isInteger(room.ap) && room.ap >= 0 && room.ap < 100 && { ap: room.ap }),
    });
  }
  if (!result.length) throw Error('formato');
  return result;
}

function sanitizeObjects(objects, rooms) {
  const seen = new Set();
  const result = [];
  for (const item of objects.slice(0, 3000)) {
    if (
      !item ||
      !Object.hasOwn(MODULOS, item.modulo) ||
      typeof item.id !== 'string' ||
      !VALID_ID.test(item.id) ||
      seen.has(item.id)
    )
      continue;
    seen.add(item.id);
    const module = MODULOS[item.modulo];
    const clean = {
      id: item.id,
      modulo: item.modulo,
      x: bounded(item.x, -6000, 6000, 100),
      y: bounded(item.y, -6000, 6000, 100),
      giro: (((Math.round(bounded(item.giro, -3600, 3600, 0) / 90) * 90) % 360) + 360) % 360,
      medidas: {},
      materiais: {},
    };
    if (module.elevacao) clean.elevacao = bounded(item.elevacao, 0, 300, module.elevacao);
    if (Number.isInteger(item.nivel) && item.nivel >= 0) clean.nivel = Math.min(9, item.nivel);
    for (const [key, [min, max]] of Object.entries(module.limites || {})) {
      if (Number.isFinite(item.medidas?.[key]))
        clean.medidas[key] = clamp(item.medidas[key], min, max);
    }
    for (const [key, material] of Object.entries(module.materiais)) {
      if (material[2].includes(item.materiais?.[key])) clean.materiais[key] = item.materiais[key];
    }
    if (module.apoio === 'superficie' && typeof item.sobre === 'string') clean.sobre = item.sobre;
    if (rooms && !clean.sobre) {
      if (!rooms.some((room) => room.id === item.sala)) continue;
      clean.sala = item.sala;
    }
    result.push(clean);
  }
  const byId = Object.fromEntries(result.map((item) => [item.id, item]));
  return result.filter(
    (item) =>
      !item.sobre ||
      (Object.hasOwn(byId, item.sobre) &&
        MODULOS[byId[item.sobre].modulo].superficie &&
        niveis(byId[item.sobre])[item.nivel || 0]),
  );
}

function sanitizeBuilding(building, room) {
  const types = building.tipos.slice(0, 40);
  const stack = building.pilha
    .filter((index) => Number.isInteger(index) && index >= 0 && index < types.length)
    .slice(0, 40);
  const floor = Math.round(bounded(building.andar, 0, stack.length - 1, 0));
  if (!stack.length) return;
  return {
    andar: floor,
    pilha: stack,
    tipos: types.map((type, index) => {
      const base = { nome: String(type?.nome || 'Andar').slice(0, 80), terreo: !!type?.terreo };
      // The active type's editable data lives at the project root.
      if (index === stack[floor]) return base;
      const clean = sanitizeProject({
        versao: 3,
        comodo: room,
        salas: type?.salas || [],
        objetos: type?.objetos || [],
      });
      return { ...base, salas: clean.salas, objetos: clean.objetos };
    }),
  };
}

// Copy and validate the saved schema without changing IDs or the field order used by snapshots.
export function sanitizeProject(input) {
  if (!input || typeof input !== 'object' || !input.comodo || !Array.isArray(input.objetos))
    throw Error('formato');
  const project = JSON.parse(JSON.stringify(input));
  migrateAtlasOrigins(project);

  const room = project.comodo;
  const maxSize = project.salas ? 6000 : 800;
  const result = {
    versao: 3,
    estilo: Object.hasOwn(ESTILOS, project.estilo) ? project.estilo : 'atlas',
    comodo: {
      largura: bounded(room.largura, 200, maxSize, 378),
      profundidade: bounded(room.profundidade, 200, maxSize, 256),
      altura: bounded(room.altura, 220, 350, 250),
      piso: PISOS.includes(room.piso) ? room.piso : 'carvalho',
      parede: PAREDES.includes(room.parede) ? room.parede : 'areia',
    },
    objetos: [],
  };
  if (Array.isArray(project.salas)) {
    result.salas = sanitizeRooms(project.salas);
    if (typeof project.nome === 'string') result.nome = project.nome.slice(0, 60);
  }
  result.objetos = sanitizeObjects(project.objetos, result.salas);
  const building = project.predio;
  if (result.salas && building && Array.isArray(building.tipos) && Array.isArray(building.pilha)) {
    const clean = sanitizeBuilding(building, room);
    if (clean) result.predio = clean;
  }
  return result;
}

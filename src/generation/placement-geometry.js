import { MODULOS as catalog, medidasDe as getDimensions } from '../assets/catalog.js';

export const WALL_ROTATION = { n: 0, o: 90, s: 180, l: 270 };
export const PLACEMENT_TOLERANCE = 0.4;

export function rotateOffset(x, y, rotation) {
  const cosine = Math.round(Math.cos((rotation * Math.PI) / 180));
  const sine = Math.round(Math.sin((rotation * Math.PI) / 180));
  return [x * cosine + y * sine, -x * sine + y * cosine];
}

export function wallPosition(rotation, offset, width, depth) {
  if (rotation === 0) return [offset, 0];
  if (rotation === 180) return [offset, depth];
  if (rotation === 90) return [0, offset];
  return [width, offset];
}

export function boxesOverlap(a, b) {
  const tolerance = PLACEMENT_TOLERANCE;
  return (
    a[0] < b[1] - tolerance &&
    b[0] < a[1] - tolerance &&
    a[2] < b[3] - tolerance &&
    b[2] < a[3] - tolerance &&
    a[4] < b[5] - tolerance &&
    b[4] < a[5] - tolerance
  );
}

export const isCatalogModel = (moduleId) => moduleId.startsWith('modelo-');

function resolveDimension(moduleId, key, requested) {
  const definition = catalog[moduleId];
  if (isCatalogModel(moduleId)) return definition.medidas[key];
  const limits = definition.limites?.[key];
  return requested && limits
    ? Math.min(limits[1], Math.max(limits[0], requested))
    : definition.medidas[key];
}

export const moduleDepth = (moduleId, options = {}) =>
  resolveDimension(moduleId, 'profundidade', options.P);
export const moduleWidth = (moduleId, options = {}) =>
  resolveDimension(moduleId, 'largura', options.L);

export function createObject(moduleId, x, y, rotation, options = {}) {
  const { L, P, A, e: requestedElevation, papel, ...materials } = options;
  const native = isCatalogModel(moduleId);
  const elevation = native ? undefined : requestedElevation;
  const object = {
    modulo: moduleId,
    x,
    y,
    giro: rotation % 360,
    medidas: {},
    materiais: materials,
  };
  // Catalog models use their authored dimensions and elevation.
  for (const [key, value] of [
    ['largura', L],
    ['profundidade', P],
    ['altura', A],
  ]) {
    if (value && !native && catalog[moduleId].limites?.[key]) {
      object.medidas[key] = resolveDimension(moduleId, key, value);
    }
  }
  if (elevation ?? catalog[moduleId].elevacao)
    object.elevacao = elevation ?? catalog[moduleId].elevacao;
  return object;
}

export function getCollisionBoxes(object, roomHeight) {
  const definition = catalog[object.modulo];
  const dimensions = getDimensions(object);
  const { largura: width, profundidade: depth, altura: height } = dimensions;
  const elevation = definition.apoio === 'teto' ? roomHeight - height : object.elevacao || 0;
  const localBoxes = definition.caixas
    ? definition.caixas(dimensions)
    : [[-width / 2, width / 2, 0, height, -depth / 2, depth / 2]];
  return localBoxes.map(([minX, maxX, minZ, maxZ, minY, maxY]) => {
    const [x1, y1] = rotateOffset(minX, minY, object.giro);
    const [x2, y2] = rotateOffset(maxX, maxY, object.giro);
    return [
      object.x + Math.min(x1, x2),
      object.x + Math.max(x1, x2),
      elevation + minZ,
      elevation + maxZ,
      object.y + Math.min(y1, y2),
      object.y + Math.max(y1, y2),
    ];
  });
}

export function getFootprint(object) {
  const { largura: width, profundidade: depth } = getDimensions(object);
  if (object.giro % 180) {
    return [object.x - depth / 2, object.x + depth / 2, object.y - width / 2, object.y + width / 2];
  }
  return [object.x - width / 2, object.x + width / 2, object.y - depth / 2, object.y + depth / 2];
}

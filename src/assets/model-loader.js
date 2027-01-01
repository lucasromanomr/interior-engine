import * as T from 'three';
import { MODULOS } from './catalog.js';
import { AMBIENTES } from './furniture.js';
import { decodeGlb } from './loading/glb-decoder.js';

// Catalog fields and support IDs match the on-disk catalog and saved projects.
const SUPPORTS = ['piso', 'superficie', 'parede', 'teto'];
const models = new Map();
const clampOr = (value, min, max, fallback) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
let notify = () => {},
  pendingCount = 0,
  optimizedFiles = {};

export const faltam = () => pendingCount;
export const aoCarregar = (callback) => {
  notify = callback;
};

// Rotate each mesh and place the origin at the center of the model's base.
function orientMeshes(meshes, { yaw, tilt }) {
  const rotation = new T.Matrix4()
    .makeRotationY((yaw * Math.PI) / 180)
    .multiply(new T.Matrix4().makeRotationX((-tilt * Math.PI) / 180));
  const bounds = new T.Box3();
  const oriented = meshes.map(({ geo, mat }) => {
    const geometry = geo.clone().applyMatrix4(rotation);
    geometry.userData.fixa = true;
    geometry.computeBoundingBox();
    bounds.union(geometry.boundingBox);
    return { geo: geometry, mat };
  });
  const center = bounds.getCenter(new T.Vector3()),
    size = bounds.getSize(new T.Vector3());
  for (const mesh of oriented) mesh.geo.translate(-center.x, -bounds.min.y, -center.z);
  return { meshes: oriented, size: [size.x, size.z, size.y].map((value) => Math.max(value, 1e-6)) };
}

function readCatalogEntry(entry) {
  const [width, depth, height] = entry.medidas_cm;
  return {
    name: String(entry.nome).slice(0, 60),
    group: AMBIENTES.includes(entry.ambiente) ? entry.ambiente : 'Decoração',
    support: SUPPORTS.includes(entry.apoio) ? entry.apoio : 'piso',
    dimensions: [
      clampOr(width, 1, 1500, 50),
      clampOr(depth, 1, 1500, 50),
      clampOr(height, 1, 600, 50),
    ],
    yaw: +entry.giro || 0,
    tilt: +entry.tomba || 0,
    supportsObjects: !!entry.apoia_objetos,
    elevation: clampOr(entry.altura_do_chao_cm, 1, 300, 0),
    roles: Array.isArray(entry.papel) ? entry.papel.map(String) : [],
    style: entry.estilo,
    top:
      Array.isArray(entry.topo_cm) &&
      entry.topo_cm.length === 5 &&
      entry.topo_cm.every(Number.isFinite)
        ? entry.topo_cm
        : null,
  };
}

const placeholder = new T.MeshStandardMaterial({
  color: '#8deff0',
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});
function drawModel(id, group, dimensions) {
  const model = models.get(id).ready;
  const { largura: width, profundidade: depth, altura: height } = dimensions;
  if (!model) {
    const mesh = new T.Mesh(new T.BoxGeometry(width / 100, height / 100, depth / 100), placeholder);
    mesh.position.y = height / 200;
    group.add(mesh);
    loadModel(id).catch(() => {});
    return;
  }
  for (const { geo, mat } of model.meshes) {
    const mesh = new T.Mesh(geo, mat);
    mesh.scale.set(
      width / 100 / model.size[0],
      height / 100 / model.size[2],
      depth / 100 / model.size[1],
    );
    mesh.castShadow = mesh.receiveShadow = !mat.transparent;
    group.add(mesh);
  }
}

function registerModel(entry) {
  const id = 'modelo-' + entry.id,
    model = readCatalogEntry(entry);
  const [largura, profundidade, altura] = model.dimensions;
  models.set(id, { file: entry.arquivo, model });
  const create = (group, dimensions) => drawModel(id, group, dimensions);

  // A replacement uses the dimensions and ID of the existing catalog item.
  const target = Object.hasOwn(MODULOS, entry.substitui) && MODULOS[entry.substitui];
  if (target) {
    target.arquivo = id;
    target.materiais = {};
    target.criar = create;
    return;
  }

  const limits = (size) => [Math.max(1, Math.round(size * 0.3)), Math.max(2, Math.round(size * 3))];
  MODULOS[id] = {
    nome: model.name,
    grupo: model.group,
    arquivo: id,
    apoio: model.support,
    medidas: { largura, profundidade, altura },
    limites: {
      largura: limits(largura),
      profundidade: limits(profundidade),
      altura: limits(altura),
    },
    materiais: {},
    papel: model.roles,
    estilo: model.style,
    superficie: model.supportsObjects,
    ...(model.supportsObjects &&
      model.top && {
        superficies: (dimensions) => {
          const [xMin, xMax, zMin, zMax, y] = model.top;
          const xScale = dimensions.largura / largura,
            zScale = dimensions.profundidade / profundidade;
          return [
            [
              xMin * xScale,
              xMax * xScale,
              zMin * zScale,
              zMax * zScale,
              (y * dimensions.altura) / altura,
            ],
          ];
        },
      }),
    livre: model.support === 'piso' && altura < 3,
    ...(model.support === 'parede' && {
      elevacao: model.elevation || Math.round(Math.max(1, Math.min(120, 200 - altura))),
    }),
    criar: create,
  };
}

function loadModel(id) {
  const record = models.get(id);
  if (record.ready) return Promise.resolve();
  return (record.pending ||= (async () => {
    pendingCount++;
    try {
      const read = async (directory) => {
        const response = await fetch(
          directory + record.file.split('/').map(encodeURIComponent).join('/'),
        );
        if (!response.ok) throw Error('Model file not found');
        return orientMeshes(await decodeGlb(await response.arrayBuffer()), record.model);
      };
      record.ready = await (Object.hasOwn(optimizedFiles, record.file)
        ? read('./optimized-models/').catch(() => read('./models/'))
        : read('./models/'));
      pendingCount--;
      notify(id);
    } catch (error) {
      pendingCount--;
      console.error('models/' + record.file, error);
      notify(id, record.model.name);
      throw error;
    }
  })());
}

const modelIdsFor = (moduleIds) =>
  [...new Set(moduleIds.map((id) => MODULOS[id]?.arquivo))].filter(Boolean);

// Wait for models needed by export and photo capture.
export const garante = (moduleIds) => Promise.all(modelIdsFor(moduleIds).map(loadModel));

// An unavailable model keeps its placeholder while the rest of the floor opens.
export const tenta = (moduleIds) =>
  garante(moduleIds).catch(() => Promise.allSettled(modelIdsFor(moduleIds).map(loadModel)));

export async function iniciar() {
  const optimizedList = fetch('./optimized-models/index.json', { cache: 'no-cache' })
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}));
  try {
    const response = await fetch('./models/catalog.json', { cache: 'no-cache' });
    if (response.ok) {
      for (const entry of await response.json()) {
        try {
          registerModel(entry);
        } catch (error) {
          console.error('models/catalog.json', entry, error);
        }
      }
    }
  } catch (error) {
    console.error('models/catalog.json', error);
  }
  optimizedFiles = (await optimizedList) || {};
}

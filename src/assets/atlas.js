import * as T from 'three';
import { decodeAtlasGeometry, decompressAtlasGeometry } from './loading/atlas-geometry.js';
import { drawPlaceholder } from './loading/model-resource.js';

// Atlas catalog dimensions are in centimeters, with +Z facing forward.
let catalog, geometryBuffer, skyTexture;
const geometries = new Map(),
  materials = new Map();

async function readJson(url, label) {
  const response = await fetch(url);
  if (!response.ok) throw Error(label + ' ' + response.status);
  return response.json();
}

export async function carregar() {
  catalog = await readJson('./data/atlas/atlas.json', 'Atlas catalog');
  return catalog;
}

export const atlasModels = {
  id: 'atlas',
  name: 'Atlas',
  path: './data/atlas/meshes.json',
  retry: true,
  ready: false,
  pending: null,
  load: loadMeshes,
};

async function loadMeshes() {
  const assets = await readJson(atlasModels.path, 'Atlas meshes');
  const buffer = await decompressAtlasGeometry(assets.malhas);
  const image = new Image();
  image.src = 'data:image/jpeg;base64,' + assets.ceu;
  await image.decode();
  skyTexture = new T.Texture(image);
  skyTexture.colorSpace = T.SRGBColorSpace;
  skyTexture.flipY = false;
  skyTexture.needsUpdate = true;
  geometryBuffer = buffer;
  return true;
}

export const acabamentos = () => catalog.acabamentos;

export function materialAtlas(materialId, finishId) {
  const entry = catalog.materiais[materialId];
  const finish = entry.alvo ? catalog.acabamentos[finishId || entry.padrao] : null;
  const color = entry.alvo ? finish.cor : entry.cor;
  const key = materialId + (entry.alvo ? finishId || entry.padrao : '');
  if (materials.has(key)) return materials.get(key);
  const material = new T.MeshStandardMaterial({
    color,
    roughness: Math.max(0.12, entry.r),
    metalness: Math.min(entry.m, 0.6),
    side: T.DoubleSide,
  });
  if (entry.luz) {
    material.emissive.set(color);
    material.emissiveIntensity = Math.min(1.1, 0.4 + entry.luz * 0.3);
  }
  if (entry.tela) {
    material.color.set('#000');
    material.emissive.set('#fff');
    material.emissiveMap = skyTexture;
    material.emissiveIntensity = 0.9;
  }
  if (entry.vidro) {
    material.transparent = true;
    material.opacity = entry.vidro;
    material.depthWrite = false;
  }
  material.name = entry.alvo ? finish.nome : 'atlas_' + materialId;
  materials.set(key, material);
  return material;
}

function getGeometries(item) {
  if (!geometries.has(item.id))
    geometries.set(
      item.id,
      item.grupos.map((group) => decodeAtlasGeometry(geometryBuffer, group)),
    );
  return geometries.get(item.id);
}

export function criarAtlas(group, item, dimensions, choices) {
  if (!atlasModels.ready) {
    drawPlaceholder(group, dimensions, atlasModels);
    return;
  }
  getGeometries(item).forEach((geometry, index) => {
    const materialId = item.grupos[index].k,
      entry = catalog.materiais[materialId];
    const mesh = new T.Mesh(
      geometry,
      materialAtlas(materialId, entry.alvo && choices['a' + materialId]),
    );
    mesh.castShadow = !entry.vidro && !entry.luz;
    mesh.receiveShadow = !entry.vidro;
    mesh.name = mesh.material.name;
    group.add(mesh);
  });
}

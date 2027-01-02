import * as T from 'three';
import { COPAS, FRONDES } from '../rendering/effects/vegetation-math.js';
import { isQuad, VIDROS } from './block-geometry.js';
import { clipGroup } from './visibility.js';

const offscreenSphere = new T.Sphere(new T.Vector3(0, 1e7, 0), 0);
const separateMaterials = new Set([
  ...COPAS,
  ...FRONDES,
  VIDROS[0],
  VIDROS[3],
  '#d9dcdc',
  '#4db4cf',
  '#66c6dc',
]); // Vegetation, night lights and pool surfaces have their own effects state.
const quadVertices = [0, 1, 2, 5];

function canMerge(mesh) {
  if (
    !mesh.isMesh ||
    !mesh.visible ||
    mesh.userData.portao ||
    Object.hasOwn(mesh, 'boundingSphere')
  )
    return false;
  const material = mesh.userData.inteiro || mesh.material;
  const { position, normal } = mesh.geometry.attributes;
  return (
    material?.isMeshStandardMaterial &&
    !material.transparent &&
    !separateMaterials.has(material.name) &&
    mesh.layers.mask === 1 &&
    mesh.frustumCulled &&
    mesh.castShadow &&
    mesh.receiveShadow &&
    !mesh.position.lengthSq() &&
    !mesh.rotation.x &&
    !mesh.rotation.y &&
    !mesh.rotation.z &&
    mesh.scale.x === 1 &&
    mesh.scale.y === 1 &&
    mesh.scale.z === 1 &&
    !mesh.geometry.index &&
    position?.itemSize === 3 &&
    normal?.itemSize === 3
  );
}

function flatQuad(positions, normals, vertex, count) {
  if (!isQuad(positions, vertex, count)) return false;
  const a = vertex * 3;
  const b = a + 9;
  // Preserve the crease if the two triangles have different face normals.
  return (
    Math.abs(normals[a] - normals[b]) < 0.001 &&
    Math.abs(normals[a + 1] - normals[b + 1]) < 0.001 &&
    Math.abs(normals[a + 2] - normals[b + 2]) < 0.001
  );
}

function mergeGeometry(sources) {
  let vertexCount = 0;
  let indexCount = 0;
  for (const { geometry } of sources) {
    const { position, normal } = geometry.attributes;
    indexCount += position.count;
    for (let i = 0; i < position.count;) {
      const quad = flatQuad(position.array, normal.array, i, position.count);
      vertexCount += quad ? 4 : 3;
      i += quad ? 6 : 3;
    }
  }

  const positions = new Float32Array(vertexCount * 3);
  const normals = new Int16Array(vertexCount * 4);
  const colors = new Uint16Array(vertexCount * 3);
  const indices = vertexCount <= 65535 ? new Uint16Array(indexCount) : new Uint32Array(indexCount);
  let v = 0;
  let x = 0;
  for (const source of sources) {
    const { position, normal } = source.geometry.attributes;
    const { r, g, b } = (source.userData.inteiro || source.material).color;
    const red = Math.round(r * 65535);
    const green = Math.round(g * 65535);
    const blue = Math.round(b * 65535);
    for (let i = 0; i < position.count;) {
      const quad = flatQuad(position.array, normal.array, i, position.count);
      const size = quad ? 4 : 3;
      for (let j = 0; j < size; j++) {
        const from = (i + quadVertices[j]) * 3;
        const k = (v + j) * 3;
        const n = (v + j) * 4;
        positions[k] = position.array[from];
        positions[k + 1] = position.array[from + 1];
        positions[k + 2] = position.array[from + 2];
        normals[n] = Math.round(normal.array[from] * 32767);
        normals[n + 1] = Math.round(normal.array[from + 1] * 32767);
        normals[n + 2] = Math.round(normal.array[from + 2] * 32767);
        colors[k] = red;
        colors[k + 1] = green;
        colors[k + 2] = blue;
      }
      indices[x++] = v;
      indices[x++] = v + 1;
      indices[x++] = v + 2;
      if (quad) {
        indices[x++] = v;
        indices[x++] = v + 2;
        indices[x++] = v + 3;
      }
      v += size;
      i += quad ? 6 : 3;
    }
  }

  return new T.BufferGeometry()
    .setAttribute('position', new T.BufferAttribute(positions, 3))
    .setAttribute('normal', new T.BufferAttribute(normals, 4, true))
    .setAttribute('color', new T.BufferAttribute(colors, 3, true))
    .setIndex(new T.BufferAttribute(indices, 1));
}

export function createLiteCity(state, setNeighborhoodMode, invalidateShadows) {
  const groups = new Map();
  const materials = new Map();
  let active = true;

  function materialFor(side) {
    if (!materials.has(side)) {
      const material = new T.MeshLambertMaterial({ vertexColors: true, side });
      material.name = `lite_city_${side}`;
      materials.set(side, material);
    }
    return materials.get(side);
  }

  function add(group) {
    if (groups.has(group)) return;
    const bySide = new Map();
    const sources = [];
    for (const mesh of group.children) {
      // Only direct children are static. Moving gates own a nested group.
      if (!canMerge(mesh)) continue;
      const { side } = mesh.userData.inteiro || mesh.material;
      if (!bySide.has(side)) bySide.set(side, []);
      bySide.get(side).push(mesh);
      sources.push(mesh);
    }
    const meshes = [];
    for (const [side, parts] of bySide) {
      const mesh = new T.Mesh(mergeGeometry(parts), materialFor(side));
      mesh.name = `${group.name}_lite_${side}`;
      mesh.userData.liteCity = true;
      mesh.matrixAutoUpdate = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.raycast = () => {};
      const clipped = parts.find((part) => part.userData.inteiro)?.material;
      if (clipped?.clippingPlanes) {
        const { clippingPlanes, clipIntersection } = clipped;
        clipGroup(mesh, clipIntersection ? clippingPlanes : clippingPlanes[0]);
      }
      group.add(mesh);
      mesh.updateMatrixWorld(true);
      meshes.push(mesh);
    }
    // Frustum culling uses the mesh sphere. Picking still reads the original geometry.
    for (const mesh of sources) mesh.boundingSphere = offscreenSphere;
    groups.set(group, { meshes, sources });
  }

  function remove(group) {
    const batch = groups.get(group);
    if (!batch) return;
    for (const mesh of batch.meshes) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    for (const mesh of batch.sources)
      if (mesh.boundingSphere === offscreenSphere) delete mesh.boundingSphere;
    groups.delete(group);
  }

  function refresh() {
    setNeighborhoodMode(active);
    if (!active) return;
    for (const group of state.fixos) add(group);
    for (const group of state.predios.values()) add(group);
  }

  function setActive(value) {
    if (active === value) return;
    active = value;
    if (!active) for (const group of groups.keys()) remove(group);
    refresh();
    invalidateShadows();
  }

  return { setActive, refresh, remove };
}

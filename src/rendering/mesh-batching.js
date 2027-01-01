import * as T from 'three';
import { mergeGeometryInSteps } from './lod.js';

export function batchMeshes(group, fixed, vertexLimit = Infinity) {
  const work = batchMeshesInSteps(group, fixed, vertexLimit);
  let step = work.next();
  while (!step.done) step = work.next();
  return step.value;
}

function* splitBatch(batch, vertexLimit) {
  let start = 0;
  if (vertexLimit < Infinity) {
    let vertices = 0;
    for (let index = 0; index < batch.length; index++) {
      const count = batch[index].geometry.attributes.position.count;
      // Keep source meshes whole so their LOD and owner records stay intact.
      if (index > start && vertices + count > vertexLimit) {
        yield batch.slice(start, index);
        start = index;
        vertices = 0;
      }
      vertices += count;
    }
  }
  yield start === 0 ? batch : batch.slice(start);
}

// Batch meshes with matching materials and shadow settings to reduce draw calls.
export function* batchMeshesInSteps(group, fixed, vertexLimit = Infinity) {
  group.updateMatrixWorld(true);
  const batches = new Map();
  const inverseWorldMatrix = group.matrixWorld.clone().invert();
  group.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const hasVertexColors = Object.keys(mesh.geometry.attributes).includes('color');
    const key = [mesh.material.uuid, mesh.castShadow, mesh.receiveShadow, hasVertexColors].join();
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(mesh);
  });

  const result = new T.Group();
  result.name = group.name;
  Object.assign(result.userData, group.userData);
  let completedBatches = 0;
  for (const batch of batches.values()) {
    const first = batch[0];
    if (Array.isArray(first.material) || batch.some((mesh) => mesh.isInstancedMesh)) return group;
    for (const part of splitBatch(batch, vertexLimit)) {
      // Prepare source records in steps and keep vertex arrays deferred until first access.
      const geometry = yield* mergeGeometryInSteps(part, inverseWorldMatrix, fixed && !group.name);
      geometry.userData.fixa = !!fixed;
      const mesh = new T.Mesh(geometry, first.material);
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      mesh.renderOrder = first.renderOrder;
      result.add(mesh);
      if (++completedBatches % 32 === 0) yield;
    }
  }

  group.traverse((object) => {
    if (object.geometry && !object.geometry.userData.fixa) object.geometry.dispose();
  });
  return result;
}

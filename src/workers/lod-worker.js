// Generate lower-detail triangle lists in the background while retaining the original vertices.
import { MeshoptSimplifier } from '../../vendor/meshopt_simplifier.js';
import { chaveDe as cacheKey, guardado as cached } from '../rendering/effects/cache.js';

// Error limits are measured in meters. Keep normal and UV tolerance constant across levels,
// and keep disconnected geometry such as individual door slats.
const ERROR_LIMITS = [0.0025, 0.006, 0.014, 0.035],
  NORMAL_WEIGHT = 5,
  UV_WEIGHT = 3;
const LEVEL_COUNT = ERROR_LIMITS.length + 1;
const simplifiedMeshes = new Map();

function simplifyLevels({ P: positions, N: normals, U: uvs, I: indices }) {
  const vertexCount = positions.length / 3,
    attributes = new Float32Array(vertexCount * 5);
  const fullIndices = indices instanceof Uint32Array ? indices : new Uint32Array(indices);
  for (let index = 0; index < vertexCount; index++) {
    attributes[index * 5] = normals[index * 3];
    attributes[index * 5 + 1] = normals[index * 3 + 1];
    attributes[index * 5 + 2] = normals[index * 3 + 2];
    attributes[index * 5 + 3] = uvs[index * 2];
    attributes[index * 5 + 4] = uvs[index * 2 + 1];
  }
  let previousCount = fullIndices.length,
    error = 0;
  return ERROR_LIMITS.map((limit) => {
    const weights = [
      NORMAL_WEIGHT * limit,
      NORMAL_WEIGHT * limit,
      NORMAL_WEIGHT * limit,
      UV_WEIGHT * limit,
      UV_WEIGHT * limit,
    ];
    const flags = limit > 0.01 ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute'];
    const [result, nextError] = MeshoptSimplifier.simplifyWithAttributes(
      fullIndices,
      positions,
      3,
      attributes,
      5,
      weights,
      null,
      0,
      limit,
      flags,
    );
    // Reuse the preceding level when the reduction is too small.
    if (result.length > previousCount * 0.92) return { I: null, e: error };
    previousCount = result.length;
    error = Math.max(error, nextError);
    return { I: vertexCount > 65535 ? result : new Uint16Array(result), e: error };
  });
}

// Keep the existing worker message fields. An unchanged level shares its prior index range.
function assembleIndices({ partes: parts, velha: original, ini: baseStarts, qtd: baseCounts }) {
  const partCount = parts.length;
  const errors = new Float32Array(partCount * LEVEL_COUNT);
  const starts = new Uint32Array(partCount * LEVEL_COUNT),
    counts = new Uint32Array(partCount * LEVEL_COUNT);
  const copies = [];
  let total = original.length,
    indices = null;
  starts.set(baseStarts);
  counts.set(baseCounts);

  for (let level = 1; level < LEVEL_COUNT; level++) {
    for (let part = 0; part < partCount; part++) {
      const slot = level * partCount + part,
        firstCopy = copies.length;
      let changed = false,
        count = 0;
      for (const fragment of parts[part]) {
        const versions = simplifiedMeshes.get(fragment.k);
        let reduced = null;
        if (versions) {
          errors[slot] = Math.max(errors[slot], versions[level - 1].e);
          if (versions[level - 1].I) changed = true;
          for (let previous = level - 1; previous >= 0 && !reduced; previous--)
            reduced = versions[previous].I;
        }
        copies.push(fragment, reduced);
        count += reduced?.length ?? fragment.n;
      }
      if (!changed) {
        copies.length = firstCopy;
        starts[slot] = starts[slot - partCount];
        counts[slot] = counts[slot - partCount];
      } else {
        starts[slot] = total;
        counts[slot] = count;
        total += count;
      }
    }
  }

  if (copies.length) {
    indices = new original.constructor(total);
    indices.set(original);
    let offset = original.length;
    for (let index = 0; index < copies.length; index += 2) {
      const fragment = copies[index],
        reduced = copies[index + 1];
      if (reduced) {
        for (const vertex of reduced) indices[offset++] = vertex + fragment.v0;
      } else {
        indices.set(original.subarray(fragment.i0, fragment.i0 + fragment.n), offset);
        offset += fragment.n;
      }
    }
  }
  return { I: indices, erro: errors, ini: starts, qtd: counts, niveis: LEVEL_COUNT };
}

onmessage = async ({ data: { vez: id, malhas: meshes, bloco: batch, guardar: keep } }) => {
  try {
    if (batch) {
      const result = assembleIndices(batch);
      return postMessage(
        { vez: id, resultado: result },
        Object.values(result)
          .filter(ArrayBuffer.isView)
          .map((view) => view.buffer),
      );
    }
    // Include the vertex data so replacing a model under the same ID invalidates its cached LOD.
    const key = cacheKey(
      'lod',
      ['meshoptimizer 1.3.0', simplifyLevels, ERROR_LIMITS, NORMAL_WEIGHT, UV_WEIGHT],
      meshes,
    );
    const results = await cached(key, async () => {
      await MeshoptSimplifier.ready;
      return meshes.map((mesh) => ({ k: mesh.k, n: simplifyLevels(mesh) }));
    });
    if (keep) {
      for (const { k: meshKey, n: levels } of results) simplifiedMeshes.set(meshKey, levels);
      while (simplifiedMeshes.size > 6000)
        simplifiedMeshes.delete(simplifiedMeshes.keys().next().value);
      return postMessage({ vez: id, chaves: results.map((mesh) => mesh.k) });
    }
    postMessage(
      { vez: id, r: results },
      results.flatMap((mesh) => mesh.n.flatMap((level) => (level.I ? [level.I.buffer] : []))),
    );
  } catch (error) {
    postMessage({ vez: id, r: [], erro: String(error) });
  }
};

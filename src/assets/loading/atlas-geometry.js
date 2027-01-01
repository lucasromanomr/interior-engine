import * as T from 'three';

const fromBase64 = (value) => Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

export function decompressAtlasGeometry(encoded) {
  const stream = new Blob([fromBase64(encoded)])
    .stream()
    .pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).arrayBuffer();
}

// The Atlas format stores padded position and normal vectors plus optional normalized UVs.
export function decodeAtlasGeometry(buffer, group) {
  const geometry = new T.BufferGeometry();
  const {
    v: vertexCount,
    p: positionOffset,
    N: normalOffset,
    i: indexOffset,
    n: indexCount,
    e: positionScale,
  } = group;
  const packedPositions = new Int16Array(buffer, positionOffset, vertexCount * 4);
  const packedNormals = new Int8Array(buffer, normalOffset, vertexCount * 4);
  const positions = new Float32Array(vertexCount * 3),
    normals = new Float32Array(vertexCount * 3);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    for (let axis = 0; axis < 3; axis++) {
      positions[vertex * 3 + axis] = packedPositions[vertex * 4 + axis] * positionScale;
      normals[vertex * 3 + axis] = packedNormals[vertex * 4 + axis] / 127;
    }
  }
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3));
  if (group.uv !== undefined) {
    geometry.setAttribute(
      'uv',
      new T.BufferAttribute(new Uint16Array(buffer, group.uv, vertexCount * 2).slice(), 2, true),
    );
  }
  const IndexArray = vertexCount < 65536 ? Uint16Array : Uint32Array;
  geometry.setIndex(
    new T.BufferAttribute(new IndexArray(buffer, indexOffset, indexCount).slice(), 1),
  );
  geometry.userData.fixa = true;
  return geometry;
}

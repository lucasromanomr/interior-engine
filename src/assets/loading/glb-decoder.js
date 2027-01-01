import * as T from 'three';

let loader;
const getLoader = () =>
  (loader ||= Promise.all([
    import('../../../vendor/GLTFLoader.js'),
    import('../../../vendor/meshopt_decoder.module.js'),
  ]).then(([{ GLTFLoader }, { MeshoptDecoder }]) =>
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(memoryImages),
  ));

// Reuse image sources across models so identical textures share a GPU upload.
const imageCache = new Map();
function imageKey(bytes) {
  let first = 2166136261,
    second = 5381;
  for (const byte of bytes) {
    first = Math.imul(first ^ byte, 16777619);
    second = (Math.imul(second, 33) + byte) | 0;
  }
  return bytes.length + '/' + (first >>> 0) + '/' + (second >>> 0);
}

function cachedImage(key, load) {
  if (!imageCache.has(key)) {
    const pending = load();
    pending.catch(() => imageCache.delete(key));
    imageCache.set(key, pending);
  }
  return imageCache.get(key);
}

function memoryImages(parser) {
  const sources = [];
  parser.loadImageSource = (index) =>
    sources[index]
      ? sources[index].then((texture) => texture.clone())
      : (sources[index] = (async () => {
          const image = parser.json.images[index];
          let bytes;
          if (image.bufferView !== undefined)
            bytes = await parser.getDependency('bufferView', image.bufferView);
          else if (image.uri?.startsWith('data:'))
            bytes = Uint8Array.from(atob(image.uri.slice(image.uri.indexOf(',') + 1)), (char) =>
              char.charCodeAt(0),
            );
          else if (/^\.\.\/texturas\/[\w-]+\.(png|jpg)$/.test(image.uri)) {
            const url = './optimized-models/' + image.uri.slice(3);
            bytes = await cachedImage(url, async () => {
              const response = await fetch(url);
              if (!response.ok) throw Error('Texture not found');
              return response.arrayBuffer();
            });
          } else throw Error('Unsupported external texture');

          bytes = new Uint8Array(bytes);
          const texture = await cachedImage(imageKey(bytes), async () => {
            const bitmap = await createImageBitmap(
              new Blob([bytes], { type: image.mimeType || 'image/png' }),
              { colorSpaceConversion: 'none' },
            );
            const texture = new T.Texture(bitmap);
            texture.needsUpdate = true;
            return texture;
          });
          return texture.clone();
        })());
  return { name: 'imagens_da_memoria' };
}

// Intern materials so the floor renderer can batch meshes from different models.
const materials = new Map();
function sharedMaterial(material) {
  if (material.type !== 'MeshStandardMaterial') return material;
  const keyParts = ['color', 'emissive']
    .map((key) => material[key].getHex())
    .concat(
      [
        'roughness',
        'metalness',
        'opacity',
        'transparent',
        'side',
        'alphaTest',
        'depthWrite',
        'vertexColors',
        'flatShading',
        'emissiveIntensity',
        'aoMapIntensity',
        'envMapIntensity',
      ].map((key) => material[key]),
      material.normalScale.toArray(),
    );
  for (const key in material) {
    const texture = material[key];
    if (texture?.isTexture)
      keyParts.push(
        key,
        texture.source.uuid,
        texture.colorSpace,
        texture.wrapS,
        texture.wrapT,
        texture.magFilter,
        texture.minFilter,
        texture.channel,
        texture.flipY,
        texture.rotation,
        ...texture.repeat,
        ...texture.offset,
        ...texture.center,
      );
  }
  const key = keyParts.join();
  if (!materials.has(key)) materials.set(key, material);
  return materials.get(key);
}

// Flatten the authored scene into one mesh per material and vertex color layout.
export async function decodeGlb(bytes) {
  const { scene } = await (await getLoader()).parseAsync(bytes, '');
  const groups = new Map(),
    materialVariants = new Map();
  const vertex = new T.Vector3(),
    normalMatrix = new T.Matrix3(),
    transform = new T.Matrix4(),
    instanceMatrix = new T.Matrix4();
  scene.updateMatrixWorld(true);
  scene.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
    const geometry = mesh.geometry,
      attributes = geometry.attributes,
      vertexCount = attributes.position.count;
    const hasTangents = !!attributes.tangent,
      materialKey = mesh.material.uuid + hasTangents;
    if (!materialVariants.has(materialKey)) {
      const material = mesh.material.clone(),
        channel = material.map?.channel || 0;
      material.userData = {};
      // Tangent attributes are omitted from the flattened geometry.
      if (hasTangents && material.normalScale) material.normalScale.y *= -1;
      if (material.transmission > 0) {
        material.transmission = 0;
        material.transparent = true;
        material.opacity = Math.min(material.opacity, 0.35);
        material.depthWrite = false;
      }
      for (const key in material) {
        if (!material[key]?.isTexture) continue;
        if (material[key].channel === channel) material[key].channel = 0;
        else material[key] = null;
      }
      materialVariants.set(materialKey, [material, channel]);
    }
    const [mat, channel] = materialVariants.get(materialKey);
    const uv = attributes[channel ? 'uv' + channel : 'uv'];
    const color = mat.vertexColors && attributes.color;
    const deformed = mesh.isSkinnedMesh || geometry.morphAttributes.position;
    if (!attributes.normal || deformed) geometry.computeVertexNormals();

    const groupKey = materialKey + !!color;
    if (!groups.has(groupKey))
      groups.set(groupKey, {
        mat,
        positions: [],
        normals: [],
        uvs: [],
        colors: color ? [] : null,
        indices: [],
      });
    const group = groups.get(groupKey);
    for (let instance = 0; instance < (mesh.isInstancedMesh ? mesh.count : 1); instance++) {
      transform.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) {
        mesh.getMatrixAt(instance, instanceMatrix);
        transform.multiply(instanceMatrix);
      }
      normalMatrix.getNormalMatrix(transform);
      const winding = transform.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
      const vertexOffset = group.positions.length / 3;
      for (let index = 0; index < vertexCount; index++) {
        (deformed
          ? mesh.getVertexPosition(index, vertex)
          : vertex.fromBufferAttribute(attributes.position, index)
        ).applyMatrix4(transform);
        group.positions.push(vertex.x, vertex.y, vertex.z);
        vertex
          .fromBufferAttribute(geometry.attributes.normal, index)
          .applyMatrix3(normalMatrix)
          .normalize();
        group.normals.push(vertex.x, vertex.y, vertex.z);
        group.uvs.push(uv ? uv.getX(index) : 0, uv ? uv.getY(index) : 0);
        if (color) group.colors.push(color.getX(index), color.getY(index), color.getZ(index));
      }
      const indexCount = geometry.index ? geometry.index.count : vertexCount;
      for (let index = 0; index + 2 < indexCount; index += 3) {
        for (const offset of winding)
          group.indices.push(
            vertexOffset + (geometry.index ? geometry.index.getX(index + offset) : index + offset),
          );
      }
    }
  });

  const meshes = [];
  for (const group of groups.values()) {
    if (!group.indices.length) continue;
    const geo = new T.BufferGeometry();
    for (const [name, values, size] of [
      ['position', group.positions, 3],
      ['normal', group.normals, 3],
      ['uv', group.uvs, 2],
      ['color', group.colors, 3],
    ]) {
      if (values) geo.setAttribute(name, new T.BufferAttribute(new Float32Array(values), size));
    }
    const IndexArray = group.positions.length / 3 > 65535 ? Uint32Array : Uint16Array;
    geo.setIndex(new T.BufferAttribute(new IndexArray(group.indices), 1));
    geo.userData.fixa = true;
    meshes.push({ geo, mat: sharedMaterial(group.mat) });
  }
  if (!meshes.length) throw Error('Model has no triangles');
  return meshes;
}

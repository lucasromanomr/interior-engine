import * as T from 'three';

let notify = () => {},
  pendingCount = 0;

export const faltam = () => pendingCount;
export const aoCarregar = (callback) => {
  notify = callback;
};

export function loadResource(resource) {
  if (resource.ready) return Promise.resolve();
  return (resource.pending ||= (async () => {
    pendingCount++;
    try {
      resource.ready = await resource.load();
    } catch (error) {
      console.error(resource.path, error);
      if (resource.retry) resource.pending = null;
      throw error;
    } finally {
      pendingCount--;
      notify(resource.id, resource.ready ? undefined : resource.name);
    }
  })());
}

const placeholder = new T.MeshStandardMaterial({
  color: '#8deff0',
  transparent: true,
  opacity: 0.3,
  depthWrite: false,
});

export function drawPlaceholder(group, dimensions, resource) {
  const { largura: width, profundidade: depth, altura: height } = dimensions;
  const mesh = new T.Mesh(new T.BoxGeometry(width / 100, height / 100, depth / 100), placeholder);
  mesh.position.y = height / 200;
  group.add(mesh);
  loadResource(resource).catch(() => {});
}

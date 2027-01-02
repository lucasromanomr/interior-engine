import * as T from 'three';
import { completaIluminacao } from '../generation/index.js';
import { MODULOS } from '../assets/catalog.js';

const DEFAULT_ROOM = {
  largura: 1000,
  profundidade: 1000,
  altura: 270,
  piso: 'carvalho',
  parede: 'claro',
};
const catalogSize = () => Object.values(MODULOS).filter((module) => module.papel?.length).length;
const singleFloorBuilding = (building, floor) => ({
  tipos: [{ nome: building.nome, terreo: !floor }],
  pilha: [0],
  andar: 0,
});

// Upload floor buffers offscreen in bounded batches before the floor becomes visible.
// One render per frame leaves time for the normal scene and its dynamic objects.
function createFloorUploader(renderer) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera();
  const material = new T.MeshBasicMaterial();
  const target = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const uploaded = new WeakSet();
  let pending = Promise.resolve();

  async function upload(root, isCurrent) {
    const geometries = new Set();
    root.traverse((object) => {
      if (object.isMesh && !uploaded.has(object.geometry)) geometries.add(object.geometry);
    });
    let batch = [];
    let bytes = 0;
    const flush = async () => {
      await new Promise(requestAnimationFrame);
      if (!isCurrent()) return;
      const previousTarget = renderer.getRenderTarget();
      const { enabled, needsUpdate } = renderer.shadowMap;
      try {
        renderer.setRenderTarget(target);
        renderer.shadowMap.enabled = false;
        for (const [geometry] of batch) {
          const mesh = new T.Mesh(geometry, material);
          mesh.frustumCulled = false;
          geometry.setDrawRange(0, 0);
          scene.add(mesh);
        }
        renderer.render(scene, camera);
        for (const [geometry] of batch) uploaded.add(geometry);
      } finally {
        for (const [geometry, { start, count }] of batch) geometry.setDrawRange(start, count);
        scene.clear();
        renderer.shadowMap.enabled = enabled;
        renderer.shadowMap.needsUpdate = needsUpdate;
        renderer.setRenderTarget(previousTarget);
      }
      batch = [];
      bytes = 0;
    };
    for (const geometry of geometries) {
      if (!isCurrent()) return;
      const attributes = Object.values(geometry.attributes);
      if (geometry.index) attributes.push(geometry.index);
      // Deferred merges publish attribute counts before materializing their arrays.
      const size = geometry.junta
        ? (geometry.junta.nv > 65535 ? 4 : 2) * geometry.index.count +
          Object.values(geometry.attributes).reduce(
            (total, attr) => total + 4 * attr.count * attr.itemSize,
            0,
          )
        : attributes.reduce((total, attr) => total + (attr.array || attr.data.array).byteLength, 0);
      if (batch.length && bytes + size > 512 * 1024) await flush();
      if (!isCurrent()) return;
      batch.push([geometry, { ...geometry.drawRange }]);
      bytes += size;
    }
    if (batch.length) await flush();
  }

  return (mesh, isCurrent) => {
    const task = pending.then(() => upload(mesh, isCurrent));
    pending = task.catch(() => {});
    return task;
  };
}

export function createFloorLoader({
  state,
  getEditor,
  findBuilding,
  generateFloor,
  quarterTurn,
  dispose,
}) {
  const floorFiles = new Map();
  const preparedFloors = new Map();
  const prewarmedMeshes = new Map();
  const floorKey = (id, floor) => `${state.e.codigo}/${id}/${floor}`;
  let uploadFloor;

  async function loadFloor(id, floor) {
    const building = findBuilding(id);
    if (building.modelo) {
      const templateFloor = floor
        ? 1 + ((floor - 1 + building.salto) % (findBuilding(building.modelo).andares - 1))
        : 0;
      const layout = await loadFloor(building.modelo, templateFloor);
      return { ...layout, nome: building.nome, predio: singleFloorBuilding(building, floor) };
    }
    let layout;
    const api = getEditor();
    if (api.andar) {
      layout = await api.andar(id, floor);
      if (!layout) throw new Error(`Missing floor layout ${id}/${floor}`);
    } else {
      // Precomputed desktop layouts are valid only for their original seed and catalog.
      if (!floorFiles.has(id)) {
        floorFiles.set(
          id,
          fetch(`./data/floors/${id}.json`)
            .then((response) => (response.ok ? response.json() : null))
            .catch(() => null),
        );
      }
      const file = await floorFiles.get(id);
      layout =
        file &&
        file.codigo === state.e.codigo &&
        file.conjunto === catalogSize() &&
        file.pisos[floor];
      if (!layout) return generateFloor(id, floor, state.e.codigo).estado;
    }
    const project = {
      versao: 3,
      estilo: 'atlas',
      nome: findBuilding(id).nome,
      comodo: { ...DEFAULT_ROOM },
      predio: singleFloorBuilding(findBuilding(id), floor),
      ...layout,
      objetos: layout.objetos.slice(),
    };
    completaIluminacao(project);
    return project;
  }

  function storePreparedFloor(key, pending) {
    preparedFloors.set(key, pending);
    while (preparedFloors.size > 40) preparedFloors.delete(preparedFloors.keys().next().value);
  }

  function prepareFloor(id, floor) {
    const key = floorKey(id, floor);
    if (!preparedFloors.has(key)) {
      const pending = loadFloor(id, floor).then((project) => getEditor().preparaPiso(project));
      storePreparedFloor(key, pending);
      pending.catch(() => {
        if (preparedFloors.get(key) === pending) preparedFloors.delete(key);
      });
    }
    return preparedFloors.get(key);
  }

  const isPreparing = (id, floor) => preparedFloors.has(floorKey(id, floor));
  const reservedMesh = (project, take = false) =>
    project && state.fx?.modulos.materiais?.reservado(project, !!state.jogo, take);

  function storePrewarm(key, entry) {
    prewarmedMeshes.set(key, entry);
    const active = state.dentro && floorKey(state.dentro.id, state.dentro.k);
    for (const [oldKey, oldEntry] of prewarmedMeshes) {
      if (prewarmedMeshes.size <= (getEditor().celular ? 3 : 4)) break;
      if (oldKey === key || (getEditor().celular && oldKey === active)) continue;
      if (oldEntry.mesh && !oldEntry.mesh.parent) dispose(oldEntry.mesh);
      prewarmedMeshes.delete(oldKey);
    }
  }

  // A prewarmed game mesh remains detached until the session takes ownership.
  function prewarmFloor(id, floor, project) {
    const key = floorKey(id, floor);
    if (!state.jogo || (state.dentro?.id === id && state.dentro.malhas.has(floor + '/jogo')))
      return Promise.resolve();
    const previous = prewarmedMeshes.get(key);
    if (previous && (!project || !previous.project || previous.project === project))
      return previous.ready;
    if (previous?.mesh) dispose(previous.mesh);
    const entry = { mesh: null, project };
    storePrewarm(key, entry);
    const isCurrent = () => state.jogo && prewarmedMeshes.get(key) === entry;
    entry.ready = (async () => {
      entry.project ??= await prepareFloor(id, floor);
      if (reservedMesh(entry.project)) return;
      await new Promise((resolve) => setTimeout(resolve));
      if (!isCurrent()) return;
      const api = getEditor();
      const mesh = await api.adiantaPiso(entry.project, quarterTurn(), true, isCurrent);
      if (!mesh) return;
      if (!isCurrent()) return dispose(mesh);
      state.windowLighting.enableMeshes(mesh);
      if (api.celular) {
        uploadFloor ||= createFloorUploader(state.render);
        try {
          await uploadFloor(mesh, isCurrent);
        } catch (error) {
          dispose(mesh);
          throw error;
        }
        if (!isCurrent()) return dispose(mesh);
      }
      entry.mesh = mesh;
      await state.fx?.aqueceFora?.(mesh);
    })()
      .catch((error) => console.error(error))
      .finally(() => {
        if (!entry.mesh && prewarmedMeshes.get(key) === entry) prewarmedMeshes.delete(key);
      });
    return entry.ready;
  }

  function takePrewarmedMesh(id, floor, project) {
    const key = floorKey(id, floor);
    const entry = state.jogo && prewarmedMeshes.get(key);
    if (!entry?.mesh || entry.project !== project) return;
    prewarmedMeshes.delete(key);
    return entry.mesh;
  }

  function keepGroundMesh(id, project, mesh) {
    const key = floorKey(id, 0);
    mesh.removeFromParent();
    mesh.visible = false;
    preparedFloors.delete(key);
    storePreparedFloor(key, Promise.resolve(project));
    const old = prewarmedMeshes.get(key);
    if (old?.mesh && old.mesh !== mesh) dispose(old.mesh);
    prewarmedMeshes.delete(key);
    storePrewarm(key, { mesh, project, ready: Promise.resolve() });
  }

  function clearPrewarmedMeshes() {
    for (const { mesh } of prewarmedMeshes.values()) if (mesh) dispose(mesh);
    prewarmedMeshes.clear();
  }

  return {
    loadFloor,
    prepareFloor,
    isPreparing,
    reservedMesh,
    prewarmFloor,
    takePrewarmedMesh,
    keepGroundMesh,
    clearPrewarmedMeshes,
  };
}

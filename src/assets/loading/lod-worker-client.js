// Worker results are reusable across floors. A failed worker leaves callers on the original meshes.
const availableMeshes = new Set();
const requests = new Map();
let worker,
  sequence = 0;

export const hasSimplifiedMesh = (key) => availableMeshes.has(key);

function disableWorker() {
  worker?.terminate();
  worker = null;
  availableMeshes.clear();
  for (const resolve of requests.values()) resolve();
  requests.clear();
}

export function requestLod(workerUrl, meshes, batch) {
  if (worker === null) return Promise.resolve();
  try {
    worker ||= Object.assign(new Worker(workerUrl, { type: 'module' }), {
      onerror: disableWorker,
      onmessageerror: disableWorker,
      onmessage({ data: { vez: id, chaves: keys, resultado: result, erro: error } }) {
        if (error) console.warn('Mesh simplification', error);
        for (const key of keys || []) availableMeshes.add(key);
        while (availableMeshes.size > 6000)
          availableMeshes.delete(availableMeshes.values().next().value);
        requests.get(id)?.(result);
        requests.delete(id);
      },
    });
    const id = ++sequence;
    worker.postMessage({ vez: id, malhas: meshes, bloco: batch, guardar: true });
    return new Promise((resolve) => requests.set(id, resolve));
  } catch {
    disableWorker();
    return Promise.resolve();
  }
}

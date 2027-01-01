// trabalha(tarefa, dados) runs expensive work in a worker (operario.js) and returns a promise.
// If the worker is unavailable or fails, the same task runs in short slices on the main thread. See tarefas.js for the task registry.
import * as T from 'three';
import { TAREFAS as TASKS } from './tasks.js';

// Yield to the browser and resume without the minimum setTimeout delay.
const channel = typeof MessageChannel === 'function' && new MessageChannel(),
  queue = [];
if (channel) channel.port1.onmessage = () => queue.shift()?.();
export const cede = () =>
  globalThis.scheduler?.yield
    ? scheduler.yield()
    : globalThis.scheduler?.postTask
      ? scheduler.postTask(() => {}, { priority: 'user-visible' })
      : new Promise((f) => {
          if (channel) {
            queue.push(f);
            channel.port2.postMessage(0);
          } else setTimeout(f);
        });
// Run a generator to completion, yielding after the time budget. The caller can supply a custom pause function.
export async function emFatias(g, ms = 8, pause = cede) {
  let t = performance.now();
  for (;;) {
    const r = g.next();
    if (r.done) return r.value;
    if (performance.now() - t > ms) {
      await pause();
      t = performance.now();
    }
  }
}

// Start up to two workers on demand and send each request to the worker with the shortest queue.
const MAX = typeof Worker !== 'function' ? 0 : (navigator.hardwareConcurrency || 2) > 2 ? 2 : 1,
  workers = [];
let workerFailed = false,
  nextRequestId = 0;
function getWorker() {
  if (workerFailed || !MAX) return null;
  const idle = workers.find((w) => !w.pending.size);
  if (idle || workers.length === MAX)
    return idle || workers.reduce((a, b) => (b.pending.size < a.pending.size ? b : a));
  try {
    const o = new Worker(new URL('./effects-worker.js', import.meta.url), {
        type: 'module',
        name: 'efeitos',
      }),
      w = { o, pending: new Map() };
    workers.push(w);
    o.onerror = o.onmessageerror = (e) => {
      e?.preventDefault?.();
      workerFailed = true;
      for (const { o, pending } of workers.splice(0)) {
        o.terminate();
        for (const p of pending.values()) p.reject('o Worker parou');
        pending.clear();
      }
    };
    o.onmessage = ({ data: { id, r, erro } }) => {
      const p = w.pending.get(id);
      w.pending.delete(id);
      if (p) erro ? p.reject(erro) : p.resolve(r);
    };
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}
export async function trabalha(tarefa, dados) {
  const w = getWorker();
  if (w)
    try {
      return await new Promise((resolve, reject) => {
        const id = ++nextRequestId;
        w.pending.set(id, { resolve, reject });
        w.o.postMessage({ id, tarefa, dados });
      });
    } catch (x) {
      console.warn('conta fora do Worker: ' + tarefa, x);
    }
  return emFatias(TASKS[tarefa].conta(T, dados));
}

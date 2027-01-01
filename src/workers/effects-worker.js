// The effects worker receives { id, tarefa, dados }, reads or computes the result, and transfers array buffers without copying.
import * as T from '../../vendor/three.module.min.js';
import { TAREFAS as TASKS } from './tasks.js';
import { guardado, chaveDe } from '../rendering/effects/cache.js';

const collectBuffers = (value, buffers = new Set()) => {
  if (ArrayBuffer.isView(value)) buffers.add(value.buffer);
  else if (value && typeof value === 'object')
    for (const child of Object.values(value)) collectBuffers(child, buffers);
  return buffers;
};
self.onmessage = async ({ data: { id, tarefa: task, dados: input } }) => {
  try {
    const { conta: compute, fontes: sources } = TASKS[task],
      result = await guardado(chaveDe(task, [compute, sources, T.REVISION], input), () => {
        const generator = compute(T, input);
        for (;;) {
          const step = generator.next();
          if (step.done) return step.value;
        }
      });
    self.postMessage({ id, r: result }, [...collectBuffers(result)]);
  } catch (x) {
    self.postMessage({ id, erro: String(x?.stack || x) });
  }
};

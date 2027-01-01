// Worker tasks use a compute(T, data) generator that returns only numbers and typed arrays.
// The cache key includes each task's sources (see cache.js). Register new tasks here and call trabalha('name', data) from trabalho.js.
import * as vegetation from '../rendering/effects/vegetation-math.js';

const TASKS = { vegetacao: { conta: vegetation.calcula, fontes: vegetation.FONTES } };
export { TASKS as TAREFAS };

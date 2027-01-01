// Worker dos efeitos: recebe { id, tarefa, dados }, procura no cache, calcula se faltar e devolve os arrays por transferência, sem cópia.
import * as T from '../vendor/three.module.min.js';
import { TAREFAS } from './tarefas.js';
import { guardado, chaveDe } from './cache.js';

const arrays = (v, l = new Set()) => { if (ArrayBuffer.isView(v)) l.add(v.buffer); else if (v && typeof v === 'object') for (const x of Object.values(v)) arrays(x, l); return l; };
self.onmessage = async ({ data: { id, tarefa, dados } }) => {
  try {
    const { conta, fontes } = TAREFAS[tarefa], r = await guardado(chaveDe(tarefa, [conta, fontes, T.REVISION], dados), () => { const g = conta(T, dados); for (; ;) { const p = g.next(); if (p.done) return p.value; } });
    self.postMessage({ id, r }, [...arrays(r)]);
  } catch (x) { self.postMessage({ id, erro: String(x?.stack || x) }); }
};

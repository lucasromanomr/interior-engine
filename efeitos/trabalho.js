// Trabalho pesado fora da linha principal. trabalha(tarefa, dados) pede a conta a um Worker (operario.js) e devolve uma promessa;
// sem Worker, ou se ele falhar, a mesma conta roda aqui em fatias curtas. As tarefas estão em tarefas.js, e o resultado é o mesmo nos dois lugares.
import * as T from 'three';
import { TAREFAS } from './tarefas.js';

// Devolve a página ao navegador e continua logo depois, sem a espera mínima do setTimeout
const canal = typeof MessageChannel === 'function' && new MessageChannel(), fila = []; if (canal) canal.port1.onmessage = () => fila.shift()?.();
export const cede = () => globalThis.scheduler?.yield ? scheduler.yield() : globalThis.scheduler?.postTask ? scheduler.postTask(() => { }, { priority: 'user-visible' }) : new Promise(f => { if (canal) { fila.push(f); canal.port2.postMessage(0); } else setTimeout(f); });
// Roda um gerador até o fim, parando nos yields quando passa de `ms`. Com `pausa`, espera por ela em vez de só ceder a vez
export async function emFatias(g, ms = 8, pausa = cede) { let t = performance.now(); for (; ;) { const r = g.next(); if (r.done) return r.value; if (performance.now() - t > ms) { await pausa(); t = performance.now(); } } }

// Até dois Workers, ligados na primeira conta. Cada pedido vai para o que tem menos na fila
const MAX = typeof Worker !== 'function' ? 0 : (navigator.hardwareConcurrency || 2) > 2 ? 2 : 1, equipe = []; let quebrou = false, vez = 0;
function contrata() {
  if (quebrou || !MAX) return null; const livre = equipe.find(w => !w.pedidos.size); if (livre || equipe.length === MAX) return livre || equipe.reduce((a, b) => b.pedidos.size < a.pedidos.size ? b : a);
  try {
    const o = new Worker(new URL('./operario.js', import.meta.url), { type: 'module', name: 'efeitos' }), w = { o, pedidos: new Map() }; equipe.push(w);
    o.onerror = o.onmessageerror = e => { e?.preventDefault?.(); quebrou = true; for (const { o, pedidos } of equipe.splice(0)) { o.terminate(); for (const p of pedidos.values()) p.falha('o Worker parou'); pedidos.clear(); } };
    o.onmessage = ({ data: { id, r, erro } }) => { const p = w.pedidos.get(id); w.pedidos.delete(id); if (p) erro ? p.falha(erro) : p.pronto(r); }; return w;
  } catch { quebrou = true; return null; }
}
export async function trabalha(tarefa, dados) {
  const w = contrata(); if (w) try { return await new Promise((pronto, falha) => { const id = ++vez; w.pedidos.set(id, { pronto, falha }); w.o.postMessage({ id, tarefa, dados }); }); } catch (x) { console.warn('conta fora do Worker: ' + tarefa, x); }
  return emFatias(TAREFAS[tarefa].conta(T, dados));
}

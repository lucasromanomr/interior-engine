// Faz as versões leves dos móveis fora da página. Recebe malhas e devolve, para cada uma, listas de triângulos cada vez menores sobre os mesmos vértices.
// A simplificação é por erro quadrático: respeita bordas, silhueta, normais e costuras de textura, e diz o erro de cada versão em metros.
import { MeshoptSimplifier as M } from './vendor/meshopt_simplifier.js';
import { chaveDe, guardado } from './efeitos/cache.js';

// Erro máximo de cada nível, em metros. Um desvio de normal de 1/PESO_N, ou de textura de 1/PESO_UV, conta como o erro inteiro: a luz muda no móvel todo,
// de perto ou de longe, e por isso não pode crescer com o nível. Nada de podar peças soltas: as ripas de uma porta são peças soltas.
const NIVEIS = [.0025, .006, .014, .035], PESO_N = 5, PESO_UV = 3;

function niveis({ P, N, U, I }) {
  const n = P.length / 3, a = new Float32Array(n * 5), cheia = I instanceof Uint32Array ? I : new Uint32Array(I); for (let i = 0; i < n; i++) { a[i * 5] = N[i * 3]; a[i * 5 + 1] = N[i * 3 + 1]; a[i * 5 + 2] = N[i * 3 + 2]; a[i * 5 + 3] = U[i * 2]; a[i * 5 + 4] = U[i * 2 + 1]; }
  let antes = cheia.length, erro = 0; return NIVEIS.map(e => {
    const [r, x] = M.simplifyWithAttributes(cheia, P, 3, a, 5, [PESO_N * e, PESO_N * e, PESO_N * e, PESO_UV * e, PESO_UV * e], null, 0, e, e > .01 ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute']);
    if (r.length > antes * .92) return { I: null, e: erro };                // quase igual ao nível anterior: repete o anterior
    antes = r.length; erro = Math.max(erro, x); return { I: n > 65535 ? r : new Uint16Array(r), e: erro };
  });
}
// Os cinco níveis compartilham os intervalos sem alteração.
const leves = new Map(), QTD = NIVEIS.length + 1;
function montaIndices(base) {
  const { partes, velha } = base, n = partes.length;
  const erro = new Float32Array(n * QTD), ini = new Uint32Array(n * QTD), qtd = new Uint32Array(n * QTD);
  let I = null;
  ini.set(base.ini); qtd.set(base.qtd); const copias = []; let tot = velha.length;
  // Se nenhum pedaço do móvel ficou mais leve, o nível aponta para o trecho anterior.
  for (let l = 1; l < QTD; l++) {
    for (let i = 0; i < n; i++) {
      const j = l * n + i, inicio = copias.length; let mudou = false, q = 0;
      for (const f of partes[i]) {
        const v = leves.get(f.k); let I = null;
        if (v) {
          erro[j] = Math.max(erro[j], v[l - 1].e);
          if (v[l - 1].I) mudou = true;
          for (let k = l - 1; k >= 0 && !I; k--) I = v[k].I;
        }
        copias.push(f, I); q += I?.length ?? f.n;
      }
      if (!mudou) { copias.length = inicio; ini[j] = ini[j - n]; qtd[j] = qtd[j - n]; }
      else { ini[j] = tot; qtd[j] = q; tot += q; }
    }
  }
  if (copias.length) {
    I = new velha.constructor(tot); I.set(velha); let d = velha.length;
    for (let i = 0; i < copias.length; i += 2) {
      const f = copias[i], v = copias[i + 1];
      if (v) { for (let t = 0; t < v.length; t++) I[d++] = v[t] + f.v0; }
      else { I.set(velha.subarray(f.i0, f.i0 + f.n), d); d += f.n; }
    }
  }
  return { I, erro, ini, qtd, niveis: QTD };
}

onmessage = async ({ data: { vez, malhas, bloco, guardar } }) => {
  try {
    if (bloco) {
      const resultado = montaIndices(bloco);
      return postMessage({ vez, resultado }, Object.values(resultado).filter(ArrayBuffer.isView).map(a => a.buffer));
    }
    // Um registro por lote, incluindo os vértices na chave: trocar o modelo mantendo o id invalida o resultado.
    const chave = chaveDe('lod', ['meshoptimizer 1.3.0', niveis, NIVEIS, PESO_N, PESO_UV], malhas);
    const r = await guardado(chave, async () => { await M.ready; return malhas.map(m => ({ k: m.k, n: niveis(m) })); });
    if (guardar) {
      for (const { k, n } of r) leves.set(k, n);
      while (leves.size > 6000) leves.delete(leves.keys().next().value);
      return postMessage({ vez, chaves: r.map(m => m.k) });
    }
    postMessage({ vez, r }, r.flatMap(m => m.n.flatMap(x => x.I ? [x.I.buffer] : [])));
  } catch (x) { postMessage({ vez, r: [], erro: String(x) }); }
};

// Guarda no navegador (IndexedDB) o que é caro de calcular, para a visita seguinte só ler. Funciona na página e dentro de um Worker.
//
//   const valor = await guardado(chaveDe('ruido', [fazRuido, sorteio], codigo, qualidade), () => fazRuido(codigo));
//
// O valor pode ter números, textos, listas, objetos, ArrayBuffer e arrays tipados. Na falta de IndexedDB, em modo anônimo, com o disco cheio
// ou com o registro estragado, calcula de novo e segue: nunca lança erro por causa do cache. Só um erro de `calcula` chega a quem chamou.
//
// QUANDO O GUARDADO DEIXA DE VALER. A chave é `nome/versão/resto`. A versão sai do próprio código-fonte das funções passadas em `fontes`:
// mudou uma letra da conta, mudou a versão, e o que estava guardado com o mesmo nome e outra versão é apagado na gravação seguinte.
// Passe em `fontes` TODAS as funções e constantes que entram na conta, porque o texto de uma função não inclui as outras que ela chama.
// `resto` são os dados de entrada: código do sorteio, qualidade, arrays da cena. FORMATO só muda se o modo de guardar mudar.
const BANCO = 'editor-efeitos', FORMATO = 1, TETO = 96 * 2 ** 20, ESPERA = 1500;      // TETO: bytes no total; passou disso, sai o que não é usado há mais tempo

// Resumo de 64 bits de qualquer valor, igual em qualquer máquina do mesmo navegador
export function resumo(...partes) {
  let a = 0x9E3779B9, b = 0x85EBCA6B; // Duas somas em paralelo, palavra por palavra
  const n = v => { a = Math.imul(a ^ v, 2654435761); a ^= a >>> 15; b = Math.imul(b + v | 0, 3266489917); b ^= b >>> 13; }, texto = s => { n(s.length); for (let i = 0; i < s.length; i++) n(s.charCodeAt(i)); };
  const num = new Float64Array(1), bits = new Int32Array(num.buffer), bytes = (buf, ini, tam) => { n(tam); const q = tam >> 2, l = ini % 4 ? new Int32Array(buf.slice(ini, ini + q * 4)) : new Int32Array(buf, ini, q); let c = a, d = b; for (let i = 0; i < q; i++) { const v = l[i]; c = Math.imul(c ^ v, 2654435761) + (c >>> 15) | 0; d = Math.imul(d + v | 0, 3266489917) ^ d >>> 13; } a = c; b = d; for (const x of new Uint8Array(buf, ini + q * 4, tam & 3)) n(x); };
  const soma = v => {
    if (typeof v === 'number') { num[0] = v; n(1); n(bits[0]); n(bits[1]); } else if (typeof v === 'string') { n(2); texto(v); } else if (typeof v === 'function') { n(3); texto(String(v)); }
    else if (ArrayBuffer.isView(v)) { n(4); texto(v.constructor.name); bytes(v.buffer, v.byteOffset, v.byteLength); } else if (v instanceof ArrayBuffer) { n(5); bytes(v, 0, v.byteLength); }
    else if (Array.isArray(v)) { n(6); n(v.length); v.forEach(soma); } else if (v && typeof v === 'object') { n(7); for (const k of Object.keys(v).sort()) { texto(k); soma(v[k]); } } else { n(8); texto(String(v)); }
  };
  partes.forEach(soma); return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export const chaveDe = (nome, fontes, ...resto) => `${nome}/${FORMATO}${resumo(fontes)}/${resumo(resto)}`;
const pesa = v => ArrayBuffer.isView(v) || v instanceof ArrayBuffer ? v.byteLength : typeof v === 'string' ? v.length * 2 : v && typeof v === 'object' ? Object.values(v).reduce((t, x) => t + pesa(x), 16) : 8;

// Um pedido ao banco que não responde não pode segurar a página
const comPrazo = p => { let t; return Promise.race([p, new Promise((_, r) => { t = setTimeout(() => r(Error('o IndexedDB não respondeu')), ESPERA); })]).finally(() => clearTimeout(t)); };
const pede = q => new Promise((f, r) => { q.onsuccess = () => f(q.result); q.onerror = e => { e.preventDefault?.(); r(q.error); }; });
const acaba = t => new Promise((f, r) => { t.oncomplete = () => f(); t.onabort = t.onerror = () => r(t.error || Error('transação desfeita')); });
let banco = null;
const abre = () => banco ||= comPrazo(new Promise((f, r) => {
  const q = indexedDB.open(BANCO, FORMATO); q.onupgradeneeded = () => { const d = q.result; for (const n of [...d.objectStoreNames]) d.deleteObjectStore(n); d.createObjectStore('dados'); d.createObjectStore('fichas'); };
  q.onsuccess = () => { const d = q.result; d.onversionchange = () => { d.close(); banco = null; }; d.onclose = () => { banco = null; }; f(d); }; q.onerror = () => r(q.error); q.onblocked = () => r(Error('banco ocupado por outra aba'));
})).catch(x => { banco = null; throw x; });

async function le(chave) {
  const d = await abre(), t = d.transaction(['dados', 'fichas'], 'readonly'), [valor, ficha] = await comPrazo(Promise.all([pede(t.objectStore('dados').get(chave)), pede(t.objectStore('fichas').get(chave))]));
  if (!ficha || valor === undefined) return; if (pesa(valor) !== ficha.bytes || resumo(valor) !== ficha.soma) { apaga([chave]).catch(() => { }); return; }
  try { d.transaction('fichas', 'readwrite').objectStore('fichas').put({ ...ficha, uso: Date.now() }, chave).onerror = e => e.preventDefault(); } catch { } return { valor };
}
async function apaga(chaves) { if (!chaves.length) return; const t = (await abre()).transaction(['dados', 'fichas'], 'readwrite'); for (const c of chaves) { t.objectStore('dados').delete(c); t.objectStore('fichas').delete(c); } return acaba(t); }
// Abre espaço para `bytes`: primeiro as versões antigas do mesmo nome, depois o que não é usado há mais tempo
async function abreEspaco(chave, bytes, teto) {
  const o = (await abre()).transaction('fichas', 'readonly').objectStore('fichas'), [chaves, fichas] = await comPrazo(Promise.all([pede(o.getAllKeys()), pede(o.getAll())])), [nome, versao] = chave.split('/'), fora = [];
  let l = chaves.map((c, i) => ({ c, ...fichas[i] })).filter(f => { const [n, v] = f.c.split('/'), velha = n === nome && v !== versao || f.c === chave; if (velha) fora.push(f.c); return !velha; }).sort((a, b) => a.uso - b.uso), total = l.reduce((t, f) => t + f.bytes, bytes);
  while (total > teto && l.length) { const f = l.shift(); total -= f.bytes; fora.push(f.c); } await apaga(fora);
}
// Devolve assim que o navegador copiou o valor, sem esperar o disco: quem pediu já pode usar ou transferir os arrays
async function grava(chave, valor, teto) {
  const bytes = pesa(valor), ficha = { bytes, soma: resumo(valor), uso: Date.now() }; if (bytes > teto) return; await abreEspaco(chave, bytes, teto);
  const poe = async () => { const t = (await abre()).transaction(['dados', 'fichas'], 'readwrite'); t.objectStore('dados').put(valor, chave); t.objectStore('fichas').put(ficha, chave); return acaba(t); };
  const copiado = poe(); copiado.catch(x => x?.name === 'QuotaExceededError' ? abreEspaco(chave, 0, 0) : 0).catch(() => { });      // disco cheio: solta tudo, e a próxima visita guarda de novo
}
export async function guardado(chave, calcula, { teto = TETO } = {}) {
  let ja; try { ja = await le(chave); } catch { } if (ja) return ja.valor;
  const valor = await calcula(); try { await grava(chave, valor, teto); } catch { } return valor;
}

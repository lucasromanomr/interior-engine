import { BLOCOS, ANDARES } from './blocos.js';
import { CASAS } from './casas.js';
export { ANDARES };
export const PE = 290;   // de piso a piso, em cm
function solta(o, pre) {
  let n = 0; const r = [];
  for (const [modulo, sala, x, y, giro, medidas = {}, materiais = {}, elevacao, em = []] of o) { const id = pre + ++n; r.push({ id, modulo, sala: pre + sala, x, y, giro, medidas: { ...medidas }, materiais: { ...materiais }, elevacao }); for (const [m, a, b, g, nivel] of em) r.push({ id: pre + ++n, modulo: m, sobre: id, nivel, x: a, y: b, giro: g, medidas: {}, materiais: {} }); }
  return r;
}
// Um andar completo: áreas comuns mais os apartamentos, cada um na sua posição e virado 0° ou 180°
export function montaAndar(tipo) {
  const A = ANDARES[tipo], salas = A.salas.map(s => ({ ...s, id: 'n' + s.id, ap: 0 })), objetos = solta(A.o, 'n');
  A.aptos.forEach(([bloco, X, Y, giro], i) => {
    const pre = 'a' + (i + 1); let S, O;
    if (BLOCOS[bloco]) { S = BLOCOS[bloco].salas.map(s => ({ ...s, id: pre + s.id })); O = solta(BLOCOS[bloco].o, pre); }
    else { const c = CASAS[bloco](); S = c.salas.map(s => ({ ...s, id: pre + s.id })); O = c.objetos.map(o => ({ ...o, id: pre + o.id, ...(o.sobre ? { sobre: pre + o.sobre } : { sala: pre + o.sala }) })); }
    const W = Math.max(...S.map(s => s.x + s.largura)), D = Math.max(...S.map(s => s.y + s.profundidade)), por = Object.fromEntries(S.map(s => [s.id, s]));
    if (giro) for (const o of O) if (!o.sobre) { const s = por[o.sala]; o.x = s.largura - o.x; o.y = s.profundidade - o.y; o.giro = (o.giro + 180) % 360; }
    for (const s of S) { if (giro) { s.x = W - s.x - s.largura; s.y = D - s.y - s.profundidade; } s.x += X; s.y += Y; s.ap = i + 1; }
    const tapa = TAPADAS[tipo]; salas.push(...S); objetos.push(...(tapa ? O.filter(o => !(o.sala === tapa && /^janela|^cortina/.test(o.modulo) && o.giro === (tipo === 'a3-tres' ? 180 : 270))) : O));
  });
  return { nome: A.nome, terreo: !!A.terreo, salas, objetos };
}
// Janelas das casas que ficariam de frente para o corredor do prédio
const TAPADAS = { 'a1-cobertura': 'a1coz', 'a3-tres': 'a2sala' };
const vezes = (n, t) => Array(n).fill(t);
export const PREDIOS = {
  'Prédio com 1 por andar': ['terreo-p', 'a1-cobertura', ...vezes(4, 'a1-casa')],
  'Prédio com 2 por andar': ['terreo-p', 'a2-quatro', ...vezes(5, 'a2-casas')],
  'Prédio com 3 por andar': ['terreo-p', 'a3-tres', ...vezes(4, 'a3-casas')],
  'Prédio com 4 por andar': ['terreo-g', ...vezes(2, 'a4-tres'), ...vezes(4, 'a4')],
  'Prédio com 5 por andar': ['terreo-g', ...vezes(5, 'a5')],
  'Prédio com 6 por andar': ['terreo-g', ...vezes(6, 'a6')],
  'Prédio com 8 por andar': ['terreo-g', ...vezes(7, 'a8')],
  'Torre de estúdios': ['terreo-g', ...vezes(9, 'a9')],
  'Torre mista de 1 a 9 por andar': ['terreo-g', 'a8', 'a8', 'a9', 'a9', 'a6', 'a6', 'a4', 'a4', 'a2', 'a1']
};
export function montaPredio(nome) {
  const ids = [...new Set(PREDIOS[nome])], tipos = ids.map(montaAndar), pilha = PREDIOS[nome].map(t => ids.indexOf(t)), k = pilha.length - 1, at = tipos[pilha[k]], { salas, objetos } = at;
  tipos[pilha[k]] = { nome: at.nome, terreo: at.terreo };
  return { versao: 3, estilo: 'atlas', nome, comodo: { largura: 1000, profundidade: 1000, altura: 270, piso: 'carvalho', parede: 'claro' }, salas, objetos, predio: { tipos, pilha, andar: k } };
}

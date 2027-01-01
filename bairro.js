// O bairro em volta do quarteirão: quadras, ruas, torres, casas, muros e árvores, em duas versões, simples (de longe) e detalhada (de perto).
// Tudo é desenhado em lotes: uma malha por acabamento, com a cor no vértice, e cada casa, torre ou canteiro é uma faixa de índices dentro dela.
// Assim o bairro inteiro sai em poucas chamadas de desenho, e cada peça ainda pode sumir, ganhar detalhe ou ficar fora da vista sozinha.
// O desenho vem de bairro.json: medidas em metros nos mesmos eixos do quarteirão, sem endereço, coordenadas nem nomes reais.
import * as T from 'three';
import { Peca, corta, parede, torre, telhado, desloca, recorta, vaosDoLado, vaosPara, janela, ehRecuada, carro, arvore, palmeira, copa, sorteio, semSolidos, piscina, quadra, parquinho, VIDROS, VERDES, PISO, TERREO, ANDAR } from './quarteirao.js';
import { MODELOS, PALETAS, NOMES } from './bairro-modelos.js';
import { Vista, tapume } from './efeitos/visibilidade.js';

const RAD = Math.PI / 180, ASF = '#55595d', CAL = '#c6c1b5', GUIA = '#dedad0', GRAMA = '#86a76a';
const ccw = p => T.ShapeUtils.area(p.map(a => new T.Vector2(...a))) > 0 ? p : p.slice().reverse();
export const naForma = (x, y, p) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, e] = p[j]; if ((b > y) !== (e > y) && x < (c - a) * (y - b) / (e - b) + a) d = !d; } return d; };
const gira = (x, y, a, p) => { const c = Math.cos(a), s = Math.sin(a); return p.map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]); };
const ret = (w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
const caixaDe = p => [Math.min(...p.map(q => q[0])), Math.min(...p.map(q => q[1])), Math.max(...p.map(q => q[0])), Math.max(...p.map(q => q[1]))];
const longeDe = (x, y, [a, b, c, d]) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d));

/* ---------- Leitura do mapa ---------- */
let D = null, TORRES = [];
export async function carrega() {
  if (D) return D; const r = await fetch('./bairro.json'); if (!r.ok) throw Error('bairro.json não abriu'); D = await r.json(); let n = 0;
  for (const q of D.quadras) {
    q.caixa = caixaDe(q.p); q.torres = q.torres.map(t => {
      const m = MODELOS[t.m], i = n++, R = sorteio('torre' + i), B = { id: 't' + i, nome: 'Edifício ' + NOMES[i % NOMES.length], modelo: m.id, p: m.p, planta: m.planta, varandas: m.varandas, entrada: m.entrada, andares: t.n, salto: Math.floor(R.n() * 5), cores: R.um(PALETAS), bordas: R.chance(.35), faixas: R.chance(.4), mundo: { x: t.x, y: t.y, a: t.a * RAD }, am: t.am, cam: t.cam };
      B.pm = gira(t.x, t.y, B.mundo.a, m.p); B.caixa = caixaDe(B.pm); return B;
    });
    q.casas.forEach((c, i) => { c.pm = c.r ? gira(c.r[0], c.r[1], c.r[4] * RAD, ret(c.r[2], c.r[3])) : ccw(c.p); c.caixa = caixaDe(c.pm); c.h = [3.3, 6.2, 9, 11.8][c.n - 1]; c.k = i; });
  }
  TORRES = D.quadras.flatMap(q => q.torres); return D;
}
export const torres = () => TORRES, dados = () => D;

/* ---------- Casas e comércio ---------- */
const MUROS = ['#e6e1d6', '#efe6d3', '#e5d9c2', '#dcd5c8', '#e9e1d2', '#d8c7a4', '#cfcac0', '#e8cfb4', '#d7dcd6', '#c9d4d8', '#e4c9b8', '#f0ece2'], TELHAS = ['#c0663f', '#b85c3a', '#c97a50', '#a9583b', '#8f6a57'], LAJES = ['#b3b1ab', '#a9aeb0', '#c2beb4', '#9ea3a3'], TOLDOS = ['#b5483f', '#3f6fa3', '#4c8a5f', '#d39a3a', '#7079b4', '#5b6f84'], PORTAS = ['#6d4b35', '#4d5a60', '#8a5a3a', '#e9e6de', '#3f5148'];
function vidroPlano(P, p, q, L, u, w, s, k, cor) { const t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [t[1] * .04, -t[0] * .04], e = (x, h) => [p[0] + t[0] * x + n[0], p[1] + t[1] * x + n[1], h]; P.quad(cor, e(u - w / 2, s), e(u + w / 2, s), e(u + w / 2, k), e(u - w / 2, k)); }
function casa(P, c, det, semente) {
  const R = sorteio(`${semente}/${c.k}`), alto = c.h / c.n, cor = R.um(MUROS), comum = c.r && !c.c && c.r[2] < 24 && c.r[3] < 24, tipo = !c.r ? 'reto' : comum ? R.um(['quatro', 'quatro', 'duasX', 'duasY', 'reto', 'reto']) : c.r[2] * c.r[3] > 500 ? R.um(['reto', 'duasX', 'duasY']) : R.um(['reto', 'reto', 'duasY']), laje = R.um(LAJES), telha = R.um(TELHAS), toldo = R.um(TOLDOS), folha = R.um(PORTAS), grande = c.r && c.r[2] * c.r[3] > 450;
  const p = c.r ? ret(c.r[2], c.r[3]) : c.pm, faz = () => {
    p.forEach((a, k) => {
      const b = p[(k + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .3) return; const loja = c.c && c.r && k === 0 && L > 4, frente = c.r && k === 0 && L > 3.4 && !loja, q = L < 2.6 ? 0 : Math.max(1, Math.floor(L / (grande ? 5 : 3.5))), fila = (de = 0) => Array.from({ length: q }, (_, j) => janela(L * (j + .5) / q, Math.min(1.5, L / q - .8), 1.1, 1.05)).filter((_, j) => j >= de);
      const baixo = loja ? Array.from({ length: Math.max(1, Math.floor(L / 4.4)) }, (_, j, l) => ({ u: L * (j + .5) / Math.max(1, Math.floor(L / 4.4)), w: Math.min(3.6, L / Math.max(1, Math.floor(L / 4.4)) - .8), h: 2.2, peitoril: .2, persiana: false })) : frente ? fila(Math.ceil(q / 2)) : fila();
      if (det) { parede(P, R, a, b, PISO, 1, loja ? '#eceae4' : cor, baixo, { alto }); if (c.n > 1) parede(P, R, a, b, PISO + alto, c.n - 1, cor, fila(), { alto }); }
      else { P.quad(loja && c.n < 2 ? '#eceae4' : cor, [...a, PISO], [...b, PISO], [...b, PISO + c.h], [...a, PISO + c.h]); for (const v of baixo) vidroPlano(P, a, b, L, v.u, v.w, PISO + v.peitoril, PISO + v.peitoril + v.h, VIDROS[0]); for (let f = 1; f < c.n; f++) for (const v of fila()) vidroPlano(P, a, b, L, v.u, v.w, PISO + f * alto + 1.05, PISO + f * alto + 2.15, VIDROS[f % 2 ? 3 : 1]); }
      if (frente) { const m = L / 4, g = L > 6.5; vidroPlano(P, a, b, L, g ? L * .16 + .5 : m, .95, PISO + .02, PISO + 2.15, folha); if (g) { vidroPlano(P, a, b, L, L * .33 + .6, Math.min(2.7, L * .28), PISO + .02, PISO + 2.25, '#c9c8c2'); if (det) for (let i = 1; i < 5; i++) vidroPlano(P, a, b, L, L * .33 + .6, Math.min(2.7, L * .28), PISO + .45 * i, PISO + .45 * i + .04, '#9c9b95'); } }
      if (loja) { P.caixa(toldo, a[0] + .3, a[1] - 1.05, b[0] - .3, a[1], PISO + alto - .55, PISO + alto - .42, toldo); P.caixa(toldo, a[0] + .5, a[1] - .12, b[0] - .5, a[1], PISO + alto - .3, PISO + alto + .45, toldo); }
    });
    const k = PISO + c.h; if (tipo !== 'reto') { const [x0, y0, x1, y1] = caixaDe(p); return telhado(P, tipo, x0, y0, x1, y1, k, telha, !det); }
    P.prisma(cor, p, k, k + .02, laje); if (!det) return p.forEach((a, j) => { const b = p[(j + 1) % p.length]; P.quad(cor, [...a, k], [...b, k], [...b, k + .6], [...a, k + .6]); P.quad(cor, [...b, k], [...a, k], [...a, k + .6], [...b, k + .6]); });
    const d = desloca(p, -.2); p.forEach((a, j) => { const m = (j + 1) % p.length; P.quad(cor, [...a, k], [...p[m], k], [...p[m], k + .6], [...a, k + .6]); P.quad(cor, [...d[m], k], [...d[j], k], [...d[j], k + .6], [...d[m], k + .6]); P.quad('#f0ede5', [...a, k + .6], [...p[m], k + .6], [...d[m], k + .6], [...d[j], k + .6]); });
    if (c.r && c.r[2] > 5 && c.r[3] > 5) { const [w, e] = [c.r[2] / 2, c.r[3] / 2]; if (R.chance(.6)) P.cilindro('#4f7fb0', -w + 1.6, e - 1.6, .8, .7, k, k + 1.3, 12); if (R.chance(.5)) P.caixa('#e4e6e4', w - 2.2, e - 2, w - 1.1, e - 1.2, k, k + .8); if (R.chance(.25) && c.r[2] > 8) { P.caixa(cor, -1.6, e - 4.2, 1.6, e - 1, k, k + 2.5, laje); } }
  }; if (c.r) P.em(c.r[0], c.r[1], c.r[4] * RAD, faz); else faz();
}

/* ---------- Torre vista de longe ---------- */
function torreSimples(B, andares, cores) {
  const P = new Peca(), p = B.p, n = andares - 1, h0 = PISO + TERREO, topo = h0 + n * ANDAR, nucleo = recorta(p, .74); P.prisma('#b9b2a4', nucleo, PISO, h0 - .4, null); P.prisma(cores.parede, p, h0 - .45, topo + 1.05, null, true); P.prisma('#b4b1a9', p, topo + .3, topo + .32);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), rec = ehRecuada(p, i); if (L < .3) return; if (rec) vidroPlano(P, a, b, L, L / 2, L, h0, topo + 1.05, cores.fundo); P.quad(cores.detalhe, [...b, topo + .3], [...a, topo + .3], [...a, topo + 1.05], [...b, topo + 1.05]);
    const n1 = [(b[1] - a[1]) / L * .03, -(b[0] - a[0]) / L * .03], a1 = [a[0] + n1[0], a[1] + n1[1]], b1 = [b[0] + n1[0], b[1] + n1[1]]; for (const v of vaosDoLado(B, i)) for (let f = 0; f < n; f++) vidroPlano(P, a1, b1, L, v.u, v.w, h0 + f * ANDAR + v.peitoril, h0 + f * ANDAR + v.peitoril + v.h, VIDROS[(f * 7 + i * 3 + Math.round(v.u)) % 4 ? 1 : 3]);
  });
  for (const [i, centro, larg, prof] of B.varandas || []) { const a = p[i], b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], u = L * centro, e = (x, d) => [a[0] + t[0] * x + t[1] * d, a[1] + t[1] * x - t[0] * d], q = [e(u - larg / 2, prof * .8), e(u + larg / 2, prof * .8), e(u + larg / 2, 0), e(u - larg / 2, 0)]; for (let f = 0; f < n; f++) P.prisma(cores.detalhe, q, h0 + f * ANDAR - .1, h0 + f * ANDAR + .8, '#d9d3c6', false); }
  P.caixa(cores.parede, -4.2, -3.6, 4.2, 3.6, topo, topo + 3.1, '#c6c3ba'); P.caixa(cores.fundo, -2.6, -2.2, 2.6, 2.2, topo + 3.1, topo + 5.4, '#c6c3ba'); return P;
}

/* ---------- Chão, muros, plantas e carros de cada quadra ---------- */
// Cada função devolve peças soltas, { P, tam }: tam é a largura, em metros, do que há nela. Peças finas somem quando ficam menores que um ponto da tela.
// O que se espalha pela quadra é repartido em quadrados de CEL metros, para a câmera desenhar só os que vê.
const CEL = 36, chave = (x, y) => Math.floor(x / CEL) + ',' + Math.floor(y / CEL);
function celulas(tam) { const m = new Map(); return { de(x, y) { const k = chave(x, y); if (!m.has(k)) m.set(k, { P: new Peca(), tam, k, caixa: [Math.floor(x / CEL) * CEL, Math.floor(y / CEL) * CEL, Math.floor(x / CEL) * CEL + CEL, Math.floor(y / CEL) * CEL + CEL] }); return m.get(k).P; }, lista: () => [...m.values()] }; }
function chaoGeral() {
  const P = new Peca(), riscos = celulas(.16), faixas = celulas(.55); P.prisma('#6f6357', ccw(D.base), -2.2, -.02, ASF); for (const q of D.fora) { const c = ccw(q); P.prisma(GUIA, c, -.02, PISO, CAL); const d = desloca(c, -1.7); if (T.ShapeUtils.area(d.map(a => new T.Vector2(...a))) > 6) P.prisma('#88a36d', d, PISO, PISO + .04); }
  for (const l of D.linhas) for (let i = 0, resto = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = u => [a[0] + (b[0] - a[0]) * u / L, a[1] + (b[1] - a[1]) * u / L]; let u = resto; for (; u + 1 < L; u += 4.4) riscos.de(...k(u)).barra('#e2b84a', k(u), k(Math.min(L, u + 2)), .16, -.01, .015); resto = Math.max(0, u - L); }
  for (const [x, y, a, m] of D.faixas) { const P = faixas.de(x, y); P.em(x, y, a * RAD, () => { for (let v = -m + .45; v < m - .6; v += 1.05) P.caixa('#eceae3', -1.6, v, 1.6, v + .55, -.01, .03); }); }
  return [{ P, tam: 99 }, ...riscos.lista(), ...faixas.lista()];
}
function quadraFixa(q, i) {
  const P = new Peca(), g = ccw(q.p), carros = celulas(1), postes = celulas(.25), resto = []; P.prisma(GUIA, g, 0, PISO, GUIA); P.prisma(CAL, desloca(g, -.3), PISO, PISO + .01); for (const l of q.i) P.prisma(['#cfc8ba', '#d3cdc0', '#c9c3b6'][i % 3], ccw(l), PISO, PISO + .05);
  for (const l of q.lotes) P.prisma('#ddd6ca', ccw(l), PISO, PISO + .07); q.gramados.forEach((l, j) => P.prisma(j % 3 ? GRAMA : '#7f9f64', ccw(l), PISO, PISO + .1));
  semSolidos(() => {
    for (const B of q.torres) { const { x, y, a } = B.mundo; for (let j = 0; j + 1 < B.cam.length; j++) P.barra('#efe8da', B.cam[j], B.cam[j + 1], 2.6, PISO, PISO + .115); if (!B.am.length) continue; const A = new Peca(); resto.push({ P: A, tam: 3 }); A.em(x, y, a, () => { for (const [nome, ...c] of B.am) ({ piscina, quadra, parquinho })[nome](A, nome === 'quadra' ? [...c, ...sorteio(B.id).um([['#a8434a', '#7d8a55'], ['#3f8a63', '#a8434a'], ['#3f6fa3', '#7d8a55']])] : c); }); }
    q.carros.forEach(([x, y, a], j) => carro(carros.de(x, y), sorteio(`carro${i}/${j}`), x, y, a * RAD));
  });
  for (const [x, y, r] of D.tanques) if (naForma(x, y, q.p)) { const P = new Peca(); resto.push({ P, tam: 9 }); P.cilindro('#b7c4ca', x, y, r, r, PISO, 9, 40); P.cilindro('#8fa1aa', x, y, r + .25, r + .25, 8.4, 8.8, 40); P.cilindro('#aebcc3', x, y, r - .4, 1.2, 9, 10.6, 40); }
  for (const [x, y, a] of q.postes) { const P = postes.de(x, y), n = [Math.cos(a * RAD), Math.sin(a * RAD)], t = [-n[1], n[0]], f = [x - n[0] * 2.4, y - n[1] * 2.4]; P.cilindro('#a9a69d', x, y, .19, .12, PISO, 9.4, 6); P.barra('#7b6a58', [x - n[0] * 1.1, y - n[1] * 1.1], [x + n[0] * 1.1, y + n[1] * 1.1], .13, 8.7, 8.85); P.fio('#8d9296', [x, y, 7.4], [...f, 8.1], .09); P.barra('#d9dcdc', f, [f[0] - n[0] * .7, f[1] - n[1] * .7], .26, 8.05, 8.2); }
  return [{ P, tam: 99 }, ...resto, ...carros.lista(), ...postes.lista()];
}
function muros(q, det, so) {
  const l = celulas(.8); for (const [a, b, c, d, tipo] of q.muros) {
    const x = (a + c) / 2, y = (b + d) / 2; if (so && chave(x, y) !== so) continue; const P = l.de(x, y), s = [a, b], e = [c, d]; if (tipo === 'muro') { P.barra('#cdc5b4', s, e, .22, PISO, 2.3, '#b5ad9c'); continue; } if (tipo === 'divisa') { P.barra('#e3dccd', s, e, .18, PISO, 2.1, '#cbc4b4'); continue; }
    P.barra('#e8e1d1', s, e, .24, PISO, .75); P.barra('#f3f2ee', s, e, .06, 2.1, 2.18); if (!det) { P.barra('#e9ece8/vidro', s, e, .04, .75, 2.1); continue; } const L = Math.hypot(c - a, d - b); for (let i = .1; i < L; i += .3) { const x = a + (c - a) * i / L, y = b + (d - b) * i / L; P.caixa('#f3f2ee', x - .025, y - .025, x + .025, y + .025, .75, 2.12); }
  } return l.lista();
}
const ico0 = new T.IcosahedronGeometry(1, 0).toNonIndexed().attributes.position;
function plantas(q, i, det, so) {
  const l = celulas(2), fios = celulas(.045); semSolidos(() => [...q.arvores, ...q.rua].forEach(([x, y, t], j) => {
    if (so && chave(x, y) !== so) return; const P = l.de(x, y), R = sorteio(`arvore${i}/${j}`); if (det) { t < 0 ? palmeira(P, R, x, y, -t) : arvore(P, R, x, y, t); if (j >= q.arvores.length) P.caixa('#7d6a55', x - .5, y - .5, x + .5, y + .5, PISO, PISO + .05); return; }
    t = Math.abs(t) * R.de(.88, 1.12); const c = R.um(VERDES), h = t * .42, r = t * .3, bola = (cor, a, b, z, e) => { for (let k = 0; k < ico0.count; k += 3) P.tri(cor, ...[0, 1, 2].map(o => [a + ico0.getX(k + o) * e, b - ico0.getZ(k + o) * e, z + ico0.getY(k + o) * e * .85])); }; P.cilindro('#7a614c', x, y, t * .035 + .05, .06, PISO, h, 4); bola(c[0], x, y, h + r * .7, r * 1.25); bola(c[1], x + r * R.de(-.5, .5), y + r * R.de(-.5, .5), h + r * 1.3, r * .95);
  }));
  // fios entre os postes vizinhos
  if (det) for (let k = 0; k + 1 < q.postes.length; k++) { const [a, b, g] = q.postes[k], [c, d] = q.postes[k + 1], L = Math.hypot(c - a, d - b); if (L > 42 || so && chave((a + c) / 2, (b + d) / 2) !== so) continue; const P = fios.de((a + c) / 2, (b + d) / 2), n = [Math.cos(g * RAD), Math.sin(g * RAD)]; for (const [o, z, s] of [[-.9, 8.9, .5], [0, 8.9, .5], [.9, 8.9, .5], [.15, 6.4, .8]]) { const p = t => [a + (c - a) * t + n[0] * o, b + (d - b) * t + n[1] * o, z - 4 * s * t * (1 - t)]; for (let m = 0; m < 5; m++) P.fio('#33373a', p(m / 5), p((m + 1) / 5), .045); } }
  return [...l.lista(), ...fios.lista()];
}

/* ---------- Acabamentos: um lote por família de material ---------- */
// A cor de cada família é a de uma peça do quarteirão: o lote usa o mesmo shader que os efeitos puserem nela. O que não está na lista é reboco.
const ACAB = {
  calcada: ['#c6c1b5', '#cfc8ba #d3cdc0 #c9c3b6 #ddd6ca #e9e2d3 #efe8da'], asfalto: ['#55595d', '#8f9191'], telha: ['#c0663f', '#a65332 #3f7fb3 ' + TELHAS.join(' ')], janela: [VIDROS[1], VIDROS.join(' ')], grama: [GRAMA, '#7f9f64 #88a36d'],
  carro: ['#c4c8cb', '#e9e9e6 #9aa0a5 #3a3e43 #24272b #b23a35 #34537e #d8d3c4'], vitrine: ['#2c363e', '#506674'], faixa: ['#e2b84a', '#eceae3'], metal: ['#8d9296', '#f4f4f1 #d6d5ce #b7b6ae #6f7a80 #8c9195 #dfe1df #e4e6e4 #4f7fb0 #f3f2ee #5d6b62 #f4f2ec #d5574b #e9b441 #6b7b85 #33373a #e8ecef #b9bdc0 #1d1f21 #f3efdc #a32b28 #fbfaf6 #d9dcdc #c9c8c2 #9c9b95 #b7c4ca #8fa1aa #aebcc3'],
  piso: [GUIA, '#6f6357 #f3f1ea #dbb98a #b4b1a9 #c6c3ba #b5ad9c #cbc4b4 #a9a69d #c9bfae #f2efe8 #7b6a58 #a8434a #7d8a55 #3f8a63 #3f6fa3 ' + LAJES.join(' ')], natural: [VERDES[0][0], VERDES.flat().join(' ') + ' #7a614c #93806a #7d6a55 #4db4cf #66c6dc'], folha: [null], vidro: ['#9db3a5/vidro'], reboco: ['#e6e1d6']
}, FAMILIA = new Map(Object.entries(ACAB).flatMap(([f, [a, b = '']]) => [a, ...b.split(' ')].map(c => [c, f])));
const familia = (cor, torre) => { const f = /vidro$/.test(cor) ? 'vidro' : /folha$/.test(cor) ? 'folha' : FAMILIA.get(cor) || 'reboco'; return torre && (f === 'telha' || f === 'calcada') ? 'reboco' : f; };      // em fachada, cor de telha é só pintura
// O que acende à noite vai no alfa da cor, que as peças opacas não usam: as mesmas três cores que anoitece() acende
const ACESAS = { [VIDROS[0]]: .25, [VIDROS[3]]: .5, '#d9dcdc': .75 }, uAcesa = { value: 0 }, originais = new Map(), vestidos = new Map();
const material = cor => { if (!originais.has(cor)) { const P = new Peca(); P.tri(cor, [0, 0, 0], [0, 0, 0], [0, 0, 0]); originais.set(cor, P.grupo('').children[0].material); } return originais.get(cor); };
// A extensão de desenho múltiplo só existe para malhas em lote, mas as posições já estão prontas: o shader não precisa buscar matriz por peça
const semLote = s => { s.vertexShader = '#undef USE_BATCHING\n' + s.vertexShader; };
const sombreado = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }); sombreado.onBeforeCompile = semLote; sombreado.customProgramCacheKey = () => 'bairro_sombra';
function veste(f) {
  let m = vestidos.get(f); if (m) return m; const [cor] = ACAB[f], base = () => { const b = cor && material(cor); return b && Object.hasOwn(b, 'onBeforeCompile') && !b.onBeforeCompile.veg ? b : null; };
  m = new T.MeshStandardMaterial({ vertexColors: true, roughness: f === 'vidro' ? .15 : .88, side: f === 'folha' ? T.DoubleSide : T.FrontSide, ...(f === 'vidro' && { transparent: true, opacity: .55 }) }); m.name = 'bairro_' + f;
  m.onBeforeCompile = function (s, r) { (base()?.onBeforeCompile || T.Material.prototype.onBeforeCompile).call(this, s, r); semLote(s); if (f !== 'janela' && f !== 'metal') return; s.uniforms.uAcesa = uAcesa; s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uAcesa;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (vColor.a < .9) totalEmissiveRadiance += uAcesa * (vColor.a < .4 ? vec3(1., .571, .133) : vColor.a < .6 ? vec3(1., .738, .342) : vec3(1., .871, .578));'); };
  m.customProgramCacheKey = function () { return 'bairro' + (f === 'janela' || f === 'metal' ? f : '') + (base()?.customProgramCacheKey.call(this) || ''); }; m.userData.base = base; m.userData.era = base()?.onBeforeCompile; vestidos.set(f, m); return m;
}

/* ---------- Lotes: a memória e a lista do que desenhar ---------- */
class Espaco {      // trechos livres de um vetor, em ordem
  constructor() { this.l = []; this.fim = 0; }
  pega(n) { for (let i = 0; i < this.l.length; i++) { const t = this.l[i]; if (t[1] < n) continue; const a = t[0]; t[0] += n; t[1] -= n; if (!t[1]) this.l.splice(i, 1); return a; } return -1; }
  solta(a, n) { let i = 0; while (i < this.l.length && this.l[i][0] < a) i++; this.l.splice(i, 0, [a, n]); const u = this.l[i + 1], t = this.l[i], v = this.l[i - 1]; if (u && t[0] + t[1] === u[0]) { t[1] += u[1]; this.l.splice(i + 1, 1); } if (v && v[0] + v[1] === t[0]) { v[1] += t[1]; this.l.splice(i, 1); } }
  cresce(n) { this.solta(this.fim, n - this.fim); this.fim = n; }
}
const ATRS = [['position', Float32Array, 3], ['normal', Int16Array, 4], ['color', Uint16Array, 4], ['aQ', Float32Array, 4]], fatia = n => ({ de: new Int32Array(n), quanto: new Int32Array(n), n: 0 });
function malhaEmLote(nome, m) { const o = new T.Mesh(new T.BufferGeometry(), m); Object.assign(o, { name: nome, isBatchedMesh: true, _multiDrawInstances: null, _multiDrawStarts: null, _multiDrawCounts: null, _multiDrawCount: 0, _colorsTexture: null, colorTexture: null, frustumCulled: false, matrixAutoUpdate: false, receiveShadow: true, castShadow: m.name !== 'bairro_vidro', customDepthMaterial: sombreado }); o.raycast = () => { }; return o; }
class Lote {
  constructor(nome, f) { this.v = new Espaco(); this.i = new Espaco(); this.a = {}; this.partes = 0; this.vista = fatia(64); this.luz = fatia(64); this.o = malhaEmLote(nome, veste(f)); this.atrs = ATRS.filter(([k]) => k !== 'aQ' || !['natural', 'folha', 'vidro'].includes(f)); }
  reserva(nv, ni) {
    if (nv <= this.v.fim && ni <= this.i.fim) return; nv = Math.max(nv, this.v.fim); ni = Math.max(ni, this.i.fim); const g = new T.BufferGeometry(); for (const [k, V, n] of this.atrs) { const a = new V(nv * n); if (this.a[k]) a.set(this.a[k]); this.a[k] = a; g.setAttribute(k, new T.BufferAttribute(a, n, V !== Float32Array)); }
    const x = new Uint32Array(ni); if (this.x) x.set(this.x); this.x = x; g.setIndex(new T.BufferAttribute(x, 1)); g.boundingSphere = new T.Sphere(); for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(a.clearUpdateRanges); if (nv > this.v.fim) this.v.cresce(nv); if (ni > this.i.fim) this.i.cresce(ni); this.o.geometry.dispose(); this.o.geometry = g;
  }
  pega(nv, ni) { let v = this.v.pega(nv); if (v < 0) { this.reserva(Math.ceil(this.v.fim * 1.5) + nv, 0); v = this.v.pega(nv); } let i = this.i.pega(ni); if (i < 0) { this.reserva(0, Math.ceil(this.i.fim * 1.5) + ni); i = this.i.pega(ni); } this.partes++; return { l: this, v, nv, i, ni }; }
  solta(p) { this.v.solta(p.v, p.nv); this.i.solta(p.i, p.ni); this.partes--; }
  manda(p) { const g = this.o.geometry; for (const [k, , n] of this.atrs) { const a = g.attributes[k]; a.addUpdateRange(p.v * n, p.nv * n); a.needsUpdate = true; } g.index.addUpdateRange(p.i, p.ni); g.index.needsUpdate = true; }
  cabe() { for (const k of ['vista', 'luz']) if (this[k].de.length < this.partes) this[k] = fatia(this.partes + 64); }
}
const junta = (f, p) => { const a = p.i * 4, n = f.n; if (n && f.de[n - 1] + f.quanto[n - 1] * 4 === a) f.quanto[n - 1] += p.ni; else { f.de[n] = a; f.quanto[n] = p.ni; f.n = n + 1; } };
const u16 = v => Math.round(Math.min(1, Math.max(0, v)) * 65535), tinta = new T.Color();
const igual = (p, a, b) => p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2];
// Quantos vértices e índices uma lista de triângulos ocupa, com os quadriláteros em quatro vértices
function mede(l) { let nv = 0, n = l.length / 3; for (let i = 0; i < n;) if (i + 5 < n && igual(l, i, i + 3) && igual(l, i + 2, i + 4)) { nv += 4; i += 6; } else { nv += 3; i += 3; } return nv; }
// Escreve uma lista de triângulos (x, altura, -y) no lugar reservado. aQ são as medidas da face, as mesmas que materiais.js calcula: posição dentro dela e tamanho, com o número da janela.
const ORD = [0, 1, 2, 5]; function escreve(p, v, x, l, cor, m, caixa) {
  const { a } = p.l, P = a.position, N = a.normal, K = a.color, Q = a.aQ, I = p.l.x, n = l.length / 3, janela = VIDROS.includes(cor); tinta.set(cor.split('/')[0]); const r = u16(tinta.r), g = u16(tinta.g), b = u16(tinta.b), alfa = u16(ACESAS[cor] || 1), C = m ? Math.cos(m.a) : 1, S = m ? Math.sin(m.a) : 0, mx = m ? m.x : 0, mz = m ? -m.y : 0;
  for (let i = 0; i < n;) {
    const quad = i + 5 < n && igual(l, i, i + 3) && igual(l, i + 2, i + 4), k = quad ? 4 : 3, o = i * 3, ax = l[o], ay = l[o + 1], az = l[o + 2]; let ux = l[o + 3] - ax, uy = l[o + 4] - ay, uz = l[o + 5] - az; const ex = l[o + 6] - ax, ey = l[o + 7] - ay, ez = l[o + 8] - az, w = Math.hypot(ux, uy, uz) || 1; ux /= w; uy /= w; uz /= w;
    let nx = uy * ez - uz * ey, ny = uz * ex - ux * ez, nz = ux * ey - uy * ex; const L = Math.hypot(nx, ny, nz) || 1; nx /= L; ny /= L; nz /= L; const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux, n0 = Math.round((nx * C + nz * S) * 32767), n1 = Math.round(ny * 32767), n2 = Math.round((nz * C - nx * S) * 32767); let h = 0, s = 0;
    for (let j = 0; j < k; j++) {
      const c = (i + ORD[j]) * 3, e = v + j, X = l[c], Y = l[c + 1], Z = l[c + 2], A = X * C + Z * S + mx, B = Z * C - X * S + mz; P[e * 3] = A; P[e * 3 + 1] = Y; P[e * 3 + 2] = B; if (A < caixa.x0) caixa.x0 = A; if (A > caixa.x1) caixa.x1 = A; if (Y < caixa.y0) caixa.y0 = Y; if (Y > caixa.y1) caixa.y1 = Y; if (B < caixa.z0) caixa.z0 = B; if (B > caixa.z1) caixa.z1 = B;
      N[e * 4] = n0; N[e * 4 + 1] = n1; N[e * 4 + 2] = n2; K[e * 4] = r; K[e * 4 + 1] = g; K[e * 4 + 2] = b; K[e * 4 + 3] = alfa; if (Q) { Q[e * 4] = (X - ax) * ux + (Y - ay) * uy + (Z - az) * uz; const q = Q[e * 4 + 1] = (X - ax) * vx + (Y - ay) * vy + (Z - az) * vz; if (q > h) h = q; }
    }
    if (Q) { if (janela) { const A = P[v * 3], B = P[v * 3 + 2]; s = Math.sin(A * 12.9898 + ay * 78.233 + B * 37.719) * 43758.5453; s = Math.floor((s - Math.floor(s)) * 1024) * 32; } for (let j = 0; j < k; j++) { Q[(v + j) * 4 + 2] = w + s; Q[(v + j) * 4 + 3] = quad ? h : -h; } }
    I[x++] = v; I[x++] = v + 1; I[x++] = v + 2; if (quad) { I[x++] = v; I[x++] = v + 2; I[x++] = v + 3; } v += k; i += quad ? 6 : 3;
  } return [v, x];
}
// As cores de uma peça, da Peca ou do grupo que torre() devolve
const coresDe = P => P.v ? [...P.v] : P.children.map(m => [m.material.name, m.geometry.attributes.position.array]);

/* ---------- O bairro na cena ---------- */
// Nada aqui se mexe: as matrizes só são refeitas quando o mundo gira, que é quando quem está em cima manda (force)
const parado = g => { g.traverse(o => { o.updateMatrix(); o.matrixAutoUpdate = false; }); const f = g.updateMatrixWorld; let pronta = false; g.updateMatrixWorld = function (force) { if (force || !pronta) { pronta = true; f.call(this, true); } }; return g; };
// Distância do raio até o prisma de contorno p, do chão até topo, no lugar dado pela matriz; null se não toca
const raioL = new T.Ray(), volta = new T.Matrix4(); function acerta(raio, matriz, p, topo) {
  const { origin: o, direction: d } = raioL.copy(raio).applyMatrix4(volta.copy(matriz).invert()); let m = null; const vale = t => { if (t > 0 && (m === null || t < m)) m = t; };
  p.forEach((a, i) => { const b = p[(i + 1) % p.length], ex = b[0] - a[0], ez = a[1] - b[1], det = d.x * ez - d.z * ex; if (Math.abs(det) < 1e-9) return; const x = a[0] - o.x, z = -a[1] - o.z, t = (x * ez - z * ex) / det, u = (x * d.z - z * d.x) / det, y = o.y + d.y * t; if (u >= 0 && u <= 1 && y >= PISO && y <= topo) vale(t); });
  if (d.y < 0) { const t = (topo - o.y) / d.y; if (naForma(o.x + d.x * t, -(o.z + d.z * t), p)) vale(t); } return m;
}
const grupo = nome => { const g = new T.Group(); g.name = nome; g.matrixAutoUpdate = false; return g; };
export class Bairro {
  constructor(ctx) {
    this.c = ctx; this.quadras = D.quadras.map((q, i) => ({ q, i })); this.g = grupo('bairro'); this.caixa = caixaDe(D.base); this.centro = [(this.caixa[0] + this.caixa[2]) / 2, (this.caixa[1] + this.caixa[3]) / 2]; this.vista = new Vista(); this.luz = new Vista();
    this.lotes = new Map(); this.itens = []; this.extras = []; this.fila = []; this.unidades = []; this.casas = []; this.torres = new Map(); this.grupo = {}; for (const k of ['chao', 'quadras', 'casas', 'torres', 'aberta']) this.g.add(this.grupo[k] = grupo(k)); this.sumidas = this.grupo.casas.userData.sumidas = new Set(); this.tudo = false;
    // Para exportar: as mesmas peças, uma malha por cor, como no quarteirão
    this.g.clone = () => { const g = new T.Group(), faz = (nome, l) => { const s = new T.Group(); s.name = nome; for (const { P } of l) s.add(...P.grupo(nome).children); g.add(s); }; g.name = 'bairro'; faz('bairro_chao', chaoGeral()); for (const { q, i } of this.quadras) { const det = k => this.unidades.some(u => u.q === q && u.tipo === k && u.det), P = new Peca(); q.casas.forEach((c, k) => casa(P, c, !!this.casas[i][k].det, i)); faz('bairro_quadra' + i, quadraFixa(q, i)); faz('casas', [{ P }]); faz('muros', muros(q, det('muros'))); faz('plantas', plantas(q, i, det('plantas'))); } return g; };
  }
  lote(tipo, f) { const k = tipo + '_' + f; let l = this.lotes.get(k); if (!l) { this.lotes.set(k, l = new Lote('bairro_' + k, f)); this.grupo[tipo].add(l.o); l.o.onBeforeShadow = (r, o, c, luz) => { this.projeta(luz, r.info.render.frame); this.troca(l, l.luz); }; l.o.onAfterShadow = () => this.troca(l, l.vista); } return l; }
  troca(l, f) { const o = l.o; o._multiDrawStarts = f.de; o._multiDrawCounts = f.quanto; o._multiDrawCount = f.n; }
  // Põe uma peça na cena e devolve o item, que liga e desliga sozinho. m: lugar e ângulo, para as torres
  item(tipo, { P, tam }, m, g = null) {
    const por = new Map(), it = { x0: 1e9, y0: 1e9, z0: 1e9, x1: -1e9, y1: -1e9, z1: -1e9, d: 0, visto: false, liga: true, u: null, tam, g, partes: [] }; for (const [cor, l] of coresDe(P)) { const f = familia(cor, tipo === 'torres'); if (!por.has(f)) por.set(f, []); por.get(f).push([cor, l]); }
    for (const [f, l] of por) { let nv = 0, ni = 0; for (const [, t] of l) { nv += mede(t); ni += t.length / 3; } if (!ni) continue; const p = this.lote(tipo, f).pega(nv, ni); let v = p.v, x = p.i; for (const [cor, t] of l) [v, x] = escreve(p, v, x, t, cor, m, it); p.l.manda(p); it.partes.push(p); } this.recorte = null; this.itens.push(it); return it;
  }
  tira(it) { this.recorte = null; for (const p of it.partes) p.l.solta(p); this.itens.splice(this.itens.indexOf(it), 1); }
  // Uma unidade tem a versão simples, sempre pronta, e a detalhada, que só existe de perto
  unidade(tipo, q, caixa, simples, faz, m, g) { const u = { tipo, q, caixa, faz, m, g, simples: simples.map(p => this.item(tipo === 'casas' || tipo === 'torres' ? tipo : 'quadras', p, m, g)), det: null, oculta: false }; for (const it of u.simples) it.u = u; this.unidades.push(u); return u; }
  monta() {
    for (const p of chaoGeral()) this.item('chao', p); for (const { q, i } of this.quadras) {
      for (const p of quadraFixa(q, i)) this.item('quadras', p); this.casas.push(q.casas.map(c => { const P = new Peca(); casa(P, c, false, i); const u = this.unidade('casas', q, c.caixa, [{ P, tam: 99 }], () => { const P = new Peca(); casa(P, c, true, i); return [{ P, tam: 99 }]; }); this.vista.tapumes.push(u.tapa = tapume(c.pm.map(([x, y]) => [x, -y]), PISO + c.h)); return Object.assign(u, { i, k: c.k }); }));
      for (const [k, f] of [['muros', (det, c) => muros(q, det, c)], ['plantas', (det, c) => plantas(q, i, det, c)]]) for (const p of f(false)) this.unidade(k, q, p.caixa, [p], () => f(true, p.k));
    }
  }
  grupos() { return [this.grupo.chao, this.grupo.quadras, this.grupo.casas]; }
  // Deixa sumidas só estas casas, de { quadra: [números] }. Devolve se algo mudou.
  someCasas(quais) {
    const t = this.sumidas; let mudou = false; const poe = (u, v) => { u.oculta = u.tapa.oculto = mudou = true; if (v) t.add(u); else { u.oculta = u.tapa.oculto = false; t.delete(u); } };
    for (const u of t) if (!quais.get(u.i)?.includes(u.k)) poe(u, false); for (const [i, l] of quais) for (const k of l) if (!this.casas[i][k].oculta) poe(this.casas[i][k], true); return mudou;
  }
  // Ao sair do prédio: desfaz a torre aberta
  acerta() { this.abre(null); }
  // A torre aberta é desenhada à parte, com a mesma memória, porque só ela é cortada pelo plano de cima
  abre(id, plano) {
    if (id === this.aberta) return; const foi = this.torres.get(this.aberta); if (foi) foi.tapa.oculto = false; this.aberta = id; const g = this.grupo.aberta; for (const o of [...g.children]) g.remove(o); const u = id && this.torres.get(id); if (!u) return;
    u.tapa.oculto = true; for (const it of u.det || u.simples) for (const p of it.partes) { const o = malhaEmLote(p.l.o.name, p.l.o.material); Object.assign(o, { _multiDrawStarts: new Int32Array([p.i * 4]), _multiDrawCounts: new Int32Array([p.ni]), _multiDrawCount: 1, geometry: p.l.o.geometry }); o.userData.lote = p.l; g.add(o); } g.updateMatrixWorld(true); corta(g, plano);
  }
  // Grupo da torre, no lugar dela: guarda os dados e responde ao clique. O desenho fica nos lotes.
  torre(B, v) {
    const velha = this.torres.get(B.id); if (velha) { for (const it of [...velha.simples, ...velha.det || []]) this.tira(it); this.unidades.splice(this.unidades.indexOf(velha), 1); this.vista.tapumes.splice(this.vista.tapumes.indexOf(velha.tapa), 1); }
    const g = new T.Group(), n = v.andares || B.andares, topo = PISO + TERREO + (n - 1) * ANDAR, c = this.c; g.name = 'predio_' + B.id; c.poe(g, B.mundo); g.userData = { id: B.id, topo: topo + 6, centro: [B.mundo.x, B.mundo.y], andares: n, cores: { ...B.cores, ...(v.cor && { parede: v.cor }) } };
    const alvo = new T.Object3D(); alvo.raycast = (raio, l) => { const d = acerta(raio.ray, g.matrixWorld, B.p, topo + 1); if (d !== null) l.push({ distance: d, point: raio.ray.at(d, new T.Vector3()), object: alvo }); }; g.add(alvo); parado(g);
    const det = () => torre(B, c.codigo(), n, g.userData.cores), u = this.unidade('torres', null, B.caixa, [{ P: torreSimples(B, n, g.userData.cores), tam: 99 }], () => [{ P: det(), tam: 99 }], B.mundo, g); u.tapa = tapume(gira(B.mundo.x, B.mundo.y, B.mundo.a, recorta(B.p, .74)).map(([x, y]) => [x, -y]), topo, g); this.vista.tapumes.push(u.tapa); this.torres.set(B.id, u); this.foi = null;
    g.clone = () => { const s = new T.Group(); s.name = g.name; c.poe(s, B.mundo); s.userData = { ...g.userData }; s.add(...(u.det ? det() : torreSimples(B, n, g.userData.cores).grupo(g.name)).children); return s; }; return g;
  }
  detalha(u) { u.det = u.faz().map(p => this.item(u.tipo === 'casas' || u.tipo === 'torres' ? u.tipo : 'quadras', p, u.m, u.g)); for (const it of u.det) it.u = u; for (const it of u.simples) it.liga = false; if (u.g) u.g.userData.det = true; }
  simplifica(u) { for (const it of u.det) this.tira(it); u.det = null; for (const it of u.simples) it.liga = true; if (u.g) u.g.userData.det = false; }
  // Decide o que fica detalhado em volta de x, y (raio em metros) e faz um pouco por quadro. Devolve se a sombra e os cortes precisam ser refeitos.
  foco(x, y, raio, predios, pressa) {
    const f = this.foi; if (!f || Math.hypot(f[0] - x, f[1] - y) > 2 || f[2] !== raio) {
      this.foi = [x, y, raio]; const fila = this.fila = []; for (const u of this.unidades) { const d = longeDe(x, y, u.caixa), r = raio * (u.tipo === 'torres' || raio < 0 ? 1 : 1.4); if (d < r) { if (!u.det) { u.d = d; fila.push(u); } } else if (u.det && d > r + 30) { this.simplifica(u); this.deve = true; } } fila.sort((a, b) => b.d - a.d);
    }
    const t = performance.now(); while (this.fila.length) { this.detalha(this.fila.pop()); this.deve = true; if (!pressa && performance.now() - t > 4) break; }
    // as sombras são refeitas quando a fila acaba, ou de tempos em tempos enquanto ela anda
    if (!this.deve || this.fila.length && t - (this.sombraEm || 0) < 400) return false; this.deve = false; this.sombraEm = t; if (!this.S?.cam.isPerspectiveCamera || this.S.dentro) return true; this.S.render.shadowMap.needsUpdate = true; return false;      // na terceira pessoa nada sai da frente
  }
  limpa() { this.g.removeFromParent(); for (const l of this.lotes.values()) l.o.geometry.dispose(); this.lotes.clear(); }
  // Os efeitos mudaram os materiais: troca os shaders que mudaram
  veste() { for (const m of vestidos.values()) { const b = m.userData.base()?.onBeforeCompile; if (b !== m.userData.era) { m.userData.era = b; m.needsUpdate = true; } } }

  /* ---------- O que desenhar neste quadro ---------- */
  // Logo antes do desenho, com a câmera no lugar. extras: caixas de outras malhas que também podem ficar tapadas (visibilidade.js)
  enquadra(S) {
    const V = this.vista, l = V.lista ||= [], campo = !!S.cam.isPerspectiveCamera; this.S = S; uAcesa.value = S.noite ? .85 : 0; V.poe(S.cam, S.mundo, S.canvas.clientHeight || 1);
    // Na terceira pessoa a câmera já desvia dos prédios: nenhum fica escondido
    if (campo && !S.dentro) { if (this.sumidas.size) { this.someCasas(new Map()); this.deve = true; } for (const [id, g] of S.predios) if (!g.visible) { g.visible = true; window.jogo?.cortados?.delete(id); this.deve = true; } }
    // No interior isométrico, guarda uma seleção maior que o quadro. A margem
    // de 5 m permite andar sem varrer o bairro. Visibilidade e cortes continuam
    // sendo conferidos em cada quadro, inclusive depois de um reflexo.
    const itens = V.estaticos(this.itens, S.dentro, this);
    if (this.itens.length + this.extras.length > V.cap) V.cresce(this.itens.length * 2); let n = 0; for (const it of itens) { it.visto = false; if (this.aceso(it) && V.caixa(it) && (it.tam > 9 || it.tam * V.ponto(it) > .2)) l[n++] = it; } for (const e of V.estaticos(this.extras, S.dentro)) { e.visto = false; if (V.caixa(e)) l[n++] = e; }
    const ordem = campo ? V.tapa(l, n) : null; for (const x of this.lotes.values()) { x.cabe(); x.vista.n = 0; }
    for (let i = 0; i < n; i++) { const it = ordem ? l[ordem[i] % 16384] : l[i]; if (ordem ? !it.visto : !(it.visto = true)) continue; if (it.partes) for (const p of it.partes) junta(p.l.vista, p); }
    for (const x of this.lotes.values()) this.troca(x, x.vista); for (const o of this.grupo.aberta.children) o.geometry = o.userData.lote.o.geometry; const t = this.aberta && this.torres.get(this.aberta); this.grupo.aberta.visible = !!t && t.g.visible;
  }
  aceso(it) { return it.liga && !it.u?.oculta && (!it.g || it.g.visible && it.g.userData.id !== this.aberta); }
  // Sombra: tudo o que o quadro da luz alcança, esteja ou não na vista. O mapa fica guardado entre quadros, então não dá para contar com a câmera de agora.
  projeta(luz, vez) { if (this.luzDe === luz && this.luzVez === vez) return; this.luzDe = luz; this.luzVez = vez; const L = this.luz; L.poe(luz, this.g.parent, 2048); for (const x of this.lotes.values()) { x.cabe(); x.luz.n = 0; } for (const it of this.itens) if (this.aceso(it) && it.tam * L.escala > .6 && L.caixa(it)) for (const p of it.partes) junta(p.l.luz, p); }
  // Outra câmera vai desenhar a cena (mapa de alturas, reflexo): mostra tudo o que está ligado
  tudoLigado() { for (const x of this.lotes.values()) { x.cabe(); x.vista.n = 0; } for (const it of this.itens) if (this.aceso(it)) for (const p of it.partes) junta(p.l.vista, p); for (const x of this.lotes.values()) this.troca(x, x.vista); }

  /* ---------- Para o jogo ---------- */
  // Obstáculos perto de x, y, nas medidas do bairro. Os das áreas comuns de cada torre vêm com o quadro dela.
  *solidos(x, y, raio) {
    const perto = (a, b, f = 0) => Math.abs(a - x) < raio + f && Math.abs(b - y) < raio + f;
    for (const [i, { q }] of this.quadras.entries()) {
      if (longeDe(x, y, q.caixa) > raio + 12) continue; for (const c of q.casas) if (longeDe(x, y, c.caixa) < raio) yield { t: 'forma', p: c.pm }; for (const B of q.torres) if (longeDe(x, y, B.caixa) < raio) yield { t: 'forma', p: B.pm, torre: B.id };
      for (const m of q.muros) if (perto(m[0], m[1], 40)) yield { t: 'barra', d: [m[0], m[1], m[2], m[3], .24], que: 'cerca' }; for (const l of [q.arvores, q.rua]) for (const a of l) if (perto(a[0], a[1])) yield { t: 'circulo', d: [a[0], a[1], .28], que: 'arvore' }; for (const a of q.postes) if (perto(a[0], a[1])) yield { t: 'circulo', d: [a[0], a[1], .2], que: 'poste' };
      for (const [j, [a, b, g]] of q.carros.entries()) if (perto(a, b)) { const s = semSolidos(() => carro(new Peca(), sorteio(`carro${i}/${j}`), a, b, g * RAD)); yield* s; }
      for (const B of q.torres) if (B.am.length && perto(B.mundo.x, B.mundo.y, 50)) { B.solidos ||= semSolidos(() => { const P = new Peca(); for (const [nome, ...c] of B.am) ({ piscina, quadra, parquinho })[nome](P, nome === 'quadra' ? [...c, '#fff', '#fff'] : c); }); for (const s of B.solidos) yield { ...s, B }; }
    }
    for (const [a, b, r] of D.tanques) if (perto(a, b, r)) yield { t: 'circulo', d: [a, b, r + .2] }; for (let i = 0; i < D.base.length; i++) { const a = D.base[i], b = D.base[(i + 1) % D.base.length]; yield { t: 'barra', d: [...a, ...b, .9], que: 'fim' }; }
  }
  // Altura do chão, sem contar o que é do quarteirão
  altura(x, y) { for (const { q } of this.quadras) if (longeDe(x, y, q.caixa) === 0 && naForma(x, y, q.p)) return q.i.some(l => naForma(x, y, l)) ? .21 : .16; return D.fora.some(q => naForma(x, y, q)) ? .16 : .02; }
  // Desenha o mapa visto de cima num canvas: k pontos por metro
  mapa(k, casaDe) {
    const [x0, y0, x1, y1] = this.caixa, c = document.createElement('canvas'); c.width = (x1 - x0) * k; c.height = (y1 - y0) * k; const g = c.getContext('2d'), f = (p, cor) => { g.fillStyle = cor; g.beginPath(); for (const [x, y] of p) g.lineTo((x - x0) * k, (y1 - y) * k); g.fill(); };
    f(D.base, '#6c7377'); for (const q of D.fora) f(q, '#9fb58c'); f(casaDe.guia, '#d9d2c4'); for (const l of casaDe.lotes) f(l, '#d9d2c4'); for (const l of casaDe.gramados) f(l, '#9cbb82'); for (const { q } of this.quadras) { f(q.p, '#d9d2c4'); for (const l of q.gramados) f(l, '#9cbb82'); for (const h of q.casas) f(h.pm, h.c ? '#b98fc0' : '#c98a63'); for (const B of q.torres) f(B.pm, '#3f6b8f'); } for (const l of casaDe.predios) f(l, '#e0a52c'); for (const [x, y, r] of D.tanques) { g.fillStyle = '#b9c5ca'; g.beginPath(); g.arc((x - x0) * k, (y1 - y) * k, r * k, 0, 7); g.fill(); } return c;
  }
}

// Quarteirão: ruas, lotes, torres com fachada e paisagismo. Cada prédio pode ser aberto e percorrido andar por andar.
import * as T from 'three';
import { GLTFExporter } from './vendor/GLTFExporter.js';
import { QUARTEIRAO } from './quarteirao-dados.js';
import { completaIluminacao } from './gerador.js';
import { geraPiso } from './plantas-torre.js';
import { MODULOS, compacta, modoParede, aoMudarParede, menuParedes, fachadaNaFrente } from './modulos.js';
import { MODELOS } from './bairro-modelos.js';

export const ANDAR = 3, TERREO = 3.4, PISO = .15;
// Q é o quarteirão como ele é desenhado. Dentro do bairro, as ruas em volta vêm do mapa do bairro, então ele fica sem as calçadas do outro lado.
let Q = QUARTEIRAO;
const NO_BAIRRO = { ...QUARTEIRAO, base: null, calcadas: [], ruaArvores: QUARTEIRAO.ruaArvores.slice(0, 22), estaciona: QUARTEIRAO.estaciona.filter((_, i) => i !== 2 && i !== 3) };
// Obstáculos da rua, anotados enquanto a cena é desenhada. O modo de jogo usa para o personagem não atravessar nada.
// { t: 'caixa' | 'circulo' | 'barra', d: medidas, que, ... }
let solidos = []; const solido = (t, d, que, mais) => { solidos.push({ t, d, que, ...mais }); };
// Desenha sem anotar obstáculos no quarteirão, e devolve os que seriam anotados
export function semSolidos(f) { const antes = solidos; solidos = []; try { f(); return solidos; } finally { solidos = antes; } }
export function sorteio(txt) {
  let h = 1779033703; for (const c of txt) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), h = h << 13 | h >>> 19;
  const n = () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { n, de: (a, b) => a + n() * (b - a), um: l => l[Math.floor(n() * l.length)], chance: p => n() < p };
}

/* ---------- Montador: junta tudo o que tem a mesma cor em uma malha só ---------- */
const materiais = new Map();
function material(cor) {
  if (!materiais.has(cor)) { const [c, o] = cor.split('/'), m = new T.MeshStandardMaterial({ color: c, roughness: o === 'vidro' ? .15 : .88, metalness: 0, side: o === 'folha' ? T.DoubleSide : T.FrontSide, ...(o === 'vidro' && { transparent: true, opacity: .55 }) }); m.name = cor; materiais.set(cor, m); }
  return materiais.get(cor);
}
export class Peca {
  constructor() { this.v = new Map(); this.m = null; }
  // Enquanto f roda, tudo é desenhado girado e deslocado para x, y
  em(x, y, a, f) { const antes = this.m; this.m = [x, y, Math.cos(a), Math.sin(a)]; try { f(); } finally { this.m = antes; } }
  tri(cor, ...p) { let l = this.v.get(cor); if (!l) this.v.set(cor, l = []); const m = this.m; for (const [x, y, h] of p) m ? l.push(m[0] + x * m[2] - y * m[3], h, -(m[1] + x * m[3] + y * m[2])) : l.push(x, h, -y); }
  quad(cor, a, b, c, d) { this.tri(cor, a, b, c, a, c, d); }
  // prisma com base no contorno p (sentido anti-horário)
  prisma(cor, p, h0, h1, topo = cor, baixo) {
    p.forEach((a, i) => { const b = p[(i + 1) % p.length]; this.quad(cor, [...a, h0], [...b, h0], [...b, h1], [...a, h1]); });
    const vs = p.map(([x, y]) => new T.Vector2(x, y)); for (const f of T.ShapeUtils.triangulateShape(vs, [])) { if (topo) this.tri(topo, ...f.map(i => [...p[i], h1])); if (baixo) this.tri(cor, ...f.slice().reverse().map(i => [...p[i], h0])); }
  }
  caixa(cor, x0, y0, x1, y1, h0, h1, topo) { this.prisma(cor, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], h0, h1, topo, h0 > .3); }
  // caixa ao longo do segmento a-b, com espessura e
  barra(cor, a, b, e, h0, h1, topo) { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = dy / l * e / 2, ny = -dx / l * e / 2; this.prisma(cor, [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], h0, h1, topo, h0 > .3); }
  cilindro(cor, x, y, r0, r1, h0, h1, n = 8) { const c = (r, i) => [x + Math.cos(i / n * Math.PI * 2) * r, y + Math.sin(i / n * Math.PI * 2) * r]; for (let i = 0; i < n; i++) { this.quad(cor, [...c(r0, i), h0], [...c(r0, i + 1), h0], [...c(r1, i + 1), h1], [...c(r1, i), h1]); this.tri(cor, [x, y, h1], [...c(r1, i), h1], [...c(r1, i + 1), h1]); } }
  // linha fina entre dois pontos no ar
  fio(cor, a, b, e = .05) { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = dy / l * e / 2, ny = -dx / l * e / 2, P = (p, s, h) => [p[0] + nx * s, p[1] + ny * s, p[2] + h]; this.quad(cor, P(a, 1, 0), P(b, 1, 0), P(b, 1, e), P(a, 1, e)); this.quad(cor, P(b, -1, 0), P(a, -1, 0), P(a, -1, e), P(b, -1, e)); this.quad(cor, P(a, 1, e), P(b, 1, e), P(b, -1, e), P(a, -1, e)); }
  grupo(nome) {
    const g = new T.Group(); g.name = nome;
    for (const [cor, l] of this.v) { const b = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(l, 3)); b.computeVertexNormals(); const m = new T.Mesh(b, material(cor)); m.name = nome + '_' + cor.replace(/\W/g, ''); m.castShadow = !/vidro/.test(cor); m.receiveShadow = true; g.add(m); }
    return g;
  }
}

/* ---------- Fachadas ---------- */
export const VIDROS = ['#5f7785', '#6d8794', '#54697a', '#7c95a0', '#4b5f6e'], ESQUADRIA = '#f4f4f1', PERSIANA = '#d6d5ce';
const RECUO = .2;
// Uma parede reta, de p a q (interior à esquerda), com janelas de verdade: vão, recuo, vidro, caixilho e persiana.
export function parede(P, R, p, q, h0, andares, cor, vaos, { borda = 0, corBorda, alto = ANDAR } = {}) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]), t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L], n = [t[1], -t[0]], H1 = h0 + andares * alto;
  const pt = (u, h, d = 0) => [p[0] + t[0] * u - n[0] * d, p[1] + t[1] * u - n[1] * d, h];
  const face = (c, a, b, h, k, d = 0) => { if (b - a > .001 && k - h > .001) P.quad(c, pt(a, h, d), pt(b, h, d), pt(b, k, d), pt(a, k, d)); };
  const pilar = (a, b) => { if (!borda) return face(cor, a, b, h0, H1); const c = [a, Math.min(b, Math.max(a, borda)), Math.max(a, Math.min(b, L - borda)), b]; face(corBorda, c[0], c[1], h0, H1); face(cor, c[1], c[2], h0, H1); face(corBorda, c[2], c[3], h0, H1); };
  let u = 0;
  for (const v of vaos) {
    const a = v.u - v.w / 2, b = v.u + v.w / 2; pilar(u, a); u = b; let base = h0;
    for (let f = 0; f < andares; f++) {
      const z = h0 + f * alto, s = z + v.peitoril, k = s + v.h; face(v.cor || cor, a, b, base, s); base = k;
      P.quad(cor, pt(a, s, RECUO), pt(a, k, RECUO), pt(a, k), pt(a, s)); P.quad(cor, pt(b, s), pt(b, k), pt(b, k, RECUO), pt(b, s, RECUO)); P.quad(cor, pt(a, k, RECUO), pt(b, k, RECUO), pt(b, k), pt(a, k)); P.quad('#d9d7d0', pt(a, s), pt(b, s), pt(b, s, RECUO), pt(a, s, RECUO));
      face(R.um(VIDROS), a, b, s, k, RECUO); const e = .07, D = RECUO - .03; if (v.w < 1) { face(ESQUADRIA, a, b, s, s + e, D); face(ESQUADRIA, a, b, k - e, k, D); continue; }
      face(ESQUADRIA, a, b, s, s + e, D); face(ESQUADRIA, a, b, k - e, k, D); face(ESQUADRIA, a, a + e, s, k, D); face(ESQUADRIA, b - e, b, s, k, D); const m = (a + b) / 2; face(ESQUADRIA, m - e / 2, m + e / 2, s, k, D);
      const r = R.n(); if (v.persiana !== false && r < .62) { const c = R.chance(.5), fim = r < .2 ? [a + e, b - e] : c ? [a + e, m] : [m, b - e]; for (let i = 0; i < 4; i++) { const y0 = s + e + (v.h - 2 * e) * i / 4, y1 = s + e + (v.h - 2 * e) * (i + 1) / 4 - .05; face(PERSIANA, ...fim, y0, y1, D - .02); face('#b7b6ae', ...fim, y1, y1 + .05, D - .02); } }
    }
    face(v.cor || cor, a, b, base, H1);
  }
  pilar(u, L);
}
export const janela = (u, w = 1.5, h = 1.25, peitoril = 1) => ({ u, w, h, peitoril });
export function vaosPara(L, recuada) {
  if (L < 2.2) return []; if (recuada) { const w = Math.min(2.1, L / 2 - .75); if (L > 5) return [janela(L * .27, w, 1.45, .85), janela(L * .73, w, 1.45, .85)]; } if (recuada) return [janela(L / 2, Math.min(2, L - .9), 1.4, .9)];
  if (L < 4) return [janela(L / 2, Math.min(1.5, L - 1))]; if (L < 7.9) return [janela(L * .27, 1.35), janela(L * .73, 1.35)];
  const n = Math.max(3, Math.round(L / 3.3)), r = []; for (let i = 0; i < n; i++) r.push(i % 5 === 2 ? janela(L * (i + .5) / n, .7, .7, 1.5) : janela(L * (i + .5) / n)); return r;
}
const TELHA = '#c0663f', CUMEEIRA = '#a65332';
export function telhado(P, tipo, x0, y0, x1, y1, h, cor = TELHA, simples) {
  const b = .55; x0 -= b; y0 -= b; x1 += b; y1 += b; const w = x1 - x0, d = y1 - y0, a = [x0, y0, h], c = [x1, y0, h], e = [x1, y1, h], f = [x0, y1, h]; P.quad('#e9e4d8', f, e, c, a); let l;
  if (tipo === 'quatro') { const m = Math.min(w, d) / 2, k = h + m * .42; l = w > d ? [[x0 + m, (y0 + y1) / 2, k], [x1 - m, (y0 + y1) / 2, k]] : [[(x0 + x1) / 2, y0 + m, k], [(x0 + x1) / 2, y1 - m, k]]; if (w > d) { P.quad(cor, a, c, l[1], l[0]); P.quad(cor, e, f, l[0], l[1]); P.tri(cor, c, e, l[1]); P.tri(cor, f, a, l[0]); } else { P.quad(cor, c, e, l[1], l[0]); P.quad(cor, f, a, l[0], l[1]); P.tri(cor, a, c, l[0]); P.tri(cor, e, f, l[1]); } if (!simples) for (const [q, r] of [[a, l[0]], [f, w > d ? l[0] : l[1]], [c, w > d ? l[1] : l[0]], [e, l[1]], [l[0], l[1]]]) P.fio(CUMEEIRA, [q[0], q[1], q[2] - .02], [r[0], r[1], r[2] - .02], .2); }
  else { const x = tipo === 'duasX', m = (x ? d : w) / 2, k = h + m * .4; l = x ? [[x0, y0 + m, k], [x1, y0 + m, k]] : [[x0 + m, y0, k], [x0 + m, y1, k]]; if (x) { P.quad(cor, a, c, l[1], l[0]); P.quad(cor, e, f, l[0], l[1]); P.tri('#e2d8c4', c, e, l[1]); P.tri('#e2d8c4', f, a, l[0]); } else { P.quad(cor, c, e, l[1], l[0]); P.quad(cor, f, a, l[0], l[1]); P.tri('#e2d8c4', a, c, l[0]); P.tri('#e2d8c4', e, f, l[1]); } if (simples) return; P.fio(CUMEEIRA, l[0], l[1], .24);
    const N = Math.round((x ? w : d) / 1.1); for (let i = 1; i < N; i++) { const s = i / N; for (const v of x ? [[x0 + w * s, y0, y0 + m], [x0 + w * s, y1, y0 + m]] : [[y0 + d * s, x0, x0 + m], [y0 + d * s, x1, x0 + m]]) x ? P.fio(CUMEEIRA, [v[0], v[1], h - .03], [v[0], v[2], k - .03], .07) : P.fio(CUMEEIRA, [v[1], v[0], h - .03], [v[2], v[0], k - .03], .07); } }
}
export const recorta = (p, k) => { const c = p.reduce((a, b) => [a[0] + b[0] / p.length, a[1] + b[1] / p.length], [0, 0]); return p.map(q => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]); };
// Desloca o contorno d metros para fora (d negativo: para dentro)
export function desloca(p, d) { return p.map((b, i) => { const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], N = (s, e) => { const l = Math.hypot(e[0] - s[0], e[1] - s[1]); return [(e[1] - s[1]) / l, -(e[0] - s[0]) / l]; }, n = N(a, b), m = N(b, c), k = d / (1 + n[0] * m[0] + n[1] * m[1]); return [b[0] + (n[0] + m[0]) * k, b[1] + (n[1] + m[1]) * k]; }); }
function arcoVaranda(a, b, centro, larg, prof, k = 1, N = 10) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [t[1], -t[0]]; return Array.from({ length: N + 1 }, (_, i) => { const g = Math.PI * i / N, u = L * centro - Math.cos(g) * larg / 2 * k, d = Math.sin(g) ** .7 * prof * k; return [a[0] + t[0] * u + n[0] * d, a[1] + t[1] * u + n[1] * d]; }); }
function varandaCurva(P, a, b, centro, larg, prof, h0, andares, cor) {
  const N = 10, arco = k => arcoVaranda(a, b, centro, larg, prof, k);
  const fora = arco(), dentro = arco(.94);
  for (let f = 0; f < andares; f++) {
    const z = h0 + f * ANDAR; P.prisma('#e9e6dd', fora, z - .16, z + .02, '#d9d3c6', true);
    for (let i = 0; i < N; i++) { P.quad(cor, [...fora[i], z], [...fora[i + 1], z], [...fora[i + 1], z + .62], [...fora[i], z + .62]); P.quad('#e9e6dd', [...dentro[i + 1], z], [...dentro[i], z], [...dentro[i], z + .62], [...dentro[i + 1], z + .62]); P.quad(cor, [...fora[i], z + .62], [...fora[i + 1], z + .62], [...dentro[i + 1], z + .62], [...dentro[i], z + .62]); P.fio('#e8ecef', [...fora[i], z + .82], [...fora[i + 1], z + .82], .05); P.fio('#e8ecef', [...fora[i], z + 1.02], [...fora[i + 1], z + 1.02], .06); }
  }
}
export const ehRecuada = (p, i) => { const n = p.length, [z, a, b, c] = [-1, 0, 1, 2].map(k => p[(i + k + n) % n]), giro = (s, q, e) => (q[0] - s[0]) * (e[1] - q[1]) - (q[1] - s[1]) * (e[0] - q[0]); return giro(z, a, b) < 0 && giro(a, b, c) < 0; };
// Janelas do lado i do contorno. Servem para a fachada e para a planta de dentro.
export function vaosDoLado(B, i) {
  const a = B.p[i], b = B.p[(i + 1) % B.p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), vs = B.varandas?.filter(x => x[0] === i) || [];
  if (B.semJanela?.includes(i)) return []; if (B.cegas?.includes(i)) return L > 4 ? [janela(L / 2, 1.3)] : []; if (B.pilares) { const k = Math.round(L / 3.7); return Array.from({ length: k }, (_, j) => janela(L * (j + .5) / k, L / k - .9, 1.35, 1.05)); }
  return vs.length ? vs.map(v => ({ u: L * v[1], w: Math.min(L - 1, v[2] - 1.8), h: 2.2, peitoril: .1, persiana: false })) : vaosPara(L, ehRecuada(B.p, i));
}
// As mesmas janelas em cm, no sistema da planta: só as dos lados retos
function vaosDaPlanta(B) {
  const x0 = Math.min(...B.p.map(q => q[0])), y1 = Math.max(...B.p.map(q => q[1])); return B.p.flatMap((a, i) => {
    const b = B.p[(i + 1) % B.p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], lado = t[0] > .98 ? 's' : t[0] < -.98 ? 'n' : t[1] > .98 ? 'l' : t[1] < -.98 ? 'o' : null; if (!lado) return [];
    return vaosDoLado(B, i).map(v => { const x = (a[0] + t[0] * v.u - x0) * 100, y = (y1 - a[1] - t[1] * v.u) * 100, h = lado === 'n' || lado === 's'; return { lado, linha: h ? y : x, pos: h ? x : y, w: v.w * 100, h: v.h * 100 }; });
  });
}
export const planta = (id, k, codigo) => geraPiso(achaB(id), vaosDaPlanta(achaB(id)), k, codigo);
export function torre(B, codigo, andares = B.andares, cores = B.cores) {
  const P = new Peca(), R = sorteio(codigo + B.id), p = B.p, n = andares - (B.baixo ? 0 : 1), h0 = B.baixo ? PISO : PISO + TERREO, topo = h0 + n * ANDAR, comp = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], L = comp(a, b), recuada = ehRecuada(p, i);
    const vaos = vaosDoLado(B, i), cor = recuada ? cores.fundo : cores.parede;
    const op = B.bordas && !recuada && L > 3 ? { borda: .75, corBorda: cores.fundo } : {};
    if (B.faixas && !recuada && L > 6) for (const w of vaos) if (w.w > 1) w.cor = cores.fundo;
    if (n > 0) parede(P, R, a, b, h0, n, cor, vaos, op);
    if (n > 0) for (const v of B.varandas || []) if (v[0] === i) varandaCurva(P, a, b, v[1], v[2], v[3], h0, n, cores.detalhe);
    if (B.pilares) { const k = Math.round(L / 3.7), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; for (let j = 0; j <= k; j++) { const u = L * j / k; P.barra(cores.detalhe, [a[0] + t[0] * (u - .22), a[1] + t[1] * (u - .22)], [a[0] + t[0] * (u + .22), a[1] + t[1] * (u + .22)], .5, PISO, topo + .1); } }
  });
  if (!B.baixo) {          // térreo em pilotis, com o hall recuado
    P.prisma(cores.parede, p, h0 - .45, h0, null, true); const nucleo = recorta(p, .74), V = cores.detalhe;
    nucleo.forEach((a, i) => { const b = nucleo[(i + 1) % nucleo.length], L = comp(a, b); parede(P, R, a, b, PISO, 1, '#e5dfd2', L > 3 ? [{ u: L / 2, w: L * .62, h: 2.3, peitoril: .1, persiana: false }] : [], { alto: TERREO - .4 }); });
    const col = desloca(p, -.45); col.forEach((a, i) => { const b = col[(i + 1) % col.length], L = comp(a, b), k = Math.max(1, Math.round(L / 6)); for (let j = 0; j < k; j++) { const x = a[0] + (b[0] - a[0]) * j / k, y = a[1] + (b[1] - a[1]) * j / k; P.caixa(cores.parede, x - .28, y - .28, x + .28, y + .28, PISO, h0 - .4); } });
    const [ex, ey, w, d, g] = B.entrada, W = g % 180 ? d : w, D = g % 180 ? w : d, sx = g === 270 ? -1 : g === 90 ? 1 : 0, sy = g === 0 ? -1 : g === 180 ? 1 : 0, x0 = sx < 0 ? ex - W : sx > 0 ? ex : ex - W / 2, y0 = sy < 0 ? ey - D : sy > 0 ? ey : ey - D / 2;
    P.caixa(V, x0, y0, x0 + W, y0 + D, PISO + 2.75, PISO + 3.3, '#cfcabf'); for (const [x, y] of [[x0 + .35, y0 + .35], [x0 + W - .35, y0 + .35], [x0 + .35, y0 + D - .35], [x0 + W - .35, y0 + D - .35]]) P.caixa('#f1eee6', x - .16, y - .16, x + .16, y + .16, PISO, PISO + 2.75); P.caixa('#c9bfae', x0, y0, x0 + W, y0 + D, PISO, PISO + .12);
  }
  // cobertura
  const cx = p.map(q => q[0]), cy = p.map(q => q[1]), X = (Math.min(...cx) + Math.max(...cx)) / 2, Y = (Math.min(...cy) + Math.max(...cy)) / 2;
  if (B.telhado) telhado(P, B.telhado, Math.min(...cx), Math.min(...cy), Math.max(...cx), Math.max(...cy), topo + .1);
  else {
    const dentro = desloca(p, -.22), k = topo + 1.05; P.prisma('#b4b1a9', p, topo - .02, topo + .02); p.forEach((a, i) => { const j = (i + 1) % p.length; P.quad(cores.parede, [...a, topo], [...p[j], topo], [...p[j], k], [...a, k]); P.quad('#d9d6cd', [...dentro[j], topo], [...dentro[i], topo], [...dentro[i], k], [...dentro[j], k]); P.quad(cores.detalhe, [...a, k], [...p[j], k], [...dentro[j], k], [...dentro[i], k]); });
    const ax = B.arco ? [-.6, -22.5, 6.2, -14] : [X - 4.2, Y - 3.6, X + 4.2, Y + 3.6]; P.caixa(cores.parede, ...ax, topo, topo + 3.1, '#c6c3ba'); P.caixa(cores.fundo, ax[0] + 1.6, ax[1] + 1.4, ax[2] - 1.6, ax[3] - 1.4, topo + 3.1, topo + 5.4, '#c6c3ba'); P.caixa(cores.detalhe, ax[0] - .1, ax[1] - .1, ax[2] + .1, ax[3] + .1, topo + 2.8, topo + 3.05, '#c6c3ba');
    P.caixa('#6f7a80', ax[0] + .8, ax[1] - .03, ax[0] + 1.8, ax[1] + .02, topo, topo + 2.1); P.cilindro('#8c9195', ax[2] - 2.2, ax[3] - 2, .05, .03, topo + 5.4, topo + 9, 5); P.fio('#8c9195', [ax[2] - 2.8, ax[3] - 2, topo + 8], [ax[2] - 1.6, ax[3] - 2, topo + 8]); P.fio('#8c9195', [ax[2] - 2.6, ax[3] - 2, topo + 8.5], [ax[2] - 1.8, ax[3] - 2, topo + 8.5]);
    for (let i = 0; i < 3; i++) { const x = ax[0] - 2.4, y = ax[1] + 1 + i * 2.4; if (!B.arco) { P.caixa('#dfe1df', x - .5, y - .5, x + .5, y + .5, topo + .1, topo + .9); P.caixa('#dfe1df', ax[2] + 1.6, y - .4, ax[2] + 2.5, y + .4, topo + .1, topo + .8); } }
    if (B.arco) {          // arco azul da cobertura e as faixas da fachada da frente
      const N = 14, r = 5.6, yc = -20.6, xs = [-.95, 7.2]; for (const x of xs) for (let i = 0; i < N; i++) { const g = j => Math.PI * j / N, A = (j, q) => [x, yc - Math.cos(g(j)) * (r + q) * 1.5, topo + 1 + Math.sin(g(j)) * (r + q) * .62], o = .28, s = (a, dx) => [a[0] + dx, a[1], a[2]]; for (const [q, l] of [[.35, 1], [-.35, -1]]) { const a = A(i, q), b = A(i + 1, q); l > 0 ? P.quad(cores.detalhe, s(a, -o), s(a, o), s(b, o), s(b, -o)) : P.quad(cores.detalhe, s(a, o), s(a, -o), s(b, -o), s(b, o)); } P.quad(cores.detalhe, s(A(i, -.35), o), s(A(i + 1, -.35), o), s(A(i + 1, .35), o), s(A(i, .35), o)); P.quad(cores.detalhe, s(A(i, .35), -o), s(A(i + 1, .35), -o), s(A(i + 1, -.35), -o), s(A(i, -.35), -o)); }
      for (const [a, b] of [[[-1.04, -36.6], [-1.04, -35.4]], [[-1.04, -28.6], [-1.04, -27.4]]]) P.barra(cores.detalhe, a, b, .12, h0, topo + 1.1); for (const [a, b] of [[[1.4, -5.76], [2.6, -5.76]]]) P.barra(cores.detalhe, a, b, .12, h0, topo + 1.1);
    }
  }
  const g = P.grupo('predio_' + B.id); g.userData = { id: B.id, topo: topo + (B.telhado ? 4 : 6), centro: [X, Y], andares }; return g;
}
function baixo(C, codigo, i) {
  const P = new Peca(), R = sorteio(codigo + 'b' + i), [x0, y0, x1, y1] = C.c, p = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], n = Math.max(1, Math.round(C.h / 3)), alto = C.h / n;
  p.forEach((a, k) => { const b = p[(k + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), q = Math.max(1, Math.floor(L / 3.6)), v = Array.from({ length: q }, (_, j) => janela(L * (j + .5) / q, 1.5, 1.1, 1.05));
    if (C.vitrine && k === 0) { parede(P, R, a, b, PISO, 1, '#eceae4', [{ u: 3.4, w: 4.4, h: 2.2, peitoril: .25, persiana: false }, { u: 8.4, w: 3.6, h: 2.2, peitoril: .25, persiana: false }, { u: 12.6, w: 1.8, h: 2.3, peitoril: .05, persiana: false }], { alto }); parede(P, R, a, b, PISO + alto, 1, C.parede, [janela(3, 1.8), janela(7.7, 1.8), janela(12.4, 1.8)], { alto }); P.caixa('#f0eee8', x0, y0 - 1, x1, y0, PISO + alto - .35, PISO + alto - .1); P.caixa('#5560a0', x0 + 1, y0 - 1.05, x1 - 1, y0 - .95, PISO + alto - .75, PISO + alto + .25); }
    else parede(P, R, a, b, PISO, n, C.parede, v, { alto }); });
  if (C.telhado === 'reto') { const k = PISO + C.h; P.prisma(C.parede, p, k, k + .02, C.laje); const d = desloca(p, -.2); p.forEach((a, j) => { const m = (j + 1) % 4; P.quad(C.parede, [...a, k], [...p[m], k], [...p[m], k + .6], [...a, k + .6]); P.quad(C.parede, [...d[m], k], [...d[j], k], [...d[j], k + .6], [...d[m], k + .6]); P.quad('#f0ede5', [...a, k + .6], [...p[m], k + .6], [...d[m], k + .6], [...d[j], k + .6]); }); P.cilindro('#4f7fb0', x0 + 2, y1 - 2, .9, .8, k, k + 1.4, 12); for (let j = 0; j < 2; j++) P.caixa('#e4e6e4', x1 - 2.6, y0 + 1.4 + j * 2, x1 - 1.4, y0 + 2.2 + j * 2, k, k + .8); }
  else telhado(P, C.telhado, x0, y0, x1, y1, PISO + C.h);
  const g = P.grupo('predio_' + (C.id || 'anexo' + i)); g.userData = { id: C.id, topo: C.h + 4, centro: [(x0 + x1) / 2, (y0 + y1) / 2] }; return g;
}

/* ---------- Plantas, carros e rua ---------- */
export const VERDES = [['#4f7f45', '#5f9150', '#40703c'], ['#5a8a4a', '#6d9c55', '#497a42'], ['#47764a', '#568758', '#3a6640']];
const ico = new T.IcosahedronGeometry(1, 1).toNonIndexed().attributes.position;
// Cada canto do icosaedro aparece em várias faces e tem um sorteio só: ICO diz qual é o canto de cada vértice
const ICO = (() => { const ids = new Map(); return Array.from({ length: ico.count }, (_, i) => { const k = [ico.getX(i), ico.getY(i), ico.getZ(i)].map(a => a.toFixed(2)).join(); if (!ids.has(k)) ids.set(k, ids.size); return { k: ids.get(k), x: ico.getX(i), y: ico.getY(i), z: ico.getZ(i) }; }); })();
export function copa(P, R, cor, x, y, h, r, achata = .8) { const s = [], q = i => { const v = ICO[i], e = r * (s[v.k] ??= R.de(.84, 1.12)); return [x + v.x * e, y - v.z * e, h + v.y * e * achata]; }; for (let i = 0; i < ico.count; i += 3) P.tri(cor, q(i), q(i + 1), q(i + 2)); }
export function arvore(P, R, x, y, t) {
  solido('circulo', [x, y, .28], 'arvore'); t *= R.de(.88, 1.12); const c = R.um(VERDES), tr = t * .42, r = t * .27; P.cilindro('#7a614c', x, y, t * .035 + .05, t * .02 + .03, PISO, tr + r * .6, 6); copa(P, R, c[0], x, y, tr + r * .9, r * 1.1);
  const n = 3 + Math.floor(R.n() * 2), g0 = R.n() * 6.3; for (let i = 0; i < n; i++) { const g = g0 + i / n * 6.28; copa(P, R, c[1 + i % 2], x + Math.cos(g) * r * .8, y + Math.sin(g) * r * .8, tr + r * R.de(.5, 1.1), r * R.de(.6, .82)); } copa(P, R, c[1], x + R.de(-.2, .2) * r, y, tr + r * 1.65, r * .72);
}
export function palmeira(P, R, x, y, t) {
  solido('circulo', [x, y, .24], 'arvore');
  t *= R.de(.9, 1.1); P.cilindro('#93806a', x, y, .2, .13, PISO, t, 7); const n = 11; for (let i = 0; i < n; i++) { const g = i / n * 6.28 + R.de(-.2, .2), L = t * .3 + 1, c = Math.cos(g), s = Math.sin(g), sobe = R.de(.3, .7), pt = (u, l) => { const d = L * u; return [x + c * d - s * l, y + s * d + c * l, t + sobe * Math.sin(u * 2.2) * 1.1 - u * u * L * .62 - Math.abs(l) * .35]; }; for (let j = 0; j < 4; j++) { const a = j / 4, b = (j + 1) / 4, w = u => .42 * Math.sin(Math.min(1, u + .12) * 2.9) + .03; for (const l of [1, -1]) P.quad((i % 2 ? '#5c9150' : '#4c8047') + '/folha', pt(a, 0), pt(b, 0), pt(b, w(b) * l), pt(a, w(a) * l)); } }
}
const TINTAS = ['#e9e9e6', '#e9e9e6', '#c4c8cb', '#c4c8cb', '#9aa0a5', '#3a3e43', '#24272b', '#24272b', '#b23a35', '#34537e', '#d8d3c4'];
export function carro(P, R, x, y, ang, h = 0) {
  const cor = R.um(TINTAS), c = Math.cos(ang), s = Math.sin(ang), suv = R.chance(.3), A = suv ? 1.68 : 1.46, L = R.de(1.95, 2.2), W = .86; solido('barra', [x - c * L, y - s * L, x + c * L, y + s * L, W * 2], 'carro', { x, y, ang, L, W, A, h }); const V = '#2c363e', pt = (u, w, z) => [x + c * u - s * w, y + s * u + c * w, h + z];
  const ext = (cor, pf, w, topo) => { pf.forEach((a, i) => { const b = pf[(i + 1) % pf.length]; P.quad(topo?.[i] || cor, pt(a[0], w, a[1]), pt(b[0], w, b[1]), pt(b[0], -w, b[1]), pt(a[0], -w, a[1])); }); for (const f of T.ShapeUtils.triangulateShape(pf.map(a => new T.Vector2(...a)), [])) { P.tri(cor, ...f.map(i => pt(pf[i][0], -w, pf[i][1]))); P.tri(cor, ...f.slice().reverse().map(i => pt(pf[i][0], w, pf[i][1]))); } };
  ext(cor, [[-L, .28], [L, .28], [L + .05, .62], [L - .12, .82], [L * .45, .95], [-L + .1, .98], [-L, .7]], W); ext(V, [[-L + .12, .95], [L * .48, .93], [L * .1, A], [suv ? -L + .35 : -L * .55, A]], W - .1, { 2: cor });
  for (const u of [-L * .62, L * .62]) for (const w of [-1, 1]) for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, k = w * (W + .02), q = [pt(u, k, .32), pt(u + Math.cos(a) * .32, k, .32 + Math.sin(a) * .32), pt(u + Math.cos(b) * .32, k, .32 + Math.sin(b) * .32)]; P.tri('#1d1f21', ...(w > 0 ? [q[0], q[2], q[1]] : q)); const m = q.map((_, j) => j ? pt(u + Math.cos(j > 1 ? b : a) * .17, w * (W + .03), .32 + Math.sin(j > 1 ? b : a) * .17) : pt(u, w * (W + .03), .32)); P.tri('#b9bdc0', ...(w > 0 ? [m[0], m[2], m[1]] : m)); }
  for (const w of [-.6, .6]) { P.quad('#f3efdc', pt(L + .05, w - .18, .6), pt(L + .05, w + .18, .6), pt(L + .02, w + .18, .72), pt(L + .02, w - .18, .72)); P.quad('#a32b28', pt(-L - .01, w + .15, .62), pt(-L - .01, w - .15, .62), pt(-L + .01, w - .15, .76), pt(-L + .01, w + .15, .76)); }
}
function arredonda(p, r) { const s = []; p.forEach((b, i) => { const a = p[(i + p.length - 1) % p.length], c = p[(i + 1) % p.length], u = (q, k) => { const l = Math.hypot(q[0] - b[0], q[1] - b[1]); return [b[0] + (q[0] - b[0]) / l * k, b[1] + (q[1] - b[1]) / l * k]; }, d0 = Math.atan2(b[1] - a[1], b[0] - a[0]), d1 = Math.atan2(c[1] - b[1], c[0] - b[0]), g = Math.abs(Math.atan2(Math.sin(d1 - d0), Math.cos(d1 - d0))); if (g < .5) { s.push(b); return; } const A = u(a, r), C = u(c, r); for (let k = 0; k <= 6; k++) { const t = k / 6; s.push([(1 - t) ** 2 * A[0] + 2 * t * (1 - t) * b[0] + t * t * C[0], (1 - t) ** 2 * A[1] + 2 * t * (1 - t) * b[1] + t * t * C[1]]); } }); return s; }
export function quadra(P, [a, b, c, d, cor, borda]) {
    P.caixa(borda, a, b, c, d, PISO, PISO + .08); P.caixa(cor, a + 1, b + 1, c - 1, d - 1, PISO, PISO + .1); const h = PISO + .1, L = '#f2efe8', e = .1, q = [a + 1.4, b + 1.4, c - 1.4, d - 1.4]; for (const [s, t] of [[[q[0], q[1]], [q[2], q[1]]], [[q[2], q[1]], [q[2], q[3]]], [[q[2], q[3]], [q[0], q[3]]], [[q[0], q[3]], [q[0], q[1]]]]) P.barra(L, s, t, e, h, h + .012); const v = d - b > c - a, mx = (a + c) / 2, my = (b + d) / 2; P.barra(L, v ? [q[0], my] : [mx, q[1]], v ? [q[2], my] : [mx, q[3]], e, h, h + .012);
    for (let i = 0; i < 20; i++) { const t = i / 20 * 6.283, s = (i + 1) / 20 * 6.283; P.barra(L, [mx + Math.cos(t) * 1.6, my + Math.sin(t) * 1.6], [mx + Math.cos(s) * 1.6, my + Math.sin(s) * 1.6], e, h, h + .012); }
    for (const s of [0, 1]) { const X = v ? mx : s ? q[2] : q[0], Y = v ? s ? q[3] : q[1] : my, dx = v ? 1.4 : 0, dy = v ? 0 : 1.4; solido('barra', [X - dx, Y - dy, X - dx + .01, Y - dy, .14], 'trave'); solido('barra', [X + dx, Y + dy, X + dx + .01, Y + dy, .14], 'trave'); for (const k of [-1, 1]) P.caixa('#f4f2ec', X + dx * k - .06, Y + dy * k - .06, X + dx * k + .06, Y + dy * k + .06, h, h + 2); P.barra('#f4f2ec', [X - dx, Y - dy], [X + dx, Y + dy], .12, h + 1.95, h + 2.07); }
    for (const [s, t] of [[[a, b], [c, b]], [[c, b], [c, d]], [[c, d], [a, d]], [[a, d], [a, b]]]) { const l = Math.hypot(t[0] - s[0], t[1] - s[1]), n = Math.round(l / 3), em = u => [s[0] + (t[0] - s[0]) * u / l, s[1] + (t[1] - s[1]) * u / l], q0 = l / 2 - .9, q1 = l / 2 + .9; for (let i = 0; i < n; i++) if (Math.abs(l * i / n - l / 2) > .95) P.cilindro('#5d6b62', ...em(l * i / n), .05, .05, PISO, 3.4, 5); for (const u of [q0, q1]) P.cilindro('#5d6b62', ...em(u), .06, .06, PISO, 3.4, 5); P.fio('#5d6b62', [...s, 3.35], [...t, 3.35], .05); P.quad('#9db3a5/vidro', [...em(q0), 2.3], [...em(q1), 2.3], [...em(q1), 3.35], [...em(q0), 3.35]);      // entrada no meio de cada lado
      for (const [a, b] of [[em(0), em(q0)], [em(q1), em(l)]]) { for (const z of [1.2, 2.3]) P.fio('#5d6b62', [...a, z], [...b, z], .05); P.quad('#9db3a5/vidro', [...a, .3], [...b, .3], [...b, 3.35], [...a, 3.35]); solido('barra', [...a, ...b, .1], 'alambrado'); } }
}
export function piscina(P, esta) { const [a, b, c, d] = esta, outra = (X, Y) => Q.piscinas.includes(esta) && Q.piscinas.some(o => o !== esta && X > o[0] - .7 && X < o[2] + .7 && Y > o[1] - .7 && Y < o[3] + .3); P.caixa('#e9e2d3', a - 1.3, b - 1.3, c + 1.3, d + 1.3, PISO, PISO + .12); P.caixa('#f3f1ea', a - .3, b - .3, c + .3, d + .3, PISO, PISO + .16); P.caixa('#4db4cf', a, b, c, d, PISO, PISO + .17); P.caixa('#66c6dc', a + .5, b + .5, c - .5, d - .5, PISO, PISO + .175); const v = d - b > c - a; for (let i = 0; i < 3; i++) { const X = v ? c + .55 : a + 1 + i * 2, Y = v ? b + 1 + i * 2 : d + .55; if (c - a > 4 && d - b > 4 && !outra(X, Y)) { solido('caixa', [X - .25, Y - .25, X + (v ? .7 : .45), Y + (v ? .45 : .7)], 'espreguicadeira', { v }); P.caixa('#fbfaf6', X - .25, Y - .25, X + (v ? .7 : .45), Y + (v ? .45 : .7), PISO + .2, PISO + .42); } }
}
export function parquinho(P, [a, b, c, d]) { P.caixa('#dbb98a', a, b, c, d, PISO, PISO + .1); const x = a + 1.4, y = b + 1.4; for (const [i, j] of [[0, 0], [1.4, 0], [0, 1.4], [1.4, 1.4]]) P.caixa('#d5574b', x + i - .07, y + j - .07, x + i + .07, y + j + .07, PISO, 2.6); solido('caixa', [x - .1, y - .1, x + 1.5, y + 1.5], 'escorregador', { x, y }); solido('caixa', [x + 1.5, y + .3, x + 3.6, y + 1.1], 'escorregador', { x, y }); P.caixa('#e9b441', x - .1, y - .1, x + 1.5, y + 1.5, 1.2, 1.32); telhado(P, 'quatro', x + .3, y + .3, x + 1.1, y + 1.1, 2.55, '#3f7fb3'); P.quad('#4aa3c4/folha', [x + 1.5, y + .3, 1.3], [x + 1.5, y + 1.1, 1.3], [x + 3.6, y + 1.1, .3], [x + 3.6, y + .3, .3]); const s = d - 1.6; P.fio('#6b7b85', [a + 1, s, 2.2], [c - 1, s, 2.2], .1); for (const X of [a + 1, c - 1]) for (const k of [-.7, .7]) P.fio('#6b7b85', [X, s + k, PISO], [X + .01, s, 2.2], .09); for (const X of [a + 2, a + 3.4]) { solido('caixa', [X - .3, s - .15, X + .3, s + .15], 'balanco', { x: X, y: s }); P.caixa('#d5574b', X - .3, s - .15, X + .3, s + .15, .6, .66); }
}
function chao(codigo) {
  const P = new Peca(), ASF = '#55595d', CAL = '#c6c1b5', GUIA = '#dedad0'; if (Q.base) { const [x0, y0, x1, y1] = Q.base; P.caixa('#6f6357', x0, y0, x1, y1, -2.2, -.25); P.caixa(ASF, x0, y0, x1, y1, -.25, 0); }
  const g = arredonda(Q.guia, 5); P.prisma(GUIA, g, 0, PISO); P.prisma(CAL, desloca(g, -.3), PISO, PISO + .01);
  for (const [a, b, c, d] of Q.calcadas) { P.caixa(GUIA, a, b, c, d, 0, PISO); P.caixa(CAL, a + .3, b + .3, c - .3, d - .3, PISO, PISO + .01); const o = Math.min(c - a, d - b) > 6; if (c - a > d - b) P.caixa('#88a36d', a + 1, d > 0 ? b + 2.6 : b + .6, c - 1, d > 0 ? d - .5 : d - 2.8, PISO, PISO + .04); else P.caixa('#88a36d', a + (a < 0 ? .6 : 2.4), b + 1, c - (a < 0 ? 2.8 : .4), d - 1, PISO, PISO + .04); }
  Q.lotes.forEach((l, i) => { const ccw = T.ShapeUtils.area(l.p.map(a => new T.Vector2(...a))) > 0 ? l.p : l.p.slice().reverse(); P.prisma(l.cor, ccw, PISO, PISO + .05); });
  for (const r of Q.ruas) { const L = Math.hypot(r.ate[0] - r.de[0], r.ate[1] - r.de[1]), k = u => [r.de[0] + (r.ate[0] - r.de[0]) * u / L, r.de[1] + (r.ate[1] - r.de[1]) * u / L]; for (let u = .8; u + 2 < L; u += 4.4) P.barra('#e2b84a', k(u), k(u + 2), .16, 0, .015); }
  for (const [a, b, c, d, eixo] of Q.pedestres) { P.caixa(ASF, a, b, c, d, 0, .02); if (eixo) for (let y = b + .5; y < d - .6; y += 1.1) P.caixa('#eceae3', a, y, c, y + .55, 0, .03); else for (let x = a + .5; x < c - .6; x += 1.1) P.caixa('#eceae3', x, b, x + .55, d, 0, .03); }
  for (const [a, b, c, d] of Q.gramados) P.caixa('#86a76a', a, b, c, d, PISO, PISO + .1);
  for (const x of Q.quadras) quadra(P, x); for (const x of Q.piscinas) piscina(P, x); for (const x of Q.parquinhos) parquinho(P, x);
  return P.grupo('terreno');
}
function cercas(codigo) {
  const portas = [], P = new Peca(), R = sorteio(codigo + 'cercas');
  for (const [a, b, tipo, portoes = []] of Q.cercas) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = u => [a[0] + (b[0] - a[0]) * u / L, a[1] + (b[1] - a[1]) * u / L]; let u = 0; const trechos = []; for (const [g, w] of portoes) { trechos.push([u, g]); u = g + w; for (const s of [g, g + w]) { const c = k(s); P.caixa('#ece7da', c[0] - .22, c[1] - .22, c[0] + .22, c[1] + .22, PISO, 2.6); } const G = new Peca(); G.barra('#f3f2ee', k(g + .25), k(g + w - .25), .07, .35, .5); G.barra('#f3f2ee', k(g + .25), k(g + w - .25), .07, 2.15, 2.28); for (let i = g + .35; i < g + w - .25; i += .2) { const c = k(i); G.caixa('#f3f2ee', c[0] - .03, c[1] - .03, c[0] + .03, c[1] + .03, .35, 2.2); }  const gr = G.grupo('portao'); gr.userData.portao = { a: k(g), b: k(g + w), w, t: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] }; portas.push(gr); } trechos.push([u, L]);
    for (const [s, e] of trechos) { if (e - s < .3) continue; const p = k(s), q = k(e); solido('barra', [...p, ...q, { sebe: .9, pedra: .5 }[tipo] || .24], 'cerca');
      if (tipo === 'grade') { P.barra('#e8e1d1', p, q, .24, PISO, .75); P.barra('#f3f2ee', p, q, .06, 2.1, 2.18); for (let i = s + .1; i < e; i += .22) { const c = k(i); P.caixa('#f3f2ee', c[0] - .025, c[1] - .025, c[0] + .025, c[1] + .025, .75, 2.25); } }
      else if (tipo === 'sebe') { P.barra('#4f7d47', p, q, .9, PISO, 2.3, '#639256'); }
      else if (tipo === 'pedra') { P.barra('#a89e8f', p, q, .5, PISO, 2, '#c4bbac'); for (let i = s + .3; i < e - .4; i += .62) for (let z = 0; z < 3; z++) { const c = k(i + R.de(-.1, .1)), d = k(i + R.de(.32, .5)); P.barra(R.um(['#94897a', '#b8ae9f', '#9f9484', '#877d70']), c, d, .56, .25 + z * .56, .25 + z * .56 + R.de(.32, .48)); } }
      else if (tipo === 'muro') { P.barra('#cdc5b4', p, q, .22, PISO, 2.3, '#b5ad9c'); for (let i = s + 3; i < e; i += 3.4) { const c = k(i); P.caixa('#bfb7a6', c[0] - .17, c[1] - .17, c[0] + .17, c[1] + .17, PISO, 2.36); } }
      else P.barra('#e3dccd', p, q, .18, PISO, 2.1, '#cbc4b4'); }
  }
  for (const [x, y, w, d] of Q.guaritas) { solido('caixa', [x - w / 2, y - d / 2, x + w / 2, y + d / 2], 'guarita'); P.caixa('#eee9dd', x - w / 2, y - d / 2, x + w / 2, y + d / 2, PISO, 2.7); P.caixa('#506674', x - w / 2 - .02, y - d / 2 - .02, x + w / 2 + .02, y + d / 2 + .02, 1.15, 2.15); P.caixa('#d8d2c4', x - w / 2 - .4, y - d / 2 - .4, x + w / 2 + .4, y + d / 2 + .4, 2.7, 2.9); }
  const muros = P.grupo('muros'); for (const g of portas) muros.add(g); return muros;
}
function verde(codigo) {
  const P = new Peca(), R = sorteio(codigo + 'verde'); for (const l of [Q.arvores, Q.ruaArvores]) for (const [x, y, t] of l) { arvore(P, R, x + R.de(-.5, .5) * (l === Q.arvores), y + R.de(-.5, .5) * (l === Q.arvores), t); if (l === Q.ruaArvores) P.caixa('#7d6a55', x - .5, y - .5, x + .5, y + .5, PISO, PISO + .05); } for (const [x, y, t] of Q.palmeiras) palmeira(P, R, x, y, t);
  for (const [a, b, c, d] of Q.gramados) { const v = d - b > c - a, L = v ? d - b : c - a; for (let i = 1; i < L - 1; i += R.de(1.6, 3.4)) { const s = R.de(.45, .85), x = v ? R.chance(.5) ? a + .9 : c - .9 : a + i, y = v ? b + i : R.chance(.5) ? b + .9 : d - .9; solido('circulo', [x, y, s * .75], 'arbusto'); copa(P, R, R.chance(.1) ? '#c9607a' : R.um(R.um(VERDES)), x, y, PISO + s * .6, s, .85); } }
  return P.grupo('plantas');
}
function rua(codigo) {
  const P = new Peca(), R = sorteio(codigo + 'rua');
  for (const linha of Q.postes) {
    linha.forEach(([x, y], i) => { const [q] = [linha[i + 1] || linha[i - 1]], g = Math.atan2(q[1] - y, q[0] - x), n = [-Math.sin(g), Math.cos(g)], lado = Math.hypot(x + n[0], y + n[1]) > Math.hypot(x, y) ? 1 : -1; if (i || linha === Q.postes[0] || linha === Q.postes[3]) { solido('circulo', [x, y, .2], 'poste'); P.cilindro('#a9a69d', x, y, .19, .12, PISO, 9.4, 7); } P.barra('#7b6a58', [x - n[0] * 1.1, y - n[1] * 1.1], [x + n[0] * 1.1, y + n[1] * 1.1], .13, 8.7, 8.85); const f = [x + n[0] * lado * 2.4, y + n[1] * lado * 2.4]; P.fio('#8d9296', [x, y, 7.4], [...f, 8.1], .09); P.barra('#d9dcdc', f, [f[0] + n[0] * lado * .7, f[1] + n[1] * lado * .7], .26, 8.05, 8.2); if (i % 2) P.cilindro('#8fa39a', x + Math.cos(g) * .5, y + Math.sin(g) * .5, .32, .32, 6.5, 7.6, 9); });
    for (let i = 0; i + 1 < linha.length; i++) { const a = linha[i], b = linha[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; for (const [o, z, q] of [[-.9, 8.9, .5], [0, 8.9, .5], [.9, 8.9, .5], [.15, 6.6, .7], [.15, 6.2, .8]]) { const p = t => [a[0] + (b[0] - a[0]) * t + n[0] * o, a[1] + (b[1] - a[1]) * t + n[1] * o, z - 4 * q * t * (1 - t)]; for (let k = 0; k < 6; k++) P.fio('#33373a', p(k / 6), p((k + 1) / 6), .045); } }
  }
  const livre = (x, y) => !Q.pedestres.some(([a, b, c, d]) => x > a - 3 && x < c + 3 && y > b - 3 && y < d + 3);
  for (const [a, b, chance] of Q.estaciona) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), g = Math.atan2(b[1] - a[1], b[0] - a[0]); for (let u = 3; u < L - 3; u += 5.6) { const x = a[0] + (b[0] - a[0]) * u / L, y = a[1] + (b[1] - a[1]) * u / L; if (R.chance(chance) && livre(x, y)) carro(P, R, x, y, g + R.de(-.03, .03)); } }
  for (const [x, y, g] of [[-67.6, R.de(-10, 40), Math.PI / 2], [-72.2, R.de(-20, 30), -Math.PI / 2], [R.de(-30, 0), -57.9, Math.PI], [R.de(20, 55), -54.9, 0], [76.4, R.de(-20, 40), Math.PI / 2]]) carro(P, R, x, y, g);
  for (const [a, b, c, d, n] of Q.vagas) { P.caixa('#8f9191', a, b, c, d, PISO, PISO + .08); const V = 2.6, k = Math.floor((c - a) / V); for (let i = 0; i <= k; i++) P.caixa('#ecebe6', a + i * V - .05, d - 5, a + i * V + .05, d, PISO, PISO + .095); const lugar = Array.from({ length: k }, (_, i) => i).sort(() => R.n() - .5).slice(0, n); for (const i of lugar) carro(P, R, a + (i + .5) * V, d - 2.6, Math.PI / 2 * R.um([1, -1]), PISO + .08); }
  return P.grupo('rua');
}

/* ---------- Tela ---------- */
const $ = id => document.getElementById(id), el = (t, p = {}, ...f) => { const e = Object.assign(document.createElement(t), p); e.append(...f); return e; };
const CHAVE = 'editor-quarteirao-v1', PINTURAS = ['#efece6', '#efe3c4', '#e2cfae', '#d9b99a', '#c98f74', '#b9c3b2', '#aebdc9', '#8d99a8'];
const TODOS = [...QUARTEIRAO.predios, ...QUARTEIRAO.baixos.filter(b => b.id)];
let bairroJs = null;            // bairro.js, carregado só quando o bairro abre
const doBairro = () => S?.bairro ? bairroJs.torres() : [], achaB = id => TODOS.find(b => b.id === id) || bairroJs?.torres().find(b => b.id === id) || Object.values(MODELOS).find(m => m.id === id);
const formaDe = B => B.pm || B.p || [[B.c[0], B.c[1]], [B.c[2], B.c[1]], [B.c[2], B.c[3]], [B.c[0], B.c[3]]];

/* ---------- Quadro: os eixos da cena ---------- */
// As torres do bairro têm ângulos variados, e os andares são montados alinhados aos eixos. Então, ao entrar numa torre, é o mundo que gira:
// S.quadro diz qual ponto do bairro está em 0,0 e com que ângulo. Sem quadro, a cena usa os eixos do quarteirão.
const ZERO = { x: 0, y: 0, a: 0 }, quadroDe = () => S.quadro || ZERO;
export const noQuadro = ([x, y], q = quadroDe()) => { const c = Math.cos(q.a), s = Math.sin(q.a), u = x - q.x, v = y - q.y; return [u * c + v * s, v * c - u * s]; }, doQuadro = ([x, y], q = quadroDe()) => { const c = Math.cos(q.a), s = Math.sin(q.a); return [q.x + x * c - y * s, q.y + x * s + y * c]; };
const poe = (g, m) => { g.position.set(m.x, 0, -m.y); g.rotation.y = m.a; return g; };
function poeQuadro(q, vira = true) {
  const antes = quadroDe(), d = (q || ZERO).a - antes.a; if ((q || null) === S.quadro) return; S.quadro = q || null; const [x, y] = noQuadro([0, 0]); S.mundo.position.set(x, 0, -y); S.mundo.rotation.y = -(q || ZERO).a; S.mundo.updateMatrixWorld(true);
  S.az -= d; if (vira) S.quarto = Math.round((S.az - Math.PI / 4) / (Math.PI / 2)); S.luzEm = null; S.sujo = true;      // a câmera fica onde estava e depois se alinha à torre
}
let S = null, api = null;       // S: cena montada; api: funções do editor
const novoCodigo = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
function lido() { let e = {}; try { e = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch { } const m = {}; for (const [id, v] of Object.entries(e.mudou || {})) { const b = { id }; if (v && (/^t\d{1,3}$/.test(id) || QUARTEIRAO.predios.some(x => x.id === id))) m[b.id] = { ...(Number.isInteger(v.andares) && v.andares >= 2 && v.andares <= 40 && { andares: v.andares }), ...(PINTURAS.includes(v.cor) && { cor: v.cor }) }; } return { codigo: typeof e.codigo === 'string' && /^\w{1,20}$/.test(e.codigo) ? e.codigo : 'QUADRA', mudou: m }; }
const guarda = () => { try { localStorage.setItem(CHAVE, JSON.stringify(S.e)); } catch { } };
function monta() {
  const canvas = $('qcena'), render = new T.WebGLRenderer({ canvas, antialias: true }), cena = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 2600); cena.background = new T.Color('#bcd9e2');
  render.shadowMap.enabled = true; render.shadowMap.autoUpdate = false; render.shadowMap.type = T.PCFShadowMap;
  const ceu = new T.HemisphereLight('#f7fbff', '#d2c8b8', 2.45), sol = new T.DirectionalLight('#fff1da', 2.35); sol.castShadow = true; sol.shadow.mapSize.set(4096, 4096); sol.shadow.bias = -.0006; sol.shadow.normalBias = .12; Object.assign(sol.shadow.camera, { left: -128, right: 128, top: 128, bottom: -128, near: 1, far: 460 }); const mundo = new T.Group(); cena.add(ceu, sol, sol.target, mundo);
  S = { mundo, quadro: null, bairro: null, luzEm: null, canvas, render, cena, cam, ceu, sol, e: lido(), predios: new Map(), fixos: [], az: Math.PI / 4, quarto: 0, zoom: 1, pan: new T.Vector2(), sel: null, sujo: true };
  refaz(); controles(); new ResizeObserver(() => { S.sujo = true; }).observe(canvas); requestAnimationFrame(quadro); S.luz = luz;
  S.luzes = Array.from({ length: 6 }, () => { const l = new T.PointLight('#ffd9a0', 0, 7, 1.6); cena.add(l); return l; });      // apagadas até o jogo usar: mudar a quantidade de luzes recompila todos os shaders
  import('./efeitos/index.js').then(m => m.inicia({ S, Q, materiais, anoitece, sombra, PISO })).catch(x => console.error('efeitos', x));
}
const limpa = g => { g.removeFromParent(); const l = []; g.traverse(o => { if (o.geometry) l.push(o.geometry); }); l.forEach(x => x.dispose()); };      // junta antes de descartar: quem ouve o descarte pode tirar malhas do grupo
function poeTorre(id) { if (S.dentro) S.dentro.corteTorres = null; const B = achaB(id), v = S.e.mudou[id] || {}, a = S.predios.get(id); if (a) limpa(a); const g = B.mundo ? S.bairro.torre(B, v) : B.p ? torre(B, S.e.codigo, v.andares, { ...B.cores, ...(v.cor && { parede: v.cor }) }) : baixo(B, S.e.codigo, Q.baixos.indexOf(B)); S.predios.set(id, g); S.mundo.add(g); sombra(); if (!S.refazendo) S.fx?.refez?.(); }
function refaz() { S.refazendo = true; const c = S.e.codigo; S.fixos.forEach(limpa); solidos = []; S.fixos = [chao(c), cercas(c), verde(c), rua(c), ...Q.baixos.map((b, i) => b.id ? null : baixo(b, c, i)).filter(Boolean)]; S.solidos = solidos; S.fixos.forEach(g => S.mundo.add(g)); for (const b of [...TODOS, ...doBairro()]) poeTorre(b.id); S.refazendo = false; S.fx?.refez?.(); nomes(); }
const sombra = () => { S.render.shadowMap.needsUpdate = true; S.sujo = true; };
// Liga ou desliga o bairro em volta do quarteirão
export async function mudaBairro(v) {
  if (v === !!S.bairro || S.mudando) return; S.mudando = true; const b = $('qbairro'); b.disabled = true; $('qaviso').textContent = v ? 'Montando o bairro…' : '';
  try {
    if (S.jogo) S.jogo.fim(); if (S.dentro) sai(false); escolhe(null); if (v) { bairroJs ||= await import('./bairro.js'); await bairroJs.carrega(); await new Promise(f => setTimeout(f, 30)); }
    if (S.bairro) { S.bairro.limpa(); for (const B of doBairro()) { limpa(S.predios.get(B.id)); S.predios.delete(B.id); } S.bairro = null; }
    Q = v ? NO_BAIRRO : QUARTEIRAO; if (v) { S.bairro = new bairroJs.Bairro({ poe, codigo: () => S.e.codigo }); S.bairro.monta(); S.mundo.add(S.bairro.g); } S.zoom = 1; S.pan.set(0, 0); S.luzEm = null; refaz(); luz(); $('qaviso').textContent = '';
  } catch (x) { console.error(x); $('qaviso').textContent = 'Não consegui abrir o bairro. Tente de novo.'; }
  $('qfonte2').hidden = !S.bairro; const t = S.bairro ? 'Bairro' : 'Quarteirão'; $('qtopo').querySelector('h1').textContent = t; b.textContent = S.bairro ? 'Só o quarteirão' : 'Ver o bairro'; b.disabled = false; S.mudando = false; S.sujo = true;
}
// Metros por ponto da tela e o ponto do bairro no centro da vista
function centroDaVista() { const c = S.cam, d = new T.Vector3(0, 0, -1).applyQuaternion(c.quaternion), t = -c.position.y / d.y; return doQuadro([c.position.x + d.x * t, -(c.position.z + d.z * t)]); }
function detalhes() {
  if (!S.bairro || S.dentro || S.jogo) return; const u = (S.cam.right - S.cam.left) / (S.canvas.clientWidth || 1), perto = u < .24, [x, y] = centroDaVista(), raio = perto ? Math.min(150, Math.hypot(S.canvas.clientWidth, S.canvas.clientHeight * 1.7) * u / 2) : -100;
  if (S.bairro.foco(x, y, raio, S.predios)) sombra(); const alvo = perto ? [x, y, 170] : [...S.bairro.centro, 560], l = S.luzEm; if (!l || l[2] !== alvo[2] || Math.hypot(l[0] - x, l[1] - y) > 45 && perto) { S.luzEm = alvo; luz(); }
}
function camera() {
  if (S.jogo) { S.jogo.camera(); if (S.dentro) tiraDaFrente(); return; }
  const { cam, canvas, az, dentro: D } = S, w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, [x0, y0, x1, y1] = D ? caixaDentro() : S.bairro ? S.bairro.caixa : Q.base, W = x1 - x0, F = y1 - y0, el = Math.atan(1 / Math.SQRT2), larg = (W * Math.abs(Math.cos(az)) + F * Math.abs(Math.sin(az))) + (D ? 1.5 : 6), alt = (W * Math.abs(Math.sin(az)) + F * Math.abs(Math.cos(az))) * Math.sin(el) + (D ? 3.5 : 40 * Math.cos(el) + 8), u = Math.max(larg / (D && w > 640 ? w - 276 : w), alt / (D && w <= 640 ? h - $('qficha').offsetHeight - 70 : h - (D ? 40 : 0))) / S.zoom;
  const alvo = new T.Vector3((x0 + x1) / 2, D ? D.h + 1 : 8, -(y0 + y1) / 2), dir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); cam.left = -w * u / 2; cam.right = w * u / 2; cam.top = h * u / 2; cam.bottom = -h * u / 2; cam.position.copy(alvo).addScaledVector(dir, S.bairro ? 1100 : 420); cam.lookAt(alvo); cam.updateMatrixWorld();
  const dx = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), dy = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 1); cam.position.addScaledVector(dx, (-S.pan.x + (S.dentro && w > 640 ? 138 : 0)) * u).addScaledVector(dy, (S.pan.y - (w <= 640 && !$('qficha').hidden ? $('qficha').offsetHeight / 2 + 20 : 0)) * u); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  if (D) tiraDaFrente(); const longe = S.bairro && !D && u > .16;
  // Os nomes só são arrumados de novo quando a câmera, a escolha ou a lista muda: no bairro são mais de cem botões
  const E = cam.matrixWorld.elements, lista = $('qnomes').children, agora = [E[0], E[1], E[2], E[12], E[13], E[14], u, w, h, lista.length, lista[0], S.sel, S.predios.get(S.sel)?.userData.topo, S.quadro]; if (S.nomesEm?.every((v, i) => v === agora[i])) return; S.nomesEm = agora;
  const postos = [];          // nomes que se cobririam ficam escondidos até aproximar
  for (const b of [...$('qnomes').children].sort((a, b) => (b.dataset.id === S.sel) - (a.dataset.id === S.sel))) { const g = S.predios.get(b.dataset.id), [cx, cy] = b.onde ? [] : noQuadro(g.userData.centro), v = (b.onde ? b.onde.clone() : new T.Vector3(cx, g.userData.topo + 3, -cy)).project(cam), X = (v.x + 1) / 2 * w, Y = (1 - v.y) / 2 * h, l = (b.larg ||= b.offsetWidth || 120) / 2; if (longe && b.dataset.id !== S.sel || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) { b.style.visibility = 'hidden'; continue; } b.style.left = X + 'px'; b.style.top = Y + 'px'; const livre = !postos.some(([x, y, m]) => Math.abs(x - X) < l + m && Math.abs(y - Y) < 26); b.style.visibility = livre ? '' : 'hidden'; if (livre) postos.push([X, Y, l]); }
}
function luz() {
  const a = Math.PI / 4 + S.quarto * Math.PI / 2 - 1, D = S.dentro, L = !D && S.luzEm, [lx, ly] = L ? noQuadro(L) : [0, 0], c = D ? new T.Vector3(D.centro[0], D.h, -D.centro[1]) : new T.Vector3(lx, 0, -ly), R = D ? D.raio + (S.jogo ? D.k ? 5 : 22 : 3) : L ? L[2] : 128, longe = Math.max(1, R / 128), sc = S.sol.shadow.camera; S.sol.target.position.copy(c); S.sol.position.set(c.x + Math.sin(a) * 150 * longe, c.y + 205 * longe, c.z + Math.cos(a) * 150 * longe);
  if (sc.right !== R) { Object.assign(sc, { left: -R, right: R, top: R, bottom: -R, far: 460 * longe }); sc.updateProjectionMatrix(); S.sol.shadow.normalBias = D ? .03 : .12 * longe; } sombra();
}
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
function quadro(agora) {
  if (!$('quarteirao').hidden) { S.fx?.medeInicio?.(); if (S.jogo) { S.jogo.quadro(agora); S.sujo = true; } S.fx?.passo?.(agora); const alvo = Math.PI / 4 + S.quarto * Math.PI / 2, d = alvo - S.az; if (d) { S.az = Math.abs(d) < .004 || calmo.matches ? alvo : S.az + d * (S.jogo && S.bairro ? .07 : .18); S.sujo = true; }
    if (S.sujo) { S.sujo = false; const c = S.canvas, r = Math.min(2, devicePixelRatio) * (S.fx?.escala || 1); if (c.width !== Math.floor(c.clientWidth * r) || c.height !== Math.floor(c.clientHeight * r)) { S.render.setPixelRatio(r); S.render.setSize(c.clientWidth, c.clientHeight, false); } camera(); detalhes(); S.bairro?.enquadra(S); if (S.corteNovo) { S.corteNovo = false; if (S.jogo) S.fx?.aquece?.(); } S.fx?.desenha ? S.fx.desenha() : S.render.render(S.cena, S.cam); S.fx?.medeFim?.(); } }
  requestAnimationFrame(quadro);
}
function nomes() { if (S.jogo) return $('qnomes').replaceChildren(); if (S.dentro) return nomesDentro(); $('qnomes').replaceChildren(...($('qrotulos').ariaPressed === 'true' ? [...Q.predios, ...doBairro()] : []).map(B => { const b = el('button', { type: 'button', textContent: B.nome }); b.dataset.id = B.id; b.onclick = () => escolhe(B.id); return b; })); S.sujo = true; }
function escolhe(id) {
  if (S.marca) { S.marca.removeFromParent(); S.marca.geometry.dispose(); S.marca = null; } S.sel = id; const cx = $('qficha'); cx.hidden = !id; S.sujo = true; for (const b of $('qnomes').children) if (b.dataset.id) b.ariaPressed = String(b.dataset.id === id); if (!id) return;
  const B = achaB(id), p = formaDe(B), P = new Peca(), f = desloca(p, .9), d = desloca(p, .4); f.forEach((a, i) => { const j = (i + 1) % f.length; P.quad('#8deff0', [...a, .5], [...f[j], .5], [...d[j], .5], [...d[i], .5]); }); S.marca = P.grupo('marca').children[0]; S.marca.castShadow = false; S.mundo.add(S.marca);
  const v = S.e.mudou[id] || {}, n = v.andares || B.andares; cx.replaceChildren(el('h2', { textContent: B.nome })); const med = el('div', { className: 'med' }); cx.append(med); const diz = n => { med.textContent = B.p ? `${n} pavimentos, ${Math.round(S.predios.get(id).userData.topo - (B.telhado ? 4 : 6))} m de altura` : 'Construção baixa'; }; diz(n);
  if (B.p) {
    const o = el('output', { textContent: n }), i = el('input', { type: 'range', id: 'qandares', min: 2, max: 40, value: n }); i.oninput = () => { o.textContent = i.value; S.e.mudou[id] = { ...S.e.mudou[id], andares: +i.value }; poeTorre(id); diz(+i.value); }; i.onchange = guarda; cx.append(el('label', { htmlFor: 'qandares' }, 'Pavimentos', o), i);
    const c = el('div', { className: 'cores' }); for (const cor of [B.cores.parede, ...PINTURAS.filter(x => x !== B.cores.parede)]) { const b = el('button', { type: 'button', ariaLabel: 'Cor da fachada ' + cor, ariaPressed: String((v.cor || B.cores.parede) === cor) }); b.style.setProperty('--c', cor); b.onclick = () => { S.e.mudou[id] = { ...S.e.mudou[id], cor }; if (cor === B.cores.parede) delete S.e.mudou[id].cor; poeTorre(id); guarda(); c.querySelectorAll('button').forEach(x => { x.ariaPressed = String(x === b); }); }; c.append(b); } cx.append(el('div', { className: 't', textContent: 'Fachada' }), c);
  }
  const ac = el('div', { className: 'acoes' }), bt = (t, f, dis) => { const b = el('button', { type: 'button', textContent: t, disabled: !!dis }); b.onclick = f; ac.append(b); return b; };
  if (B.gera) { const b = bt('Ver por dentro', () => entra(id)); b.className = 'largo forte'; cx.append(ac, el('div', { className: 'med nota', textContent: 'Abre no editor uma casa gerada e mobiliada. A planta não segue o contorno de fora.' })); }
  if (B.planta) { const b = bt('Ver por dentro', () => entraPredio(id)); b.className = 'largo forte'; cx.append(ac); }
  if (B.p) bt('Voltar ao original', () => { delete S.e.mudou[id]; poeTorre(id); guarda(); escolhe(id); }).className = 'largo'; if (!ac.isConnected && ac.children.length) cx.append(ac);
}
async function entra(id) { const B = achaB(id); mostra(false); $('volta').hidden = false; await api.gera({ ...B.gera, codigo: (S.e.codigo + id).toUpperCase().slice(0, 20), manter: true }, B.nome); }

/* ---------- Por dentro: a torre cortada no andar aberto ---------- */
// S.dentro: { id, k: andar, n: andares, h: altura do piso, foco: apartamento, pisos: andares já gerados, malhas: andares já desenhados }
const nomeAndar = k => k ? `${k}º andar` : 'Térreo', alturaDo = (B, k) => B.baixo ? PISO + k * ANDAR : k ? PISO + TERREO + (k - 1) * ANDAR : PISO, apTo = (k, i) => `Apto ${k}${String(i).padStart(2, '0')}`, volta4 = () => (S.quarto % 4 + 4) % 4;
const planoTopo = new T.Plane(new T.Vector3(0, -1, 0), 0), planoFrente = new T.Plane(new T.Vector3(0, 0, -1), 0), cortados = new Map();
// No jogo, as árvores, os muros e os carros na frente do andar são cortados só acima da linha do piso
const planoAlto = new T.Plane(new T.Vector3(0, -1, 0), 1.1), DUPLO = [planoFrente, planoAlto];
const PLANOS = [planoTopo, planoFrente, DUPLO];
export function corta(g, plano) { const varios = Array.isArray(plano), antes = cortados.size; g.traverse(o => { if (!o.isMesh) return; o.userData.inteiro ||= o.material; const k = o.userData.inteiro.name + PLANOS.indexOf(plano); if (!cortados.has(k)) { const m = o.userData.inteiro.clone(); m.name = o.userData.inteiro.name; m.onBeforeCompile = o.userData.inteiro.onBeforeCompile; m.customProgramCacheKey = o.userData.inteiro.customProgramCacheKey; m.clippingPlanes = varios ? plano : [plano]; m.clipIntersection = varios; m.clipShadows = plano === planoTopo; cortados.set(k, m); } o.material = cortados.get(k); }); if (cortados.size > antes) S.corteNovo = true; }
const inteira = g => { g.visible = true; g.traverse(o => { if (o.userData.inteiro) { o.material = o.userData.inteiro; delete o.userData.inteiro; } }); };
// Esconde os prédios que ficariam na frente do andar aberto; nos andares baixos, também as árvores, os muros e os carros
function tiraDaFrente() {
  const D = S.dentro, f = [Math.sin(S.az), Math.cos(S.az)], [cx, cy] = D.centro; planoTopo.constant = D.h - .2; S.bairro?.abre(D.id, planoTopo); planoAlto.constant = Math.max(1.1, D.h - .2); planoFrente.normal.set(-f[0], 0, -f[1]); planoFrente.constant = D.h < 13 ? f[0] * cx - f[1] * cy : 1e4;
  // No jogo o corte parte do centro fixo do prédio. A posição do jogador
  // não entra na conta. Durante o giro, S.az ainda muda a cada quadro.
  if (S.jogo) {
    const a = D.corteTorres;
    if (a && a.az === S.az && a.h === D.h && a.quadro === S.quadro && a.total === S.predios.size) return;
    D.corteTorres = { az: S.az, h: D.h, quadro: S.quadro, total: S.predios.size };
  }
  for (const [id, g] of S.predios) { if (id === D.id) { g.visible = D.h > 1; continue; } const [x, y] = noQuadro(g.userData.centro), dx = x - cx, dz = cy - y, fundo = dx * f[0] + dz * f[1], lado = Math.abs(dx * f[1] - dz * f[0]); g.visible = !(fundo > 0 && lado < D.raio + 15 && g.userData.topo - (fundo - D.raio - 14) * .7 > D.h - 2); }
}
function caixaDentro() {
  const D = S.dentro, s = D.foco && D.aberto?.salas.filter(s => s.ap === D.foco); if (!s?.length) return D.caixa;
  const X = v => D.caixa[0] + v / 100, Y = v => D.caixa[3] - v / 100; return [X(Math.min(...s.map(a => a.x))), Y(Math.max(...s.map(a => a.y + a.profundidade))), X(Math.max(...s.map(a => a.x + a.largura))), Y(Math.min(...s.map(a => a.y)))];
}
function entraPredio(id, k) {
  if (S.dentro) sai(false); const B = achaB(id), quarto = S.quarto; if (!S.jogo) poeQuadro(B.mundo); const xs = B.p.map(q => q[0]), ys = B.p.map(q => q[1]), caixa = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], n = S.e.mudou[id]?.andares || B.andares; escolhe(null);
  S.dentro = { id, B, n, k: 0, h: 0, foco: 0, vez: 0, caixa, centro: [(caixa[0] + caixa[2]) / 2, (caixa[1] + caixa[3]) / 2], raio: Math.hypot(caixa[2] - caixa[0], caixa[3] - caixa[1]) / 2, pisos: new Map(), malhas: new Map(), fora: { zoom: S.zoom, pan: S.pan.clone(), quarto } };
  if (!S.jogo) { S.zoom = 1; S.pan.set(0, 0); } S.render.localClippingEnabled = true; [...S.fixos.slice(1), ...(S.bairro?.grupos().slice(1).filter(g => !S.jogo || g.name !== 'casas') || [])].forEach(g => corta(g, S.jogo ? DUPLO : planoFrente)); corta(S.predios.get(id), planoTopo); return vaiPiso(k ?? Math.min(n - 1, 5));
}
// A planta preparada identifica também o código, o prédio e o andar. O jogo e a visita têm malhas diferentes.
const reservado = (e, retira = false) => e && S.fx?.modulos.materiais?.reservado(e, !!S.jogo, retira);
function soltaPiso(D, c, g) {
  const M = g.userData.muros, e = D.pisos.get(parseInt(c));
  if (!M || !S.fx?.modulos.materiais?.reserva(g, e, c.endsWith('/jogo'), limpa)) return limpa(g);
  cancelAnimationFrame(M.pedido); M.pedido = 0; M.junta([]); M.tampa = null; M.portas = null; M.prende([]);
}
function sai(volta = true) {
  const D = S.dentro; if (!D) return; S.dentro = null; for (const [c, g] of D.malhas) soltaPiso(D, c, g); if (D.tampa) limpa(D.tampa); [...S.fixos, ...(S.bairro?.grupos() || []), ...S.predios.values()].forEach(inteira); S.bairro?.acerta(); S.render.localClippingEnabled = !!S.jogo; if (!S.jogo) { S.zoom = D.fora.zoom; S.pan.copy(D.fora.pan); if (S.quadro) { poeQuadro(null); S.quarto = D.fora.quarto; } } $('qaviso').textContent = ''; luz(); nomes(); if (volta) escolhe(D.id);
}
// Andares prontos, gerados uma vez por ferramentas/gerar-andares.cjs. Só o que não está lá é gerado na hora: outro código ou andares a mais.
const prontos = new Map(), conjunto = () => Object.values(MODULOS).filter(m => m.papel?.length).length;
async function dadosPiso(id, k) {
  const T = achaB(id); if (T.modelo) { const e = await dadosPiso(T.modelo, k ? 1 + (k - 1 + T.salto) % (achaB(T.modelo).andares - 1) : 0); return { ...e, nome: T.nome, predio: { tipos: [{ nome: T.nome, terreo: !k }], pilha: [0], andar: 0 } }; }
  if (!prontos.has(id)) prontos.set(id, fetch(`./andares/${id}.json`).then(r => r.ok ? r.json() : null).catch(() => null));
  const p = await prontos.get(id), e = p && p.codigo === S.e.codigo && p.conjunto === conjunto() && p.pisos[k]; if (!e) return planta(id, k, S.e.codigo).estado;
  const piso = { versao: 3, estilo: 'atlas', nome: achaB(id).nome, comodo: { ...COMODO }, predio: { tipos: [{ nome: achaB(id).nome, terreo: !k }], pilha: [0], andar: 0 }, ...e, objetos: e.objetos.slice() };
  completaIluminacao(piso);
  return piso;
}
const COMODO = { largura: 1000, profundidade: 1000, altura: 270, piso: 'carvalho', parede: 'claro' };
const preparados = new Map(), chavePiso = (id, k) => `${S.e.codigo}/${id}/${k}`;         // andares já conferidos e com os modelos na memória
function prepara(id, k) { const c = chavePiso(id, k); if (!preparados.has(c)) { const p = dadosPiso(id, k).then(e => api.preparaPiso(e)); preparados.set(c, p); p.catch(() => preparados.delete(c)); while (preparados.size > 40) preparados.delete(preparados.keys().next().value); } return preparados.get(c); }
// Monta um andar e compila os shaders dele antes de alguém chegar. Fica fora da cena até poePiso usar.
const adiantados = new Map();
function antecipa(id, k) {
  const c = chavePiso(id, k); if (!S.jogo || S.dentro?.id === id && S.dentro.malhas.has(k + '/jogo')) return Promise.resolve(); if (adiantados.has(c)) return adiantados.get(c).pronto;
  const a = { g: null, e: null }; adiantados.set(c, a); while (adiantados.size > 4) { const [v, x] = adiantados.entries().next().value; if (x.g && !x.g.parent) limpa(x.g); adiantados.delete(v); }
  const vale = () => S.jogo && adiantados.get(c) === a;
  return a.pronto = (async () => {
    a.e = await prepara(id, k); if (reservado(a.e)) return; await new Promise(f => setTimeout(f)); if (!vale()) return;
    const g = await api.adiantaPiso(a.e, volta4(), true); if (!vale()) return limpa(g);
    a.g = g; await S.fx?.aqueceFora?.(g);
  })().catch(x => console.error(x)).finally(() => { if (!a.g && adiantados.get(c) === a) adiantados.delete(c); });
}
async function vaiPiso(k) {
  const D = S.dentro; if (!D || k < 0 || k >= D.n) return; const vez = ++D.vez; D.k = k; D.foco = 0; painelDentro(); const valeu = () => S.dentro === D && D.vez === vez;
  try {
    let e = D.pisos.get(k);
    if (!e) {
      if (!S.jogo) $('qaviso').textContent = `Abrindo o ${nomeAndar(k).toLowerCase()}…`;
      if (!preparados.has(chavePiso(D.id, k))) { await new Promise(f => setTimeout(f, 16)); if (!valeu()) return; }
      e = await prepara(D.id, k); if (!valeu()) return; D.pisos.set(k, e);
    }
    // Na visita, mantenha o andar anterior desenhando enquanto o novo é montado fora da cena.
    let pronto;
    if (!S.jogo && modoParede() !== 'cortadas' && !D.malhas.has(k + '/muros') && !reservado(e)) {
      pronto = await api.adiantaPiso(e, volta4(), false);
      if (valeu()) await S.fx?.aqueceFora?.(pronto);
      if (!valeu() || modoParede() === 'cortadas') { limpa(pronto); pronto = null; if (!valeu()) return; }
    }
    D.aberto = e; D.h = alturaDo(D.B, k); if (D.tampa) limpa(D.tampa); S.cena.add(D.tampa = tampa(D)); poePiso(pronto); luz(); painelDentro(); nomes(); if (!S.jogo) $('qaviso').textContent = ''; return true;
  } catch (x) { console.error(x); if (valeu()) $('qaviso').textContent = 'Não consegui montar este andar. Tente outro.'; }
}
// No modo Cortadas, fora do jogo, o andar é redesenhado a cada quarto de volta, porque as paredes da frente mudam. Nos outros modos é um desenho só, e as paredes sobem e baixam.
function poePiso(pronto) {
  const D = S.dentro; if (!D?.aberto || D.aberto !== D.pisos.get(D.k)) return; const modo = modoParede(), sobe = !S.jogo && modo !== 'cortadas', c = D.k + (S.jogo ? '/jogo' : sobe ? '/muros' : '/' + volta4()), nova = !D.malhas.has(c);
  let g = D.malhas.get(c);
  if (!g) {
    const q = chavePiso(D.id, D.k), a = S.jogo && adiantados.get(q);
    if (a?.g && a.e === D.aberto) { g = a.g; adiantados.delete(q); }
    else g = pronto || ((S.jogo || sobe) && reservado(D.aberto, true)) || api.desenhaPiso(D.aberto, volta4(), !!S.jogo, sobe);
    // As paredes movem grupos; as malhas dentro deles são fixas.
    g.traverse(o => { if (o.isMesh && o.matrixAutoUpdate) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    g.matrixAutoUpdate = false;
  }
  D.malhas.delete(c); D.malhas.set(c, g); while (D.malhas.size > 6) { const [v, x] = D.malhas.entries().next().value; soltaPiso(D, v, x); D.malhas.delete(v); }
  // O three atualiza as matrizes até dos filhos invisíveis. Só o andar em uso fica na cena.
  for (const x of D.malhas.values()) if (x !== g) { x.visible = false; x.removeFromParent(); }
  if (!g.parent) S.cena.add(g); g.visible = true;
  g.position.set(D.caixa[0], D.h + (D.k ? .02 : .13), -D.caixa[3]); g.updateMatrix(); if (D.tampa && D.tampa.userData.fachada !== (!!S.jogo || sobe)) { limpa(D.tampa); S.cena.add(D.tampa = tampa(D)); }
  const M = g.userData.muros; if (M) M.mexeu = fim => { S.sujo = true; if (fim) sombra(); }; if (M && sobe) { const q = volta4(), troca = M.tampa !== D.tampa; if (troca) juntaFachada(D, g); M.poe(modo === 'inteiras' ? () => false : modo === 'baixas' ? () => true : c => c[2 + q] === '0', nova || troca); } sombra();
}
// A fachada fora do jogo: os pedaços que sobem e baixam juntos viram um grupo só, com a mesma chave das paredes
function juntaFachada(D, g) {
  const M = g.userData.muros, { frente } = g.userData, por = new Map(), no = ([x, y]) => [x - D.caixa[0], D.caixa[3] - y]; M.tampa = D.tampa;
  for (const m of [...D.tampa.children]) { const s = m.userData.fachada; if (!s) continue; const c = 'f:' + frente.map(f => fachadaNaFrente(no(s[0]), no(s[1]), f) ? 0 : 1).join(''); if (!por.has(c)) por.set(c, new T.Group()); por.get(c).add(m); }
  M.junta([...por].map(([chave, G]) => { const o = compacta(G, true); D.tampa.add(o); return { chave, H: 2.73, objs: [{ o, y: 0, b: D.h }] }; }));
}
// Laje do andar aberto, com as sacadas ou os pilares do térreo
function tampa(D) {
  const { B, k, h } = D;
  const P = new Peca(), v = S.e.mudou[B.id]?.cor, cor = v || B.cores.parede; P.prisma(cor, desloca(B.p, .03), k || B.baixo ? h - .22 : 0, k || B.baixo ? h - .04 : h + .1, k ? '#cfcabf' : '#b9b2a4'); if (k) for (const [i, centro, larg, prof] of B.varandas || []) varandaCurva(P, B.p[i], B.p[(i + 1) % B.p.length], centro, larg, prof, h, 1, B.cores.detalhe);
  if (!k && !B.baixo) for (const [x, y] of desloca(B.p, -.45)) P.caixa(cor, x - .28, y - .28, x + .28, y + .28, PISO - .1, PISO + .7); const g = P.grupo('laje'), fora = g.userData.fachada = !!S.jogo || modoParede() !== 'cortadas'; if (fora && (k || B.baixo)) g.add(...fachadaDoAndar(D, cor)); return g;
}
// A fachada do andar aberto, em um pedaço por cômodo, que some junto com a parede de dentro
function fachadaDoAndar({ B, h, caixa, aberto }, cor) {
  const l = [], R = sorteio('andar' + B.id), p = desloca(B.p, .02); p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .05) return; const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], fundo = ehRecuada(B.p, i), vs = vaosDoLado(B, i).slice().sort((x, y) => x.u - y.u), canto = B.bordas && !fundo && L > 3 ? .75 : 0, em = u => [a[0] + t[0] * u, a[1] + t[1] * u];
    const faz = (u, v, vaos, c) => { if (v - u < .02) return; const P = new Peca(); parede(P, R, em(u), em(v), h - .05, 1, c, vaos.map(w => ({ ...w, u: w.u - u, peitoril: w.peitoril + .05 })), { alto: 2.78 }); const g = P.grupo('fachada'); for (const m of g.children) m.castShadow = false; g.userData.fachada = [em(u), em(v)]; l.push(g); };
    const divisas = aberto.salas.flatMap(s => [[s.x - 5, s.y - 5], [s.x + s.largura + 5, s.y - 5], [s.x - 5, s.y + s.profundidade + 5], [s.x + s.largura + 5, s.y + s.profundidade + 5]]).flatMap(([x, y]) => { const X = caixa[0] + x / 100 - a[0], Y = caixa[3] - y / 100 - a[1]; return Math.abs(X * t[1] - Y * t[0]) < .3 ? [X * t[0] + Y * t[1]] : []; }).sort((x, y) => x - y);
    const cortes = [canto]; for (const u of divisas) if (u > cortes.at(-1) + .4 && u < L - canto - .4 && !vs.some(w => Math.abs(u - w.u) < w.w / 2 + .02)) cortes.push(u); cortes.push(L - canto); if (canto) { faz(0, canto, [], B.cores.fundo); faz(L - canto, L, [], B.cores.fundo); }
    for (let j = 0; j + 1 < cortes.length; j++) faz(cortes[j], cortes[j + 1], vs.filter(w => w.u > cortes[j] && w.u < cortes[j + 1]).map(w => ({ ...w, ...(B.faixas && !fundo && L > 6 && w.w > 1 && { cor: B.cores.fundo }) })), fundo ? B.cores.fundo : cor);
  }); return l;
}
const quartosDe = (e, ap) => e.salas.filter(s => s.ap === ap && /^a\d+(q\d|suite)$/.test(s.id) && s.nome !== 'Escritório').length;
function painelDentro() {
  if (S.jogo) return;
  const D = S.dentro, cx = $('qficha'), foi = document.activeElement?.id, bt = (t, f, p = {}) => { const b = el('button', { type: 'button', textContent: t, ...p }); b.onclick = f; return b; }, e = D.pisos.get(D.k), aps = e ? [...new Set(e.salas.map(s => s.ap))].filter(Boolean) : []; cx.hidden = false;
  const o = el('output', { textContent: nomeAndar(D.k) }), i = el('input', { type: 'range', id: 'qpiso', min: 0, max: D.n - 1, value: D.k }); i.oninput = () => { o.textContent = nomeAndar(+i.value); }; i.onchange = () => vaiPiso(+i.value);
  const lista = el('div', { className: 'aptos' }, ...aps.map(a => { const q = quartosDe(e, a), b = bt(apTo(D.k, a), () => foca(D.foco === a ? 0 : a), { id: 'qap' + a, ariaPressed: String(D.foco === a) }); b.append(el('small', { textContent: `${q} ${q === 1 ? 'quarto' : 'quartos'}` })); return b; }));
  cx.replaceChildren(el('h2', { textContent: D.B.nome }), el('div', { className: 'med', textContent: e ? aps.length ? `${nomeAndar(D.k)}, ${aps.length} apartamentos` : 'Térreo, áreas comuns' : 'Montando…' }),
    el('div', { className: 'sobedesce' }, bt('▼ Descer', () => vaiPiso(D.k - 1), { id: 'qdesce', disabled: D.k === 0 }), bt('▲ Subir', () => vaiPiso(D.k + 1), { id: 'qsobe', disabled: D.k === D.n - 1 })), el('label', { htmlFor: 'qpiso' }, 'Andar', o), i, ...(aps.length ? [lista] : []),
    el('div', { className: 'acoes' }, bt('Editar este andar', () => { mostra(false); $('volta').hidden = false; api.abrePiso(D.aberto, `${D.B.nome}, ${nomeAndar(D.k).toLowerCase()}`); }, { id: 'qedita', className: 'largo', disabled: !e }), bt('Sair do prédio', () => sai(), { id: 'qsai', className: 'largo forte' })));
  if (foi && cx.querySelector('#' + CSS.escape(foi))) { const f = $(foi); (f.disabled ? $(foi === 'qsobe' ? 'qdesce' : 'qsobe') : f).focus({ preventScroll: true }); } S.sujo = true;
}
function foca(a) { const D = S.dentro; D.foco = a; S.zoom = 1; S.pan.set(0, 0); painelDentro(); nomes(); }
function nomesDentro() {
  const D = S.dentro, e = D.aberto, liga = $('qrotulos').ariaPressed === 'true', onde = l => { const a = Math.min(...l.map(s => s.x)), b = Math.max(...l.map(s => s.x + s.largura)), c = Math.min(...l.map(s => s.y)), d = Math.max(...l.map(s => s.y + s.profundidade)); return new T.Vector3(D.caixa[0] + (a + b) / 200, D.h + .2, -D.caixa[3] + (c + d) / 200); }; if (!e) return $('qnomes').replaceChildren();
  const aps = [...new Set(e.salas.map(s => s.ap))].filter(Boolean), l = !liga ? [] : D.foco || !aps.length ? e.salas.filter(s => s.ap === D.foco && !/^(Corredor|Passagem|Elevadores|Escada)$/.test(s.nome)).map(s => Object.assign(el('b', { textContent: s.nome }), { onde: onde([s]) })) : aps.map(a => { const b = el('button', { type: 'button', textContent: apTo(D.k, a) }); b.onde = onde(e.salas.filter(s => s.ap === a)); b.onclick = () => foca(a); return b; });
  $('qnomes').replaceChildren(...l); S.sujo = true;
}
function controles() {
  const c = S.canvas, dedos = new Map(); let a = null, pinca = 0; const dist = () => { const [p, q] = [...dedos.values()]; return Math.hypot(p[0] - q[0], p[1] - q[1]); }, zoom = f => { S.zoom = Math.min(S.bairro && !S.dentro ? 60 : 14, Math.max(.6, S.zoom * f)); S.sujo = true; };
  c.onpointerdown = e => { if (S.jogo) return; c.focus({ preventScroll: true }); try { c.setPointerCapture(e.pointerId); } catch { } dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) { a = null; pinca = dist(); } else a = { x: e.clientX, y: e.clientY, p: S.pan.clone(), m: false }; };
  c.onpointermove = e => { if (S.jogo) return; if (dedos.has(e.pointerId)) dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) { const d = dist(); zoom(d / pinca); pinca = d; return; } if (!a) return; if (!a.m && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 5) return; a.m = true; S.pan.set(a.p.x + e.clientX - a.x, a.p.y + e.clientY - a.y); S.sujo = true; };
  c.onpointerup = c.onpointercancel = e => { if (S.jogo) return; dedos.delete(e.pointerId); if (a && !a.m && e.type === 'pointerup' && !S.dentro) { const r = c.getBoundingClientRect(), raio = new T.Raycaster(); raio.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), S.cam); const h = raio.intersectObjects([...S.predios.values()], true)[0]; escolhe(h ? h.object.parent.userData.id : null); } a = null; };
  c.addEventListener('wheel', e => { e.preventDefault(); if (S.jogo) return; const r = c.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2, z = S.zoom; zoom(Math.exp(-e.deltaY * .0012)); const f = S.zoom / z; S.pan.set(x - (x - S.pan.x) * f, y - (y - S.pan.y) * f); }, { passive: false });
  const passo = f => { const z = S.zoom; zoom(f); S.pan.multiplyScalar(S.zoom / z); }, gira = k => { S.quarto += k; poePiso(); luz(); }; menuParedes($('qparedes')); aoMudarParede(() => { poePiso(); S.sujo = true; }); $('qgira1').onclick = () => gira(-1); $('qgira2').onclick = () => gira(1); $('qmais').onclick = () => passo(1.3); $('qmenos').onclick = () => passo(1 / 1.3); $('qtudo').onclick = () => { S.zoom = 1; S.pan.set(0, 0); S.sujo = true; }; $('qrotulos').onclick = () => { $('qrotulos').ariaPressed = String($('qrotulos').ariaPressed !== 'true'); nomes(); };
  $('qsorteia').onclick = () => { const D = S.dentro; if (D) sai(false); S.e.codigo = novoCodigo(); refaz(); guarda(); if (D) entraPredio(D.id, D.k); else escolhe(S.sel); }; $('qexporta').onclick = async e => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Exportando…'; await new Promise(f => setTimeout(f, 30)); try { await (async n => { await api.entrega(n + '.zip', api.zip(n + '.glb', await glb())); $('qaviso').textContent = `Arquivo pronto: ${n}.zip`; })(S.bairro ? 'bairro' : 'quarteirao'); } catch (x) { console.error(x); $('qaviso').textContent = 'A exportação falhou. Tente de novo.'; } setTimeout(() => { $('qaviso').textContent = ''; }, 3500); b.disabled = false; b.textContent = 'Exportar GLB'; };
  $('qbairro').onclick = () => mudaBairro(!S.bairro); $('qfecha').onclick = () => { S.jogo?.fim(); mostra(false); }; $('qjoga').onclick = joga; luz();
  addEventListener('keydown', e => { if (S.jogo || $('quarteirao').hidden || e.target.matches('input')) return; const k = e.key.toLowerCase(); if (k === 'q') gira(-1); else if (k === 'e') gira(1); else if (S.dentro && (k === 'pageup' || k === 'arrowup')) { e.preventDefault(); vaiPiso(S.dentro.k + 1); } else if (S.dentro && (k === 'pagedown' || k === 'arrowdown')) { e.preventDefault(); vaiPiso(S.dentro.k - 1); } else if (k === 'escape') S.dentro ? S.dentro.foco ? foca(0) : sai() : S.sel ? escolhe(null) : mostra(false); });
}
// Noite: céu escuro, janelas acesas e postes ligados
export function anoitece(v, doCiclo) {
  if (!doCiclo) S.fx?.noite?.(v);
  S.cena.background.set(v ? '#101c33' : '#bcd9e2'); S.ceu.color.set(v ? '#7f97d6' : '#f7fbff'); S.ceu.groundColor.set(v ? '#3b3f58' : '#d2c8b8'); S.ceu.intensity = v ? .95 : 2.45; S.sol.color.set(v ? '#8fa8ea' : '#fff1da'); S.sol.intensity = v ? .5 : 2.35;
  const acende = (c, cor) => { for (const m of [materiais.get(c), ...[...cortados.values()].filter(m => m.name === c)]) if (m) { m.emissive.set(v ? cor : '#000'); m.emissiveIntensity = v ? .85 : 1; } }; acende(VIDROS[0], '#ffc766'); acende(VIDROS[3], '#ffdf9e'); acende('#d9dcdc', '#fff0c8'); S.noite = v; S.sujo = true;
}
/* ---------- Jogo ---------- */
// jogo.js cuida do personagem. Daqui ele recebe a cena e as funções que abrem prédios e andares.
export const giraVista = k => { S.quarto += k; poePiso(); luz(); };
// Compila de uma vez o que o jogo vai usar, inclusive as versões cortadas de quando se entra num prédio
async function aqueceJogo() {
  const F = S.fx; if (!F?.nivel) return; const fora = S.fixos.slice(1), torres = [...S.predios.values()].filter(g => !g.userData.cortado); fora.forEach(g => corta(g, DUPLO)); torres.forEach(g => corta(g, planoTopo));
  const p = F.aqueceFora(S.cena); fora.forEach(inteira); torres.forEach(inteira); S.corteNovo = false; await Promise.all([p, F.aquece()]);
}
async function joga() {
  const b = $('qjoga'); if (S.jogo) return S.jogo.fim(); b.disabled = true; if (S.dentro) sai(false); escolhe(null); $('qaviso').textContent = 'Preparando o jogo…'; await new Promise(f => setTimeout(f, 30));
  try { const m = await import('./jogo.js'); await m.inicia({ S, Q, TODOS, noQuadro, doQuadro, poeQuadro, poe, formaDe, limpa, PISO, achaB, recorta, desloca, arcoVaranda, corta, inteira, prepara, antecipa, dadosPiso, entraPredio, vaiPiso, sai, giraVista, anoitece, nomeAndar, nomes, sombra, luz, volta4, api, andaresDe: id => S.e.mudou[id]?.andares || achaB(id).andares }); await aqueceJogo(); }
  catch (x) { console.error(x); $('qaviso').textContent = 'Não consegui começar o jogo. Tente de novo.'; b.disabled = false; return; }
  b.disabled = false; $('qaviso').textContent = '';
}
export { joga };
export async function glb() { S.jogo?.fim(); const g = new T.Group(); g.name = S.bairro ? 'bairro' : 'quarteirao'; for (const x of [...S.fixos, ...(S.bairro ? [S.bairro.g] : []), ...S.predios.values()]) { const c = x.clone(); c.visible = true; g.add(c); if (!S.bairro || S.fixos.includes(x)) c.traverse(o => { o.visible = true; }); c.traverse(o => { if (o.isMesh) { const { position, normal } = o.geometry.attributes; o.geometry = new T.BufferGeometry().setAttribute('position', position).setAttribute('normal', normal); } }); if (S.bairro) c.traverse(o => { if (o.isMesh && !o.visible) o.userData.fora = true; }); } return new Uint8Array(await new GLTFExporter().parseAsync(g, { binary: true })); }
export function mostra(v = true, editor, bairro) {
  if (editor) api = editor; const s = $('quarteirao'); s.hidden = !v; document.body.classList.toggle('noquarteirao', v); if (!v) { $('abrequarteirao').focus({ preventScroll: true }); return; } $('volta').hidden = true;
  if (!S) monta(); S.sujo = true; S.canvas.focus({ preventScroll: true }); if (bairro !== undefined) return mudaBairro(bairro);
}
export const estado = () => ({ ...S.e, sel: S.sel, triangulos: Math.round([...S.fixos, ...S.predios.values()].reduce((t, g) => { g.traverse(o => { if (o.isMesh) t += o.geometry.attributes.position.count / 3; }); return t; }, 0)), bairro: S.bairro ? doBairro().length : 0, detalhados: S.bairro ? doBairro().filter(b => S.predios.get(b.id).userData.det).length : 0, chamadas: S.render.info.render.calls, desenhados: S.render.info.render.triangles, dentro: S.dentro && { id: S.dentro.id, k: S.dentro.k, n: S.dentro.n, foco: S.dentro.foco, pronto: S.dentro.aberto === S.dentro.pisos.get(S.dentro.k) && !!S.dentro.aberto, piso: S.dentro.aberto } });
export const lista = () => doBairro().map(B => ({ id: B.id, nome: B.nome, modelo: B.modelo, andares: B.andares, x: B.mundo.x, y: B.mundo.y }));
export const vista = v => { Object.assign(S, v); if (v.pan) S.pan = new T.Vector2(...v.pan); poePiso(); luz(); };
export const abrePredio = entraPredio;

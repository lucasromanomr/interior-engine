// Catálogo do kit. Medidas em centímetros. A origem de cada módulo é o centro da base e a frente aponta para +z.
// Para criar um módulo novo, acrescente uma entrada em MODULOS: ela aparece sozinha no catálogo.
import * as T from 'three';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { ESTILOS, ACABAMENTOS, LEDS } from './estilo.js';
import { moveis, AMBIENTES } from './moveis.js';
import { carregar, criarAtlas, acabamentos } from './atlas.js';
import { junta } from './lod.js';

const porEstilo = new Map();
let estilo, cache;
export const usarEstilo = id => { estilo = ESTILOS[id] || ESTILOS.atlas; if (!porEstilo.has(estilo)) porEstilo.set(estilo, {}); cache = porEstilo.get(estilo); };
usarEstilo('atlas');
export const estiloAtual = () => estilo;

function madeira(m) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'); g.fillStyle = m.cor; g.fillRect(0, 0, 256, 256);
  g.fillStyle = m.veio; let s = 7; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { g.globalAlpha = .08 + rnd() * .22; g.fillRect(rnd() * 256, 0, 1 + rnd() * 5, 256); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}
function pedra(m) {                        // mármore com veios finos ou granito com grãos
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = m.cor; g.fillRect(0, 0, 256, 256);
  let s = 11; const rnd = () => (s = s * 16807 % 2147483647) / 2147483647;
  if (m.grao) for (let i = 0; i < 900; i++) { g.globalAlpha = .15 + rnd() * .4; g.fillStyle = i % 3 ? m.grao : '#2e3134'; g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2); }
  else { g.strokeStyle = m.pedra; for (let i = 0; i < 9; i++) { g.globalAlpha = .18 + rnd() * .3; g.lineWidth = .6 + rnd() * 2; let x = rnd() * 256, y = -10; g.beginPath(); g.moveTo(x, y); while (y < 266) { x += (rnd() - .35) * 34; y += 12 + rnd() * 24; g.lineTo(x, y); } g.stroke(); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t;
}
// Coordenadas de textura em escala real, com o veio seguindo o lado mais comprido da peça
function veia(geo) {
  geo.computeBoundingBox(); const t = geo.boundingBox.getSize(new T.Vector3()).toArray(), eixo = t.indexOf(Math.max(...t)), p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv; if (!uv) return geo;
  const v = new T.Vector3(), w = new T.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); w.fromBufferAttribute(n, i); const a = w.toArray().map(Math.abs), f = a.indexOf(Math.max(...a)), l = f === eixo ? (eixo + 1) % 3 : eixo, o = 3 - f - l, q = v.toArray(); uv.setXY(i, q[o] / .6 + (f + 1) * .37, q[l] / .6); }
  return geo;
}
export function material(id) {
  if (cache[id]) return cache[id];
  const m = estilo.materiais[id] || estilo.materiais.grafite;
  const r = new T.MeshStandardMaterial({ color: m.veio || m.pedra || m.grao ? '#ffffff' : m.cor, roughness: m.r, metalness: m.m || 0 });
  if (m.veio) r.map = madeira(m); if (m.pedra || m.grao) r.map = pedra(m);
  if (m.op) { r.transparent = true; r.opacity = m.op; r.depthWrite = false; }
  if (m.luz) { r.emissive.set(m.luz); r.emissiveIntensity = .75; }
  if (id === 'folha') r.side = T.DoubleSide;
  r.name = m.nome; return cache[id] = r;
}
const cm = v => v / 100;
const malha = (g, geo, mat, x, y, z) => { const o = new T.Mesh(geo, material(mat)); o.position.set(cm(x), cm(y), cm(z)); o.castShadow = o.receiveShadow = !o.material.transparent; g.add(o); return o; };
// x e z no centro da peça, y na base dela
function caixa(g, w, h, d, x, y, z, mat, raio = estilo.raio) {
  const r = Math.min(raio, w / 2.1, h / 2.1, d / 2.1);
  const q = r < .25 ? new T.BoxGeometry(cm(w), cm(h), cm(d)) : new RoundedBoxGeometry(cm(w), cm(h), cm(d), 1, cm(r)), M = estilo.materiais[mat];
  return malha(g, M?.veio || M?.pedra || M?.grao ? veia(q) : q, mat, x, y + h / 2, z);
}
const cilindro = (g, r1, r2, h, x, y, z, mat, n = 16) => malha(g, new T.CylinderGeometry(cm(r1), cm(r2), cm(h), n), mat, x, y + h / 2, z);
function folha(g, comp, larg, dir, inclina) {
  const p = new T.PlaneGeometry(1, 1, 2, 5), a = p.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const t = a.getY(i) + .5, x = a.getX(i) * larg * Math.sin(Math.PI * Math.min(1, t * .92 + .08)), ang = inclina * t;
    a.setXYZ(i, cm(x), cm(comp * t * Math.cos(ang * .7)), cm(comp * t * Math.sin(ang) + Math.abs(x) * .25));
  }
  p.computeVertexNormals(); const o = malha(g, p, 'folha', 0, 0, 0); o.rotation.y = dir; return o;
}

// Módulos genéricos da primeira versão. Ficam fora do catálogo e servem para abrir cômodos salvos antes.
export const MODULOS = {
  bancada: {
    nome: 'Bancada', apoio: 'piso', superficie: true,
    medidas: { largura: 150, profundidade: 50, altura: 78 },
    limites: { largura: [50, 300], profundidade: [40, 80], altura: [60, 110] },
    materiais: { tampo: ['Tampo', 'grafite'], frente: ['Frentes', 'petroleo'] },
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L - 4, 8, P - 8, 0, 0, -2, 'grafite', 0);
      caixa(g, L, A - 12, P - 3, 0, 8, -1.5, m.frente, .4);
      caixa(g, L, 4, P, 0, A - 4, 0, m.tampo);
      const n = Math.max(1, Math.round(L / 50)), w = L / n, h = A - 14;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + w * (i + .5), k = i % 2 ? 1 : 3;
        for (let j = 0; j < k; j++) {
          const y = 9 + h * j / k;
          caixa(g, w - 1.2, h / k - 1.2, 2, x, y, P / 2 - 2, m.frente, .7);
          caixa(g, Math.min(22, w * .5), 1.4, 1.6, x, y + h / k - 5.5, P / 2 - .8, 'bronze', 0);
        }
      }
    }
  },
  aereo: {
    nome: 'Aéreo', apoio: 'parede', elevacao: 150,
    medidas: { largura: 80, profundidade: 40, altura: 42 },
    limites: { largura: [40, 240], profundidade: [25, 50], altura: [25, 80] },
    materiais: { frente: ['Frentes', 'petroleo'], led: ['LED', 'ledAzul', LEDS] },
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L, A - 1, P - 2, 0, 1, -1, m.frente, .4);
      const n = Math.max(1, Math.round(L / 45)), w = L / n;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + w * (i + .5);
        caixa(g, w - 1, A - 2, 2, x, 1.5, P / 2 - 1, m.frente, .7);
        caixa(g, Math.min(16, w * .4), 1.2, 1.2, x, 4, P / 2 + .1, 'bronze', 0);
      }
      caixa(g, L - 6, 1.2, 2.4, 0, 0, P / 2 - 6, m.led, 0);
      caixa(g, L - 6, 1.2, 2.4, 0, 0, -P / 2 + 4, m.led, 0);
    }
  },
  mesa: {
    nome: 'Mesa elétrica', apoio: 'piso', superficie: true,
    medidas: { largura: 140, profundidade: 70, altura: 74 },
    limites: { largura: [90, 200], profundidade: [55, 90], altura: [65, 96] },
    materiais: { tampo: ['Tampo', 'nogueira'], base: ['Estrutura', 'grafite'] },
    caixas: ({ largura: L, profundidade: P, altura: A }) => [[-L / 2, L / 2, A - 9, A, -P / 2, P / 2], [-L / 2 + 8, -L / 2 + 18, 0, A, -P / 2, P / 2], [L / 2 - 18, L / 2 - 8, 0, A, -P / 2, P / 2]],
    criar(g, { largura: L, profundidade: P, altura: A }, m) {
      caixa(g, L, 3.5, P, 0, A - 3.5, 0, m.tampo);
      caixa(g, L - 30, 4, 6, 0, A - 7.5, -4, m.base, 0);
      for (const s of [-1, 1]) {
        const x = s * (L / 2 - 13);
        caixa(g, 8, 3, P - 6, x, 0, 0, m.base, .8);
        caixa(g, 7, 36, 9, x, 3, -4, m.base, .6);
        caixa(g, 5, A - 42, 6.5, x, 38, -4, 'bronze', .4);
        caixa(g, 6, 3, P - 14, x, A - 6.5, 0, m.base, 0);
      }
      caixa(g, 11, 2, 5, L / 2 - 28, A - 5.5, P / 2 - 3, 'fume', 0);
    }
  },
  cadeira: {
    nome: 'Cadeira', apoio: 'piso',
    medidas: { largura: 62, profundidade: 62, altura: 112 },
    materiais: { tecido: ['Tecido', 'marsala'] },
    caixas: () => [[-29, 29, 0, 54, -29, 30], [-25, 25, 48, 112, -31, -14]],
    criar(g, d, m) {
      for (let i = 0; i < 5; i++) {
        const a = i * Math.PI * .4, o = caixa(g, 4.5, 3.5, 27, Math.sin(a) * 14, 6, Math.cos(a) * 14, 'grafite', .6); o.rotation.y = a;
        const r = cilindro(g, 3, 3, 4, Math.sin(a) * 26, 1, Math.cos(a) * 26, 'fume', 10); r.rotation.set(Math.PI / 2, 0, a);
      }
      cilindro(g, 2.6, 3.4, 33, 0, 9, 0, 'bronze', 12);
      caixa(g, 50, 9, 48, 0, 42, 2, m.tecido, 3.5);
      const e = caixa(g, 46, 54, 8, 0, 54, -24, m.tecido, 3.5); e.rotation.x = -.1;
      const t = caixa(g, 26, 11, 7, 0, 100, -27, m.tecido, 3); t.rotation.x = -.1;
      caixa(g, 8, 30, 4, 0, 40, -28, 'grafite', .6);
      for (const s of [-1, 1]) { caixa(g, 4, 17, 5, s * 27, 44, -2, 'grafite', .6); caixa(g, 7, 3, 27, s * 27, 60, 2, 'grafite', 1.2); }
    }
  },
  monitor: {
    nome: 'Monitor', apoio: 'superficie',
    medidas: { largura: 62, profundidade: 20, altura: 47 },
    materiais: { corpo: ['Corpo', 'grafite'] },
    criar(g, d, m) {
      caixa(g, 24, 1.5, 18, 0, 0, 0, m.corpo, .5);
      caixa(g, 5, 28, 3, 0, 1, -5, m.corpo, .5);
      caixa(g, 62, 36, 3.5, 0, 11, -1, m.corpo, 1);
      caixa(g, 59, 32.5, .5, 0, 12.8, .9, 'tela', 0);
      for (const [w, x, y] of [[24, -14, 38], [34, -9, 33], [18, -17, 28], [28, -12, 23]]) caixa(g, w, 1.6, .3, x, y, 1.2, 'telaClara', 0);
      caixa(g, 14, 18, .3, 18, 21, 1.2, 'telaClara', 0);
    }
  },
  planta: {
    nome: 'Planta', apoio: 'superficie',
    medidas: { largura: 26, profundidade: 26, altura: 42 },
    materiais: { vaso: ['Vaso', 'claro'] },
    criar(g, d, m) {
      cilindro(g, 8, 6, 13, 0, 0, 0, m.vaso, 20);
      cilindro(g, 7, 7, .6, 0, 12.6, 0, 'nogueira', 16);
      for (let i = 0; i < 15; i++) { const f = folha(g, 20 + (i * 7 % 9), 7, i * 2.4, .25 + (i % 5) * .17); f.position.y = cm(12.5); }
    }
  }
};
for (const m of Object.values(MODULOS)) for (const s of Object.values(m.materiais)) s[2] ||= ACABAMENTOS;

for (const x of Object.values(MODULOS)) x.oculto = true;
// Móveis dos vários ambientes, em moveis.js
Object.assign(MODULOS, moveis({ caixa, malha, folha, veia, RoundedBoxGeometry }));

// Móveis do Atlas: entram no catálogo a partir de atlas.json
export let CENA_ATLAS = null; export const GRUPOS = [...AMBIENTES, 'Atlas'], PARTES_ATLAS = ['Marcenaria', 'Escritório', 'Eletrônicos', 'Oficina', 'Decoração', 'Portas e janela'];
export async function carregarAtlas(aviso) {
  const d = await carregar(aviso), lista = Object.keys(d.acabamentos);
  for (const c of d.catalogo) {
    const mats = {}, nomes = {};
    for (const g of c.grupos) { const m = d.materiais[g.k]; if (m.alvo) { const n = nomes[m.alvo] = (nomes[m.alvo] || 0) + 1; mats['a' + g.k] = [n > 1 ? `${m.alvo} ${n}` : m.alvo, m.padrao, lista]; } }
    const [largura, profundidade, altura] = c.medidas;
    MODULOS['atlas-' + c.id] = { nome: c.nome, grupo: 'Atlas', parte: c.grupo, atlas: true, apoio: c.apoio, elevacao: c.apoio === 'teto' ? 0 : c.elevacao, medidas: { largura, profundidade, altura }, materiais: mats, superficies: c.superficies, superficie: c.superficies.length > 0, caixas: () => c.caixas, criar: (g, _, m) => g.add(...criarAtlas(c, m).children) };
  }
  CENA_ATLAS = d.cena.map(o => ({ ...o, modulo: 'atlas-' + o.modulo }));
}
export const corDe = (o, id) => MODULOS[o.modulo].atlas ? acabamentos()[id] : estilo.materiais[id];
// Áreas em que outros objetos podem ficar: [x0, x1, y0, y1, altura]
export const niveis = o => { const M = MODULOS[o.modulo], d = medidasDe(o); return (typeof M.superficies === 'function' ? M.superficies(d) : M.superficies) || (M.superficie ? [[-d.largura / 2, d.largura / 2, -d.profundidade / 2, d.profundidade / 2, d.altura]] : []); };

export const medidasDe = o => ({ ...MODULOS[o.modulo].medidas, ...o.medidas });
export function criarModulo(o) {
  const M = MODULOS[o.modulo], g = new T.Group(), mats = {};
  for (const [k, [, padrao]] of Object.entries(M.materiais)) mats[k] = o.materiais?.[k] || padrao;
  M.criar(g, medidasDe(o), mats); g.name = `${o.modulo}_${o.id}`; return g;
}
// Piso e quatro paredes. Cada parede guarda a direção para dentro do cômodo, usada para baixar as da frente.
export function criarComodo(c, vaos = [], e = 10) {
  const g = new T.Group(); g.name = 'comodo';
  const { largura: W, profundidade: D, altura: H } = c;
  const F = c.furo, partes = F ? [[0, W, 0, F[2]], [0, W, F[3], D], [0, F[0], F[2], F[3]], [F[1], W, F[2], F[3]]].filter(q => q[1] - q[0] > .5 && q[3] - q[2] > .5) : [[0, W, 0, D]];   // furo: vão da escada
  for (const [x0, x1, y0, y1] of partes) {
    const w = x1 - x0, d = y1 - y0, p = new T.BoxGeometry(cm(w), cm(8), cm(d)), uv = p.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / 90, uv.getY(i) * d / 90);
    malha(g, p, c.piso, x0 + w / 2, -4, y0 + d / 2).name = 'piso'; if (c.laje) malha(g, new T.BoxGeometry(cm(w + (F ? 0 : 2 * e)), cm(12), cm(d + (F ? 0 : 2 * e))), 'claro', x0 + w / 2, -14, y0 + d / 2).name = 'laje';
  }
  const tabuas = Math.floor(W / 18);
  if (!F && estilo.materiais[c.piso]?.veio) for (let i = 1; i <= tabuas; i++) { const j = malha(g, new T.BoxGeometry(.004, .001, cm(D)), 'nogueira', i * 18, .03, D / 2); j.castShadow = false; j.name = 'junta'; }
  // vão: [parede, início, fim, base, topo], com início e fim medidos ao longo de x ou de y
  for (const [nome, giro, x, z, nx, nz] of [['fundo', 0, 0, -e, 0, 1], ['frente', 180, 0, D, 0, -1], ['esquerda', 90, -e, 0, 1, 0], ['direita', 270, W, 0, -1, 0]]) {
    const o = new T.Group(), comp = nx ? D : W, ini = nx && e > 5 ? 0 : -e, fim = nx ? (e > 5 ? D : D + e) : W + e, s = new T.Shape(); o.name = 'parede_' + nome;
    const ret = (p, a, b, c, d) => { p.moveTo(cm(a), cm(c)); p.lineTo(cm(b), cm(c)); p.lineTo(cm(b), cm(d)); p.lineTo(cm(a), cm(d)); p.closePath(); return p; };
    const m = new T.Shape(), MEIA = 70;
    ret(s, ini, fim, -8, H); for (const [g2, a, b, c0, c1] of vaos) if (g2 === giro) s.holes.push(ret(new T.Path(), Math.max(a, ini + 1), Math.min(b, fim - 1), Math.max(c0, 0), Math.min(c1, H - 1)));
    // parede cortada: um perfil com degraus nas portas
    const portas = vaos.filter(v => v[0] === giro && v[3] < MEIA).map(v => [Math.max(v[1], ini + 1), Math.min(v[2], fim - 1)]).sort((a, b) => a[0] - b[0]); m.moveTo(cm(ini), cm(-8)); m.lineTo(cm(fim), cm(-8)); m.lineTo(cm(fim), cm(MEIA));
    for (const [a, b] of [...portas].reverse()) { m.lineTo(cm(b), cm(MEIA)); m.lineTo(cm(b), 0); m.lineTo(cm(a), 0); m.lineTo(cm(a), cm(MEIA)); } m.lineTo(cm(ini), cm(MEIA)); m.closePath();
    const faz = (geo, n) => { const q = new T.Mesh(geo, material(c.parede)); q.name = n; q.receiveShadow = true; if (nx) { q.rotation.y = -Math.PI / 2; q.position.set(cm(x + e), 0, 0); } else q.position.set(0, 0, cm(z)); o.add(q); };
    const b0 = new T.Shape(); ret(b0, ini, fim, -8, 8);
    faz(new T.ExtrudeGeometry(s, { depth: cm(e), bevelEnabled: false }), 'cheia');
    if (!c.soInteiras) { faz(new T.ExtrudeGeometry(b0, { depth: cm(e), bevelEnabled: false }), 'baixa'); faz(new T.ExtrudeGeometry(m, { depth: cm(e), bevelEnabled: false }), 'meia'); }
    // medidas em metros para o modo das paredes. Fica fora de userData, que iria parar no GLB.
    o.muro = { nx, nz, giro, H: cm(H), cor: c.parede, r: nx ? [x, ini, x + e, fim].map(cm) : [ini, z, fim, z + e].map(cm), dentro: [0, cm(nx ? D : W)], vaos: vaos.filter(v => v[0] === giro).map(v => [Math.max(v[1], ini + 1), Math.min(v[2], fim - 1), Math.max(v[3], 0), Math.min(v[4], H - 1)].map(cm)).filter(v => v[1] > v[0] && v[3] > v[2]) };
    o.userData = { nx, nz, giro, comp: fim - ini, pe: nx ? [cm(x + e / 2), -.035, cm((ini + fim) / 2)] : [cm((ini + fim) / 2), -.035, cm(z + e / 2)] }; g.add(o); alturaParede(o, 0);
  }
  return g;
}
// 0 cheia, 1 baixa, 2 cortada
export function alturaParede(o, qual) { o.children.forEach((q, i) => { q.visible = i === qual; }); }
// Junta as peças de mesmo material, para a casa inteira ser desenhada com poucas chamadas
export function compacta(g, fixa) {
  g.updateMatrixWorld(true); const por = new Map(), inv = g.matrixWorld.clone().invert(); g.traverse(o => { if (o.isMesh) { const k = [o.material.uuid, o.castShadow, o.receiveShadow, Object.keys(o.geometry.attributes).includes('color')].join(); por.has(k) || por.set(k, []); por.get(k).push(o); } });
  const r = new T.Group(); r.name = g.name; Object.assign(r.userData, g.userData);
  for (const l of por.values()) {
    if (Array.isArray(l[0].material) || l.some(o => o.isInstancedMesh)) return g;
    const b = junta(l, inv, fixa && !g.name);      // os vértices só são calculados quando alguém os lê (lod.js)
    b.userData.fixa = !!fixa; const q = new T.Mesh(b, l[0].material); q.castShadow = l[0].castShadow; q.receiveShadow = l[0].receiveShadow; q.renderOrder = l[0].renderOrder; r.add(q);
  }
  g.traverse(o => { if (o.geometry && !o.geometry.userData.fixa) o.geometry.dispose(); }); return r;
}

/* ---------- Modo das paredes ---------- */
// Uma escolha só, que vale para o editor, o quarteirão e o jogo e fica gravada no navegador. ?paredes=inteiras no endereço fixa o modo sem gravar.
export const MODOS_PAREDE = [['inteiras', 'Inteiras', 'Todas até em cima'], ['automatico', 'Automático', 'Baixam só as que tapam o cômodo'], ['cortadas', 'Cortadas', 'As da frente somem ou ficam pela metade'], ['baixas', 'Baixas', 'Só o rodapé, para ver a planta']];
const CHAVE_PAREDE = 'editor-paredes-v1', ehModo = m => MODOS_PAREDE.some(x => x[0] === m), ouvintes = new Set();
let modo = 'automatico'; try { modo = [new URLSearchParams(location.search).get('paredes'), localStorage.getItem(CHAVE_PAREDE)].find(ehModo) || modo; } catch { }
export const modoParede = () => modo, aoMudarParede = f => { ouvintes.add(f); };
export function mudaParede(m) { if (!ehModo(m) || m === modo) return; modo = m; try { localStorage.setItem(CHAVE_PAREDE, m); } catch { } for (const f of ouvintes) f(m); }
export const proximaParede = () => { const i = MODOS_PAREDE.findIndex(x => x[0] === modo), n = MODOS_PAREDE[(i + 1) % MODOS_PAREDE.length]; mudaParede(n[0]); return n[1]; };

// Tamanho do trecho de a até b que fica dentro do contorno convexo p
export function trecho(a, b, p) { let u = 0, v = 1; const dx = b[0] - a[0], dz = b[1] - a[1], s = Math.sign(p.reduce((m, q, i) => { const e = p[(i + 1) % p.length]; return m + q[0] * e[1] - e[0] * q[1]; }, 0)); for (let i = 0; i < p.length; i++) { const q = p[i], e = p[(i + 1) % p.length], nx = -(e[1] - q[1]) * s, nz = (e[0] - q[0]) * s, k = (a[0] - q[0]) * nx + (a[1] - q[1]) * nz, m = dx * nx + dz * nz; if (Math.abs(m) < 1e-9) { if (k < 0) return 0; } else if (m > 0) u = Math.max(u, -k / m); else v = Math.min(v, -k / m); if (u >= v) return 0; } return (v - u) * Math.hypot(dx, dz); }
// Área do chão tapada por algo de altura até d / 1,42: o retângulo r esticado d metros na direção da câmera
export function sombraDe([x0, z0, x1, z1], f, d) { const X = f[0] * d, Z = f[1] * d, sx = X > 0, sz = Z > 0, a = sx ? x0 : x1, b = sx ? x1 : x0, e = sz ? z0 : z1, g = sz ? z1 : z0; return [[a, e], [b, e], [b + X, e + Z], [b + X, g + Z], [a + X, g + Z], [a, g]]; }
export const LADOS = { 0: ([a, b, e]) => [[a, b], [e, b]], 180: ([a, , e, g]) => [[a, g], [e, g]], 90: ([a, b, , g]) => [[a, b], [a, g]], 270: ([, b, e, g]) => [[e, b], [e, g]] };
// Paredes que ficam entre a câmera (direção f) e os cômodos olhados. salas: [{ id, r: [x0, z0, x1, z1] }] em metros; alvos: uma parte delas.
export function paredesNaFrente(salas, alvos, f) {
  const areas = alvos.map(({ r: [a, b, c, d] }) => sombraDe([a + .2, b + .2, c - .2, d - .2], f, 3.4)), perto = alvos.map(({ r: [a, b, c, d] }) => [Math.min(a, a + f[0] * 3.4), Math.min(b, b + f[1] * 3.4), Math.max(c, c + f[0] * 3.4), Math.max(d, d + f[1] * 3.4)]), baixas = new Set(), linhas = [];
  for (const s of salas) for (const k of [0, 90, 180, 270]) { const l = LADOS[k](s.r), [[a, b], [c, d]] = l; if (areas.some((p, i) => { const q = perto[i]; return a < q[2] && c > q[0] && b < q[3] && d > q[1] && trecho(a === c ? [a, b] : l[0], l[1], p) > .3; })) { baixas.add(`${s.id}:${k}`); linhas.push(l); } }
  return { baixas, linhas, areas };
}
// Um pedaço da fachada, de a até b, acompanha a parede de dentro e também baixa quando é ele que tapa
export function fachadaNaFrente(a, b, { linhas, areas }) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return linhas.some(l => { const [u, v] = l.map(q => (q[0] - a[0]) * t[0] + (q[1] - a[1]) * t[1]), [d, e] = l.map(q => Math.abs((q[0] - a[0]) * t[1] - (q[1] - a[1]) * t[0])); return d < .4 && e < .4 && Math.min(L, Math.max(u, v)) - Math.max(0, Math.min(u, v)) > Math.min(.3, L * .4); }) || areas.some(p => trecho(a, b, p) > Math.min(.3, L * .4));
}

// Sobe e baixa paredes sem refazer malhas. Cada item da lista é { chave, H, objs: [{ o, y, b }], paredes } e anda sozinho: os objs (a parede alta e o que está
// preso nela) encolhem até o piso b, e o que fica é uma parede baixa com a capa clara. As paredes baixas, as capas e os rodapés do andar todo são duas malhas instanciadas.
const BAIXA = .11, CAPA = .014, RODAPE = .07, TEMPO = 210, menosMovimento = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') || {};
let caixaUm, matCapa, matPe;
export class Muros {
  constructor(lista, mexeu = () => { }) {
    this.g = new T.Group(); this.g.name = 'rodapes'; this.mexeu = mexeu; this.fixos = lista; this.soltos = []; this.presos = []; this.por = new Map(); this.vivo = true; this.pedido = 0; this.antes = 0; this.hit = { d: 0, chave: '', x: 0, z: 0 };
    let nc = 0, np = 0; for (const w of lista) { w.v = w.alvo = 1; w.presos = []; w.paredes ||= []; this.por.set(w.chave, w); for (const m of w.paredes) this.parte(m), m.ic = nc, m.ip = np, nc += m.cheios.length * 2 + m.portas.length, np += m.cheios.length + m.portas.length; }
    caixaUm ||= new T.BoxGeometry(1, 1, 1); matCapa ||= Object.assign(new T.MeshStandardMaterial({ color: '#f3efe6', roughness: .8 }), { name: 'Capa da parede' }); matPe ||= Object.assign(new T.MeshStandardMaterial({ roughness: .92 }), { name: 'Parede baixa' });
    const faz = (m, n) => { const geo = caixaUm.clone(), q = new T.InstancedMesh(geo, m, Math.max(1, n)); q.count = n; q.frustumCulled = false; q.receiveShadow = true; q.instanceMatrix.array.fill(0); q.raycast = () => { }; geo.addEventListener('dispose', () => { this.vivo = false; cancelAnimationFrame(this.pedido); q.dispose(); }); this.g.add(q); return q; };
    this.capas = faz(matCapa, nc); this.pes = faz(matPe, np); const c = new T.Color(); for (const w of lista) for (const m of w.paredes) { c.set((estilo.materiais[m.cor] || estilo.materiais.grafite).cor); for (let i = 0; i < m.cheios.length + m.portas.length; i++) this.pes.setColorAt(m.ip + i, c); }
    for (const w of lista) this.aplica(w);
  }
  // Divide a parede entre as portas, que vão até o chão, e os trechos cheios
  parte(m) {
    m.eixo = m.nx ? 1 : 0; const fim = m.r[m.eixo + 2]; let u = m.r[m.eixo]; m.cheios = []; m.portas = [];
    for (const [a, b] of m.vaos.filter(v => v[2] < BAIXA).sort((p, q) => p[0] - q[0])) { const a0 = m.deslize ? a + m.deslize[m.eixo] : a, b0 = m.deslize ? b + m.deslize[m.eixo] : b; if (b0 <= u) continue; if (a0 > u) m.cheios.push([u, a0]); m.portas.push([Math.max(u, a0), b0]); u = b0; } if (u < fim) m.cheios.push([u, fim]);
  }
  caixa(q, i, m, a, b, y0, y1, fora) {
    const t = q.instanceMatrix.array, k = i * 16, e = m.eixo; if (y1 <= y0 || b <= a) { t.fill(0, k, k + 16); return; } let c = m.r[1 - e], d = m.r[3 - e]; if (fora) { const f = m.nx + m.nz > 0 ? d : c; c = Math.min(f, f + fora * (m.nx + m.nz)); d = c + fora; }
    t[k] = e ? d - c : b - a; t[k + 5] = y1 - y0; t[k + 10] = e ? b - a : d - c; t[k + 12] = e ? (c + d) / 2 : (a + b) / 2; t[k + 13] = (y0 + y1) / 2; t[k + 14] = e ? (a + b) / 2 : (c + d) / 2; t[k + 15] = 1;
  }
  aplica(w) {
    const e = w.v * w.v * (3 - 2 * w.v), topo = BAIXA + (w.H - BAIXA) * e, s = w.paredes.length ? topo / w.H : .02 + .98 * e; for (const l of [w.objs, w.presos]) for (const q of l) { q.o.scale.y = s; q.o.position.y = q.b + (q.y - q.b) * s; q.o.visible = w.v > 0; }
    if (w.decoracao) w.decoracao.visible = w.v === 1;
    // A malha inteira começa 8 cm abaixo do piso. Durante a transição
    // feche só a faixa que a escala descobriu. Sobrepor duas faces na
    // mesma profundidade causava cintilação na base.
    const pe = w.v > 0 ? -.08 * s : this.g.visible ? BAIXA : .01;
    for (const m of w.paredes) {
      let i = m.ic, j = m.ip; for (const [a, b] of m.cheios) { this.caixa(this.capas, i++, m, a, b, topo, topo + CAPA); this.caixa(this.capas, i++, m, Math.max(a, m.ponta0), Math.min(b, m.ponta1), 0, RODAPE, .008); this.caixa(this.pes, j++, m, a, b, -.08, pe); }
      for (const [a, b] of m.portas) { this.caixa(this.capas, i++, m, a, b, topo, w.v > 0 ? topo + CAPA : topo); this.caixa(this.pes, j++, m, a, b, -.08, Math.min(0, pe)); }
    } this.capas.instanceMatrix.needsUpdate = this.pes.instanceMatrix.needsUpdate = true;
  }
  // O que segue uma parede mas é refeito à parte, como portas e móveis: [{ chave, o, y, b }]
  prende(l) { for (const q of this.presos) { q.o.scale.y = 1; q.o.position.y = q.y; } for (const w of this.fixos) w.presos.length = 0; this.presos = l; for (const q of l) { const w = this.por.get(q.chave); if (w) w.presos.push(q); } for (const w of this.fixos) if (w.presos.length) this.aplica(w); }
  // Pedaços que baixam por conta própria e não têm parede baixa, como a fachada
  junta(l) { for (const w of this.soltos) this.por.delete(w.chave); this.soltos = l; for (const w of l) { w.v = w.alvo = 1; w.presos = []; w.paredes = []; this.por.set(w.chave, w); } }
  // baixa(chave) diz quem deve ficar baixa. ja: sem transição.
  poe(baixa, ja) {
    const mudouCorte = this.corte !== !this.g.visible;
    this.corte = !this.g.visible;
    let anda = false; ja ||= menosMovimento.matches; for (const w of this.por.values()) { const a = baixa(w.chave) ? 0 : 1; if (a === w.alvo && (!ja || w.v === a)) { if (mudouCorte && !w.v) this.aplica(w); continue; } w.alvo = a; if (ja) { w.v = a; this.aplica(w); } anda = true; }
    if (!anda) return; if (ja) this.mexeu(true); else if (!this.pedido) { this.antes = 0; this.pedido = requestAnimationFrame(this.passo); }
  }
  passo = agora => {
    this.pedido = 0; if (!this.vivo) return; const d = Math.min(110, agora - (this.antes || agora - 16)) / TEMPO; this.antes = agora; let falta = false;
    for (const w of this.por.values()) if (w.v !== w.alvo) { w.v = w.alvo ? Math.min(1, w.v + d) : Math.max(0, w.v - d); if (w.v !== w.alvo) falta = true; this.aplica(w); } this.mexeu(!falta); if (falta) this.pedido = requestAnimationFrame(this.passo);
  };
  // Continua de onde o conjunto anterior estava, para refazer as paredes no meio de um arraste sem pular
  herda(m) { for (const w of this.fixos) { const a = m.por.get(w.chave); if (a && a.v !== w.v) { w.v = a.v; w.alvo = a.alvo; this.aplica(w); } } }
  altura(chave) { return this.por.get(chave)?.v ?? 1; }
  // Primeira parede em pé no caminho do raio: o que está atrás dela não pode ser clicado. Portas e janelas deixam passar.
  acerta({ origin: o, direction: d }) {
    const p = this.g.parent?.position, ox = o.x - (p?.x || 0), oy = o.y - (p?.y || 0), oz = o.z - (p?.z || 0); let melhor = Infinity; const h = this.hit;
    for (const w of this.fixos) if (w.alvo && w.v > 0) for (const m of w.paredes) {
      const r = m.r, ax = (r[0] - ox) / d.x, bx = (r[2] - ox) / d.x, ay = -oy / d.y, by = (m.H - oy) / d.y, az = (r[1] - oz) / d.z, bz = (r[3] - oz) / d.z, t0 = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)), t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz)); if (!(t1 > Math.max(t0, 0)) || t0 >= melhor || t0 < 0) continue;
      let passa = false; const s = m.deslize ? m.deslize[m.eixo] : 0; for (const t of [t0, t1]) { const u = (m.eixo ? oz + d.z * t : ox + d.x * t) - s, y = oy + d.y * t; for (const v of m.vaos) if (u > v[0] && u < v[1] && y > v[2] && y < v[3]) { passa = true; break; } if (passa) break; }
      if (!passa) { melhor = t0; h.chave = w.chave; }
    } if (melhor === Infinity) return null; h.d = melhor; h.x = o.x + d.x * melhor; h.z = o.z + d.z * melhor; return h;
  }
}
// Parede de um cômodo que está em (x, z), em metros, pronta para a lista de Muros
export const muroEm = (o, x = 0, z = 0) => { const m = o.muro, r = m.r, d = [x, z], e = m.nx ? 1 : 0; return { ...m, r: [r[0] + x, r[1] + z, r[2] + x, r[3] + z], deslize: d, ponta0: m.dentro[0] + d[e], ponta1: m.dentro[1] + d[e] }; };

/* ---------- Botão "Paredes" ---------- */
// Um cômodo em miniatura, com as paredes de trás e as da frente na altura de cada modo
const desenhoParede = m => { const sobe = (h, y0) => `M3 15V${15 - h}L12 ${y0 - h}L21 ${15 - h}V15L12 ${y0}Z`, t = m === 'baixas' ? 1.6 : 7.5, f = { inteiras: 7.5, automatico: 1.6, cortadas: 3.6, baixas: 1.6 }[m]; return `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="${sobe(t, 10.5)}" fill="currentColor" fill-opacity=".16"/><path d="${sobe(f, 19.5)}" fill="currentColor" fill-opacity=".5"/></svg>`; };
export function menuParedes(b) {
  const d = document, m = d.createElement('div'), ops = []; m.className = 'pmenu'; m.id = b.id + '-menu'; m.hidden = true; m.setAttribute('role', 'menu'); m.ariaLabel = 'Altura das paredes'; b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-controls', m.id);
  const abre = (v, volta) => { m.hidden = !v; b.ariaExpanded = String(v); if (v) ops.find(o => o.value === modo).focus({ preventScroll: true }); else if (volta) b.focus({ preventScroll: true }); };
  const mostra = () => { const n = MODOS_PAREDE.find(x => x[0] === modo)[1]; b.innerHTML = desenhoParede(modo) + '<span>Paredes</span>'; b.ariaLabel = 'Paredes: ' + n; b.title = 'Paredes: ' + n; for (const o of ops) { o.ariaChecked = String(o.value === modo); o.tabIndex = o.value === modo ? 0 : -1; } };
  for (const [v, nome, dica] of MODOS_PAREDE) { const o = d.createElement('button'), t = d.createElement('span'), s = d.createElement('small'); o.type = 'button'; o.value = v; o.setAttribute('role', 'menuitemradio'); o.innerHTML = desenhoParede(v); t.textContent = nome; s.textContent = dica; t.append(s); o.append(t); o.onclick = () => { mudaParede(v); abre(false, true); if (d.body.classList.contains('jogando')) b.blur(); }; ops.push(o); m.append(o); }
  b.onclick = () => abre(m.hidden);
  // As teclas do menu não chegam ao editor nem ao jogo
  m.onkeydown = e => { const i = ops.indexOf(d.activeElement), n = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: ops.length - 1 }[e.key]; if (n !== undefined) { e.preventDefault(); ops[(n + ops.length) % ops.length].focus(); } else if (e.key === 'Escape') abre(false, true); else if (e.key === 'Tab') return abre(false); e.stopPropagation(); };
  b.onkeydown = e => { if (e.code === 'Space' || e.code === 'Enter') e.stopPropagation(); else if (e.key === 'Escape' && !m.hidden) { e.stopPropagation(); abre(false); } };
  addEventListener('pointerdown', e => { if (!m.hidden && !m.contains(e.target) && !b.contains(e.target)) abre(false); }, true);
  aoMudarParede(mostra); mostra(); abre(false); b.after(m);
}

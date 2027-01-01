import * as T from 'three';
import { GLTFExporter } from './vendor/GLTFExporter.js';
import { MODULOS, medidasDe, criarModulo, criarComodo, alturaParede, compacta, usarEstilo, estiloAtual, carregarAtlas, CENA_ATLAS, PARTES_ATLAS, GRUPOS, corDe, niveis, modoParede, mudaParede, aoMudarParede, menuParedes, paredesNaFrente, Muros, muroEm } from './modulos.js';
import { PRONTOS, GRUPOS_PRONTOS } from './prontos.js';
import { CASAS } from './casas.js';
import { comLeve } from './moveis.js';
import * as MODELOS from './modelos.js';
import { PREDIOS, ANDARES, PE, montaPredio, montaAndar } from './predios.js';
import { TEMAS, TIPOS, geraComodo, geraCasa, geraPredio } from './procedural.js';
import { ESTILOS, PISOS, PAREDES } from './estilo.js';

const $ = id => document.getElementById(id), CHAVE = 'editor-interiores-v2';
try { await carregarAtlas(t => { $('aviso').textContent = t + '…'; }); } catch (x) { $('aviso').textContent = 'Os móveis do Atlas não carregaram. Recarregue a página.'; throw x; }
await MODELOS.iniciar();
const atlas = () => ({ versao: 3, estilo: 'atlas', comodo: { largura: 378, profundidade: 256, altura: 269, piso: 'carvalho', parede: 'cimento' }, objetos: copia(CENA_ATLAS) });
let estado, sel = null, passado = [], futuro = [], grade = true;
const copia = o => JSON.parse(JSON.stringify(o)), acha = id => estado.objetos.find(o => o.id === id);
const filhos = o => estado.objetos.filter(p => p.sobre === o.id), limita = (v, a, b) => Math.min(b, Math.max(a, v));
const novoId = () => { let n = 1; while (acha('o' + n)) n++; return 'o' + n; };

// Posições de origem que mudaram quando os módulos cortados foram refeitos: [x, y, giro, elevação] antigos e [x, y, elevação] novos
const MUDOU = {"atlas-bancada-solda":[0,3.6,0,0,0,3.5,0],"atlas-controle-1":[-66.9,6.4,0,0,-66.9,6.3,0],"atlas-bancada-oficina":[26.0,128.0,90,0,26.1,128.0,0],"atlas-aereo-oficina":[30.0,130.0,90,214.9,30.0,130.5,214.9],"atlas-aereo-mesa":[348.0,130.0,270,214.9,348.0,130.5,214.9],"atlas-aereo-tv":[189.0,32.5,0,214.9,189.0,25.0,214.9],"atlas-aereo-ar-1":[84.5,225.5,180,214.9,93.5,233.5,214.9],"atlas-aereo-ar-2":[294.5,225.5,180,214.9,285.5,233.5,214.9],"atlas-canto-1":[22.0,233.5,180,195.6,31.0,232.5,195.6],"atlas-canto-2":[22.0,24.5,0,195.6,31.0,26.0,195.6],"atlas-canto-3":[356.0,24.5,0,213.0,347.0,26.0,213.0],"atlas-canto-4":[356.0,233.5,180,213.0,347.0,232.5,213.0]};
// Uma casa tem estado.salas; cada objeto guarda a sala em que está e a posição dentro dela. Um cômodo avulso é tratado como uma única sala.
// Um prédio tem estado.predio = { tipos, pilha, andar }: pilha diz o tipo de cada andar, de baixo para cima. O andar aberto fica em estado.salas e estado.objetos.
let foco = null, apto = null, soAndar = false;
const predio = () => estado.predio, tipoAtual = () => estado.predio.tipos[estado.predio.pilha[estado.predio.andar]];
const inteiro = () => !!estado.predio && !foco && apto === null;           // nada aberto: mostra o prédio até o andar atual
const nomeAndar = (k, p = estado.predio) => p.tipos[p.pilha[k]].terreo ? 'Térreo' : `${k + (p.tipos[p.pilha[0]].terreo ? 0 : 1)}º andar`;
const nomeApto = (ap, k = estado.predio.andar) => `Apto ${k + (estado.predio.tipos[estado.predio.pilha[0]].terreo ? 0 : 1)}${String(ap).padStart(2, '0')}`;
function vaiAndar(k) {
  const p = estado.predio; if (!p || k < 0 || k >= p.pilha.length) return; cancela(); const de = p.pilha[p.andar], para = p.pilha[k];
  if (de !== para) { Object.assign(p.tipos[de], { salas: estado.salas, objetos: estado.objetos }); const t = p.tipos[para]; estado.salas = t.salas; estado.objetos = t.objetos; delete t.salas; delete t.objetos; }
  p.andar = k; foco = apto = sel = null; sincroniza(); guarda(); ficha(); botoes();
}
const casa = () => !!estado.salas, unica = () => ({ ...estado.comodo, id: '', x: 0, y: 0 }), salas = () => estado.salas || [unica()];
const salaDe = o => { while (o.sobre) o = acha(o.sobre); return estado.salas ? estado.salas.find(s => s.id === o.sala) : unica(); };
const salasAbertas = () => foco ? estado.salas.filter(s => s.id === foco) : apto !== null ? estado.salas.filter(s => s.ap === apto) : salas();
const contorno = l => { const x = Math.min(...l.map(s => s.x)), y = Math.min(...l.map(s => s.y)); return { x, y, largura: Math.max(...l.map(s => s.x + s.largura)) - x, profundidade: Math.max(...l.map(s => s.y + s.profundidade)) - y }; };
function salaEm(x, y) { let r, melhor = 1e9; for (const s of salasAbertas()) { const d = Math.max(s.x - x, x - s.x - s.largura, 0) + Math.max(s.y - y, y - s.y - s.profundidade, 0); if (d < melhor) { melhor = d; r = s; } } return r; }
const poeSala = (o, s) => { if (estado.salas) o.sala = s.id; };
function atualiza(e) {
  for (const o of e.versao < 3 ? e.objetos : []) { const m = Object.hasOwn(MUDOU, o?.modulo) && MUDOU[o.modulo]; if (m && Math.abs(o.x - m[0]) < .06 && Math.abs(o.y - m[1]) < .06 && o.giro === m[2] && Math.abs((o.elevacao || 0) - m[3]) < .06) { o.x = m[4]; o.y = m[5]; if (m[6]) o.elevacao = m[6]; } }
}
/* ---------- Leitura segura de arquivos ---------- */
function limpar(e) {
  if (!e || typeof e !== 'object' || !e.comodo || !Array.isArray(e.objetos)) throw Error('formato');
  e = copia(e); atualiza(e);
  const n = (v, a, b, p) => Number.isFinite(v) ? limita(v, a, b) : p, c = e.comodo, r = {
    versao: 3, estilo: Object.hasOwn(ESTILOS, e.estilo) ? e.estilo : 'atlas',
    comodo: { largura: n(c.largura, 200, e.salas ? 6000 : 800, 378), profundidade: n(c.profundidade, 200, e.salas ? 6000 : 800, 256), altura: n(c.altura, 220, 350, 250), piso: PISOS.includes(c.piso) ? c.piso : 'carvalho', parede: PAREDES.includes(c.parede) ? c.parede : 'areia' }, objetos: []
  };
  if (Array.isArray(e.salas)) {
    const vistas = new Set(); r.salas = [];
    for (const s of e.salas.slice(0, 160)) {
      if (!s || typeof s.id !== 'string' || !/^[\w-]{1,40}$/.test(s.id) || vistas.has(s.id)) continue; vistas.add(s.id);
      r.salas.push({ id: s.id, nome: String(s.nome || 'Cômodo').slice(0, 40), x: n(s.x, -6000, 6000, 0), y: n(s.y, -6000, 6000, 0), largura: n(s.largura, 80, 6000, 300), profundidade: n(s.profundidade, 80, 6000, 300), piso: PISOS.includes(s.piso) ? s.piso : 'carvalho', parede: PAREDES.includes(s.parede) ? s.parede : 'areia', ...(Number.isInteger(s.ap) && s.ap >= 0 && s.ap < 100 && { ap: s.ap }) });
    }
    if (!r.salas.length) throw Error('formato'); if (typeof e.nome === 'string') r.nome = e.nome.slice(0, 60);
  }
  const ids = new Set();
  for (const o of e.objetos.slice(0, 3000)) {
    if (!o || !Object.hasOwn(MODULOS, o.modulo) || typeof o.id !== 'string' || !/^[\w-]{1,40}$/.test(o.id) || ids.has(o.id)) continue;
    ids.add(o.id);
    const M = MODULOS[o.modulo], q = { id: o.id, modulo: o.modulo, x: n(o.x, -6000, 6000, 100), y: n(o.y, -6000, 6000, 100), giro: ((Math.round(n(o.giro, -3600, 3600, 0) / 90) * 90) % 360 + 360) % 360, medidas: {}, materiais: {} };
    if (M.elevacao) q.elevacao = n(o.elevacao, 0, 300, M.elevacao); if (Number.isInteger(o.nivel) && o.nivel >= 0) q.nivel = Math.min(9, o.nivel);
    for (const [k, [a, b]] of Object.entries(M.limites || {})) if (Number.isFinite(o.medidas?.[k])) q.medidas[k] = limita(o.medidas[k], a, b);
    for (const [k, s] of Object.entries(M.materiais)) if (s[2].includes(o.materiais?.[k])) q.materiais[k] = o.materiais[k];
    if (M.apoio === 'superficie' && typeof o.sobre === 'string') q.sobre = o.sobre;
    if (r.salas && !q.sobre) { if (!r.salas.some(s => s.id === o.sala)) continue; q.sala = o.sala; }
    r.objetos.push(q);
  }
  const por = Object.fromEntries(r.objetos.map(o => [o.id, o]));
  r.objetos = r.objetos.filter(o => !o.sobre || (Object.hasOwn(por, o.sobre) && MODULOS[por[o.sobre].modulo].superficie && niveis(por[o.sobre])[o.nivel || 0]));
  if (r.salas && e.predio && Array.isArray(e.predio.tipos) && Array.isArray(e.predio.pilha)) {
    const p = e.predio, tipos = p.tipos.slice(0, 40), pilha = p.pilha.filter(i => Number.isInteger(i) && i >= 0 && i < tipos.length).slice(0, 40), andar = Math.round(n(p.andar, 0, pilha.length - 1, 0));
    if (pilha.length) r.predio = { andar, pilha, tipos: tipos.map((t, i) => { const b = { nome: String(t?.nome || 'Andar').slice(0, 80), terreo: !!t?.terreo }; if (i === pilha[andar]) return b; const l = limpar({ versao: 3, comodo: e.comodo, salas: t?.salas || [], objetos: t?.objetos || [] }); return { ...b, salas: l.salas, objetos: l.objetos }; }) };
  }
  return r;
}

/* ---------- Geometria do cômodo, em cm ---------- */
const roda = (x, y, g) => { const c = Math.round(Math.cos(g * Math.PI / 180)), s = Math.round(Math.sin(g * Math.PI / 180)); return [x * c + y * s, -x * s + y * c]; };
const area = o => niveis(acha(o.sobre))[o.nivel || 0];
const prende = (v, h, a, b) => h * 2 > b - a ? (a + b) / 2 : limita(v, a + h, b - h);
// Posição que o móvel ocupa no Atlas. As peças do Atlas se encostam e se cruzam alguns milímetros nela.
const noAtlas = o => !estado.salas && MODULOS[o.modulo].atlas && CENA_ATLAS.find(c => c.modulo === o.modulo && Math.abs(c.x - o.x) < .06 && Math.abs(c.y - o.y) < .06 && c.giro === o.giro && Math.abs((c.elevacao || 0) - (o.elevacao || 0)) < .06 && (c.nivel || 0) === (o.nivel || 0) && !c.sobre === !o.sobre && (!c.sobre || (acha(o.sobre)?.modulo === 'atlas-' + c.sobre)));
const deTudo = o => !!noAtlas(o) && (!o.sobre || !!noAtlas(acha(o.sobre)));
function mundo(o) {
  if (o.sobre) { const p = acha(o.sobre), m = mundo(p), [x, y] = roda(o.x, o.y, m.giro); return { x: m.x + x, y: m.y + y, z: m.z + area(o)[4], giro: (m.giro + o.giro) % 360 }; }
  const S = salaDe(o); return { x: S.x + o.x, y: S.y + o.y, z: MODULOS[o.modulo].apoio === 'teto' ? estado.comodo.altura - medidasDe(o).altura : o.elevacao || 0, giro: o.giro };
}
function meio(o, giro = mundo(o).giro) { const d = medidasDe(o); return giro % 180 ? [d.profundidade / 2, d.largura / 2] : [d.largura / 2, d.profundidade / 2]; }
function caixas(o) {
  const m = mundo(o), d = medidasDe(o), M = MODULOS[o.modulo];
  const l = M.caixas ? M.caixas(d) : [[-d.largura / 2, d.largura / 2, 0, d.altura, -d.profundidade / 2, d.profundidade / 2]];
  return l.map(([a, b, c, e, f, g]) => { const [x1, y1] = roda(a, f, m.giro), [x2, y2] = roda(b, g, m.giro); return [m.x + Math.min(x1, x2), m.x + Math.max(x1, x2), m.z + c, m.z + e, m.y + Math.min(y1, y2), m.y + Math.max(y1, y2)]; });
}
const F = .4, bate = (a, b) => a[0] < b[1] - F && b[0] < a[1] - F && a[2] < b[3] - F && b[2] < a[3] - F && a[4] < b[5] - F && b[4] < a[5] - F;
const limites = o => { const m = mundo(o), [hx, hy] = meio(o); return [m.x - hx, m.x + hx, m.z, m.z + medidasDe(o).altura, m.y - hy, m.y + hy]; };
let sobrepor = false;
// Portas, passagens e janelas em coordenadas da casa: [parede, plano, início, fim, base, topo, sala]
const aberturas = () => estado.objetos.filter(o => MODULOS[o.modulo].apoio === 'abertura').map(o => { const m = mundo(o), S = salaDe(o), h = medidasDe(o).largura / 2, c = m.giro % 180 ? m.y : m.x; return [m.giro, plano0(S, m.giro), c - h, c + h, m.z, m.z + medidasDe(o).altura, S.id]; });
const plano0 = (S, g) => g === 0 ? S.y : g === 90 ? S.x : g === 180 ? S.y + S.profundidade : S.x + S.largura;
// Vãos que cortam as paredes de uma sala, contando as portas que pertencem à sala vizinha
function vaosDe(S, lista = aberturas()) {
  const r = [];
  for (const [g, p, a, b, c0, c1, id] of lista) {
    const gg = id === S.id ? g : (g + 180) % 360; if (id !== S.id && Math.abs(Math.abs(plano0(S, gg) - p) - 10) > 3) continue; if (id !== S.id && (gg === 0 || gg === 90 ? plano0(S, gg) < p : plano0(S, gg) > p)) continue;
    const o = gg % 180 ? S.y : S.x, max = gg % 180 ? S.profundidade : S.largura; if (b - o < 2 || a - o > max - 2) continue; r.push([gg, a - o, b - o, c0, c1, id !== S.id]);
  }
  return r;
}
// Faixa que precisa ficar livre em frente às portas da sala vizinha
const doOutroLado = S => vaosDe(S).filter(v => v[5]).map(([g, a, b, c0, c1]) => { const f = 12; return g === 0 ? [S.x + a, S.x + b, c0, c1, S.y, S.y + f] : g === 180 ? [S.x + a, S.x + b, c0, c1, S.y + S.profundidade - f, S.y + S.profundidade] : g === 90 ? [S.x, S.x + f, c0, c1, S.y + a, S.y + b] : [S.x + S.largura - f, S.x + S.largura, c0, c1, S.y + a, S.y + b]; });
function cabe(o, porSala) {
  const C = salaDe(o), H = estado.comodo.altura, fam = [o, ...filhos(o)], ids = new Set(fam.map(f => f.id)), ab = MODULOS[o.modulo].apoio === 'abertura';
  // Ao conferir a planta toda, os limites dos móveis e os vãos são os mesmos para cada objeto da sala.
  const sala = porSala?.get(C.id) || {}; porSala?.set(C.id, sala);
  const vizinhas = estado.salas && !ab && !sobrepor ? (sala.vaos ||= doOutroLado(C)) : [];
  const todos = sala.todos ||= estado.objetos.filter(p => !estado.salas || salaDe(p) === C).map(p => ({ p, l: limites(p), casa: deTudo(p), cs: null }));
  for (const f of fam) {
    const eu = todos.find(t => t.p === f) || { p: f, l: limites(f), casa: deTudo(f) }, l = eu.l;
    if (l[0] < C.x - F || l[1] > C.x + C.largura + F || l[4] < C.y - F || l[5] > C.y + C.profundidade + F || l[3] > H + F) return false;
    if (f.sobre && !noAtlas(f)) { const [lx, ly] = meio(f, f.giro), a = area(f); if (f.x - lx < a[0] - F || f.x + lx > a[1] + F || f.y - ly < a[2] - F || f.y + ly > a[3] + F) return false; }
    if (sobrepor) continue;
    if (!MODULOS[f.modulo].livre && vizinhas.some(b => bate(b, l) && caixas(f).some(a => bate(a, b)))) return false;
    for (const t of todos) {
      const p = t.p; if (p === f || p.id === f.sobre || p.sobre === f.id || (ids.has(p.id) && !(f.sobre && p.sobre === f.sobre))) continue;
      if (MODULOS[f.modulo].livre || MODULOS[p.modulo].livre) continue;
      if ((eu.casa && t.casa) || (f.sobre && f.sobre === p.sobre && noAtlas(f) && noAtlas(p)) || !bate(l, t.l)) continue;
      eu.cs ||= caixas(f); t.cs ||= caixas(p); if (t.cs.some(b => bate(b, l) && eu.cs.some(a => bate(a, b)))) return false;
    }
  }
  return true;
}
// Perto do lugar original, o móvel do Atlas volta exatamente para ele
function ima(o) {
  if (!MODULOS[o.modulo].atlas || !grade || estado.salas) return;
  for (const c of CENA_ATLAS) if (c.modulo === o.modulo && c.giro === o.giro && !c.sobre === !o.sobre && (c.nivel || 0) === (o.nivel || 0) && (!c.sobre || acha(o.sobre).modulo === 'atlas-' + c.sobre) && Math.abs((c.elevacao || 0) - (o.elevacao || 0)) < .06 && Math.hypot(c.x - o.x, c.y - o.y) < 12) { o.x = c.x; o.y = c.y; }
}
const daParede = o => ['parede', 'abertura'].includes(MODULOS[o.modulo].apoio), suspenso = o => daParede(o) || MODULOS[o.modulo].apoio === 'alto';
const passo = livre => livre || !grade ? 1 : 10;
// Alinha uma faixa [centro ± meia] à grade, às pontas do cômodo e aos vizinhos do mesmo tipo
function encaixa(c, h, max, livre, vizinhos) {
  if (h * 2 > max) return max / 2;
  if (!livre && grade) {
    for (const [a, b] of vizinhos) { if (Math.abs(c - h - b) < 15) return limita(b + h, h, max - h); if (Math.abs(c + h - a) < 15) return limita(a - h, h, max - h); if (Math.abs(c - h - a) < 8) return limita(a + h, h, max - h); }
    if (c - h < 15) return h; if (c + h > max - 15) return max - h;
  }
  const s = passo(livre); return limita(Math.round((c - h) / s) * s + h, h, max - h);
}
function vizinhos(o, eixo) {
  const [ox, oy] = meio(o), m = mundo(o), r = [], S = salaDe(o), dx = S.x, dy = S.y;
  for (const p of estado.objetos) {
    if (p === o || p.sobre || p.sala !== o.sala || (p.modulo !== o.modulo && (!MODULOS[p.modulo].grupo || MODULOS[p.modulo].grupo !== MODULOS[o.modulo].grupo || MODULOS[p.modulo].apoio !== MODULOS[o.modulo].apoio))) continue;
    const w = mundo(p), [hx, hy] = meio(p);
    if (daParede(o) && w.giro !== m.giro) continue;
    if (eixo === 'x' ? Math.abs(w.y - m.y) < hy + oy + 15 : Math.abs(w.x - m.x) < hx + ox + 15) r.push(eixo === 'x' ? [w.x - hx - dx, w.x + hx - dx] : [w.y - hy - dy, w.y + hy - dy]);
  }
  return r;
}
function assenta(o, x, y, livre, C = salaEm(x, y)) {           // piso, com x e y em coordenadas da casa
  poeSala(o, C); x -= C.x; y -= C.y; const [hx, hy] = meio(o); o.x = x; o.y = y;
  o.x = encaixa(x, hx, C.largura, livre, vizinhos(o, 'x')); o.y = encaixa(y, hy, C.profundidade, livre, vizinhos(o, 'y'));
}
function naParede(o, x, y, livre, C = salaEm(x, y), giros = girosVistos(C)) {
  poeSala(o, C); x -= C.x; y -= C.y; const dist = { 0: y, 90: x, 180: C.profundidade - y, 270: C.largura - x };
  o.giro = giros.reduce((a, b) => dist[b] < dist[a] ? b : a);
  const p = medidasDe(o).profundidade / 2; o.x = x; o.y = y;
  if (o.giro % 180) { o.x = o.giro === 90 ? p : C.largura - p; o.y = encaixa(y, meio(o)[1], C.profundidade, livre, vizinhos(o, 'y')); }
  else { o.y = o.giro ? C.profundidade - p : p; o.x = encaixa(x, meio(o)[0], C.largura, livre, vizinhos(o, 'x')); }
}

/* ---------- Cena ---------- */
const canvas = $('cena'), cena = new T.Scene(), cam = new T.OrthographicCamera(-1, 1, 1, -1, .1, 400);
let render;
try { render = new T.WebGLRenderer({ canvas, antialias: true }); } catch { $('aviso').textContent = 'Este navegador não conseguiu abrir o 3D. Ative a aceleração gráfica e recarregue.'; throw Error('sem WebGL'); }
render.shadowMap.enabled = true; render.shadowMap.autoUpdate = false; render.shadowMap.type = T.PCFShadowMap; 
const ceu = new T.HemisphereLight('#ffffff', '#b9b2a8', 2.1), sol = new T.DirectionalLight('#fff4e6', 1.7);
sol.castShadow = true; sol.shadow.mapSize.set(2048, 2048); sol.shadow.bias = -.0004; sol.shadow.normalBias = .015; sol.shadow.radius = 4;
Object.assign(sol.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: .1, far: 30 });
cena.add(ceu, sol, sol.target);
let comodo, chaveComodo = ''; const vistos = new Map();
const base = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
const arestas = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)), new T.LineBasicMaterial({ color: '#8deff0' }));
base.rotation.x = -Math.PI / 2; base.visible = arestas.visible = false; cena.add(base, arestas);
let linhas = null, quarto = 0, az = Math.PI / 4, zoom = 1, pan = new T.Vector2(), sujo = true;
const pintar = () => { sujo = true; }, sombras = () => { render.shadowMap.needsUpdate = true; };
const descarta = g => g.traverse(o => { if (o.geometry && !o.geometry.userData.fixa) o.geometry.dispose(); });

 // Objetos iguais dividem a mesma malha
const modelos = new Map();
function pega(o, leve = false) {
  const k = JSON.stringify([o.modulo, o.medidas, o.materiais, estado.estilo, leve]); let m = modelos.get(k);
  if (!m) { const faz = () => criarModulo({ ...o, id: 'x' }), g = leve ? comLeve(faz) : faz(); g.name = o.modulo; modelos.set(k, m = { g: compacta(g, true), n: 0 }); } m.n++; const c = m.g.clone(); c.userData.k = k; return c;
}
function larga(g) { const k = g.userData.k, m = modelos.get(k); if (m && !--m.n) { modelos.delete(k); m.g.traverse(o => o.geometry?.dispose()); } }
// Um modelo 3D acabou de chegar: troca as caixas provisórias pela malha
// Os modelos chegam aos poucos: redesenha em lotes e, nos prédios, uma vez só, quando todos chegarem
const chegaram = new Set(); let esperaLote = 0;
MODELOS.aoCarregar((id, falhou) => { if (falhou) fala(`O modelo "${falhou}" não carregou.`); else chegaram.add(id); clearTimeout(esperaLote); esperaLote = setTimeout(poeModelos, MODELOS.faltam() ? 200 : 0); });
function poeModelos() {
  if (!chegaram.size || (estado?.predio && MODELOS.faltam())) return; const eh = m => chegaram.has(MODULOS[m].arquivo);
  for (const [k, m] of modelos) if (eh(JSON.parse(k)[0])) { modelos.delete(k); m.g.traverse(o => o.geometry?.dispose()); }
  for (const [o, v] of vistos) if (eh(JSON.parse(v.k)[0])) { cena.remove(v.g); vistos.delete(o); }
  chegaram.clear(); for (const g of camadas.values()) g.traverse(o => o.geometry?.dispose()); camadas.clear(); chavePilha = ''; if (estado) { sincroniza(); botoes(); }
}
const furoDe = S => { if (!estado.predio || (estado.predio.andar === 0 && !semFuro)) return; const o = estado.objetos.find(o => o.modulo === 'escada-predio' && o.sala === S.id); if (!o) return; const l = limites(o); return [l[0] - S.x, l[1] - S.x, l[4] - S.y, l[5] - S.y]; };
let semFuro = false;
function* criaSalas(soInteiras) {
  if (!estado.salas) return criarComodo(estado.comodo, vaosDe(unica()));
  const g = new T.Group(), l = aberturas(); g.name = 'casa';
  for (const S of estado.salas) { const c = criarComodo({ ...S, altura: estado.comodo.altura, furo: furoDe(S), laje: !!estado.predio, soInteiras }, vaosDe(S, l), 5); c.name = 'sala_' + S.id; c.userData.sala = S.id; c.position.set(S.x / 100, 0, S.y / 100); g.add(c); yield; }
  return g;
}
function criarTudo(soInteiras = false) {
  const obra = criaSalas(soInteiras);
  for (;;) { const r = obra.next(); if (r.done) return r.value; }
}
function sincroniza() {
  if (foco && !estado.salas?.some(s => s.id === foco)) foco = null; if (apto !== null && !estado.salas?.some(s => s.ap === apto)) apto = null;
  const C = estado.comodo, kc = JSON.stringify([C, estado.salas, estado.estilo, grade, foco, apto, aberturas(), estado.predio && [estado.predio.andar > 0, estado.predio.pilha]]);
  if (kc !== chaveComodo) {
    if (comodo) { cena.remove(comodo); descarta(comodo); } comodo = criarTudo(); cena.add(comodo); chaveComodo = kc; montaParedes();
    if (linhas) { cena.remove(linhas); linhas.geometry.dispose(); linhas = null; }
    if (grade && (!casa() || foco)) {
      const S = salasAbertas()[0], p = [], a = S.x / 100, b = S.y / 100, w = S.largura, d = S.profundidade; for (let x = 0; x <= w; x += 10) p.push(a + x / 100, .004, b, a + x / 100, .004, b + d / 100); for (let y = 0; y <= d; y += 10) p.push(a, .004, b + y / 100, a + w / 100, .004, b + y / 100);
      linhas = new T.LineSegments(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(p, 3)), new T.LineBasicMaterial({ color: '#2a1d14', transparent: true, opacity: .16 })); cena.add(linhas);
    }
    etiquetas();
  }
  const vivos = new Set();
  for (const o of estado.objetos) {
    vivos.add(o.id); const k = JSON.stringify([o.modulo, o.medidas, o.materiais, estado.estilo]); let v = vistos.get(o.id);
    if (!v || v.k !== k) { if (v) { cena.remove(v.g); larga(v.g); } v = { k, g: pega(o) }; v.g.userData.id = o.id; vistos.set(o.id, v); cena.add(v.g); }
    const m = mundo(o); v.g.position.set(m.x / 100, m.z / 100, m.y / 100); v.g.rotation.y = m.giro * Math.PI / 180;
  }
  for (const [id, v] of vistos) if (!vivos.has(id)) { cena.remove(v.g); larga(v.g); vistos.delete(id); }
  if (!arrasto && !pendente) empilha(); prendeParedes(); poeParedes(); sombras(); marca(); pintar();
}
function marca() {
  const o = sel && acha(sel); base.visible = arestas.visible = !!o; if (!o) return;
  const m = mundo(o), [hx, hy] = meio(o), h = medidasDe(o).altura, ok = cabe(o);
  base.position.set(m.x / 100, m.z / 100 + .008, m.y / 100); base.scale.set(hx / 50 + .06, hy / 50 + .06, 1);
  base.material.color.set(ok ? '#4fe08a' : '#ff4d4d'); base.material.opacity = arrasto || pendente ? .75 : .4;
  arestas.position.set(m.x / 100, (m.z + h / 2) / 100, m.y / 100); arestas.scale.set(hx / 50, h / 100, hy / 50); arestas.material.color.set(ok ? '#8deff0' : '#ff4d4d');
}
const visivel = giro => { const n = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }[giro]; return n[0] * Math.sin(az) + n[1] * Math.cos(az) > .02; };
// Na casa inteira, só as paredes de trás sem cômodo atrás ficam altas; as internas são cortadas para mostrar tudo.
const ALCANCE = 260;
function atras(S, g, ate) {
  if (!estado.salas) return false; const v = g % 180, n = v ? S.profundidade : S.largura;
  const [a, b, c, d] = g === 0 ? [S.x, S.x + n, S.y - ate, S.y] : g === 180 ? [S.x, S.x + n, S.y + S.profundidade, S.y + S.profundidade + ate] : g === 90 ? [S.x - ate, S.x, S.y, S.y + n] : [S.x + S.largura, S.x + S.largura + ate, S.y, S.y + n];
  const tx = ate > 50 ? -Math.sin(az) * ate : 0, ty = ate > 50 ? -Math.cos(az) * ate : 0, ex = v ? [0, 0] : [Math.min(0, tx), Math.max(0, tx)], ey = v ? [Math.min(0, ty), Math.max(0, ty)] : [0, 0];   // a parede também esconde o que está na diagonal
  return (apto !== null ? salasAbertas() : estado.salas).some(q => q !== S && q.x < b + ex[1] - 5 && q.x + q.largura > a + ex[0] + 5 && q.y < d + ey[1] - 5 && q.y + q.profundidade > c + ey[0] + 5);
}
const alta = (S, g) => visivel(g) && (foco || !atras(S, g, ALCANCE));
const noAberto = o => { const S = salaDe(o); return foco ? S.id === foco : apto === null || S.ap === apto; };
function aparece(o) {
  if (o.sobre) return aparece(acha(o.sobre)); if (foco ? o.sala !== foco : apto !== null && salaDe(o).ap !== apto) return false; if (o.id === sel) return true; const M = MODULOS[o.modulo], C = salaDe(o);
  if (!cortadas()) { if (M.apoio === 'teto') return !casa() || !!foco; const k = muroDe(o); return !k || !baixas.has(k); }
  if (daParede(o)) return alta(C, o.giro); if (M.apoio === 'teto') return !casa() || !!foco; if (M.apoio !== 'alto') return true;
  const l = limites(o); return !((l[4] < C.y + 3 && !alta(C, 0)) || (l[0] < C.x + 3 && !alta(C, 90)) || (l[5] > C.y + C.profundidade - 3 && !alta(C, 180)) || (l[1] > C.x + C.largura - 3 && !alta(C, 270)));
}
/* ---------- Altura das paredes ---------- */
// "Cortadas" usa as regras de cima. Nos outros modos, Muros sobe e baixa cada parede com o que está preso nela; baixas guarda as chaves sala:giro.
let muros = null, baixas = new Set(), sobCursor = null, querOlhar = null, esperaOlhar = 0, quartoParedes = 0, regraAntiga = false;
const cortadas = () => regraAntiga || modoParede() === 'cortadas', emPe = (S, g) => cortadas() ? alta(S, g) : visivel(g) && !baixas.has(`${S.id}:${g}`);
function muroDe(o) {                         // a parede em que o móvel está preso, ou null
  while (o.sobre) o = acha(o.sobre); if (!suspenso(o)) return null; const C = salaDe(o); if (daParede(o)) return `${C.id}:${o.giro}`;
  const l = limites(o), perto = { 0: l[4] < C.y + 3, 90: l[0] < C.x + 3, 180: l[5] > C.y + C.profundidade - 3, 270: l[1] > C.x + C.largura - 3 }, g = [o.giro, 0, 90, 180, 270].find(g => perto[g]); return g === undefined ? null : `${C.id}:${g}`;
}
const listaParedes = (w, entra = () => true) => (estado.salas ? w.children : [w]).flatMap(c => entra(c.userData.sala) ? c.children.filter(o => o.muro).map(o => ({ chave: `${c.userData.sala || ''}:${o.muro.giro}`, H: o.muro.H, objs: [{ o: o.children[0], y: 0, b: 0 }], paredes: [muroEm(o, c.position.x, c.position.z)] })) : []);
function montaParedes() {
  const antes = muros, abertas = new Set(salasAbertas().map(s => s.id)); muros = new Muros(listaParedes(comodo, id => !estado.salas || abertas.has(id)), () => { sombras(); pintar(); }); cena.add(muros.g);
  if (antes) { muros.herda(antes); cena.remove(antes.g); descarta(antes.g); }
}
// O móvel escolhido continua à vista, mesmo com a parede dele baixa
function prendeParedes() {
  const l = []; if (!cortadas()) for (const o of estado.objetos) { const k = o.id === sel || o.sobre && acha(o.sobre).id === sel ? null : muroDe(o), g = k && vistos.get(o.id)?.g; if (g) l.push({ chave: k, o: g, y: g.position.y, b: 0 }); } muros.prende(l);
}
// O que se olha: o cômodo aberto, ou o do cursor e o do móvel escolhido. Sem nenhum, a casa toda.
function poeParedes(ja) {
  if (!muros) return; quartoParedes = quarto; const novo = !cortadas(), a = Math.PI / 4 + quarto * Math.PI / 2, abertas = salasAbertas(); muros.g.visible = novo; baixas = new Set();
  if (modoParede() === 'automatico') {
    const r = s => ({ id: s.id, r: [s.x / 100, s.y / 100, (s.x + s.largura) / 100, (s.y + s.profundidade) / 100] }), o = sel && acha(sel), olha = new Set(foco ? [] : [sobCursor, o && salaDe(o).id]), l = abertas.map(r), alvos = l.filter(s => olha.has(s.id)); baixas = paredesNaFrente(l, alvos.length ? alvos : l, [Math.sin(a), Math.cos(a)]).baixas;
  }
  const todas = modoParede() === 'baixas'; if (todas) for (const w of muros.fixos) baixas.add(w.chave); muros.poe(k => baixas.has(k), ja || !novo); pintar();
}
// Cômodo que está debaixo do cursor: o do móvel, o da parede em pé ou o do piso
function salaSob(a) {
  if (!casa()) return null; if (a) return salaDe(acha(a.id)).id; const w = !cortadas() && muros.acerta(raio.ray); if (w) return w.chave.split(':')[0];
  const [x, y] = noPlano(0); return salasAbertas().find(s => x >= s.x && x <= s.x + s.largura && y >= s.y && y <= s.y + s.profundidade)?.id ?? null;
}
// Espera o cursor parar um instante no cômodo, para as paredes não piscarem no caminho
function olha(id, ja) { if (id === querOlhar && !ja) return; querOlhar = id; clearTimeout(esperaOlhar); esperaOlhar = setTimeout(() => { if (sobCursor === id) return; sobCursor = id; if (modoParede() === 'automatico') poeParedes(); }, ja ? 0 : 140); }
aoMudarParede(() => { if (!comodo) return; empilha(); prendeParedes(); poeParedes(); });
/* ---------- Andares de baixo: juntos em poucas malhas e abertos na frente, como uma casa de bonecas ---------- */
let pilhaG = null, chavePilha = '', quadroPilha = 0; const textos = new WeakMap(), camadas = new Map();
function noTipo(t, k, fn) {                  // roda fn como se o andar k, do tipo t, estivesse aberto
  const e = estado, f = foco, a = apto, p = e.predio, T0 = p.tipos[t]; foco = apto = null; estado = { ...e, salas: T0.salas || e.salas, objetos: T0.objetos || e.objetos, predio: { ...p, andar: k } };
  try { return fn(); } finally { estado = e; foco = f; apto = a; }
}
const textoDe = t => { const T0 = estado.predio.tipos[t]; if (!T0.salas) return JSON.stringify([estado.salas, estado.objetos]); if (!textos.has(T0)) textos.set(T0, JSON.stringify([T0.salas, T0.objetos])); return textos.get(T0); };
const contornoPilha = () => { const p = estado.predio; return contorno(p.pilha.slice(0, p.andar + 1).flatMap(t => p.tipos[t].salas || estado.salas)); };
function camadaDe(t, k) {
  const fechado = modoParede() === 'inteiras', c = JSON.stringify([((quarto % 4) + 4) % 4, k > 0, estado.estilo, fechado]) + textoDe(t); if (camadas.has(c)) { const g = camadas.get(c); camadas.delete(c); camadas.set(c, g); return g; }
  const azv = az; az = Math.PI / 4 + quarto * Math.PI / 2;
  const g = noTipo(t, k, () => {
    const g = new T.Group(), w = criarTudo(), usados = [], vistas = new Set();
    for (const c of w.children) { const S = estado.salas.find(s => s.id === c.userData.sala); for (const o of c.children) if (o.name.startsWith('parede_')) { const gi = o.userData.giro, q = fechado || visivel(gi) ? 'cheia' : 'baixa'; if (!visivel(gi) && !atras(S, gi, 12)) vistas.add(S.id); for (const x of [...o.children]) if (x.name !== q) { o.remove(x); x.geometry.dispose(); } } }
    g.add(w); for (const o of estado.objetos) { const S = salaDe(o); if (!vistas.has(S.id)) continue; const r = o.sobre ? acha(o.sobre) : o; if (fechado ? MODULOS[o.modulo].apoio !== 'abertura' || visivel(o.giro) : suspenso(r) && !visivel(r.giro)) continue; const q = pega(o, true), m = mundo(o); usados.push(q); q.position.set(m.x / 100, m.z / 100, m.y / 100); q.rotation.y = m.giro * Math.PI / 180; g.add(q); }
    g.traverse(o => { o.castShadow = o.receiveShadow = false; }); const r = compacta(g, true); usados.forEach(larga); return r;
  });
  az = azv; camadas.set(c, g); return g;
}
// Um andar maior que o de cima ganha laje de cobertura nas partes que sobram
function tampas(p, k) {
  const de = p.tipos[p.pilha[k]].salas || estado.salas, cima = p.tipos[p.pilha[k + 1]].salas || estado.salas, g = new T.Group(), v = new T.MeshLambertMaterial({ color: '#cfc9be' });
  for (const s of de) { let a = 0; for (const c of cima) a += Math.max(0, Math.min(s.x + s.largura, c.x + c.largura) - Math.max(s.x, c.x)) * Math.max(0, Math.min(s.y + s.profundidade, c.y + c.profundidade) - Math.max(s.y, c.y)); if (a > s.largura * s.profundidade * .93) continue; const m = new T.Mesh(new T.BoxGeometry((s.largura + 10) / 100, .16, (s.profundidade + 10) / 100), v); m.position.set((s.x + s.largura / 2) / 100, 2.78, (s.y + s.profundidade / 2) / 100); g.add(m); }
  return g;
}
// Pilares sob as partes de cima que avançam além do andar de baixo
function pilares(p, k, G) {
  if (k) return; const L = i => p.tipos[p.pilha[i]].salas || estado.salas, de = L(k), ja = [], v = new T.MeshLambertMaterial({ color: '#b9b4aa' });
  for (let j = k + 1; j <= Math.min(1, p.andar); j++) { const l = L(j); for (const s of l) for (const [x, y] of [[s.x + 12, s.y + 12], [s.x + s.largura - 12, s.y + 12], [s.x + 12, s.y + s.profundidade - 12], [s.x + s.largura - 12, s.y + s.profundidade - 12]]) {
    if (de.some(q => x > q.x - 25 && x < q.x + q.largura + 25 && y > q.y - 25 && y < q.y + q.profundidade + 25) || ja.some(q => Math.hypot(q[0] - x, q[1] - y) < 190)) continue; if (j > k + 1 && L(k + 1).some(q => x > q.x && x < q.x + q.largura && y > q.y && y < q.y + q.profundidade)) continue;
    ja.push([x, y]); const m = new T.Mesh(new T.BoxGeometry(.24, 2.78, .24), v); m.position.set(x / 100, 1.31, y / 100); G.add(m); } }
}
function empilha() {
  quadroPilha = quarto; const p = estado.predio, mostra = inteiro() && !soAndar && p.andar > 0; if (!mostra) { if (pilhaG) { cena.remove(pilhaG); pilhaG = null; } chavePilha = ''; return; }
  const c = JSON.stringify([quarto, p.pilha.slice(0, p.andar + 1), estado.estilo, modoParede() === 'inteiras']) + [...new Set(p.pilha.slice(0, p.andar + 1))].map(textoDe).join(); if (c === chavePilha) return; chavePilha = c;
  if (pilhaG) cena.remove(pilhaG); pilhaG = new T.Group(); const usadas = new Set();
  for (let k = 0; k < p.andar; k++) { const b = camadaDe(p.pilha[k], k), g = b.clone(); usadas.add(b); g.position.y = (k - p.andar) * PE / 100; const t = tampas(p, k); pilares(p, k, t); t.position.y = g.position.y; pilhaG.add(g, t); }
  const C = contornoPilha(), chao = new T.Mesh(new T.BoxGeometry((C.largura + 240) / 100, .2, (C.profundidade + 240) / 100), new T.MeshLambertMaterial({ color: '#7f9a78' })); chao.position.set((C.x + C.largura / 2) / 100, -p.andar * PE / 100 - .3, (C.y + C.profundidade / 2) / 100); pilhaG.add(chao);
  for (const [c, g] of camadas) if (camadas.size > 12 && !usadas.has(g)) { camadas.delete(c); g.traverse(o => o.geometry?.dispose()); }
  cena.add(pilhaG); pintar();
}
const girosVistos = C => { let g = [0, 90, 180, 270].filter(k => emPe(C, k)); if (!g.length) g = [0, 90, 180, 270].filter(visivel); return g.length ? g : [0]; };
function camera() {
  if (!comodo) return;
  const baixo = inteiro() && !soAndar ? estado.predio.andar * PE / 100 : 0, C = casa() ? baixo ? contornoPilha() : contorno(salasAbertas()) : unica(), w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, W = C.largura / 100, D = C.profundidade / 100, H = estado.comodo.altura / 100, X = C.x / 100, Z = C.y / 100;
  const el = Math.atan(1 / Math.SQRT2), larg = (W + D) * Math.SQRT1_2 + .5, alt = (W + D) * Math.SQRT1_2 * Math.sin(el) + (H + baixo) * Math.cos(el) + .5;
  const lateral = w > 640 ? 276 : 0, esq = w > 900 && !$('gerar').hidden ? 312 : 0, u = Math.max(larg / Math.max(160, w - lateral - esq), alt / h) / zoom, dir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const alvo = new T.Vector3(X + W / 2, (H - baixo) / 2, Z + D / 2); cam.left = -w * u / 2; cam.right = w * u / 2; cam.top = h * u / 2; cam.bottom = -h * u / 2;
  cam.position.copy(alvo).addScaledVector(dir, casa() ? 160 : 45); cam.lookAt(alvo); cam.updateMatrixWorld();
  const dx = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), dy = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  cam.position.addScaledVector(dx, -pan.x * u + (lateral - esq) / 2 * u).addScaledVector(dy, pan.y * u); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); cam.userData.u = u;
  const s = az - .75, R = Math.max(6, Math.hypot(W, D) / 2 + 1), k = R / 6; sol.target.position.set(X + W / 2, 0, Z + D / 2); sol.position.set(X + W / 2 + Math.sin(s) * 6 * k, 9 * k, Z + D / 2 + Math.cos(s) * 6 * k);
  const sc = sol.shadow.camera; if (sc.right !== R) { Object.assign(sc, { left: -R, right: R, top: R, bottom: -R, far: 30 * k }); sc.updateProjectionMatrix(); const px = R > 7 ? 4096 : 2048; if (sol.shadow.mapSize.x !== px) { sol.shadow.mapSize.set(px, px); sol.shadow.map?.dispose(); sol.shadow.map = null; } sombras(); }
  for (const q of casa() ? comodo.children : [comodo]) {
    const S = casa() ? estado.salas.find(s => s.id === q.userData.sala) : unica(); q.visible = foco ? foco === S.id : apto === null || S.ap === apto;
    for (const o of q.children) if (o.name.startsWith('parede_')) { const g = o.userData.giro; if (!cortadas()) o.children[1].visible = o.children[2].visible = false; else alturaParede(o, alta(S, g) ? 0 : !foco && casa() && (visivel(g) || atras(S, g, 12)) ? 2 : 1); }
  }
  for (const o of estado.objetos) { const v = vistos.get(o.id); if (v) { const k = !cortadas() && o.id !== sel && muroDe(o); v.g.visible = k ? noAberto(o) && muros.altura(k) > 0 : aparece(o); } }
  for (const b of $('nomes').children) { const S = b.dataset.a ? contorno(estado.salas.filter(s => s.ap === +b.dataset.a)) : estado.salas.find(s => s.id === b.dataset.s), v = new T.Vector3((S.x + S.largura / 2) / 100, 0, (S.y + S.profundidade / 2) / 100).project(cam); b.style.left = (v.x + 1) / 2 * w + 'px'; b.style.top = (1 - v.y) / 2 * h + 'px'; }
}
let comNomes = true;
function etiquetas() {
  $('nomes').replaceChildren(...(inteiro() && comNomes ? aptosDe().map(a => { const b = el('button', { type: 'button', textContent: nomeApto(a), title: 'Abrir só este apartamento' }); b.dataset.a = a; b.onclick = () => abreApto(a); return b; }) : []), ...(casa() && !foco && comNomes && !(inteiro() && aptosDe().length) ? salasAbertas().map(s => { const b = el('button', { type: 'button', textContent: s.nome, title: 'Abrir só este cômodo' }); b.dataset.s = s.id; b.onclick = () => abre(s.id); return b; }) : []));
  $('casa').hidden = !foco && apto === null; $('casa').textContent = apto !== null && foco ? 'Apartamento todo' : estado.predio ? 'Prédio todo' : 'Casa toda'; $('sobe').hidden = $('desce').hidden = !inteiro(); $('sozinho').hidden = !inteiro(); $('sozinho').ariaPressed = String(soAndar); $('rotulos').hidden = !casa() || !!foco; $('rotulos').ariaPressed = String(comNomes); $('sala').textContent = inteiro() ? 'Andares' : casa() && !foco ? 'Casa' : 'Cômodo';
}
const aptosDe = (l = estado.salas) => [...new Set(l.map(s => s.ap || 0))].filter(Boolean).sort((a, b) => a - b);
function abreApto(a) { apto = a; abre(null); }
const sobeNivel = () => { if (foco) abre(null); else if (apto !== null) abreApto(null); };
function abre(id) { cancela(); foco = id; sobCursor = querOlhar = null; clearTimeout(esperaOlhar); sel = null; pan.set(0, 0); zoom = 1; sincroniza(); ficha(); }
const calmo = matchMedia('(prefers-reduced-motion: reduce)');
function quadro() {
  const alvo = Math.PI / 4 + quarto * Math.PI / 2, d = alvo - az;
  if (d) { if (quadroPilha !== quarto) empilha(); if (quartoParedes !== quarto) poeParedes(); sombras(); az = Math.abs(d) < .004 || calmo.matches ? alvo : az + d * .2; sujo = true; }
  if (sujo) { sujo = false; camera(); render.render(cena, cam); }
  requestAnimationFrame(quadro);
}
new ResizeObserver(() => { render.setPixelRatio(Math.min(2, devicePixelRatio)); render.setSize(canvas.clientWidth, canvas.clientHeight, false); camera(); render.render(cena, cam); }).observe($('area'));

/* ---------- Histórico e gravação ---------- */
let falas; function fala(t) { $('aviso').textContent = t; clearTimeout(falas); falas = setTimeout(() => $('aviso').textContent = '', 3200); }
const guarda = () => { try { localStorage.setItem(CHAVE, JSON.stringify(estado)); } catch { } };
function registra(antes) { if (antes === JSON.stringify(estado)) return; passado.push(antes); if (passado.length > (estado.predio ? 30 : 100)) passado.shift(); futuro = []; guarda(); botoes(); }
function botoes() {
  $('desfazer').disabled = !passado.length; $('refazer').disabled = !futuro.length;
  let t = 0; for (const v of [...vistos.values(), ...(inteiro() && pilhaG ? [{ g: pilhaG }] : [])]) v.g.traverse(o => { if (o.isMesh) t += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; });
  $('conta').textContent = `${estado.objetos.length} ${estado.objetos.length === 1 ? 'objeto' : 'objetos'}, ${Math.round(t).toLocaleString('pt-BR')} triângulos`;
}
function troca(txt) { cancela(); estado = JSON.parse(txt); if (!acha(sel)) sel = null; usarEstilo(estado.estilo); refaz(); guarda(); }
function volta(de, para) { cancela(); if (!de.length) return; para.push(JSON.stringify(estado)); troca(de.pop()); }
function muda(fn) { const a = JSON.stringify(estado); if (fn() === false) { estado = JSON.parse(a); sincroniza(); return false; } sincroniza(); registra(a); return true; }
function refaz() { cena.background = new T.Color(estiloAtual().fundo); sincroniza(); ficha(); botoes(); }

/* ---------- Ponteiro ---------- */
const raio = new T.Raycaster(), plano = new T.Plane(new T.Vector3(0, 1, 0), 0), P3 = new T.Vector3();
let arrasto = null, pendente = null; const dedos = new Map(); let pinca = 0;
function mira(e) { const r = canvas.getBoundingClientRect(); raio.setFromCamera(new T.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); }
function noPlano(z) { plano.constant = -z / 100; return raio.ray.intersectPlane(plano, P3) ? [P3.x * 100, P3.z * 100] : [0, 0]; }
function alvo() {                           // testa as caixas de cada móvel, bem mais rápido que testar as malhas
  const cx = new T.Box3(), p = new T.Vector3(); const w = !cortadas() && muros.acerta(raio.ray); let r = null, melhor = w ? (w.d + .06) ** 2 : 1e9; const testa = c => { cx.min.set(c[0] / 100, c[2] / 100, c[4] / 100); cx.max.set(c[1] / 100, c[3] / 100, c[5] / 100); return raio.ray.intersectBox(cx, p); };
  for (const o of estado.objetos) if (vistos.get(o.id)?.g.visible && testa(limites(o))) for (const c of caixas(o)) if (testa(c)) { const d = p.distanceToSquared(raio.ray.origin); if (d < melhor) { melhor = d; r = { id: o.id, x: p.x * 100, y: p.z * 100, z: p.y * 100 }; } }
  return r;
}
function leva(o, dx, dy, dz, livre) {
  const M = MODULOS[o.modulo];
  if (daParede(o)) { const [x, y] = noPlano((o.elevacao || 0) + dz); naParede(o, x + dx, y + dy, livre); }
  else if (M.apoio !== 'superficie') { const [x, y] = noPlano(mundo(o).z + dz); assenta(o, x + dx, y + dy, livre); }
  else {
    const g = mundo(o).giro; let pai = null, niv, px, py, alt = -1;
    for (const p of estado.objetos) if (p !== o && MODULOS[p.modulo].superficie && aparece(p)) niveis(p).forEach((a, i) => {
      const m = mundo(p), z = m.z + a[4], [x, y] = noPlano(z + dz), [lx, ly] = roda(x + dx - m.x, y + dy - m.y, -m.giro);
      if (lx >= a[0] && lx <= a[1] && ly >= a[2] && ly <= a[3] && z > alt) { pai = p; niv = i; alt = z; px = lx; py = ly; }
    });
    if (pai) {
      const m = mundo(pai), a = niveis(pai)[niv]; delete o.sala; o.sobre = pai.id; o.nivel = niv; o.giro = (g - m.giro + 360) % 360;
      const [hx, hy] = meio(o, o.giro), s = livre || !grade ? 1 : 5; o.x = prende(Math.round(px / s) * s, hx, a[0], a[1]); o.y = prende(Math.round(py / s) * s, hy, a[2], a[3]);
    } else { delete o.sobre; delete o.nivel; o.giro = g; const [x, y] = noPlano(dz); assenta(o, x + dx, y + dy, livre); }
  }
  if (!livre) ima(o);
}
function seleciona(id) { if (sel === id) return; sel = id; prendeParedes(); poeParedes(); ficha(); marca(); pintar(); }
function comeca(modulo) {
  cancela(); const antes = JSON.stringify(estado), o = { id: novoId(), modulo, x: -9999, y: -9999, giro: 0, medidas: {}, materiais: {} };
  if (MODULOS[modulo].elevacao) o.elevacao = MODULOS[modulo].elevacao;
  poeSala(o, salasAbertas()[0]); pendente = { o, antes, dentro: false }; $('lista').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === modulo)); return o;
}
function segue(e) {
  const p = pendente; mira(e); if (!p.dentro) { estado.objetos.push(p.o); p.dentro = true; sel = p.o.id; }
  leva(p.o, 0, 0, suspenso(p.o) || MODULOS[p.o.modulo].apoio === 'teto' ? medidasDe(p.o).altura / 2 : 0, e.altKey); sincroniza();
}
function solta() {
  const p = pendente; if (!p?.dentro) return false; if (!cabe(p.o)) { fala('Não cabe aqui. Escolha um lugar em que a base fique verde.'); return false; }
  pendente = null; limpaLista(); registra(p.antes); sincroniza(); ficha(); return true;
}
const limpaLista = () => $('lista').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', false));
function cancela() {
  if (pendente) { const a = pendente; pendente = null; if (a.dentro) { estado = JSON.parse(a.antes); sel = null; sincroniza(); ficha(); } limpaLista(); }
  if (arrasto?.o) { estado = JSON.parse(arrasto.antes); arrasto = null; sincroniza(); } arrasto = null;
}
function primeiroLugar(o) {                 // toque ou teclado: acha sozinho o primeiro lugar livre
  const M = MODULOS[o.modulo];
  if (M.apoio === 'superficie') for (const p of estado.objetos.filter(p => MODULOS[p.modulo].superficie && aparece(p))) for (const [i, a] of niveis(p).entries()) {
    const [hx, hy] = meio(o, 0), my = prende(0, hy, a[2], a[3]); if (hx * 2 > a[1] - a[0] + F || hy * 2 > a[3] - a[2] + F) continue;
    for (let x = a[0] + hx; x <= a[1] - hx + F; x += 5) for (const y of [my, prende(-999, hy, a[2], a[3]), prende(999, hy, a[2], a[3])]) { Object.assign(o, { sobre: p.id, nivel: i, x, y, giro: 0 }); delete o.sala; if (cabe(o)) return true; }
  }
  delete o.sobre; delete o.nivel;
  for (const C of salasAbertas()) {
    if (daParede(o)) { for (const g of girosVistos(C)) for (let t = 0; t <= Math.max(C.largura, C.profundidade); t += 10) { naParede(o, C.x + (g % 180 ? (g === 90 ? 0 : C.largura) : t), C.y + (g % 180 ? t : (g ? C.profundidade : 0)), false, C, [g]); if (cabe(o)) return true; } continue; }
    for (const g of [0, 90, 180, 270]) { o.giro = g; for (let y = 0; y <= C.profundidade; y += 10) for (let x = 0; x <= C.largura; x += 10) { assenta(o, C.x + x, C.y + y, false, C); if (cabe(o)) return true; } }
  }
  return false;
}
function poeSozinho(modulo) { const o = comeca(modulo), p = pendente; estado.objetos.push(o); p.dentro = true; if (primeiroLugar(o)) { sel = o.id; solta(); } else { cancela(); fala('Não há espaço livre para este objeto.'); } }

canvas.addEventListener('pointerdown', e => {
  canvas.focus({ preventScroll: true }); dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 2) { cancela(); pinca = distancia(); return; }
  if (pendente) { if (e.button === 0) { segue(e); solta(); } else cancela(); return; }
  try { canvas.setPointerCapture(e.pointerId); } catch { }
  mira(e); const a = e.button === 0 && alvo();
  if (a) { const o = acha(a.id), m = mundo(o); seleciona(a.id); arrasto = { o, antes: JSON.stringify(estado), dx: m.x - a.x, dy: m.y - a.y, dz: a.z - m.z, sx: e.clientX, sy: e.clientY, movido: false }; }
  else arrasto = { pan: pan.clone(), sx: e.clientX, sy: e.clientY, movido: false };
});
const distancia = () => { const [a, b] = [...dedos.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
addEventListener('pointermove', e => {
  if (dedos.has(e.pointerId)) dedos.set(e.pointerId, [e.clientX, e.clientY]);
  if (dedos.size === 2) { const d = distancia(); aproxima(d / pinca); pinca = d; return; }
  if (pendente) {
    const sobre = document.elementFromPoint(e.clientX, e.clientY);
    if (sobre === canvas) segue(e); else if (pendente.dentro) { estado.objetos = estado.objetos.filter(o => o !== pendente.o); pendente.dentro = false; sel = null; sincroniza(); } return;
  }
  if (!arrasto) { if (e.target === canvas && e.pointerType === 'mouse') { mira(e); const a = alvo(); canvas.style.cursor = a ? 'grab' : ''; olha(salaSob(a)); } return; }
  if (!arrasto.movido && Math.hypot(e.clientX - arrasto.sx, e.clientY - arrasto.sy) < 5) return; arrasto.movido = true;
  if (arrasto.pan) { pan.set(arrasto.pan.x + e.clientX - arrasto.sx, arrasto.pan.y + e.clientY - arrasto.sy); pintar(); return; }
  canvas.style.cursor = 'grabbing'; mira(e); leva(arrasto.o, arrasto.dx, arrasto.dy, arrasto.dz, e.altKey); sincroniza();
});
addEventListener('pointerup', e => {
  dedos.delete(e.pointerId);
  if (doCatalogo) { const c = doCatalogo; doCatalogo = null; const fora = Math.hypot(e.clientX - c.x, e.clientY - c.y) > 12; if (fora) { if (pendente?.dentro) { if (!solta()) cancela(); } else cancela(); c.arrastou = true; } return; }
  const a = arrasto; arrasto = null; if (!a) return; canvas.style.cursor = '';
  if (a.pan) { if (!a.movido) { mira(e); const id = salaSob(null); seleciona(null); olha(id, true); } return; }
  if (a.movido) { if (cabe(a.o)) { registra(a.antes); ficha(); } else { estado = JSON.parse(a.antes); fala('Não cabe ali, então voltou para o lugar anterior.'); } } sincroniza();
});
addEventListener('pointercancel', e => { dedos.delete(e.pointerId); doCatalogo = null; cancela(); });
canvas.addEventListener('pointerleave', () => olha(null)); $('nomes').addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && !arrasto) olha(e.target.dataset.s || null); }); $('nomes').addEventListener('pointerleave', () => olha(null));      // o rótulo vale pelo cômodo dele
canvas.addEventListener('dblclick', e => { if (!casa() || foco || pendente) return; mira(e); const id = salaSob(null), S = salasAbertas().find(s => s.id === id); if (S) { if (S.ap && apto === null) abreApto(S.ap); else abre(S.id); } });
canvas.addEventListener('contextmenu', e => e.preventDefault());
const aproxima = f => { zoom = limita(zoom * f, .5, estado.predio ? 20 : casa() ? 9 : 5); pintar(); };
canvas.addEventListener('wheel', e => { e.preventDefault(); aproxima(Math.exp(-e.deltaY * .0012)); }, { passive: false });

/* ---------- Ações ---------- */
function gira() {
  const o = pendente?.dentro ? pendente.o : acha(sel); if (!o) return;
  if (daParede(o)) return fala('Objetos de parede giram ao serem arrastados para outra parede.');
  const vira = () => { const g = o.giro; for (const k of [90, 180, 270]) { o.giro = (g + k) % 360; if (o.sobre) { const a = area(o), [hx, hy] = meio(o, o.giro); o.x = prende(o.x, hx, a[0], a[1]); o.y = prende(o.y, hy, a[2], a[3]); } else { const [hx, hy] = meio(o), C = salaDe(o); o.x = limita(o.x, hx, C.largura - hx); o.y = limita(o.y, hy, C.profundidade - hy); } if (cabe(o)) return true; } return false; };
  if (pendente) { o.giro = (o.giro + 90) % 360; sincroniza(); } else if (!muda(vira)) fala('Não há espaço para girar aqui.');
}
function apaga() { const o = acha(sel); if (!o || pendente) return; muda(() => { estado.objetos = estado.objetos.filter(p => p !== o && p.sobre !== o.id); sel = null; }); ficha(); botoes(); }
function duplica() {
  const o = acha(sel); if (!o || pendente) return; let n;
  const ok = muda(() => {
    n = { ...copia(o), id: novoId() }; estado.objetos.push(n); const d = medidasDe(o), M = MODULOS[o.modulo]; let achou = false;
    for (const [lx, ly] of [[d.largura, 0], [-d.largura, 0], [0, d.profundidade], [0, -d.profundidade]]) { const [x, y] = roda(lx, ly, o.giro); n.x = o.x + x; n.y = o.y + y; if (cabe(n) && (!daParede(n) || !ly)) { achou = true; break; } }
    if (!achou && !primeiroLugar(n)) return false;
    for (const f of filhos(o)) estado.objetos.push({ ...copia(f), id: novoId(), sobre: n.id });
  });
  if (ok) { sel = n.id; sincroniza(); ficha(); } else fala('Não há espaço para outra cópia.');
}
function mede(o, k, v) {
  const antes = copia(o), d = medidasDe(o), dif = v - d[k]; o.medidas[k] = v;
  const tenta = k === 'largura' ? [0, .5, -.5] : k === 'profundidade' ? [.5, 0, -.5] : [0];
  for (const t of tenta) { const [x, y] = k === 'largura' ? roda(dif * t, 0, o.giro) : roda(0, dif * t, o.giro); o.x = antes.x + x; o.y = antes.y + y; if (daParede(o) && k === 'profundidade' && t !== .5) continue; if (cabe(o)) return true; }
  Object.assign(o, antes); return false;
}
function medeComodo(k, v) {
  const C = estado.comodo, a = JSON.stringify(estado.objetos), velho = C[k]; C[k] = v;
  for (const o of estado.objetos) { if (o.sobre) continue; const [hx, hy] = meio(o); if (k === 'largura' && (o.giro === 270 || o.x + hx > velho - 1)) o.x += v - velho; if (k === 'profundidade' && (o.giro === 180 || o.y + hy > velho - 1)) o.y += v - velho; }
  if (estado.objetos.every(o => cabe(o))) return true; C[k] = velho; estado.objetos = JSON.parse(a); return false;
}

/* ---------- Painel lateral ---------- */
const el = (t, p = {}, ...f) => { const e = Object.assign(document.createElement(t), p); e.append(...f); return e; };
function regua(cx, id, nome, v, [a, b], aplica, valor) {
  const s = el('output', { textContent: v + ' cm' }), i = el('input', { type: 'range', id, min: a, max: b, step: 1, value: v }); let antes = null;
  i.oninput = () => { antes ??= JSON.stringify(estado); if (!aplica(+i.value)) fala('Não cabe com essa medida.'); s.textContent = valor() + ' cm'; sincroniza(); };
  i.onchange = () => { i.value = valor(); if (antes) registra(antes); antes = null; };
  cx.append(el('label', { htmlFor: id }, nome, s), i);
}
function cores(cx, nome, lista, atual, aplica, de = id => estiloAtual().materiais[id]) {
  const b = el('div', { className: 'cores' });
  for (const id of lista) { const m = de(id), x = el('button', { type: 'button', title: m.nome, ariaLabel: `${nome}: ${m.nome}`, ariaPressed: String(id === atual) }); x.style.setProperty('--c', m.luz || m.cor); x.onclick = () => { muda(() => aplica(id)); b.querySelectorAll('button').forEach(y => y.ariaPressed = String(y === x)); }; b.append(x); }
  cx.append(el('div', { className: 't', textContent: nome }), b);
}
function mudaPilha(fn) { const a = JSON.stringify(estado); fn(estado.predio); sincroniza(); registra(a); ficha(); botoes(); }
function fichaPredio(cx, m2) {
  const p = estado.predio, k = p.andar, tp = tipoAtual(), iguais = p.pilha.filter(i => i === p.pilha[k]).length, l = el('div', { className: 'salas andares' }), bt = (t, f, off, dica) => { const b = el('button', { type: 'button', textContent: t, disabled: !!off, title: dica || '' }); b.onclick = f; return b; };
  const na = i => aptosDe(p.tipos[p.pilha[i]].salas || estado.salas).length, tot = p.pilha.reduce((t, _, i) => t + na(i), 0);
  cx.append(el('h2', { textContent: estado.nome || 'Prédio' }), el('div', { className: 'med', textContent: `${p.pilha.length} ${p.pilha.length === 1 ? 'pavimento' : 'pavimentos'}, ${tot} apartamentos` }), el('div', { className: 't', textContent: 'Andares' }));
  for (let i = p.pilha.length - 1; i >= 0; i--) { const b = el('button', { type: 'button', ariaPressed: String(i === k) }, el('span', { textContent: nomeAndar(i) }), el('span', { className: 'med', textContent: na(i) ? `${na(i)} ${na(i) === 1 ? 'apto' : 'aptos'}` : 'áreas comuns' })); b.onclick = () => vaiAndar(i); l.append(b); } cx.append(l);
  cx.append(el('h3', { textContent: nomeAndar(k) }), el('div', { className: 'med', textContent: tp.nome + (iguais > 1 ? `. ${iguais} andares iguais: o que você mudar aqui vale para todos.` : '') }));
  const ac = el('div', { className: 'acoes' }); ac.append(
    bt('Repetir', () => mudaPilha(p => { p.pilha.splice(k + 1, 0, p.pilha[k]); p.andar = k + 1; }), p.pilha.length >= 40 || tp.terreo, 'Põe outro andar igual em cima deste'),
    bt('Remover', () => mudaPilha(p => { const alvo = k ? k - 1 : 1, t = p.pilha[alvo], de = p.pilha[k]; if (t !== de) { const q = p.tipos[t]; Object.assign(p.tipos[de], { salas: estado.salas, objetos: estado.objetos }); estado.salas = q.salas; estado.objetos = q.objetos; delete q.salas; delete q.objetos; } p.pilha.splice(k, 1); p.andar = k ? k - 1 : 0; sel = null; arruma(p); }), p.pilha.length < 2),
    bt('Subir', () => mudaPilha(p => { [p.pilha[k], p.pilha[k + 1]] = [p.pilha[k + 1], p.pilha[k]]; p.andar = k + 1; }), k === p.pilha.length - 1 || tp.terreo), bt('Descer', () => mudaPilha(p => { [p.pilha[k], p.pilha[k - 1]] = [p.pilha[k - 1], p.pilha[k]]; p.andar = k - 1; }), !k || p.tipos[p.pilha[k - 1]].terreo));
  if (iguais > 1) { const b = bt('Tornar este andar único', () => { mudaPilha(p => { p.tipos.push({ nome: tp.nome, terreo: tp.terreo }); const v = p.tipos[p.pilha[k]]; v.salas = copia(estado.salas); v.objetos = copia(estado.objetos); p.pilha[k] = p.tipos.length - 1; }); fala('Agora as mudanças valem só para este andar.'); }, p.tipos.length >= 40); b.className = 'largo'; ac.append(b); } cx.append(ac);
  const s = el('select', { id: 'novoandar' }, el('option', { value: '', textContent: 'Escolher…' })); for (const [id, A] of Object.entries(ANDARES)) if (!A.terreo) s.append(el('option', { value: id, textContent: A.nome }));
  s.onchange = () => { const id = s.value; if (!id) return; if (p.pilha.length >= 40) return fala('O prédio já tem o máximo de 40 pavimentos.'); mudaPilha(p => { const v = p.tipos[p.pilha[k]], n = montaAndar(id); v.salas = estado.salas; v.objetos = estado.objetos; estado.salas = n.salas; estado.objetos = n.objetos; p.tipos.push({ nome: n.nome, terreo: false }); p.pilha.splice(k + 1, 0, p.tipos.length - 1); p.andar = k + 1; sel = null; arruma(p); }); };
  cx.append(el('label', { htmlFor: 'novoandar', textContent: 'Pôr um andar novo em cima deste' }), s);
  const ls = el('div', { className: 'salas' }), ap = aptosDe(); for (const a of ap) { const q = estado.salas.filter(s => s.ap === a), b = el('button', { type: 'button' }, el('span', { textContent: nomeApto(a) }), el('span', { className: 'med', textContent: m2({ largura: q.reduce((t, s) => t + s.largura * s.profundidade, 0), profundidade: 1 }) })); b.onclick = () => abreApto(a); ls.append(b); }
  if (ap.length) cx.append(el('div', { className: 't', textContent: 'Abrir um apartamento' }), ls);
  const lc = el('div', { className: 'salas' }); for (const q of estado.salas.filter(s => !s.ap)) { const b = el('button', { type: 'button' }, el('span', { textContent: q.nome }), el('span', { className: 'med', textContent: m2(q) })); b.onclick = () => abre(q.id); lc.append(b); } cx.append(el('div', { className: 't', textContent: 'Áreas comuns' }), lc);
}
// Tira os tipos de andar que não são mais usados
function arruma(p) { const usa = [...new Set(p.pilha)].sort((a, b) => a - b); p.tipos = usa.map(i => p.tipos[i]); p.pilha = p.pilha.map(i => usa.indexOf(i)); }
const NOMES = { largura: 'Largura', profundidade: 'Profundidade', altura: 'Altura' };
function ficha() {
  const cx = $('ficha'), o = acha(sel), id = sel; cx.replaceChildren(); document.body.classList.toggle('sel', !!o);
  if (!o && casa()) {
    const m2 = s => (s.largura * s.profundidade / 1e4).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' m²', S = foco && salasAbertas()[0];
    if (S) {
      const v = el('button', { type: 'button', className: 'volta', textContent: apto !== null ? 'Voltar para o apartamento' : estado.predio ? 'Voltar para o prédio' : 'Voltar para a casa toda' }); v.onclick = sobeNivel;
      cx.append(v, el('h2', { textContent: S.nome }), el('div', { className: 'med', textContent: `${S.largura} × ${S.profundidade} cm, ${m2(S)}` }));
      const na = () => estado.salas.find(s => s.id === S.id); cores(cx, 'Piso', PISOS, S.piso, v => { na().piso = v; }); cores(cx, 'Paredes', PAREDES, S.parede, v => { na().parede = v; }); return;
    }
    if (inteiro()) return fichaPredio(cx, m2); const l0 = salasAbertas(); if (estado.predio) { const v = el('button', { type: 'button', className: 'volta', textContent: 'Voltar para o prédio' }); v.onclick = sobeNivel; cx.append(v); }
    cx.append(el('h2', { textContent: estado.predio ? nomeApto(apto) : estado.nome || 'Casa' }), el('div', { className: 'med', textContent: `${l0.length} cômodos, ${m2({ largura: l0.reduce((t, s) => t + s.largura * s.profundidade, 0), profundidade: 1 })}` }), el('div', { className: 't', textContent: 'Abrir um cômodo' }));
    const l = el('div', { className: 'salas' }); for (const s of l0) { const b = el('button', { type: 'button' }, el('span', { textContent: s.nome }), el('span', { className: 'med', textContent: m2(s) })); b.onclick = () => abre(s.id); l.append(b); } cx.append(l); return;
  }
  if (!o) {
    const C = estado.comodo; cx.append(el('h2', { textContent: 'Cômodo' }));
    for (const [k, l] of [['largura', [200, 800]], ['profundidade', [200, 800]], ['altura', [220, 350]]]) regua(cx, 'comodo-' + k, NOMES[k], C[k], l, v => medeComodo(k, v), () => estado.comodo[k]);
    cores(cx, 'Piso', PISOS, C.piso, v => { estado.comodo.piso = v; }); cores(cx, 'Paredes', PAREDES, C.parede, v => { estado.comodo.parede = v; }); return;
  }
  const M = MODULOS[o.modulo], d = medidasDe(o); cx.append(el('h2', { textContent: M.nome }), el('div', { className: 'med', textContent: [d.largura, d.profundidade, d.altura].map(v => Math.round(v)).join(' × ') + ' cm' }));
  for (const [k, l] of Object.entries(M.limites || {})) regua(cx, 'obj-' + k, NOMES[k], d[k], l, v => mede(acha(id), k, v), () => medidasDe(acha(id))[k]);
  if (M.elevacao) regua(cx, 'obj-elevacao', 'Distância do piso', Math.round(o.elevacao), [0, Math.max(1, Math.floor(estado.comodo.altura - d.altura))], v => { const q = acha(id), a = q.elevacao; q.elevacao = v; if (cabe(q)) return true; q.elevacao = a; return false; }, () => Math.round(acha(id).elevacao));
  for (const [k, [n, p, l]] of Object.entries(M.materiais)) cores(cx, n, l, o.materiais[k] || p, v => { acha(id).materiais[k] = v; }, i => corDe(o, i));
  const ac = el('div', { className: 'acoes' });
  for (const [t, f] of [['Girar', gira], ['Duplicar', duplica], ['Apagar', apaga], ['Exportar', () => exporta(acha(sel))]]) { const b = el('button', { type: 'button', textContent: t }); b.onclick = f; if (t === 'Girar' && daParede(o)) b.disabled = true; ac.append(b); } cx.append(ac);
}

/* ---------- Catálogo ---------- */
let doCatalogo = null, foto = null;
// Miniaturas desenhadas só quando o item aparece na lista
const olho = new IntersectionObserver(l => { for (const i of l) if (i.isIntersecting) { olho.unobserve(i.target); fila.push(i.target); } fotografa(); }, { root: $('lista'), rootMargin: '300px' }), fila = []; let fotografando = false;
async function fotografa() {
  if (fotografando) return; fotografando = true;
  if (!foto) {
    const r = new T.WebGLRenderer({ antialias: true, alpha: true }), s = new T.Scene(), l = new T.DirectionalLight('#fff4e6', 1.7); r.setSize(200, 144); l.position.set(.6, 3, 2.2); s.add(new T.HemisphereLight('#fff', '#b9b2a8', 2.3), l);
    foto = { r, s, c: new T.OrthographicCamera(-1, 1, .72, -.72, .1, 40) };
  }
  const { r, s, c } = foto;
  while (fila.length) {
    const b = fila.shift(); await new Promise(f => setTimeout(f, 4)); if (b.hidden) { olho.observe(b); continue; } if (MODULOS[b.dataset.m].arquivo) try { await MODELOS.garante([b.dataset.m]); } catch { continue; }
    const g = criarModulo({ id: 'x', modulo: b.dataset.m }), cx = new T.Box3().setFromObject(g), m = cx.getCenter(new T.Vector3()), t = cx.getSize(new T.Vector3()); s.add(g);
    c.position.copy(m).add(new T.Vector3(10, 8.2, 10)); c.lookAt(m); c.zoom = Math.min(1.9 / ((t.x + t.z) * .72), 1.38 / ((t.x + t.z) * .41 + t.y * .82)); c.updateProjectionMatrix(); r.render(s, c); b.firstChild.src = r.domElement.toDataURL(); s.remove(g); descarta(g);
  }
  fotografando = false;
}
const simples = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); let grupo = 'Tudo';
function filtra() {
  const q = simples($('busca').value.trim()).split(/\s+/).filter(Boolean); let n = 0;
  for (const x of $('lista').children) { const M = MODULOS[x.dataset.m], t = simples(`${M.nome} ${M.grupo} ${M.parte || ''}`); x.hidden = q.length ? !q.every(p => t.includes(p)) : grupo !== 'Tudo' && M.grupo !== grupo; if (!x.hidden) n++; }
  for (const x of $('grupos').children) x.ariaPressed = String(!q.length && x.textContent === grupo); $('nada').hidden = n > 0; $('lista').scrollTo(0, 0);
}
for (const nome of ['Tudo', ...GRUPOS]) { const b = el('button', { type: 'button', textContent: nome }); $('grupos').append(b); b.onclick = () => { grupo = nome; $('busca').value = ''; filtra(); }; }
$('busca').oninput = filtra;
$('expandir').onclick = () => { const a = document.body.classList.toggle('grande'); $('expandir').ariaPressed = String(a); $('expandir').textContent = a ? 'Recolher' : 'Expandir'; };
for (const id of ['lista', 'grupos']) $(id).addEventListener('wheel', e => { const x = $(id); if (e.deltaX || (id === 'lista' && document.body.classList.contains('grande')) || x.scrollWidth <= x.clientWidth) return; e.preventDefault(); x.scrollLeft += e.deltaY; }, { passive: false });
const ordem = ([, M]) => GRUPOS.indexOf(M.grupo) * 100 + (M.atlas ? PARTES_ATLAS.indexOf(M.parte) : 0);
for (const [m, M] of Object.entries(MODULOS).filter(x => !x[1].oculto).sort((a, b) => ordem(a) - ordem(b) || (a[1].atlas ? a[1].nome.localeCompare(b[1].nome, 'pt-BR') : 0))) {
  const b = el('button', { type: 'button' }, el('img', { alt: '' }), M.nome); b.dataset.m = m; b.draggable = false; $('lista').append(b); olho.observe(b); let c = null;
  b.addEventListener('pointerdown', e => { if (e.button) return; c = doCatalogo = { x: e.clientX, y: e.clientY, arrastou: false, toque: e.pointerType !== 'mouse' }; comeca(m); if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId); });
  b.addEventListener('click', e => { const k = c; c = null; if (k?.arrastou) return; if (!k || k.toque || !e.detail) { cancela(); poeSozinho(m); } else fala('Clique no cômodo para colocar. Esc cancela.'); });
}

/* ---------- Arquivos ---------- */
let baixar = null; const noClaude = !!window.claude?.use;
if (noClaude) window.claude.use('downloads').then(d => { baixar = d; }).catch(() => { });
async function entrega(nome, dados) {
  try {
    if (baixar) await baixar.save({ filename: nome, data: dados });
    else if (!noClaude) { const a = el('a', { href: URL.createObjectURL(new Blob([dados])), download: nome }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
    else return fala('Não é possível baixar arquivos nesta visualização.');
    fala('Arquivo pronto: ' + nome);
  } catch (e) { fala(e?.code === 'declined' ? 'Download cancelado.' : 'O download falhou. Tente de novo.'); }
}
// ZIP sem compressão com um único arquivo, porque a página não pode baixar .glb diretamente
function zip(nome, bytes) {
  const tab = new Uint32Array(256).map((_, i) => { for (let k = 0; k < 8; k++) i = i >>> 1 ^ (i & 1 ? 0xEDB88320 : 0); return i; }); let crc = -1; for (let i = 0; i < bytes.length; i++) crc = crc >>> 8 ^ tab[(crc ^ bytes[i]) & 255]; crc = ~crc >>> 0;
  const n = new TextEncoder().encode(nome), comum = v => { v.setUint16(0, 20, true); v.setUint16(8, 33, true); v.setUint32(10, crc, true); v.setUint32(14, bytes.length, true); v.setUint32(18, bytes.length, true); v.setUint16(22, n.length, true); };
  const a = new Uint8Array(30), c = new Uint8Array(46), f = new Uint8Array(22), V = u => new DataView(u.buffer);
  V(a).setUint32(0, 0x04034b50, true); comum(new DataView(a.buffer, 4)); V(c).setUint32(0, 0x02014b50, true); V(c).setUint16(4, 20, true); comum(new DataView(c.buffer, 6));
  V(f).setUint32(0, 0x06054b50, true); V(f).setUint16(8, 1, true); V(f).setUint16(10, 1, true); V(f).setUint32(12, 46 + n.length, true); V(f).setUint32(16, 30 + n.length + bytes.length, true);
  return new Blob([a, n, bytes, c, n, f]);
}
async function glb(so) {
  await MODELOS.tenta(so ? [so.modulo] : [...estado.objetos, ...(estado.predio?.tipos || []).flatMap(t => t.objetos || [])].map(o => o.modulo));
  if (!so && estado.predio) return glbPredio(); const fora = [], g = new T.Group(); g.name = so ? 'objeto' : 'cena';
  if (so) g.add(criarModulo(so)); else { g.add(criarTudo()); g.traverse(o => { if (o.name === 'baixa' || o.name === 'meia') fora.push(o); }); fora.forEach(o => o.removeFromParent()); for (const o of estado.objetos) { const q = criarModulo(o), m = mundo(o); q.position.set(m.x / 100, m.z / 100, m.y / 100); q.rotation.y = m.giro * Math.PI / 180; g.add(q); } }
  g.updateMatrixWorld(true); const r = await new GLTFExporter().parseAsync(g, { binary: true }); descarta(g); return new Uint8Array(r);
}
async function glbPredio() {               // andares iguais dividem as mesmas malhas, para o arquivo não crescer com a altura
  const g = new T.Group(), p = estado.predio, tipos = new Map(), usados = []; g.name = 'predio';
  p.pilha.forEach((t, k) => {
    const c = t + (k ? 'f' : ''); if (!tipos.has(c)) tipos.set(c, noTipo(t, k, () => { const a = new T.Group(), w = criarTudo(), fora = []; w.traverse(o => { if (o.name === 'baixa' || o.name === 'meia') fora.push(o); }); fora.forEach(o => o.removeFromParent()); for (const s of w.children) { const q = compacta(s); q.name = s.name; q.position.copy(s.position); a.add(q); } for (const o of estado.objetos) { const q = pega(o), m = mundo(o); usados.push(q); q.name = `${o.modulo}_${o.id}`; q.position.set(m.x / 100, m.z / 100, m.y / 100); q.rotation.y = m.giro * Math.PI / 180; a.add(q); } return a; }));
    const a = tipos.get(c).clone(); a.name = `andar_${k}`; a.position.y = k * PE / 100; g.add(a);
  });
  g.updateMatrixWorld(true); try { return new Uint8Array(await new GLTFExporter().parseAsync(g, { binary: true })); } finally { usados.forEach(larga); tipos.forEach(descarta); }
}
async function exporta(so) { const n = so ? `${so.modulo.replace('atlas-', '')}.glb` : estado.predio ? 'predio.glb' : casa() ? 'casa.glb' : 'comodo.glb'; try { await entrega(n.replace('glb', 'zip'), zip(n, await glb(so))); } catch (e) { console.error(e); fala('A exportação falhou.'); } }
$('forte').onclick = () => exporta(); $('salvar').onclick = () => entrega(estado.predio ? 'predio.json' : casa() ? 'casa.json' : 'comodo.json', JSON.stringify(estado, null, 2)); $('abrir').onclick = () => $('arquivo').click();
$('arquivo').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const n = limpar(JSON.parse(await f.text())), a = JSON.stringify(estado); troca(JSON.stringify(n)); foco = apto = null; sincroniza(); ficha(); registra(a); fala(estado.predio ? 'Prédio aberto.' : casa() ? 'Casa aberta.' : 'Cômodo aberto.'); } catch { fala('Este arquivo não é um cômodo do editor.'); } };
$('novo').onclick = () => { cancela(); sel = null; muda(() => { const fica = new Set(estado.objetos.filter(o => casa() && (MODULOS[o.modulo].apoio === 'abertura' || ['escada-predio', 'elevador'].includes(o.modulo) || !salasAbertas().includes(salaDe(o)))).map(o => o.id)); estado.objetos = estado.objetos.filter(o => fica.has(o.id)); }); ficha(); botoes(); fala((foco || !casa() ? 'Cômodo vazio.' : apto !== null ? 'Apartamento vazio.' : estado.predio ? 'Andar vazio.' : 'Casa vazia.') + ' Desfazer traz tudo de volta.'); };
$('desfazer').onclick = () => volta(passado, futuro); $('refazer').onclick = () => volta(futuro, passado);
filtra();
function montaPronto(n) { const a = JSON.stringify(estado); sel = foco = apto = null; pan.set(0, 0); zoom = 1; troca(JSON.stringify(limpar(n === 'Atlas' ? atlas() : PREDIOS[n] ? montaPredio(n) : CASAS[n] ? CASAS[n]() : PRONTOS[n]()))); ficha(); registra(a); botoes(); fala(PREDIOS[n] ? 'Prédio montado. Use a lista de andares para subir e descer.' : CASAS[n] ? 'Casa montada. Toque no nome de um cômodo para abrir só ele.' : `${n}: cômodo montado. Desfazer traz o seu de volta.`); }
const arquivoDe = n => './comodos/' + simples(n).replace(/[^a-z0-9]+/g, ' ').trim().replace(/ /g, '-') + '.webp';
for (const [g, nomes] of [['Prédios', Object.keys(PREDIOS)], ['Casas completas', Object.keys(CASAS)], ...Object.entries(GRUPOS_PRONTOS), ['Exemplo original', ['Atlas']]]) {
  const d = el('div', { className: 'fileira' });
  for (const n of nomes) { const b = el('button', { type: 'button' }, el('img', { alt: '', loading: 'lazy', width: 360, height: 300, src: arquivoDe(n) }), el('span', { textContent: n === 'Atlas' ? 'Escritório Atlas' : n }), ...(PREDIOS[n] ? [el('span', { className: 'med', textContent: (l => `${l.length} pavimentos, ${l.reduce((t, a) => t + ANDARES[a].aptos.length, 0)} apartamentos`)(PREDIOS[n]) })] : []), ...(CASAS[n] ? [el('span', { className: 'med', textContent: (l => `${l.length} cômodos, ${Math.round(l.reduce((t, s) => t + s.largura * s.profundidade, 0) / 1e4)} m²`)(CASAS[n]().salas) })] : [])); b.dataset.c = n; b.onclick = () => { $('galeria').close(); montaPronto(n); }; d.append(b); }
  $('salas').append(el('h3', { textContent: g }), d);
}
$('prontos').onclick = () => { cancela(); $('galeria').showModal(); };
$('fechar').onclick = () => $('galeria').close();
$('galeria').onclick = e => { if (e.target === $('galeria')) $('galeria').close(); };

/* ---------- Gerador por parâmetros ---------- */
const PAR0 = { que: 'casa', tema: '', mobilia: 'media', tamanho: 'media', codigo: '', manter: false, tipo: 'sala', largura: 480, profundidade: 400, quartos: 3, suites: 1, banheiros: 1, cozinha: 'sorteio', lavabo: false, escritorio: false, closet: false, despensa: false, lavanderia: true, varanda: true, criancas: true, andares: 6, aptosDe: 2, aptosAte: 6, quartosDe: 1, quartosAte: 3, suitesApto: 1, variacao: 'alguns', lazer: true };
const par = { ...PAR0 }, CHAVEG = 'editor-gerador-v1'; try { const v = JSON.parse(localStorage.getItem(CHAVEG)); for (const k in PAR0) if (v && typeof v[k] === typeof PAR0[k]) par[k] = v[k]; } catch { }
const novoCodigo = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');
// Tira o que não coube, para o resultado sair sem nada sobreposto
function semSobras(e) {
  const antes = estado, f = foco, a = apto, s = sobrepor; sobrepor = false; foco = apto = null;
  const filtra = t => { estado = { ...e, predio: undefined, salas: t.salas, objetos: t.objetos }; const porSala = new Map(), fora = new Set(t.objetos.filter(o => !cabe(o, porSala)).map(o => o.id)); return t.objetos.filter(o => !fora.has(o.id) && !fora.has(o.sobre)); };
  try { for (const t of e.predio?.tipos || []) if (t.salas) t.objetos = filtra(t); e.objetos = filtra(e); } finally { estado = antes; foco = f; apto = a; sobrepor = s; } return e;
}
let gerando = false;
async function geraAgora() {
  if (gerando) return; gerando = true; if (!$('gerar').querySelector('.pe')) painelGerar(); const bt = $('gerar').querySelector('.pe button'); bt.disabled = true; bt.textContent = 'Gerando…'; if (!par.manter || !par.codigo.trim()) par.codigo = novoCodigo(); par.codigo = par.codigo.trim().toUpperCase().slice(0, 20); const p = { ...par, suites: Math.min(par.suites, par.quartos) };
  const aviso = async t => { clearTimeout(falas); $('aviso').textContent = t; await new Promise(f => setTimeout(f, 16)); };
  try {
    await aviso('Desenhando a planta…'); const r = p.que === 'comodo' ? geraComodo(p) : p.que === 'casa' ? geraCasa(p) : await geraPredio(p, aviso), n = semSobras(limpar(r.estado)), a = JSON.stringify(estado);
    sel = foco = apto = null; pan.set(0, 0); zoom = 1; troca(JSON.stringify(n)); registra(a); botoes(); fala(`Pronto. Código ${p.codigo}.`); if (innerWidth <= 640) mostraGerador(false);
  } catch (x) { console.error(x); fala('Não consegui gerar com esses parâmetros. Tente de novo.'); }
  gerando = false; try { localStorage.setItem(CHAVEG, JSON.stringify(par)); } catch { } painelGerar();
}
function painelGerar() {
  const cx = $('gerar'), rola = cx.scrollTop, foi = document.activeElement?.id; cx.replaceChildren(); const rot = (t, id) => el('label', { htmlFor: id, textContent: t });
  const seg = (t, k, ops) => { const s = el('div', { className: 'seg', role: 'group', ariaLabel: t }); for (const [v, n] of ops) { const b = el('button', { type: 'button', id: `g-${k}-${v}`, textContent: n, ariaPressed: String(par[k] === v) }); b.onclick = () => { par[k] = v; painelGerar(); }; s.append(b); } cx.append(...(t ? [el('div', { className: 'rot', textContent: t })] : []), s); };
  const lista = (t, k, ops) => { const s = el('select', { id: 'g-' + k }, ...ops.map(([v, n]) => el('option', { value: v, textContent: n }))); s.value = par[k]; s.onchange = () => { par[k] = s.value; if (k === 'tipo') { [, par.largura, par.profundidade] = TIPOS[s.value]; painelGerar(); } }; cx.append(rot(t, 'g-' + k), s); };
  const reg = (t, k, a, b, un = '', passo = 1, zero) => { const txt = v => v === 0 && zero ? zero : v + un, o = el('output', { textContent: txt(par[k]) }), i = el('input', { type: 'range', id: 'g-' + k, min: a, max: b, step: passo, value: par[k] }); i.oninput = () => { par[k] = +i.value; o.textContent = txt(par[k]); }; i.onchange = () => { for (const [x, y] of [['aptosDe', 'aptosAte'], ['quartosDe', 'quartosAte']]) if (par[x] > par[y]) k === x ? par[y] = par[x] : par[x] = par[y]; if (k === 'quartos') par.suites = Math.min(par.suites, par.quartos); painelGerar(); }; cx.append(el('label', { htmlFor: 'g-' + k }, t, o), i); };
  const marcas = l => cx.append(el('div', { className: 'marcas' }, ...l.map(([k, t]) => { const i = el('input', { type: 'checkbox', id: 'g-' + k, checked: par[k] }); i.onchange = () => { par[k] = i.checked; }; return el('label', { className: 'marca' }, i, t); })));
  const f = el('button', { type: 'button', textContent: 'Fechar' }); f.onclick = () => mostraGerador(false); cx.append(el('div', { className: 'cab' }, el('h2', { textContent: 'Gerar interior' }), f));
  seg('', 'que', [['comodo', 'Cômodo'], ['casa', 'Casa'], ['predio', 'Prédio']]);
  if (par.que === 'comodo') { lista('Tipo de cômodo', 'tipo', Object.entries(TIPOS).map(([k, v]) => [k, v[0]])); reg('Largura', 'largura', 220, 800, ' cm', 10); reg('Profundidade', 'profundidade', 220, 800, ' cm', 10); }
  if (par.que === 'casa') { reg('Quartos', 'quartos', 1, 6); reg('Desses, suítes', 'suites', 0, par.quartos); reg('Banheiros sociais', 'banheiros', 1, 3); lista('Cozinha', 'cozinha', [['sorteio', 'Sortear'], ['aberta', 'Aberta para a sala'], ['fechada', 'Fechada, com porta']]); marcas([['varanda', 'Varanda'], ['lavanderia', 'Lavanderia'], ['escritorio', 'Escritório'], ['lavabo', 'Lavabo'], ['despensa', 'Despensa'], ['closet', 'Closet na suíte'], ['criancas', 'Quartos infantis']]); }
  if (par.que === 'predio') { reg('Andares, sem o térreo', 'andares', 1, 39); reg('Apartamentos por andar, de', 'aptosDe', 1, 8); reg('até', 'aptosAte', 1, 8); reg('Quartos por apartamento, de', 'quartosDe', 0, 4, '', 1, 'estúdio'); reg('até', 'quartosAte', 0, 4, '', 1, 'estúdio'); reg('Suítes por apartamento, até', 'suitesApto', 0, 2); seg('Andares diferentes', 'variacao', [['iguais', 'Iguais'], ['alguns', 'Alguns'], ['todos', 'Muitos']]); marcas([['lazer', 'Lazer no térreo'], ['criancas', 'Quartos infantis']]); }
  if (par.que !== 'comodo') seg('Tamanho dos cômodos', 'tamanho', [['compacta', 'Menor'], ['media', 'Médio'], ['ampla', 'Maior']]);
  lista('Estilo', 'tema', [['', 'Sortear'], ...Object.entries(TEMAS).map(([k, v]) => [k, v.nome])]); seg('Decoração', 'mobilia', [['pouca', 'Pouca'], ['media', 'Média'], ['cheia', 'Cheia']]);
  const c = el('input', { type: 'text', id: 'g-codigo', value: par.codigo, maxLength: 20, autocomplete: 'off', spellcheck: false, placeholder: 'Sorteado ao gerar' }); c.oninput = () => { par.codigo = c.value; par.manter = !!c.value.trim(); const m = $('g-manter'); if (m) m.checked = par.manter; }; cx.append(rot('Código do resultado', 'g-codigo'), c); marcas([['manter', 'Repetir este código']]); cx.lastChild.style.gridTemplateColumns = '1fr';
  cx.append(el('div', { className: 'pe' }, el('button', { type: 'submit', textContent: 'Gerar' }))); cx.scrollTop = rola; if (foi && foi.startsWith('g-')) $(foi)?.focus({ preventScroll: true });
}
function mostraGerador(v) { $('gerar').hidden = !v; $('abregerar').ariaExpanded = String(v); if (v) painelGerar(); pintar(); }
$('gerar').onsubmit = e => { e.preventDefault(); geraAgora(); }; $('abregerar').onclick = () => mostraGerador($('gerar').hidden);
/* ---------- Quarteirão ---------- */
// Confere um andar gerado e espera os modelos 3D dele chegarem
async function preparaPiso(e) {
  const n = semSobras(limpar(e)), lista = [...new Set(n.objetos.map(o => o.modulo).filter(m => MODULOS[m].arquivo))];
  // Limita os GLBs em voo sem esperar o mais lento de cada lote.
  const proximo = async () => { while (lista.length) await MODELOS.tenta([lista.pop()]); };
  await Promise.all(Array.from({ length: Math.min(lista.length, 8) }, proximo));
  return n;
}
// Desenha um andar inteiro, visto do quarto de volta q, sem mexer no que está aberto no editor
function* pisoDoJogo() {
  const g = new T.Group(), w = yield* criaSalas(true), usados = []; yield;
  const vistos = [], muros = new Map(), donos = new Map(), muro = k => { if (!muros.has(k)) muros.set(k, new T.Group()); return muros.get(k); }; Object.assign(g.userData, { vistos, donos }); const lista = listaParedes(w), soleiras = new T.Group(), altos = new Map();
  for (const c of w.children) { yield; for (const x of [...c.children]) if (x.name.startsWith('parede_')) { const pe = x.clone(); soleiras.add(pe); pe.position.add(c.position); pe.children[0].geometry = new T.BoxGeometry(...(x.userData.nx ? [.1, .09, x.userData.comp / 100] : [x.userData.comp / 100, .09, .1])); pe.children[0].rotation.set(0, 0, 0); pe.children[0].position.set(...x.userData.pe); x.position.add(c.position); muro(`m:${c.userData.sala}:${x.userData.giro}`).add(x); } }
  const base = o => o.sobre ? base(acha(o.sobre)) : o, some = o => MODULOS[base(o).modulo].apoio !== 'teto', dono = o => { const b = base(o); return suspenso(b) ? `m:${b.sala || salaDe(b).id}:${b.giro}` : !/^(escada|elevador)/.test(b.modulo) && medidasDe(b).altura > 150 ? 'a:' + b.id : null; };
  g.add(w); for (const o of estado.objetos) { if (!some(o)) continue; vistos.push(o.id); const k = dono(o); if (k) { donos.set(o.id, k); if (k[0] === 'a') altos.set(k, medidasDe(base(o)).altura / 100); } if (/^porta/.test(o.modulo)) continue; const x = pega(o), m = mundo(o); usados.push(x); x.position.set(m.x / 100, m.z / 100, m.y / 100); x.rotation.y = m.giro * Math.PI / 180; (k ? muro(k) : g).add(x); yield; }
  const r = compacta(g, true), partes = new Map(); for (const [k, m] of muros) { yield; const f = compacta(m, true); f.name = k; f.userData.muro = k; r.add(f); partes.set(k, [{ o: f, y: 0, b: 0 }]); } usados.forEach(larga);
  const M = r.userData.muros = new Muros([...lista.map(w => ({ ...w, chave: 'm:' + w.chave, objs: partes.get('m:' + w.chave) })), ...[...altos].map(([chave, H]) => ({ chave, H, objs: partes.get(chave) }))]), s = r.userData.soleiras = compacta(soleiras, true); s.name = 'soleiras'; r.add(M.g, s); return r;
}
// comJogo: todas as paredes até em cima, cada uma em um grupo com o que está preso nela, para o jogo poder sumir com a parede inteira. Os móveis altos também
// ficam separados. As portas ficam de fora, porque no jogo elas abrem e fecham.
// Fora do jogo, o que não muda com o giro (chão e móveis soltos) é juntado uma vez e reaproveitado nos outros três lados.
// comMuros: as paredes até em cima, para os modos que não são o "Cortadas". O desenho serve para os quatro lados. As paredes que sobem e baixam sempre juntas ficam
// em um grupo só: a chave g:0110 diz em quais quartos de volta elas ficam em pé no modo automático.
let pisoBase = null;
// Devolve o estado ao editor entre fatias: ele e o jogo podem usar estilos e plantas diferentes.
async function adiantaPiso(e, q, comJogo) {
  const { cede } = await import('./efeitos/trabalho.js'), obra = comJogo ? pisoDoJogo() : pisoDeVisita(e, true); let g;
  // Ceder a fila de tarefas pode executar várias fatias antes de a tela atualizar.
  // No jogo, só uma por quadro, com pelo menos 1 ms para avançar numa máquina ocupada.
  do {
    const inicio = comJogo ? await new Promise(requestAnimationFrame) : performance.now();
    const verba = comJogo ? Math.max(1, Math.min(3, 15 - (performance.now() - inicio))) : 5;
    g = desenhaPiso(e, q, comJogo, !comJogo, obra, verba);
    if (!comJogo && !g) await cede();
  } while (!g);
  return g;
}
function desenhaPiso(e, q, comJogo, comMuros, obra, verba = 5) {
  const antes = [estado, foco, apto, az, sel], outro = e.estilo !== estado.estilo; estado = e; foco = apto = sel = null; az = Math.PI / 4 + q * Math.PI / 2; if (outro) usarEstilo(e.estilo); regraAntiga = true;
  try {
    const p = obra || (comJogo ? pisoDoJogo() : pisoDeVisita(e, comMuros)), ate = performance.now() + verba;
    do { const r = p.next(); if (r.done) return r.value; } while (!obra || performance.now() < ate);
    return null;
  } finally { regraAntiga = false; [estado, foco, apto, az, sel] = antes; if (outro) usarEstilo(estado.estilo); }
}
function* pisoDeVisita(e, comMuros) {
  const grupos = new Map(), salasM = estado.salas.map(s => ({ id: s.id, r: [s.x / 100, s.y / 100, (s.x + s.largura) / 100, (s.y + s.profundidade) / 100] })), frente = comMuros && [0, 1, 2, 3].map(v => paredesNaFrente(salasM, salasM, [Math.sin(Math.PI / 4 + v * Math.PI / 2), Math.cos(Math.PI / 4 + v * Math.PI / 2)]));
  const junto = k => { const c = 'g:' + frente.map(f => f.baixas.has(k) ? 0 : 1).join(''); if (!grupos.has(c)) grupos.set(c, { chave: c, H: estado.comodo.altura / 100, g: new T.Group(), paredes: [] }); return grupos.get(c); };
  const g = new T.Group(), w = criarTudo(comMuros), usados = [], pronta = pisoBase?.e === e && pisoBase.g, base = new T.Group(); yield;
  for (const c of w.children) { const chao = c.children.filter(o => !o.name.startsWith('parede_')); if (pronta) chao.forEach(o => { c.remove(o); o.traverse(x => x.geometry?.dispose()); }); else { const b = new T.Group(); b.position.copy(c.position); b.quaternion.copy(c.quaternion); b.add(...chao); base.add(b); } const S = estado.salas.find(s => s.id === c.userData.sala); for (const o of c.children) if (o.name.startsWith('parede_')) { const gi = o.userData.giro, k = comMuros || alta(S, gi) ? 0 : visivel(gi) || atras(S, gi, 12) ? 2 : 1; [...o.children].forEach((x, i) => { x.visible = true; if (i !== k) { o.remove(x); x.geometry.dispose(); } }); } }
  if (comMuros) for (const c of w.children) for (const o of [...c.children]) if (o.muro) { const m = junto(`${c.userData.sala}:${o.muro.giro}`); m.paredes.push(muroEm(o, c.position.x, c.position.z)); o.position.add(c.position); m.g.add(o); }
  const vistos = []; g.userData.vistos = vistos; g.add(w); for (const o of estado.objetos) { let r = o; while (r.sobre) r = acha(r.sobre); if (comMuros ? MODULOS[r.modulo].apoio === 'teto' : !aparece(o)) continue; vistos.push(o.id); const gira = suspenso(r); if (!gira && pronta) continue; const x = pega(o), m = mundo(o); usados.push(x); x.position.set(m.x / 100, m.z / 100, m.y / 100); x.rotation.y = m.giro * Math.PI / 180; (!gira ? base : comMuros ? junto(`${r.sala}:${r.giro}`).g : g).add(x); yield; }
  const r = compacta(g, true); if (comMuros) { const l = [...grupos.values()].map(({ g, ...w }) => { const f = compacta(g, true); f.name = f.userData.muro = w.chave; r.add(f); return { ...w, objs: [{ o: f, y: 0, b: 0 }] }; }), M = r.userData.muros = new Muros(l); r.userData.frente = frente; r.add(M.g); } if (!pronta) pisoBase = { e, g: compacta(base, true) }; r.add(...(pronta || pisoBase.g).clone().children); usados.forEach(larga); return r;
}
// Onde está cada objeto de um andar, em cm, e as caixas que ele ocupa. Usado pelo jogo.
function lePiso(e) { const antes = estado; estado = e; try { return estado.objetos.map(o => ({ o, ...mundo(o), d: medidasDe(o), caixas: caixas(o), lim: limites(o) })); } finally { estado = antes; } }
function abrePiso(e, nome) { const a = JSON.stringify(estado); foco = apto = sel = null; pan.set(0, 0); zoom = 1; troca(JSON.stringify({ ...e, nome })); registra(a); botoes(); if (innerWidth <= 640) mostraGerador(false); }
// bairro: true abre o bairro, false só o quarteirão, vazio volta para o que estava aberto
async function abreQuarteirao(bairro) {
  cancela(); const b = $(bairro ? 'abrebairro' : 'abrequarteirao'); b.disabled = true; fala(bairro ? 'Montando o bairro…' : 'Montando o quarteirão…');
  try { const m = await import('./quarteirao.js'); await new Promise(f => setTimeout(f, 30)); await m.mostra(true, { gera: async (p, nome) => { Object.assign(par, p); await geraAgora(); par.manter = false; painelGerar(); if (estado.salas) { estado.nome = nome; guarda(); ficha(); } }, entrega, zip, preparaPiso, adiantaPiso, desenhaPiso, lePiso, abrePiso }, bairro); $('aviso').textContent = ''; }
  catch (x) { console.error(x); fala('Não consegui abrir o quarteirão. Tente de novo.'); } b.disabled = false;
}
$('abrequarteirao').onclick = () => abreQuarteirao(false); $('abrebairro').onclick = () => abreQuarteirao(true); $('volta').onclick = () => abreQuarteirao();
$('casa').onclick = sobeNivel; $('sobe').onclick = () => vaiAndar(estado.predio.andar + 1); $('desce').onclick = () => vaiAndar(estado.predio.andar - 1); $('sozinho').onclick = () => { soAndar = !soAndar; pan.set(0, 0); zoom = 1; etiquetas(); empilha(); botoes(); pintar(); }; $('rotulos').onclick = () => { comNomes = !comNomes; etiquetas(); pintar(); };
menuParedes($('paredes')); $('gira1').onclick = () => { quarto--; pintar(); }; $('gira2').onclick = () => { quarto++; pintar(); }; $('mais').onclick = () => aproxima(1.25); $('menos').onclick = () => aproxima(.8);
$('sala').onclick = () => { seleciona(null); $('sala').ariaPressed = String(document.body.classList.toggle('sala')); };
$('sobrepor').onclick = () => { sobrepor = !sobrepor; $('sobrepor').ariaPressed = String(sobrepor); fala(sobrepor ? 'Agora os objetos podem se sobrepor.' : 'Os objetos voltaram a exigir espaço livre.'); sincroniza(); };
$('grade').onclick = () => { grade = !grade; $('grade').ariaPressed = String(grade); sincroniza(); };
addEventListener('keydown', e => {
  if ($('galeria').open || !$('quarteirao').hidden) return; if (e.target.closest?.('#gerar')) { if (e.key === 'Escape') mostraGerador(false); return; } if (e.target.matches('input:not([type=range]),select')) { if (e.key === 'Escape') e.target.blur(); return; } const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey;
  if (c && k === 'z') { e.preventDefault(); e.shiftKey ? volta(futuro, passado) : volta(passado, futuro); } else if (c && k === 'y') { e.preventDefault(); volta(futuro, passado); }
  else if (c && k === 'd') { e.preventDefault(); duplica(); } else if (c) return;
  else if (k === 'escape') { if (pendente || arrasto) cancela(); else if (sel) seleciona(null); else sobeNivel(); } else if (k === 'r') gira(); else if (k === 'delete' || k === 'backspace') apaga();
  else if (k === 'q') $('gira1').click(); else if (k === 'e') $('gira2').click(); else if (e.key === 'Alt') e.preventDefault();
  else if (k.startsWith('arrow') && document.activeElement === canvas && acha(sel) && !pendente) {
    e.preventDefault(); const o = acha(sel), s = passo(e.altKey), d = { arrowup: 180, arrowright: 90, arrowdown: 0, arrowleft: 270 }[k], [x, y] = roda(0, s, (d + ((quarto % 4) + 4) % 4 * 90 - (o.sobre ? mundo(acha(o.sobre)).giro : 0) + 720) % 360);
    muda(() => { if (daParede(o)) { if (o.giro % 180) o.y += y; else o.x += x; } else { o.x += x; o.y += y; } return cabe(o); });
  }
});

function inicia(guardado) {
  let e = guardado?.estado; if (!e) try { e = JSON.parse(localStorage.getItem(CHAVE)); } catch { }
  try { estado = limpar(e); } catch { estado = null; }
  // Abre no gerador: sem trabalho salvo, ou com o Atlas aberto, começa por uma casa nova
  let antigo = null; if (!estado || (!estado.salas && estado.objetos.some(o => MODULOS[o.modulo].atlas))) {
    if (estado && JSON.stringify(estado) !== JSON.stringify(limpar(atlas()))) antigo = JSON.stringify(estado);
    par.que = 'casa'; if (!par.manter || !par.codigo) par.codigo = novoCodigo();
    try { estado = semSobras(limpar(geraCasa({ ...par, suites: Math.min(par.suites, par.quartos) }).estado)); } catch (x) { console.error(x); estado ||= limpar(atlas()); antigo = null; }
  }
  usarEstilo(estado.estilo); $('aviso').textContent = ''; refaz(); if (antigo) { registra(antigo); fala('Casa nova gerada. Desfazer traz o seu Atlas de volta.'); } mostraGerador(true); requestAnimationFrame(quadro);
  window.claude?.hot?.snapshot?.(() => ({ estado: pendente ? JSON.parse(pendente.antes) : estado }));
}
if (window.claude?.hot?.ready) window.claude.hot.ready(inicia); else inicia(window.claude?.hot?.data);
window.editor = { gera: async p => { Object.assign(par, p); await geraAgora(); }, estado: () => estado, monta: montaPronto, abre, vai: vaiAndar, apto: abreApto, aptoAtual: () => apto, troca: e => { foco = apto = null; troca(JSON.stringify(limpar(e))); }, foco: () => foco, nomes: v => { comNomes = v; etiquetas(); pintar(); }, chama: () => render.info.render.calls, paredes: m => { if (m) mudaParede(m); return { modo: modoParede(), baixas: [...baixas], altura: Object.fromEntries(muros.fixos.map(w => [w.chave, w.v])) }; }, sob: (x, y) => { mira({ clientX: x, clientY: y }); const a = alvo(); return { objeto: a?.id || null, sala: salaSob(a) }; }, cabe: id => cabe(acha(id)), glb, zip, limpar, tela: id => { const m = mundo(acha(id)), v = new T.Vector3(m.x / 100, (m.z + medidasDe(acha(id)).altura / 2) / 100, m.y / 100).project(cam), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, ponto: (x, y) => { const v = new T.Vector3(x / 100, 0, y / 100).project(cam), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; } };

// Gerador procedural: a partir de parâmetros e de um código, desenha a planta e mobilia cômodos, casas e prédios. O mesmo código com os mesmos parâmetros dá sempre o mesmo resultado.
import { gera } from './gerador.js';
import { MODULOS } from './modulos.js';
import { montaAndar } from './predios.js';

/* ---------- Sorteio repetível ---------- */
export function sorteio(txt) {
  let h = 1779033703; for (const c of String(txt)) { h = Math.imul(h ^ c.charCodeAt(0), 3432918353); h = h << 13 | h >>> 19; } h = Math.imul(h ^ h >>> 16, 2246822507) ^ h >>> 13;
  const r = () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; r.i = (a, b) => a + Math.floor(r() * (b - a + 1)); r.de = l => l[Math.floor(r() * l.length)]; r.chance = p => r() < p; r.d = (a, b) => Math.round((a + r() * (b - a)) / 10) * 10; return r;
}

/* ---------- Estilos: cores dos móveis, pisos e paredes ---------- */
const E = (nome, tema, piso, paredes, molhado) => ({ nome, tema, piso, paredes, molhado });
export const TEMAS = {
  marinho: E('Azul e madeira escura', { estilos: ['Art déco', 'Clássico', 'Retrô', 'Contemporâneo'], mad: 'nogueira', mad2: 'carvalho', tec: 'linho', alm: 'petroleo', dest: 'mostarda', fr: 'petroleo', tap: 'linho', col: 'petroleo', man: 'mostarda' }, ['nogueira', 'mel'], ['areia', 'petroleo', 'claro', 'areia'], ['petroleo', 'claro', 'cimento']),
  natural: E('Verde natural', { estilos: ['Orgânico', 'Boho', 'Moderno brasileiro', 'Rústico', 'Praiano'], mad: 'carvalho', mad2: 'carvalho', tec: 'verde', alm: 'mostarda', dest: 'terracota', fr: 'verde', tap: 'linho', col: 'verde', man: 'linho' }, ['carvalho', 'mel'], ['verde', 'claro', 'areia', 'areia'], ['verde', 'claro', 'terracota']),
  urbano: E('Cinza urbano', { estilos: ['Industrial', 'Urbano compacto', 'Moderno', 'Contemporâneo'], mad: 'grafite', mad2: 'mel', tec: 'grafite', alm: 'terracota', dest: 'petroleo', fr: 'grafite', tap: 'linho', col: 'azul', man: 'linho' }, ['cimento', 'mel'], ['cimento', 'claro', 'cimento', 'petroleo'], ['cimento', 'claro', 'branco']),
  quente: E('Quente e colorido', { estilos: ['Retrô', 'Moderno brasileiro', 'Boho', 'Moderno'], mad: 'mel', mad2: 'mel', tec: 'petroleo', alm: 'mostarda', dest: 'marsala', fr: 'marsala', tap: 'linho', col: 'marsala', man: 'mostarda' }, ['mel', 'carvalho'], ['terracota', 'areia', 'marsala', 'rosa'], ['terracota', 'marsala', 'claro']),
  claro: E('Claro escandinavo', { estilos: ['Escandinavo', 'Japandi', 'Minimalista', 'Praiano'], mad: 'carvalho', mad2: 'claro', tec: 'claro', alm: 'azul', dest: 'azul', fr: 'branco', tap: 'linho', col: 'linho', man: 'azul' }, ['carvalho', 'claro'], ['branco', 'claro', 'branco', 'areia'], ['branco', 'claro']),
  suave: E('Rosa suave', { estilos: ['Provençal', 'Escandinavo', 'Minimalista', 'Orgânico'], mad: 'branco', mad2: 'carvalho', tec: 'rosa', alm: 'claro', dest: 'verde', fr: 'rosa', tap: 'linho', col: 'rosa', man: 'linho' }, ['carvalho', 'claro'], ['rosa', 'claro', 'areia', 'verde'], ['rosa', 'claro', 'branco'])
};
const FALTA = { pouca: .6, media: .22, cheia: 0 }, estiloDe = (par, R) => TEMAS[par.tema] || TEMAS[R.de(Object.keys(TEMAS))];
const sala = (id, nome, x, y, w, d, tipo, piso, parede, ab = [], t = {}) => ({ id, nome, x, y, w, d, tipo, piso, parede, ab, t });
export const TIPOS = {
  sala: ['Sala de estar', 480, 400], jantar: ['Sala de jantar', 400, 360], cozinha: ['Cozinha', 400, 340], casal: ['Quarto de casal', 400, 360], solteiro: ['Quarto de solteiro', 340, 340], infantil: ['Quarto infantil', 360, 360], irmaos: ['Quarto dos irmãos', 380, 360], bebe: ['Quarto de bebê', 360, 340],
  banheiro: ['Banheiro', 280, 240], lavanderia: ['Lavanderia', 320, 240], closet: ['Closet', 300, 260], escritorio: ['Escritório', 340, 300], estudio: ['Estúdio', 500, 480], varanda: ['Varanda', 460, 280], academia: ['Academia', 560, 460], jogos: ['Salão de jogos', 560, 480], festas: ['Salão de festas', 640, 540], cowork: ['Coworking', 600, 460], brinca: ['Brinquedoteca', 420, 380]
};
const MOLHADO = ['banheiro', 'lavanderia', 'lavabo', 'cozinha', 'academia', 'despensa'], pisoDe = (tipo, est, R) => ({ banheiro: 'marmore', lavabo: 'marmore', cozinha: R.de(['cimento', 'claro']), lavanderia: 'cimento', academia: 'cimento', despensa: 'cimento' })[tipo] || est.piso[0];
const paredeDe = (tipo, est, R) => R.de(MOLHADO.includes(tipo) ? est.molhado : est.paredes);
// Ajustes sorteados para cada tipo de cômodo
function ajustes(tipo, w, d, est, R) {
  const t = {}, area = w * d;
  if (['casal', 'solteiro', 'infantil', 'irmaos', 'bebe'].includes(tipo)) { t.col = R.de([est.tema.col, 'petroleo', 'verde', 'marsala', 'azul', 'terracota', est.tema.col]); t.dest = R.de([est.tema.dest, est.tema.dest, 'mostarda', 'terracota', 'verde']); }
  if (tipo === 'casal') { t.cama = R.de(['cama-casal', 'cama-estofada', 'cama-dossel']); t.camaL = area < 125000 || Math.min(w, d) < 345 ? 150 : area < 160000 ? R.de([150, 160]) : R.de([160, 180]); t.esp = R.chance(.35); if (!MODULOS[t.cama].limites?.largura && (area < 140000 || Math.min(w, d) < 360)) t.cama = 'cama-casal'; }
  if (tipo === 'sala') { const g = Math.min(w, d); t.sofa = g < 380 ? 180 : R.de([210, 230]); if (g >= 400 && area > 230000) t.jantar = R.de([4, 6]); else if (area > 190000) t.jantar = 4; t.jx = R.de([.3, .5, .7]); t.jy = R.de([.25, .75, .8]); if (area > 260000) t.extra = R.de([0, 'piano', 'lareira', 0]); if (area > 330000 && R.chance(.4)) t.extra = 'sinuca'; }
  if (tipo === 'cozinha') { if (area > 105000) t.mesa = area > 170000 ? 6 : area > 135000 ? 4 : 2; t.mx = R.de([.4, .6]); t.my = R.de([.65, .7]); if (area > 150000 && Math.min(w, d) > 330 && R.chance(.4)) { t.ilha = 1; delete t.mesa; } if (R.chance(.3)) t.gel = 'geladeira-duplex'; }
  if (tipo === 'banheiro') { t.bx = R.de(['i', 'f']); if (area > 75000 && R.chance(.4)) t.duplo = 1; } return t;
}

/* ---------- Transformações da planta, antes de mobiliar ---------- */
const troca = (ab, f) => ab.map(a => { const [w, p, ...r] = a.split(':'), [w2, p2] = f(w, +p); return [w2, p2, ...r].join(':'); });
const espX = l => { const W = Math.max(...l.map(s => s.x + s.w)); return l.map(s => ({ ...s, x: W - s.x - s.w, ab: troca(s.ab, (w, p) => w === 'o' ? ['l', p] : w === 'l' ? ['o', p] : [w, s.w - p]) })); };
const espY = l => { const D = Math.max(...l.map(s => s.y + s.d)); return l.map(s => ({ ...s, y: D - s.y - s.d, ab: troca(s.ab, (w, p) => w === 'n' ? ['s', p] : w === 's' ? ['n', p] : [w, s.d - p]) })); };
const gira = l => l.map(s => ({ ...s, x: s.y, y: s.x, w: s.d, d: s.w, ab: troca(s.ab, (w, p) => [{ n: 'o', o: 'n', s: 'l', l: 's' }[w], p]) }));
const zera = l => { const x = Math.min(...l.map(s => s.x)), y = Math.min(...l.map(s => s.y)); return l.map(s => ({ ...s, x: s.x - x, y: s.y - y })); };

/* ---------- Mobiliar e escolher a melhor tentativa ---------- */
function arruma(casa) { for (const o of casa.objetos) for (const [k, v] of Object.entries(o.materiais)) if (!MODULOS[o.modulo].materiais[k]?.[2].includes(v)) delete o.materiais[k]; return casa; }
function melhor(fn, codigo, vezes = 10) {   // refaz a planta com outro sorteio quando falta algo importante
  let m = null; for (let i = 0; i < vezes; i++) { const r = fn(sorteio(codigo + '/' + i)), n = r.rel.length; if (!m || n < m.rel.length) m = r; if (!n) break; } arruma(m.casa); return m;
}

/* ---------- Cômodo avulso ---------- */
export function geraComodo(par) {
  const tipo = TIPOS[par.tipo] ? par.tipo : 'sala', w = Math.round(par.largura), d = Math.round(par.profundidade);
  const r = melhor(R => {
    const est = estiloDe(par, sorteio(par.codigo + 'e')), ab = [], porta = R.de(['s', 'o', 'l']), mp = porta === 's' ? w : d, a = R.chance(.5) ? 60 : mp - 60; ab.push(`${porta}:${a}:p:${tipo === 'banheiro' ? 76 : 90}`);
    const larga = R.chance(.35) ? 'c' : 'j', jl = Math.min(tipo === 'banheiro' ? 70 : R.de([120, 150, 180]), w - 80); ab.push(tipo === 'varanda' ? `n:${w / 2}:b:${Math.min(180, w - 60)}` : `n:${Math.round(w * R.de([.35, .5, .65]) / 5) * 5}:${tipo === 'banheiro' ? 'a' : larga}:${jl}`);
    const p2 = ab[1].split(':'), c = Math.min(w - jl / 2 - 10, Math.max(jl / 2 + 10, +p2[1])); p2[1] = c; ab[1] = p2.join(':');
    return gera({ nome: TIPOS[tipo][0], H: 260, tema: est.tema, salas: [sala('s', TIPOS[tipo][0], 0, 0, w, d, tipo, pisoDe(tipo, est, R), paredeDe(tipo, est, R), ab, ajustes(tipo, w, d, est, R))], rnd: R, falta: FALTA[par.mobilia] ?? .2 });
  }, par.codigo, 8), { casa } = r, S = casa.salas[0];
  return { rel: r.rel, estado: { versao: 3, estilo: 'atlas', comodo: { largura: w, profundidade: d, altura: 260, piso: S.piso, parede: S.parede }, objetos: casa.objetos.map(({ sala: _, ...o }) => o) } };
}

/* ---------- Casa: duas fileiras de quartos e banheiros, corredor no meio e a parte social na ponta ---------- */
const QUARTO = { casal: 'Quarto de casal', solteiro: 'Quarto', infantil: 'Quarto infantil', irmaos: 'Quarto dos irmãos', bebe: 'Quarto de bebê' };
function quartos(n, suites, R, par) {
  const l = []; for (let i = 0; i < n; i++) { const su = i < suites, tipo = i === 0 || (su && R.chance(.75)) ? 'casal' : R.de(par.criancas ? ['infantil', 'irmaos', 'bebe', 'solteiro'] : ['solteiro', 'solteiro', 'casal']); l.push({ tipo, su }); }
  const nomes = {}; for (const q of l) { let nm = q.su ? 'Suíte' : QUARTO[q.tipo]; nomes[nm] = (nomes[nm] || 0) + 1; q.nome = nomes[nm] > 1 ? `${nm} ${nomes[nm]}` : nm; } return l;
}
function plantaCasa(par, R, est) {
  const M = { compacta: 0, media: 1, ampla: 2 }[par.tamanho] ?? 1, D = () => R.d([330, 350, 390][M], [350, 390, 430][M]), D1 = D(), D2 = D(), C = 110, l = [];
  const lgq = t => t === 'casal' ? R.d([330, 350, 400][M], [350, 400, 450][M]) : R.d([310, 330, 360][M], [330, 360, 400][M]), lgb = () => R.d([190, 200, 220][M], [200, 230, 250][M]);
  // unidades: grupos de cômodos que ficam lado a lado na mesma fileira
  const un = []; let nb = 0; const qs = quartos(par.quartos, Math.min(par.suites, par.quartos), R, par);
  for (const q of qs) { const g = [{ ...q, w: lgq(q.tipo), porta: 1 }]; if (q.su) { const b = { tipo: 'banheiro', nome: 'Banheiro da ' + q.nome.toLowerCase(), w: lgb(), liga: 1 }; R.chance(.5) ? g.push(b) : g.unshift(b); if (par.closet && q === qs[0]) { const c = { tipo: 'closet', nome: 'Closet', w: R.d(180, 220), liga: 1 }; g[0] === b ? g.push(c) : g.unshift(c); } } un.push(g); }
  for (let i = 0; i < par.banheiros; i++) un.push([{ tipo: 'banheiro', nome: par.banheiros > 1 ? `Banheiro ${++nb}` : 'Banheiro', w: lgb(), porta: 1 }]);
  if (par.lavabo) un.push([{ tipo: 'lavabo', nome: 'Lavabo', w: 150, porta: 1 }]); if (par.escritorio) un.push([{ tipo: 'escritorio', nome: 'Escritório', w: R.d(280, 340), porta: 1 }]); if (par.despensa) un.push([{ tipo: 'despensa', nome: 'Despensa', w: R.d(170, 210), porta: 1 }]);
  let Ws = R.d([420, 480, 560][M], [470, 550, 640][M]); if (par.quartos > 3) Ws += 40; const lavFora = par.lavanderia && Ws < 500; if (lavFora) un.push([{ tipo: 'lavanderia', nome: 'Lavanderia', w: R.d(220, 270), porta: 1 }]);
  // divide as unidades nas duas fileiras com larguras parecidas
  const lg = g => g.reduce((t, c) => t + c.w + 10, 0), N = un.length; let op = []; for (let m = 0; m < 1 << Math.min(N, 14); m++) { let a = 0, b = 0; un.forEach((g, i) => m >> i & 1 ? a += lg(g) : b += lg(g)); op.push([Math.abs(a - b), m]); } op.sort((a, b) => a[0] - b[0]); const bom = op.filter(o => o[0] <= Math.max(60, op[0][0] + 10)).slice(0, 12), mk = R.de(bom)[1], filas = [[], []]; un.forEach((g, i) => filas[m1(mk, i)].push(g)); function m1(m, i) { return m >> i & 1; }
  const mist = a => { for (let i = a.length - 1; i > 0; i--) { const j = R.i(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; }, larg = filas.map(f => mist(f).reduce((t, g) => t + lg(g), 0)), X = Math.max(...larg, 200);
  // estica a fileira mais curta até 18% para as pontas coincidirem
  filas.forEach((f, k) => { const cs = f.flat(), falta = X - larg[k]; if (!cs.length || falta <= 0) return; const util = cs.reduce((t, c) => t + c.w, 0), cresce = Math.min(falta, util * .18); let resto = falta <= util * .18 ? falta : Math.floor(cresce / 10) * 10; cs.forEach((c, i) => { const q = i === cs.length - 1 ? resto : Math.round(c.w / util * cresce / 10) * 10; c.w += q; resto -= q; }); larg[k] = cs.reduce((t, c) => t + c.w + 10, 0); });
  const portas = []; let id = 0;
  filas.forEach((f, k) => {
    let x = X - larg[k]; const y = k ? D1 + C + 20 : 0, d = k ? D2 : D1, dentro = k ? 'n' : 's', fora = k ? 's' : 'n';
    for (const g of f) { const iq = g.findIndex(c => c.porta); g.forEach((c, i) => {
      const s = sala('r' + ++id, c.nome, x, y, c.w, d, c.tipo, pisoDe(c.tipo, est, R), paredeDe(c.tipo, est, R), [], ajustes(c.tipo, c.w, d, est, R));
      if (c.porta) { const peq = ['banheiro', 'lavabo', 'despensa', 'lavanderia'].includes(c.tipo), p = ['banheiro', 'lavabo'].includes(c.tipo) ? c.w / 2 : R.chance(.5) ? 55 : c.w - 55; s.ab.push(`${dentro}:${Math.round(p)}:p:${peq ? 76 : 84}`); portas.push(x + p); }
      else { const p = k ? 50 : d - 50; s.ab.push(`${i < iq ? 'l' : 'o'}:${p}:p:76`); }
      if (!['closet', 'despensa'].includes(c.tipo)) { const jl = ['banheiro', 'lavabo', 'lavanderia'].includes(c.tipo) ? R.de([60, 70, 80]) : Math.min(c.w - 140, R.de([110, 130, 150, 170])); s.ab.push(`${fora}:${Math.round(c.w * R.de([.42, .5, .58]))}:${jl < 90 ? 'a' : R.chance(.25) ? 'c' : 'j'}:${jl}`); }
      l.push(s); x += c.w + 10; }); }
  });
  const piso = est.piso[0], cx = Math.max(0, Math.min(...portas) - 75), cw = Math.max(120, X - 10 - cx); if (portas.length) l.push(sala('cor', cw > 260 ? 'Corredor' : 'Hall', X - 10 - cw, D1 + 10, cw, C, 'corredor', piso, paredeDe('corredor', est, R)));
  // parte social
  const h = D1 + C + 10, ks = D2, abS = [], parS = paredeDe('sala', est, R), varanda = par.varanda ? R.d(200, 280) : 0, lado = varanda && R.chance(.6) ? 'l' : 'n';
  if (portas.length) abS.push(`o:${D1 + 10 + C / 2}:v:${C - 14}`);
  let kw = Ws, lw = 0; if (par.lavanderia && !lavFora) { lw = R.d(160, Math.max(160, Math.min(230, Ws - 330))); kw = Ws - lw - 10; }
  const aberta = par.cozinha === 'aberta' || (par.cozinha !== 'fechada' && R.chance(.6)), pc = aberta ? Math.min(200, kw - 160) : 84, posc = aberta ? Math.round(kw * R.de([.4, .5, .6])) : R.chance(.5) ? 60 : kw - 60, lim = Math.min(kw - pc / 2 - 8, Math.max(pc / 2 + 8, posc));
  const coz = sala('coz', kw * ks > 150000 ? 'Cozinha e jantar' : 'Cozinha', X, h + 10, kw, ks, 'cozinha', pisoDe('cozinha', est, R), paredeDe('cozinha', est, R), [`n:${lim}:${aberta ? 'v' : 'p'}:${pc}`], ajustes('cozinha', kw, ks, est, R)); coz.ab.push(`s:${Math.round(kw / 2)}:j:${R.de([110, 130, 150])}`);
  const tS = ajustes('sala', Ws, h, est, R); if (coz.t.mesa > 2) { if (R.chance(.6) && Ws * h < 260000) delete tS.jantar; } else tS.jantar ||= 4;
  // entrada e janelas da sala
  const ent = R.chance(.5) ? 65 : Ws - 65, jl = Math.min(220, Ws - 260), jp = ent < Ws / 2 ? Ws - jl / 2 - 40 : jl / 2 + 40;
  if (lado === 'l') { abS.push(`n:${ent}:p:90`, `n:${jp}:${R.de(['j', 'c'])}:${jl}`, `l:${Math.round(h * R.de([.35, .5]))}:b:200`); }
  else if (varanda) { abS.push(`l:${R.chance(.5) ? 65 : h - 65}:p:90`, `n:${Math.round(Ws / 2)}:b:220`); }
  else abS.push(`n:${ent}:p:90`, `n:${jp}:${R.de(['j', 'c'])}:${jl}`, ...(R.chance(.5) ? [`l:${Math.round(h / 2)}:j:140`] : []));
  l.unshift(sala('sala', 'Sala', X, 0, Ws, h, 'sala', piso, parS, abS, tS)); l.push(coz);
  if (lw) l.push(sala('lav', 'Lavanderia', X + kw + 10, h + 10, lw, ks, 'lavanderia', 'cimento', 'branco', [`o:${R.chance(.5) ? 60 : ks - 60}:p:76`, `s:${Math.round(lw / 2)}:a:70`]));
  if (varanda) l.push(lado === 'l' ? sala('var', 'Varanda', X + Ws + 10, 0, varanda, h, 'varanda', R.de(['mel', 'nogueira']), 'branco') : sala('var', 'Varanda', X, -varanda - 10, Ws, varanda, 'varanda', R.de(['mel', 'nogueira']), 'branco'));
  let r = l; if (R.chance(.5)) r = espX(r); if (R.chance(.5)) r = espY(r); if (R.chance(.35)) r = gira(r); return zera(r);
}
export function geraCasa(par) {
  const est = estiloDe(par, sorteio(par.codigo + 'e')), r = melhor(R => gera({ nome: 'Casa', H: 260, tema: est.tema, salas: plantaCasa(par, R, est), rnd: R, falta: FALTA[par.mobilia] ?? .2 }), par.codigo);
  const q = par.quartos, s = Math.min(par.suites, q); r.casa.nome = `Casa gerada: ${q} ${q === 1 ? 'quarto' : 'quartos'}${s ? ` (${s} ${s === 1 ? 'suíte' : 'suítes'})` : ''}`; return { rel: r.rel, estado: r.casa };
}

/* ---------- Apartamento: 760 cm de fundo, janelas só na parede de cima e entrada na de baixo ---------- */
const FUNDO = 760;
function plantaApto(q, suites, M, est, R, par) {
  const piso = est.piso[0], cor = t => paredeDe(t, est, R), S = (id, nome, x, y, w, d, tipo, ab, t = {}) => sala(id, nome, x, y, w, d, tipo, pisoDe(tipo, est, R), cor(tipo), ab, { ...ajustes(tipo, w, d, est, R), ...t }), jan = (w, l = [110, 130, 150]) => `n:${Math.round(w / 2)}:${R.chance(.25) ? 'c' : 'j'}:${Math.min(w - 120, R.de(l))}`, a = [0, 20, 60][M];
  if (!q) { const w = 500 + R.d(0, a + 20), b = R.d(190, 210); let l = [S('main', 'Estúdio', 0, 0, w, 490, 'estudio', [`n:${R.d(270, 320)}:j:140`]), S('banho', 'Banheiro', 0, 500, b, 260, 'banheiro', ['n:' + (b - 50) + ':p:76']), S('coz', 'Copa', b + 10, 500, w - b - 10, 260, 'copa', ['n:90:v:140', 's:55:p:90'])]; return { l, w, porta: b + 65 }; }
  const ws = R.d(330, 350 + a), qs = quartos(q, suites, R, par), l = [], lgq = () => R.d(330, 340 + a);
  // cada lado da sala recebe 0, 1 ou 2 quartos; o lado da esquerda é montado espelhado
  const nE = q >= 3 ? 2 : 1, nD = q - nE; let soc = 0;
  const lado = (n, qd, coz, pre) => {            // coordenadas com a sala à esquerda (x = 0 encosta nela)
    const r = [], ps = 'o'; let banhoSocial = false; if (!n) return { r, w: 0 };
    if (n === 1) { const w = Math.max(lgq(), 330), Q = qd[0], h1 = 330; r.push(S(pre + 'q', Q.nome, 0, 0, w, h1, Q.tipo, [`${ps}:285:p:84`, jan(w)])); r.push(Q.su ? S(pre + 'b', 'Banheiro da ' + Q.nome.toLowerCase(), 0, 340, w, 170, 'banheiro', [`n:${w - 50}:p:76`]) : (banhoSocial = true, S(pre + 'b', 'Banheiro', 0, 340, w, 170, 'banheiro', ['o:55:p:76']))); r.push(coz ? S(pre + 'c', 'Cozinha', 0, 520, w, 240, 'cozinha', ['o:80:v:130'], { coz: 's' }) : S(pre + 'l', 'Lavanderia', 0, 520, w, 240, 'lavanderia', ['o:80:p:76'])); return { r, w, banhoSocial }; }
    const [A, B] = qd[1].su ? qd : [qd[1], qd[0]], w1 = R.d(310, 330 + a), w2 = Math.max(lgq(), 340), su = B.su;   // B fica na ponta, longe da sala
    r.push(S(pre + 'a', A.nome, 0, 0, w1, 380, A.tipo, [`s:${R.d(60, 110)}`, jan(w1)])); r.push(S(pre + 'cor', 'Corredor', 0, 390, su ? w1 : w1 + 110, 110, 'corredor', ['o:55:v:96']));
    if (su) { r.push(S(pre + 'q', B.nome, w1 + 10, 0, w2, 500, B.tipo, ['o:445', jan(w2, [130, 150, 170])])); r.push(S(pre + 'b2', 'Banheiro da ' + B.nome.toLowerCase(), w1 + 10, 510, w2, 250, 'banheiro', [`n:${R.chance(.5) ? 60 : w2 - 60}:p:76`])); }
    else { r.push(S(pre + 'q', B.nome, w1 + 10, 0, w2, 380, B.tipo, ['s:50:p:84', jan(w2, [130, 150])])); r.push(S(pre + 'b2', 'Banheiro 2', w1 + 10, 510, w2, 250, 'banheiro', ['n:50:p:76'])); }
    r.push(coz ? S(pre + 'c', 'Cozinha', 0, 510, w1, 250, 'cozinha', ['o:85:v:130'], { coz: 's' }) : (banhoSocial = true, S(pre + 'b', 'Banheiro', 0, 510, w1, 250, 'banheiro', [`n:${Math.round(w1 / 2)}:p:76`]))); return { r, w: w1 + 10 + w2, banhoSocial };
  };
  const cozE = q < 2, E1 = lado(nE, qs.slice(nD), cozE, 'e'), D1 = lado(nD, qs.slice(0, nD), !cozE, 'd'), x0 = E1.w + 10;
  for (const s of espX(E1.r)) l.push({ ...s, x: s.x + E1.w - Math.max(...E1.r.map(k => k.x + k.w)) }); for (const s of D1.r) l.push({ ...s, x: x0 + ws + 10 + s.x });
  const porta = R.chance(.5) ? 60 : ws - 60; l.unshift(S('sala', 'Sala', x0, 0, ws, FUNDO, 'sala', [`n:${Math.round(ws / 2)}:${R.de(['j', 'c'])}:${R.de([160, 180, 200])}`, `s:${porta}:p:90`], { sofa: 180, jantar: 4, jx: .5, jy: .7, extra: 0 }));
  return { l, w: x0 + ws + (nD ? 10 + D1.w : 0), porta: x0 + porta };
}
function geraApto(q, suites, par, cod) {
  let g; const est = estiloDe(par.tema ? par : { ...par, tema: '' }, sorteio(cod + 'e')), M = { compacta: 0, media: 1, ampla: 2 }[par.tamanho] ?? 1;
  const r = melhor(R => { const p = plantaApto(q, suites, M, est, R, par), W = p.w; if (R.chance(.5)) { p.l = espX(p.l); p.porta = W - p.porta; } const x = gera({ nome: 'Apartamento', H: 270, tema: est.tema, salas: p.l, rnd: R, falta: FALTA[par.mobilia] ?? .2 }); x.w = W; x.porta = p.porta; return x; }, cod);
  return { w: r.w, porta: r.porta, casa: r.casa, rel: r.rel };
}

/* ---------- Andar: apartamentos dos dois lados do corredor, em volta do núcleo de escada e elevadores ---------- */
const COMUNS = [['Sala de convivência', 'convivio'], ['Brinquedoteca', 'brinca'], ['Coworking', 'cowork'], ['Academia do andar', 'academia']];
function geraAndar(aptos, par, cod) {
  const R = sorteio(cod), est = estiloDe(par, sorteio(par.codigo + 'e')), n = aptos.length, soma = l => l.reduce((t, i) => t + aptos[i].w + 10, 0); let m = null;
  if (n <= 2) m = [0, [...aptos.keys()], [], []]; else for (let k = 0; k < 3 ** n; k++) { const g = [[], [], []]; for (let i = 0, v = k; i < n; i++, v = Math.floor(v / 3)) g[v % 3].push(i); const [a, b, c] = g.map(soma), nota = Math.abs(a - b - c - 640) + Math.abs(b - c) * .6 + (a ? 0 : 5000); if (!m || nota < m[0]) m = [nota, ...g]; }
  const [, N, W1, W2] = m, pos = [], portas = [], tot = soma(N) - 10; let x = Math.round((310 - tot / 2) / 10) * 10;
  for (const i of N) { pos.push([i, x, -FUNDO - 10, 0]); portas.push([0, x + aptos[i].porta]); x += aptos[i].w + 10; }
  x = -10; for (const i of W1) { x -= aptos[i].w; pos.push([i, x, 160, 180]); portas.push([180, x + aptos[i].w - aptos[i].porta]); x -= 10; } x = 630; for (const i of W2) { pos.push([i, x, 160, 180]); portas.push([180, x + aptos[i].w - aptos[i].porta]); x += aptos[i].w + 10; }
  const xa = Math.min(-60, ...portas.map(p => p[1] - 80)), xb = Math.max(680, ...portas.map(p => p[1] + 80)), cv = R.de(COMUNS), pi = est.piso[0], pa = () => R.de(est.paredes);
  const c = gera({ nome: 'Andar', H: 270, tema: est.tema, rnd: R, falta: FALTA[par.mobilia] ?? .2, externos: portas.map(([g, a]) => ['cor', g, a - xa, 90]), salas: [
    sala('cor', 'Corredor do andar', xa, 0, xb - xa, 150, 'circula', 'claro', est.paredes[1], ['o:75:j:80', 'l:75:j:80']), sala('hall', 'Hall dos elevadores', 0, 160, 370, 362, 'hall', 'marmore', est.paredes[1], ['n:264:v:190']), sala('escada', 'Escada', 380, 160, 240, 480, 'escada', 'cimento', 'cimento', ['n:120:p:90']),
    sala('conv', cv[0], 0, 532, 370, 388, cv[1], cv[1] === 'academia' ? 'cimento' : pi, pa(), ['n:290:p:90', 's:185:j:200']), sala('serv', 'Lavanderia coletiva', 380, 650, 240, 270, 'lavacol', 'cimento', 'branco', ['o:135:p:80', 's:120:a:80'])] });
  const salas = arruma(c.casa).salas.map(s => ({ ...s, id: 'n' + s.id, ap: 0 })), objetos = c.casa.objetos.map(o => ({ ...o, id: 'n' + o.id, ...(o.sobre ? { sobre: 'n' + o.sobre } : { sala: 'n' + o.sala }) }));
  pos.forEach(([i, X, Y, giro], k) => {
    const pre = 'a' + (k + 1), A = aptos[i], por = {}; for (const s of A.casa.salas) { por[s.id] = s; salas.push({ ...s, id: pre + s.id, ap: k + 1, x: X + (giro ? A.w - s.x - s.largura : s.x), y: Y + (giro ? FUNDO - s.y - s.profundidade : s.y) }); }
    for (const o of A.casa.objetos) { const q = { ...o, id: pre + o.id, medidas: { ...o.medidas }, materiais: { ...o.materiais } }; if (o.sobre) q.sobre = pre + o.sobre; else { q.sala = pre + o.sala; if (giro) { const s = por[o.sala]; q.x = s.largura - o.x; q.y = s.profundidade - o.y; q.giro = (o.giro + 180) % 360; } } objetos.push(q); }
  });
  return { nome: `Gerado com ${n} ${n === 1 ? 'apartamento' : 'apartamentos'}`, terreo: false, salas, objetos, largura: Math.max(...salas.map(s => s.x + s.largura)) - Math.min(...salas.map(s => s.x)), rel: c.rel.filter(t => t !== 'sem porta de entrada') };
}
export async function geraPredio(par, aviso = async () => { }) {
  const R = sorteio(par.codigo), lo = Math.min(par.aptosDe, par.aptosAte), hi = Math.max(par.aptosDe, par.aptosAte), q0 = Math.min(par.quartosDe, par.quartosAte), q1 = Math.max(par.quartosDe, par.quartosAte), nt = Math.min(par.andares, { iguais: 1, alguns: 3, todos: 8 }[par.variacao] ?? 3), rel = [], pool = [];
  // um conjunto de plantas de apartamento, usadas nos vários andares
  const np = Math.min(8, Math.max(3, nt + 2, q1 - q0 + 2)); for (let i = 0; i < np; i++) { await aviso(`Desenhando apartamento ${i + 1} de ${np}…`); const q = i <= q1 - q0 ? q0 + i : R.i(q0, q1), a = geraApto(q, q ? Math.min(q, R.i(0, Math.min(q, par.suitesApto))) : 0, par, `${par.codigo}/a${i}`); pool.push(a); rel.push(...a.rel); }
  const conta = []; for (let i = 0; i < nt; i++) conta.push(i === 0 ? hi : i === nt - 1 ? lo : R.i(lo, hi)); conta.sort((a, b) => b - a); const tipos = [];
  for (let i = 0; i < nt; i++) { await aviso(`Montando andar ${i + 1} de ${nt}…`); const ini = R.i(0, np - 1), l = Array.from({ length: conta[i] }, (_, k) => pool[(ini + (R.chance(.7) ? k : R.i(0, np - 1))) % np]), t = geraAndar(l, par, `${par.codigo}/t${i}`); rel.push(...t.rel); tipos.push(t); }
  tipos.sort((a, b) => b.largura - a.largura); const T = montaAndar(par.lazer ? 'terreo-g' : 'terreo-p'), pilha = [0]; for (let k = 0; k < par.andares; k++) pilha.push(1 + Math.floor(k * nt / par.andares)); await aviso('Empilhando os andares…');
  const todos = [T, ...tipos.map(({ largura, rel, ...t }) => t)], k = pilha.length - 1, at = todos[pilha[k]], { salas, objetos } = at; todos[pilha[k]] = { nome: at.nome, terreo: false };
  return { rel, estado: { versao: 3, estilo: 'atlas', nome: `Prédio gerado: ${par.andares} ${par.andares === 1 ? 'andar' : 'andares'}`, comodo: { largura: 1000, profundidade: 1000, altura: 270, piso: 'carvalho', parede: 'claro' }, salas, objetos, predio: { tipos: todos, pilha, andar: k } } };
}
// Usados também pelas plantas das torres do quarteirão
export { FALTA, sala, ajustes, melhor, troca, gira, pisoDe, paredeDe };

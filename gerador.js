// Mobília automática das casas: cada desejo tenta a posição preferida e desliza até caber, sem tapar portas nem caminhos.
import { MODULOS, medidasDe, niveis } from './modulos.js';
const G = { n: 0, o: 90, s: 180, l: 270 }, F = .4;
const roda = (x, y, g) => { const c = Math.round(Math.cos(g * Math.PI / 180)), s = Math.round(Math.sin(g * Math.PI / 180)); return [x * c + y * s, -x * s + y * c]; };
const bate = (a, b) => a[0] < b[1] - F && b[0] < a[1] - F && a[2] < b[3] - F && b[2] < a[3] - F && a[4] < b[5] - F && b[4] < a[5] - F;
// medida pedida, dentro do que o móvel aceita
const nativo = m => m.startsWith('modelo-');           // modelos 3D entram sempre no tamanho original, nunca esticados
const med = (m, k, v) => { if (nativo(m)) return MODULOS[m].medidas[k]; const l = MODULOS[m].limites?.[k]; return v && l ? Math.min(l[1], Math.max(l[0], v)) : MODULOS[m].medidas[k]; };
const prof = (m, op = {}) => med(m, 'profundidade', op.P), lar = (m, op = {}) => med(m, 'largura', op.L);
function objeto(m, x, y, g, op = {}) { const { L, P, A, e: e0, papel, ...mat } = op, e = nativo(m) ? undefined : e0, q = { modulo: m, x, y, giro: g % 360, medidas: {}, materiais: mat }; for (const [k, v] of [['largura', L], ['profundidade', P], ['altura', A]]) if (v && !nativo(m) && MODULOS[m].limites?.[k]) q.medidas[k] = med(m, k, v); if (e ?? MODULOS[m].elevacao) q.elevacao = e ?? MODULOS[m].elevacao; return q; }
function caixas(q, H) { const M = MODULOS[q.modulo], d = medidasDe(q), z = M.apoio === 'teto' ? H - d.altura : q.elevacao || 0, l = M.caixas ? M.caixas(d) : [[-d.largura / 2, d.largura / 2, 0, d.altura, -d.profundidade / 2, d.profundidade / 2]];
  return l.map(([a, b, c, e, f, g]) => { const [x1, y1] = roda(a, f, q.giro), [x2, y2] = roda(b, g, q.giro); return [q.x + Math.min(x1, x2), q.x + Math.max(x1, x2), z + c, z + e, q.y + Math.min(y1, y2), q.y + Math.max(y1, y2)]; }); }
const fora = q => { const d = medidasDe(q); return q.giro % 180 ? [q.x - d.profundidade / 2, q.x + d.profundidade / 2, q.y - d.largura / 2, q.y + d.largura / 2] : [q.x - d.largura / 2, q.x + d.largura / 2, q.y - d.profundidade / 2, q.y + d.profundidade / 2]; };
const planta = (s, k = 0) => ['cacto', 'monstera', 0][(s.r.id.length * 7 + s.r.x + s.r.nome.length + k) % 3];
// No modo sorteado, a decoração muda de parede, some ou é trocada por outra parecida; o essencial do cômodo sempre fica.
const FIXO = /sinuca|coifa|aereo|prateleira-temperos|cadeira|plafon|gabinete|espelho-banheiro|vaso|papel|geladeira|elevador|escada|cama|berco|guarda|cortina|tapete-banho|lava|tanque|balcao|sofa|televisao/;
const PARECIDOS = [['poltrona', 'poltrona-concha'], ['mesa-centro', 'mesa-centro-redonda'], ['luminaria-tripe', 'luminaria-piso'], ['monstera', 'cacto', 'palmeira', 'monstera'], ['quadros-trio', 'espelho-redondo', 'quadro'], ['plafon', 'pendente', 'plafon'], ['ventilador-teto', 'lustre', 'pendente-trio', 'plafon'], ['urso', 'cavalinho']];
// Modelos do catálogo que fazem o papel de cada móvel (campo "papel" em modelos/catalogo.json)
const APELIDO = { 'poltrona-concha': 'poltrona', 'geladeira-duplex': 'geladeira', 'cama-estofada': 'cama-casal', 'cama-dossel': 'cama-casal', 'aereo-vidro': 'aereo-cozinha', 'luminaria-tripe': 'luminaria-piso', 'guarda-roupa-espelho': 'guarda-roupa', 'banco-cama': 'recamier' };
let indice = { n: -1 };
const modelosDe = papel => { const l = Object.keys(MODULOS); if (indice.n !== l.length) { indice = { n: l.length, por: {} }; for (const m of l) for (const q of MODULOS[m].papel || []) (indice.por[q] ||= []).push(m); } return indice.por[papel] || []; };
const eh = (q, ...papeis) => papeis.includes(q.modulo) || papeis.some(p => MODULOS[q.modulo].papel?.includes(p));
const alt = m => MODULOS[m].medidas.altura, topoDe = m => niveis(objeto(m, 0, 0, 0))[0] || [0, 0, 0, 0, 0];
const cabeTv = m => { const a = topoDe(m); return a[1] - a[0] >= 124 && a[3] - a[2] >= 24; };
const embaralha = (l, rnd) => { l = [...l]; for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };
class Sala {
  sorteia(membros) {                       // devolve null para pular o item
    const m = membros[0][0]; if (!MODULOS[m] && !modelosDe(m).length) return null; if (!FIXO.test(m) && this.rnd() < this.falta && !m.startsWith('mesa-jantar')) return null; if (membros.length > 1) return membros;
    const [, x, y, g, op = {}, k] = membros[0], f = PARECIDOS.find(l => l.includes(m)); if (!f || k?.length || op.L || op.P || (m === 'plafon' && this.H < 250)) return membros; const n = f[Math.floor(this.rnd() * f.length)]; return [[n, x, y, g, n === m ? op : {}, k]];
  }
  constructor(r, H) { Object.assign(this, { r, H, W: r.w, D: r.d, obj: [], cx: [], zonas: [], portas: [], falhas: [] }); }
  abre(g, a, L, h0, h1, minha) { const p = [a - L / 2, a + L / 2], z = g === 0 ? [...p, 0, 70] : g === 180 ? [...p, this.D - 70, this.D] : g === 90 ? [0, 70, ...p] : [this.W - 70, this.W, ...p]; if (h0 < 50) { this.zonas.push(z); this.portas.push([(z[0] + z[1]) / 2, (z[2] + z[3]) / 2]); }
    if (!minha) { const f = 12; this.cx.push(g === 0 ? [...p, h0, h1, 0, f] : g === 180 ? [...p, h0, h1, this.D - f, this.D] : g === 90 ? [0, f, h0, h1, ...p] : [this.W - f, this.W, h0, h1, ...p]); } }
  livre(extra) {                           // todas as portas continuam ligadas por um caminho de pelo menos 50 cm
    const n = 10, nx = Math.ceil(this.W / n), ny = Math.ceil(this.D / n), t = new Uint8Array(nx * ny), raio = 22;
    for (const c of [...this.piso || [], ...extra]) for (let i = Math.max(0, Math.floor((c[0] - raio) / n)); i < Math.min(nx, Math.ceil((c[1] + raio) / n)); i++) for (let j = Math.max(0, Math.floor((c[4] - raio) / n)); j < Math.min(ny, Math.ceil((c[5] + raio) / n)); j++) { const x = (i + .5) * n, y = (j + .5) * n; if (x > c[0] - raio && x < c[1] + raio && y > c[4] - raio && y < c[5] + raio) t[i + j * nx] = 1; }
    if (!this.portas.length) return true; const cel = ([x, y]) => Math.min(nx - 1, Math.floor(x / n)) + Math.min(ny - 1, Math.floor(y / n)) * nx, ini = cel(this.portas[0]); if (t[ini]) return false; const f = [ini]; t[ini] = 2; let area = 0;
    while (f.length) { const k = f.pop(), i = k % nx, j = (k - i) / nx; area++; for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (a >= 0 && b >= 0 && a < nx && b < ny && !t[a + b * nx]) { t[a + b * nx] = 2; f.push(a + b * nx); } }
    if (!this.portas.every(p => t[cel(p)] === 2)) return false; const vazias = t.reduce((s, v) => s + (v !== 1), 0); return area >= vazias * .8;
  }
  tenta(ox, oy, g, membros) {
    const qs = membros.map(([m, x = 0, y, gm = 0, op = {}, dentro = []]) => { const [dx, dy] = roda(x, y ?? prof(m, op) / 2, g); return [objeto(m, ox + dx, oy + dy, g + gm, op), dentro]; }), novos = [], chao = [];
    for (const [q, dentro] of qs) {
      const f = fora(q); if (f[0] < -F || f[1] > this.W + F || f[2] < -F || f[3] > this.D + F) return false; const M = MODULOS[q.modulo], tapete = M.livre && M.apoio === 'piso'; if (tapete) continue;
      const c = caixas(q, this.H); for (const [m, x, y, gm = 0, v = 0] of dentro) { const nv = niveis(q)[v]; if (!nv) continue; const [dx, dy] = roda(x, y, q.giro); c.push(...caixas(objeto(m, q.x + dx, q.y + dy, q.giro + gm), this.H).map(b => [b[0], b[1], b[2] + nv[4], b[3] + nv[4], b[4], b[5]])); }
      if (c.some(b => b[3] > this.H || this.cx.some(a => bate(a, b)) || novos.some(a => bate(a, b)))) return false;
      if (M.apoio === 'piso') { if (c.some(b => b[2] < 200 && this.zonas.some(z => b[0] < z[1] && z[0] < b[1] && b[4] < z[3] && z[2] < b[5]))) return false; chao.push(...c.filter(b => b[2] < 150)); } novos.push(...c);
    }
    if (chao.length && !this.livre(chao)) return false;
    this.cx.push(...novos); (this.piso ||= []).push(...chao); let ult; for (const [q, dentro] of qs) { this.obj.push([q, dentro]); this.usados?.add(q.modulo); ult = q; } this.ultimo = { ox, oy, g }; return true;
  }
  // Modelos para um papel: primeiro os do estilo da casa, evitando repetir os que já apareceram
  opcoes(base, cabe, n = 4, papel = APELIDO[base] || base) {
    if (!this.rnd || !papel) return []; const est = this.estilos || [], u = this.usados;
    const l = modelosDe(papel).filter(m => !cabe || cabe(m)).map(m => [m, this.rnd() + (est.includes(MODULOS[m].estilo) ? 0 : .35) + (u?.has(m) ? .5 : 0)]).sort((a, b) => a[1] - b[1]).map(x => x[0]); return l.slice(0, n);
  }
  // Ajusta os objetos de cima ao tampo de verdade do modelo e tira o que não couber
  enfeita(m, dentro = []) {
    const troca = ([o, ...r]) => { const [n] = r.length < 5 ? this.opcoes(o, null, 1) : []; return [n || o, ...r]; }; if (!nativo(m)) return this.rnd ? dentro.map(troca).filter(o => MODULOS[o[0]]) : dentro;
    const a = topoDe(m), ja = []; if (a[1] <= a[0]) return [];
    for (const d of dentro) for (const o of [troca(d), d].filter(o => MODULOS[o[0]])) { const [w, p] = [lar(o[0]), prof(o[0])], v = o[4] || 0; if (v || w > a[1] - a[0] + .5 || p > a[3] - a[2] + .5) continue; const x = Math.min(a[1] - w / 2, Math.max(a[0] + w / 2, o[1])), y = Math.min(a[3] - p / 2, Math.max(a[2] + p / 2, o[2])); if (ja.some(j => Math.abs(j[0] - x) < (j[2] + w) / 2 + 2 && Math.abs(j[1] - y) < (j[3] + p) / 2 + 2)) continue; ja.push([x, y, w, p, [o[0], x, y, ...o.slice(3)]]); break; }
    return ja.map(j => j[4]);
  }
  // Monta um conjunto com modelos combinados: papeis = { nome: [móvel, filtro] }. Tenta combinações sorteadas, depois as menores e por fim os móveis originais.
  com(papeis, fn) {
    const k = Object.keys(papeis), base = Object.fromEntries(k.map(i => [i, papeis[i][0]])), temBase = k.every(i => MODULOS[base[i]]); if (!this.rnd) return temBase && fn(base);
    const ops = Object.fromEntries(k.map(i => [i, this.opcoes(papeis[i][0], papeis[i][1], 99)])), min = Object.fromEntries(k.map(i => [i, [...ops[i]].sort((a, b) => lar(a) - lar(b))])), algum = k.some(i => ops[i].length); this.em = (this.em || 0) + 1;
    try {
      if (algum && this.fase !== 2 && k.every(i => ops[i].length || MODULOS[base[i]])) { const mudo = this.mudo; this.mudo = true; try { for (let t = 0; t < 5; t++) if (fn(Object.fromEntries(k.map(i => { const l = t < 3 ? ops[i] : min[i]; return [i, l[(t < 3 ? t : t - 3) % l.length] || base[i]]; })))) return true; } finally { this.mudo = mudo; } }
      return this.fase !== 1 || !algum ? temBase && fn(base) : false;
    } finally { this.em--; }
  }
  quer() { return !this.rnd || this.rnd() >= this.falta; }
  // Móveis que só existem como modelo: entram alguns, sorteados
  extras(n, l) { if (this.rnd) for (const f of embaralha(l, this.rnd).slice(0, n)) if (typeof f === 'function') f(); else this.p(f[1], [f[0], f[3] || {}, f[2] || []], f[4] || 'f', 0); }
  troca(membros, poe) {                    // móvel sozinho: experimenta os modelos do mesmo papel antes do original
    const [m, x, y, g, op = {}, k] = membros[0]; if (!this.rnd || membros.length > 1 || nativo(m)) return poe(membros);
    const ops = this.fase === 2 ? [] : this.opcoes(m, op.L ? q => lar(q) <= op.L * 1.12 && lar(q) >= op.L * .55 : null, 4, op.papel ?? (APELIDO[m] || m));
    if (ops.length) { const mudo = this.mudo; this.mudo = true; try { for (const o of ops) if (poe([[o, x, y, g, {}, this.enfeita(o, k)]])) return true; } finally { this.mudo = mudo; } if (this.fase === 1) return false; }
    return MODULOS[m] ? poe([[m, x, y, g, op, this.enfeita(m, k)]]) : false;
  }
  // parede: walls = 'no', pref = 'i' | 'm' | 'f' | número
  p(paredes, membros, pref = 'm', nota) {
    if (typeof membros[0] === 'string') membros = [membros.length === 2 && typeof membros[1] === 'object' && !Array.isArray(membros[1]) ? [membros[0], 0, undefined, 0, membros[1]] : [membros[0], 0, undefined, 0, membros[1] || {}, membros[2] || []]];
    if (this.rnd && nota === 0 && !this.em) { membros = this.sorteia(membros); if (!membros) return false; paredes = embaralha(paredes, this.rnd); if (typeof pref === 'string' && this.rnd() < .5) pref = ['i', 'm', 'f'][Math.floor(this.rnd() * 3)]; }
    return this.troca(membros, l => this.naParede(paredes, l, pref, nota));
  }
  naParede(paredes, membros, pref, nota) {
    for (const w of paredes) { const g = G[w], max = g % 180 ? this.D : this.W, inv = g === 90 || g === 180, quer = pref === 'i' ? 0 : pref === 'f' ? max : pref === 'm' ? max / 2 : pref, l = []; for (let a = 0; a <= max; a += 1) if (a % 5 === 0 || true) l.push(a); l.sort((a, b) => Math.abs(a - quer) - Math.abs(b - quer));
      for (const a of l) { if (Math.abs(a - quer) > 0 && a % 2) continue; const [x, y] = g === 0 ? [a, 0] : g === 180 ? [a, this.D] : g === 90 ? [0, a] : [this.W, a]; if (!this.cabeRapido(a, max, membros, g)) continue; if (this.tenta(x, y, g, membros)) return w; } }
    if (nota !== 0 && !this.mudo) this.falhas.push(nota || membros[0][0]); return false;
  }
  cabeRapido(a, max, membros, g) { return membros.every(([m, x = 0, , gm = 0, op = {}]) => { const h = (gm % 180 ? prof(m, op) : lar(m, op)) / 2, c = g === 0 || g === 270 ? a + (g === 270 ? 1 : 1) * roda(x, 0, g)[g % 180 ? 1 : 0] : a + roda(x, 0, g)[g % 180 ? 1 : 0]; return c - h >= -F && c + h <= max + F; }); }
  c(membros, px = .5, py = .5, giros = [0], nota) {
    if (typeof membros[0] === 'string') membros = [[membros[0], 0, 0, 0, membros[1] || {}, membros[2] || []]]; if (this.rnd && !this.em && nota !== 'elevador') { membros = this.sorteia(membros); if (!membros) return false; if (nota === 0 && membros.length > 1 && membros[0][1] === undefined) return false; }
    return this.troca(membros, q => this.noMeio(q, px, py, giros, nota));
  }
  noMeio(membros, px, py, giros, nota) {
    const l = []; px *= this.W; py *= this.D; for (let x = 10; x < this.W; x += 10) for (let y = 10; y < this.D; y += 10) l.push([x, y]); l.sort((a, b) => Math.hypot(a[0] - px, a[1] - py) - Math.hypot(b[0] - px, b[1] - py));
    for (const [x, y] of [[px, py], ...l]) for (const g of giros) if (this.tenta(x, y, g, membros)) return true; if (nota !== 0 && !this.mudo) this.falhas.push(nota || membros[0][0]); return false;
  }
  um(...ops) {                             // a primeira alternativa que couber; com modelos, só volta aos móveis originais se nenhum modelo servir
    this.em = (this.em || 0) + 1; const fase = this.fase, mudo = this.mudo;
    try { if (this.rnd && indice.n && !fase) { this.fase = 1; this.mudo = true; for (const f of ops) if (f()) return true; this.fase = 2; this.mudo = mudo; } for (const f of ops) if (f()) return true; return false; } finally { this.em--; this.fase = fase; this.mudo = mudo; }
  }
}
const mesaCom = (mesa, n, cad, opM = {}, opC = {}, topo = [], red = mesa.includes('redonda')) => {
  const L = lar(mesa, opM), P = prof(mesa, opM), m = [[mesa, 0, 0, 0, opM, topo]], dc = prof(cad), lc = lar(cad), y = P / 2 + dc / 2 + 1;
  if (red) for (const [x, yy, g] of [[0, -y, 0], [0, y, 180], [-y, 0, 90], [y, 0, 270]].slice(0, n)) m.push([cad, x, yy, g, opC]);
  else { const k = nativo(mesa) || nativo(cad) ? Math.max(1, Math.min(Math.ceil(n / 2), Math.floor((L - 8) / (lc + 4)))) : Math.ceil(n / 2), v = L / k; for (let i = 0; i < k; i++) for (const s of [-1, 1]) m.push([cad, -L / 2 + v * (i + .5), s * y, s < 0 ? 0 : 180, opC]); } return m;
};
// Mesa com cadeiras no meio do cômodo
const mesaNo = (s, base, n, cad, opM, opC, topo, x, y, giros, nota = 0, papel = {}) => { const red = base.includes('redonda'), max = red ? (n > 2 ? 160 : 118) : (opM.L || 160) * 1.16; return s.com({ m: [papel.m || base, m => lar(m) <= max && (red || lar(m) >= n * 26)], c: [papel.c || cad] }, m => { let k = s.enfeita(m.m, topo); if (!k.length && topo.length) k = s.enfeita(m.m, [['fruteira', 0, 0]]); return s.c(mesaCom(m.m, n, m.c, opM, opC, k, red), x, y, giros, nota); }); };
// Escrivaninha e cadeira encostadas na parede
const mesaTrab = (s, paredes, op, topo, dx, pref, nota, tec, papel = 'escrivaninha') => s.com({ e: [papel, m => lar(m) <= op.L * 1.2], c: ['cadeira-escritorio'] }, m => { const n = nativo(m.e) || nativo(m.c), b = MODULOS[m.e] ? m.e : 'escrivaninha'; let k = s.enfeita(b, topo); if (s.rnd && !k.some(o => /computador|notebook/.test(o[0]))) k = s.enfeita(b, [['notebook', 0, 0]]); return s.p(paredes, [[b, 0, undefined, 0, op, k], [m.c, dx, n ? prof(b, op) + prof(m.c) / 2 + 2 : dx ? 97 : 95, 180, { tecido: tec }]], pref, nota); });
// Bancada de cozinha toda em modelos, do conjunto mais completo ao mais simples
const cozinhaM = (s, paredes, pref) => { if (!s.rnd || !modelosDe('balcao-pia').length) return false; const tipos = [['t', 'g', 'b', 'f', 'p', 'l'], ['g', 'b', 'f', 'p', 'l'], ['g', 'b', 'f', 'p'], ['g', 'f', 'p']], P = { t: ['torre-forno'], g: ['geladeira'], b: ['balcao-gavetas'], f: ['fogao'], p: ['balcao-pia'], l: ['lava-loucas'] };
  for (const l of tipos.slice(s.W * s.D > 120000 && s.rnd() < .5 ? 0 : 1)) for (const w of paredes) if (s.com(Object.fromEntries(l.map(i => [i, P[i]])), m => { if (!nativo(m.p)) return false; let x = 0; const r = l.map(i => { const L = lar(m[i]), q = [m[i], x + L / 2, undefined, 0, {}, i === 'b' ? s.enfeita(m.b, [['cafeteira', -L / 2 + 20, -8], ['torradeira', L / 2 - 20, -8], ['eletro-bancada', 0, -8]].filter(k => MODULOS[k[0]] || modelosDe(k[0]).length)) : []]; x += L + .5; return q; }); return s.p(w, r.map(q => (q[1] -= x / 2, q)), pref, 0); })) return true; return false; };
const T = {
  sala(s, t) {
    const L = s.W, D = s.D, sofaL = t.sofa || 210, tv = (rk, sf, dist) => s.rnd ? tvM(rk, sf, dist) : tvO(rk, sf, dist), tvO = (rk, sf, dist) => (w, pref, nota) => s.p(w, [['rack', 0, undefined, 0, { L: rk, corpo: t.mad }, [['televisao', 0, -4], ...(rk > 190 ? [['escultura', rk / 2 - 18, 0]] : [])]], ['tapete', 0, dist / 2 + 25, 0, { L: Math.min(300, sf + 60), P: 180, cor: t.tap }], ['mesa-centro', 0, dist / 2 + 20, 0, { L: 100, tampo: t.mad }, [['livros', -20, 0], ['suculentas', 22, 0]]], ['sofa', 0, dist, 180, { L: sf, tecido: t.tec, almofada: t.alm }]], pref, nota), tvM = (rk, sf, dist) => (w, pref, nota) => s.com({ r: ['rack', m => lar(m) <= rk + 28 && cabeTv(m) && alt(m) < 64], f: ['sofa', m => lar(m) <= sf + 32], c: ['mesa-centro', m => lar(m) <= sf * .62] }, m => {
      if (!nativo(m.f) && !nativo(m.r) && !nativo(m.c)) return tvO(rk, sf, dist)(w, pref, nota); const oR = { L: rk, corpo: t.mad }, oS = { L: sf, tecido: t.tec, almofada: t.alm }, oC = { L: 100, tampo: t.mad }, pr = prof(m.r, oR), ps = prof(m.f, oS), pc = prof(m.c, oC), d = pr + dist - 85 + ps / 2, f = d - ps / 2, meio = f - 34 - pc / 2;
      return s.p(w, [[m.r, 0, undefined, 0, oR, s.enfeita(m.r, [['televisao', 0, -4], ['escultura', lar(m.r, oR) / 2 - 18, 0]])], ['tapete', 0, f - 40, 0, { L: Math.min(300, lar(m.f, oS) + 50), P: 180, cor: t.tap }], ...(meio - pc / 2 - pr > 45 ? [[m.c, 0, meio, 0, oC, s.enfeita(m.c, [['livros', -20, 0], ['suculentas', 22, 0]])]] : []), [m.f, 0, d, 180, oS]], pref, nota); });
    s.um(() => tv(200, sofaL, 270)(t.tv || 'no', t.tvp ?? 'm', 0), () => tv(180, 180, 250)('nosl', t.tvp ?? 'm', 0), () => tv(150, 160, 230)('nosl', 'm', 'conjunto TV'));
    if (t.jantar) s.um(() => mesaNo(s, 'mesa-jantar', t.jantar, 'cadeira-estofada', { L: t.jantar > 4 ? 210 : 160, tampo: t.mad2, pe: t.mad2 }, { tecido: t.dest }, [['mesa-posta', 0, 0]], t.jx ?? .5, t.jy ?? .8, [0, 90]), () => mesaNo(s, 'mesa-jantar-redonda', 4, 'cadeira-jantar', {}, {}, [['fruteira', 0, 0]], t.jx ?? .5, t.jy ?? .8, [0]), () => mesaNo(s, 'mesa-jantar-redonda', 2, 'cadeira-jantar', {}, {}, [['flores', 0, 0]], t.jx ?? .5, t.jy ?? .8, [0, 90], 'jantar'));
    if (t.extra === 'sinuca') s.c(['sinuca', { corpo: t.mad }], .6, .8, [0, 90]);
    if (t.extra === 'piano') s.p('osl', [['piano', 0, undefined, 0, {}, [['velas', -45, 0]]], ['banco-piano', 0, 92]], 'f') && s.com({ m: ['mesa-lateral'], p: ['poltrona-concha', m => lar(m) < 90 && prof(m) < 98] }, m => { const d = nativo(m.p) ? lar(m.m) / 2 + prof(m.p) / 2 + 8 : 75; return s.c([['tapete-redondo', 0, 0, 0, { cor: t.dest }], [m.m, 0, 0, 0, {}, s.enfeita(m.m, [['livros', 0, 0]])], [m.p, -d, 0, 90, { tecido: t.dest }], [m.p, d, 0, 270, { tecido: t.dest }]], .55, .82, [0, 90], 0); });
    if (t.extra === 'lareira') s.p('nol', ['lareira', {}, [['velas', -40, 0], ['escultura', 40, 0]]], 'f') && s.com({ p: ['poltrona', m => lar(m) < 95 && prof(m) < 100] }, m => s.c([['tapete-persa', 0, 0, 0, { L: 240, P: 160 }], ['mesa-centro-redonda', 0, 0, 0, {}, [['velas', -20, 0]]], [m.p, -110, 0, 90, { tecido: t.dest }], [m.p, 110, 0, 270, { tecido: t.dest }]], .5, .8, [0, 90], 0));
    if (L * D > 150000) { s.p('no', ['estante-livros', { L: s.rnd && L * D > 200000 ? 150 : 90, corpo: t.mad2 }], 'f', 0); s.c(['poltrona', { tecido: t.dest }], .15, .55, [90, 0, 270, 180], 0); }
    if (L * D > 170000) s.extras(L * D > 240000 ? 3 : 1, [['chaise', 'losn'], ['armario-bar', 'nols', [['velas', 0, 0]]], ['movel-audio', 'nols', [['toca-discos', 0, 0]]], ['chapeleira', 'slon', 0, 0, 'i'], ['banco-entrada', 'slon', 0, 0, 'i'], ['sapateira', 'slon', [['flores', 0, 0]], 0, 'i'], ['buffet', 'nols', [['flores', -40, 0], ['escultura', 40, 0]]], ['painel-parede', 'nols'], ['ar-condicionado', 'nols']]);
    s.p('nols', ['aparador', { tampo: t.mad2 }, [['globo', -30, 0], ['flores', 30, 0]]], 'f', 0); s.p('nosl', ['monstera'], 'i', 0); s.p('losn', ['luminaria-tripe'], 'i', 0); if (L * D > 250000) { s.p('lsno', ['palmeira'], 'f', 0); s.p('no', ['carrinho-bar'], 'f', 0); }
    s.p('no', ['quadros-trio'], 'm', 0); s.p('no', ['quadro', { L: 90, A: 70, e: 145 }], 'i', 0); s.c(['ventilador-teto'], .5, .4, [0], 0);
  },
  jantar(s, t) { s.um(...[210, 160].slice(0, s.rnd ? 2 : 1).map((L, i) => () => mesaNo(s, 'mesa-jantar', i ? 4 : 6, 'cadeira-estofada', { L, tampo: t.mad2, pe: t.mad2 }, { tecido: t.dest }, [['mesa-posta', 0, 0]], .5, .5, [0, 90], i || !s.rnd ? undefined : 0))); s.p('no', ['buffet', { corpo: t.mad, frente: t.fr }, [['flores', -50, 0], ['velas', 40, 0]]], 'm', 0); s.p('no', ['cristaleira', { corpo: t.mad }], 'f', 0); s.p('no', ['espelho-redondo'], 'm', 0); s.p('nosl', ['cacto'], 'i', 0); s.p('no', ['quadros-trio'], 'm', 0); s.extras(2, [['carrinho-bar', 'losn', [['velas', 0, 0]]], ['armario-bar', 'olsn', [['escultura', 0, 0]]], ['banco-jantar', 'ols'], ['painel-parede', 'ols']]); s.c(['lustre'], .5, .5); },
  cozinha(s, t) {
    const f = { frente: t.fr }, linha = (a, fog, b, extra) => { let x = 0; const l = [], poe = (m, w, op = {}, k = []) => { l.push([m, x + w / 2, undefined, 0, op, k]); x += w; }; if (extra) poe('torre-forno', 65, f); poe(t.gel || 'geladeira', lar(t.gel || 'geladeira')); poe('balcao-gavetas', a, { L: a, ...f }, [['cafeteira', -a / 2 + 14, -5], ...(a >= 65 ? [['torradeira', a / 2 - 18, -10]] : [])]); if (fog) poe('fogao', 76); else poe('cooktop', 80, { L: 80, ...f }, [['panelas', 0, 0]]); poe('balcao-pia', b, { L: b, ...f }, b >= 124 ? [['tabua', b / 2 - 23, -14]] : []); if (extra) poe('lava-loucas', 60); return l.map(m => (m[1] -= x / 2, m)); };
    const par = t.coz || 'no'; cozinhaM(s, par, t.cozp ?? 'm') || s.um(...[[90, 0, 140, 1], [70, 0, 125, 1], [100, 0, 150], [80, 0, 124], [70, 1, 110], [50, 1, 100], [40, 1, 100]].flatMap(a => [...par].map(w => () => s.p(w, linha(...a), t.cozp ?? 'm', a[0] === 40 && w === par.at(-1) ? 'bancada' : 0))));
    const bal = s.obj.find(([q]) => eh(q, 'cooktop', 'fogao')), gav = s.obj.find(([q]) => eh(q, 'balcao-gavetas')), pia = s.obj.find(([q]) => eh(q, 'balcao-pia')); if (bal) { const w = 'nosl'[[0, 90, 180, 270].indexOf(bal[0].giro)], v = q => q.giro % 180 ? q.y : q.x; s.p(w, ['coifa', { L: 0 }], v(bal[0]), 0); if (gav) { const gl = medidasDe(gav[0]).largura - 2; s.p(w, ['aereo-cozinha', { L: gl, ...f }], v(gav[0]), 0); } const pl = medidasDe(pia[0]).largura; s.p(w, ['aereo-vidro', { L: nativo(pia[0].modulo) ? Math.min(140, pl - 8) : 80, corpo: t.mad }], v(pia[0]), 0) || s.p(w, ['prateleira-temperos', { e: 132 }], v(pia[0]), 0); }
    const ilhaM = (L, nota) => s.com({ i: ['ilha', m => lar(m) <= L * 1.15 && lar(m) >= L * .7], b: ['banqueta', m => alt(m) < 100] }, m => { if (!nativo(m.i)) return false; const lb = lar(m.b), n = Math.max(1, Math.min(3, Math.floor((lar(m.i) - 14) / (lb + 14)))), y = prof(m.i) / 2 + prof(m.b) / 2 + 2, v = lar(m.i) / n; return s.c([[m.i, 0, 0, 180, {}, s.enfeita(m.i, [['fruteira', 45, 0], ['notebook', -30, 0]])], ...Array.from({ length: n }, (_, k) => [m.b, -lar(m.i) / 2 + v * (k + .5), y, 180])], .5, .55, [0, 270, 90], 0); });
    if (t.ilha && !(s.rnd && (ilhaM(210) || ilhaM(170)))) s.um(() => s.c([['ilha', 0, 0, 180, { L: 200, ...f, lateral: t.mad }, [['fruteira', 60, 0], ['notebook', -30, 0]]], ...[-60, 0, 60].map(x => ['banqueta', x, 72, 180])], .5, .55, [0, 270, 90], 0), () => s.c([['ilha', 0, 0, 180, { L: 150, ...f, lateral: t.mad }, [['fruteira', 40, 0]]], ...[-40, 40].map(x => ['banqueta', x, 72, 180])], .5, .55, [0, 270, 90], 'ilha'));
    if (t.mesa) s.um(() => mesaNo(s, 'mesa-jantar', t.mesa, 'cadeira-jantar', { L: t.mesa > 4 ? 200 : 150, tampo: t.mad2, pe: t.mad2 }, { corpo: t.mad2 }, [['mesa-posta', 0, 0]], t.mx ?? .5, t.my ?? .7, [0, 90]), () => mesaNo(s, 'mesa-jantar-redonda', 4, 'cadeira-jantar', {}, {}, [['fruteira', 0, 0]], t.mx ?? .5, t.my ?? .7, [0]), () => mesaNo(s, 'mesa-jantar-redonda', 2, 'cadeira-jantar', {}, {}, [['fruteira', 0, 0]], t.mx ?? .5, t.my ?? .7, [0, 90]));
    s.p('nosl', ['lixeira'], 'f', 0); s.p('no', ['relogio'], 'f', 0); s.extras(s.W * s.D > 130000 ? 2 : 1, [['despensa', 'olsn'], ['carrinho-cozinha', 'olsn', [['fruteira', 0, 0]]], ['adega', 'olsn'], ['prateleira-cozinha', 'ols']]); if (s.W * s.D > 130000) { s.p('ols', ['buffet', { L: 120, corpo: t.mad, frente: t.fr }, [['filtro-barro', -35, 0], ['batedeira', 10, 0]]], 'm', 0); planta(s, 2) && s.p('ols', [planta(s, 2)], 'f', 0); } s.c(['pendente', { cor: t.dest }], .5, .6, [0], 0);
  },
  casal(s, t) {
    const b = t.cama || 'cama-casal', bw = lar(b, { L: t.camaL }), manta = { colcha: t.col, manta: t.man };
    if (!t.closet) s.um(...[200, 180, 150, 120, 100].map(L => () => s.p('no', [L > 170 && t.esp ? 'guarda-roupa-espelho' : 'guarda-roupa', { L, corpo: t.mad }], t.gp || 'f', 0)), () => s.p('ls', ['guarda-roupa', { L: 120, corpo: t.mad }], 'f', 'guarda-roupa'));
    const cr = x => ['criado-mudo', x, undefined, 0, { corpo: t.mad }, [['abajur', 0, 0]]], tap = ['tapete', 0, 175, 0, { L: Math.round(bw + 80), P: 140, cor: t.tap }], cama = [b, 0, undefined, 0, { L: t.camaL, ...manta }];
    const area = s.W * s.D, maxB = area < 125000 || Math.min(s.W, s.D) < 345 ? 176 : area < 165000 ? 200 : 230;
    const camaM = pes => s.com({ b: ['cama-casal', m => lar(m) <= maxB && prof(m) <= Math.min(s.W, s.D) - 90], c: ['criado-mudo', m => lar(m) < 59], r: ['recamier'] }, m => { if (!nativo(m.b)) return false; const L = lar(m.b), P = prof(m.b), c1 = l => [m.c, l * (L / 2 + lar(m.c) / 2 + 4), undefined, 0, { corpo: t.mad }, s.enfeita(m.c, [['abajur', 0, 0]])], tp = ['tapete', 0, P - 30, 0, { L: Math.round(L + 80), P: 150, cor: t.tap }], pe = pes && lar(m.r) <= L + 5 ? [[m.r, 0, P + prof(m.r) / 2 + 3, 0]] : [], cm = [m.b, 0, undefined, 0];
      for (const w of ['no', 'sl']) for (const l of [[cm, c1(-1), c1(1), tp, ...pe], [cm, c1(-1), c1(1), ...pe], ...(pes ? [] : [[cm, c1(-1)], [cm, c1(1)]])]) if (s.p(w, l, 'm', 0)) return true; return false; });
    (s.rnd && ((area > 150000 && s.rnd() < .5 && camaM(1)) || camaM(0))) || s.um(...['no', 'no', 'sl'].flatMap((w, i) => [() => s.p(w, i ? [cama, cr(-bw / 2 - 25), cr(bw / 2 + 25)] : [cama, cr(-bw / 2 - 25), cr(bw / 2 + 25), tap], 'm', 0), ...(i ? [() => s.p(w, [cama, cr(-bw / 2 - 25)], 'm', 0), () => s.p(w, [cama, cr(bw / 2 + 25)], 'm', 0), () => s.p(w, [cama], 'm', i === 2 ? 'cama' : 0)] : [])]));
    const u = s.ultimo; const cm = s.obj.find(([q]) => q.modulo === b || eh(q, 'cama-casal')); if (cm) { const q = cm[0], w = { 0: 'n', 90: 'o', 180: 's', 270: 'l' }[q.giro], v = q.giro % 180 ? q.y : q.x; s.p(w, ['quadro', { L: 110, A: 60, e: 150, a: t.dest }], v, 0); }
    if (s.W * s.D > 125000) s.um(...(fs => s.rnd && s.rnd() < .5 ? fs.reverse() : fs)([() => mesaTrab(s, 'nosl', { L: 110, tampo: t.mad2 }, [['notebook', 0, 0]], 0, 'f', 0, t.dest), () => s.com({ p: ['penteadeira'], b: ['puff', m => lar(m) < 66] }, m => s.p('nosl', [[m.p], [m.b, 0, nativo(m.p) || nativo(m.b) ? prof(m.p) + prof(m.b) / 2 + 3 : 78, 0, { tecido: t.dest }]], 'f', 0))]));
    if (area > 130000) s.extras(area > 170000 ? 3 : 2, [['comoda-alta', 'losn', [['escultura', 0, 0]]], ['chapeleira', 'losn'], ['climatizacao', 'losn'], ['bau', 'losn'], ['ar-condicionado', 'nols', 0, 0, 'm'], ['painel-parede', 'olsn'], ['sapateira', 'slo', [['velas', 0, 0]]]]);
    s.p('nosl', ['poltrona-concha', { tecido: t.dest }], 'f', 0); s.p('losn', ['comoda', { L: 100, corpo: t.mad2 }, [['planta-vaso', -25, 0], ['livros', 25, 0]]], 'f', 0); planta(s) && s.p('losn', [planta(s)], 'i', 0); s.p('no', ['espelho-redondo'], 'i', 0); s.c(['plafon']);
  },
  solteiro(s, t) { s.um(...[150, 120, 100].map(L => () => s.p('no', ['guarda-roupa', { L, corpo: t.mad2, papel: 'guarda-roupa-solteiro' }], 'f', 0)), () => s.p('sl', ['guarda-roupa', { L: 100, corpo: t.mad2 }], 'f', 'guarda-roupa')); s.um(() => s.com({ b: ['cama-solteiro'], c: ['criado-mudo', m => lar(m) < 54] }, m => s.p('no', [[m.b, 0, undefined, 0, { corpo: t.mad2, colcha: t.col, manta: t.man }], [m.c, nativo(m.b) || nativo(m.c) ? lar(m.b) / 2 + lar(m.c) / 2 + 4 : 73, undefined, 0, { corpo: t.mad2 }, s.enfeita(m.c, [['despertador', 0, 0]])]], 'i', 0)), () => s.p('nosl', ['cama-solteiro', { corpo: t.mad2, colcha: t.col, manta: t.man }], 'i', 'cama'));
    s.um(() => s.rnd && s.rnd() < .5 && mesaTrab(s, 'nols', { L: 140 }, [['notebook', 0, 0]], 0, 'm', 0, t.dest, 'escrivaninha-juvenil'), () => mesaTrab(s, 'nols', { L: 150, tampo: t.mad2 }, [['computador', -28, 6], ['luminaria-mesa', 55, 0]], -20, 'm', 0, t.dest), () => mesaTrab(s, 'nols', { L: 100, tampo: t.mad2 }, [['notebook', 0, 0]], 0, 'm', 'mesa', t.dest)); s.extras(2, [['chapeleira', 'losn'], ['comoda', 'losn', [['livros', 0, 0]]], ['climatizacao', 'losn'], ['ar-condicionado', 'nols', 0, 0, 'm'], ['estante-livros', 'losn', 0, { L: 120 }], ['puff', 'losn'], ['poltrona', 'losn']]); s.c(['tapete-redondo', { cor: t.dest }], .5, .6, [0], 0); s.p('no', ['quadro', { L: 70, A: 70, e: 140 }], 'i', 0); s.p('sl', ['violao'], 'f', 0); s.p('no', ['prateleira-decor', { e: 150 }, [['livros', -20, 0], ['suculentas', 20, 0]]], 'm', 0); planta(s, 1) && s.p('losn', [planta(s, 1)], 'f', 0); s.c(['pendente', { cor: t.dest, A: 60 }], .5, .6, [0], 0); },
  infantil(s, t) { s.um(...[120, 100].map(L => () => s.p('no', ['guarda-roupa', { L: L + (s.rnd ? 25 : 0), corpo: 'branco', papel: 'guarda-roupa-infantil' }], 'f', 0)), () => s.p('sl', ['comoda'], 'f', 0)); s.p('no', ['cama-casinha', { colcha: t.col, manta: t.man }], 'i', 'cama'); s.p('nols', ['estante-brinquedos', {}, [['blocos', -30, 0], ['globo', 25, 0]]], 'm'); s.com({ m: ['mesa-infantil'], c: ['cadeira-infantil'] }, m => s.c([['tapete-redondo', 0, 0, 0, { cor: t.dest }], ...mesaCom(m.m, 2, m.c, {}, {}, s.enfeita(m.m, [['blocos', 0, 0]]), true)], .6, .6, [0, 90], 0)) || s.c([['tapete-redondo', 0, 0, 0, { cor: t.dest }], ['mesinha', 0, 0]], .6, .65, [0, 90], 0) || s.c(['tapete-redondo', { cor: t.dest }], .6, .65, [0], 0); s.c(['cabana', { tecido: t.dest }], .85, .85, [0, 270], 0); s.c(['urso'], .3, .85, [90, 180, 0], 0); s.c(['cavalinho'], .7, .5, [90, 0], 0); s.extras(1, [['banco-infantil', 'olsn'], ['comoda-crianca', 'olsn', [['blocos', 0, 0]]], ['escrivaninha-juvenil', 'olsn', 0, { L: 130 }]]); s.p('no', ['quadros-trio'], 'm', 0); s.c(['pendente', { cor: t.dest, A: 60 }], .5, .5, [0], 0); },
  irmaos(s, t) { s.p('no', ['beliche', { colcha: t.col, manta: t.man }], 'i', 'cama'); s.p('no', ['guarda-roupa', { L: 120, corpo: 'branco', papel: 'guarda-roupa-infantil' }], 'f', 0); s.um(() => mesaTrab(s, 'nols', { L: 120 }, [['notebook', -20, 0], ['luminaria-mesa', 40, 0]], 0, 'm', undefined, t.dest, s.rnd && modelosDe('escrivaninha-juvenil').length ? 'escrivaninha-juvenil' : 'escrivaninha')); s.p('nols', ['estante-brinquedos', {}, [['blocos', 0, 0]]], 'm', 0); s.c(['tapete-redondo', { cor: t.dest }], .55, .65, [0], 0); s.p('ls', ['puff', { tecido: t.dest }], 'm', 0); s.c(['cavalinho'], .5, .75, [90, 0], 0); s.p('no', ['quadro-branco', { L: 100, e: 135 }], 'm', 0); s.c(['ventilador-teto']); },
  bebe(s, t) { s.p('no', ['berco', { roupa: t.col }], 'i'); s.p('no', ['trocador', { roupa: t.man }], 'f'); s.p('nols', ['comoda', { L: 90, papel: 'comoda-crianca' }, [['abajur', -20, 0], ['blocos', 22, 0]]], 'm', 0); s.c(['tapete-redondo', { cor: t.dest }], .55, .6, [0], 0); s.p('osl', ['poltrona', { tecido: t.dest, papel: 'poltrona-bebe' }], 'f', 0); s.c(['cavalinho'], .55, .6, [90, 0], 0); s.p('ls', ['urso'], 'm', 0); s.p('osl', ['luminaria-piso'], 'm', 0); s.p('ls', ['cesto-roupa', { papel: '' }], 'f', 0); s.p('no', ['quadros-trio', { e: 145 }], 'm', 0); s.c(['plafon']); },
  banheiro(s, t) { const g = [100, 80, 70, 60]; s.um(...[[100, 90], [90, 80], [80, 75]].flatMap(([L, P]) => [() => s.p('n', ['box', { L, P }], t.bx || 'i', 0), () => s.p('n', ['box', { L, P }], 'f', 0), () => s.p('o', ['box', { L, P }], 'f', 0), () => s.p('o', ['box', { L, P }], 'i', 0)]), () => s.p('sl', ['box', { L: 80, P: 75 }], 'f', 'box')); const piaM = (max, paredes = 'nols') => s.rnd && s.com({ g: ['gabinete-pia', m => lar(m) <= max] }, m => { if (!nativo(m.g)) return false; const topo = alt(m.g) + (MODULOS[m.g].elevacao || 0), [e] = s.opcoes('espelho-banheiro', q => lar(q) <= lar(m.g) + 6 && MODULOS[q].elevacao >= topo, 1); return s.p(paredes, [[m.g], e ? [e] : ['espelho-banheiro', 0, 2, 0, { L: Math.max(50, lar(m.g) - 10), A: 80, e: 118 }]], 'm', 0); });
    (s.rnd && (piaM(t.duplo ? 185 : t.pia || 126) || piaM(88))) || s.um(...(t.duplo ? [140, 120] : []).concat(g).flatMap(L => ['n', 'o', 'l', 's'].map(w => () => s.p(w, [['gabinete-pia', 0, undefined, 0, { L, corpo: t.mad }], ['espelho-banheiro', 0, 2, 0, { L: Math.max(50, L - 10), A: 80, e: 118 }]], 'm', 0))), () => s.p('nols', [['pia-coluna'], ['espelho-redondo', 0, 2]], 'm', 'pia'));
    s.um(() => s.p('nols', [['vaso-sanitario'], ['papel-higienico', 36, undefined]], 'f', 0), () => s.p('nols', ['vaso-sanitario'], 'f')); if (s.W * s.D > 65000) s.p('osln', ['banheira'], 'm', 0); s.p('nols', ['toalheiro', { toalha: t.dest }], 'm', 0); s.p('losn', ['cesto-roupa', { papel: '' }], 'f', 0); if (s.W * s.D > 50000) s.extras(s.W * s.D > 75000 ? 3 : 1, [['coluna-banho', 'losn'], ['prateleira-banho', 'losn'], ['toalheiro-piso', 'losn'], ['banco-banho', 'losn'], ['toucador-banho', 'losn', [['velas', 0, 0]]]]); const pia = s.obj.find(([q]) => /pia/.test(q.modulo) || eh(q, 'gabinete-pia', 'pia-coluna')); s.c(['tapete-banho', { cor: t.dest }], pia ? (pia[0].x + roda(0, 60, pia[0].giro)[0]) / s.W : .5, pia ? (pia[0].y + roda(0, 60, pia[0].giro)[1]) / s.D : .5, [pia?.[0].giro || 0], 0); s.c(['plafon']); },
  lavabo(s, t) { s.com({ g: ['pia-coluna', m => lar(m) < 90] }, m => { const e = nativo(m.g) && s.opcoes('espelho-banheiro', q => lar(q) <= lar(m.g) + 10 && MODULOS[q].elevacao >= alt(m.g) + (MODULOS[m.g].elevacao || 0), 1)[0]; return s.p('nlos', [[m.g], e ? [e] : ['espelho-redondo', 0, 2]], 'm', 'pia'); }); s.p('nols', ['vaso-sanitario'], 'f'); s.p('onls', ['papel-higienico'], 'm', 0); s.p('nols', ['toalheiro', { toalha: t.dest }], 'm', 0); s.c(['plafon']); },
  lavanderia(s, t) { const l = (...m) => { let x = 0; const r = m.map(([n, op]) => { const w = lar(n, op), q = [n, x + w / 2, undefined, 0, op]; x += w + 1; return q; }); return r.map(q => (q[1] -= (x - 1) / 2, q)); }; const P = { m: ['lava-roupas'], s: ['secadora'], t: ['tanque'], a: ['armario-lavanderia'] }, maq = (k, w, nota) => () => s.com(Object.fromEntries([...k].map(i => [i, P[i]])), m => s.p(w, l(...[...k].map(i => i === 't' ? [m.t, { corpo: t.fr }] : [m[i]])), 'm', nota)); s.um(maq('msta', 'no', 0), maq('mst', 'no', 0), maq('mt', 'nols', 'máquinas')); if (!s.obj.some(([q]) => eh(q, 'armario-lavanderia'))) s.p('no', ['armario-lavanderia'], 'f', 0); s.c(['varal'], .5, .7, [0, 90], 0); s.c(['tabua-passar'], .8, .7, [0, 90], 0); s.c(['cesto-lavanderia', { cor: t.dest }], .5, .8, [0, 90], 0); s.p('no', ['aereo-cozinha', { L: s.rnd ? 130 : 100, frente: t.fr, papel: 'aereo-lavanderia' }], 'm', 0); s.p('losn', ['cesto-roupa'], 'f', 0); s.extras(2, [['aspirador', 'losn'], ['bancada-lavanderia', 'losn', [['fruteira', 0, 0]]], ['prateleira-banho', 'losn']]); s.c(['plafon']); },
  closet(s, t) { const gr = [300, 260, 220, 200, 180, 160, 140, 120, 100, 90]; s.um(...gr.map(L => () => s.p('n', ['guarda-roupa', { L, corpo: t.mad, papel: 'closet' }], 'm', 0)), () => 0); s.um(...gr.map(L => () => s.p('o', ['guarda-roupa', { L, corpo: t.mad, papel: 'closet' }], 'm', 0)), () => 0); s.p('ols', ['arara'], 'm', 0); if (s.W > 270 && s.D > 270 && s.rnd) s.c(['ilha-closet', {}, [['velas', 0, 0]]], .6, .6, [0, 90], 0); s.extras(2, [['sapateira', 'lso', [['velas', 0, 0]]], ['toucador-banho', 'lso'], ['comoda', 'lso', [['escultura', 0, 0]]], ['bau', 'lso']]); s.p('losn', ['espelho-chao'], 'f', 0); s.c(['puff', { tecido: t.dest }], .6, .6, [0], 0); s.c(['plafon']); },
  escritorio(s, t) { s.um(() => mesaTrab(s, 'no', { L: 160, tampo: t.mad2 }, [['computador', -30, 6], ['impressora', 52, 4]], -20, 'm', 'mesa', t.dest)); s.p('no', ['estante-livros', { L: s.rnd ? 140 : 90, corpo: t.mad2 }], 'f', 0); s.extras(2, [['armario-escritorio', 'olsn', [['impressora', 0, 0]]], ['aereo-escritorio', 'nols'], ['secretaria', 'olsn'], ['climatizacao', 'olsn'], ['ar-condicionado', 'nols', 0, 0, 'm'], ['chapeleira', 'olsn'], ['luminaria-piso', 'olsn']]); s.p('ols', ['arquivo-aco', {}, [['planta-vaso', 0, 0]]], 'f', 0); s.p('lso', ['poltrona', { tecido: t.dest }], 'f', 0); s.c(['tapete', { L: 180, P: 120, cor: t.tap }], .5, .6, [0, 90], 0); s.p('no', ['quadro-branco', { L: 110, e: 130 }], 'm', 0); s.p('losn', ['cacto'], 'i', 0); s.p('no', ['relogio'], 'f', 0); s.c(['plafon']); },
  corredor(s, t) { const h = s.W > s.D; s.c(['tapete', { L: Math.min(400, Math.round(Math.max(s.W, s.D) * .6)), P: 60, cor: t.tap }], .5, .5, [h ? 0 : 90], 0); s.p(h ? 'ns' : 'ol', ['aparador', { L: 90, tampo: t.mad2 }, [['flores', -20, 0], ['livros', 20, 0]]], 'm', 0); for (const k of ['i', 'm', 'f']) s.p(h ? 'n' : 'o', ['quadro', { L: 60, A: 70, e: 130 }], k, 0); s.c(['plafon']); },
  varanda(s, t) { const g = s.D > 260 && s.W > 260; const cj = s.rnd && s.rnd() < .65 && (mesaNo(s, 'mesa-externa', 4, 'cadeira-externa', { L: g ? 200 : 125 }, {}, [['fruteira', 0, 0]], .6, .55, [0, 90]) || s.com({ m: ['mesa-bistro', m => lar(m) < 80], c: ['cadeira-externa'] }, m => s.c(mesaCom(m.m, 2, m.c, {}, {}, s.enfeita(m.m, [['suculentas', 0, 0]]), true), .6, .55, [0, 90], 0)));
    s.extras(g ? 3 : 1, [['balcao-gourmet', 'nols', [['fruteira', 0, 0]]], ['balanco', 'olsn'], ['leito-externo', 'olsn'], ['armario-externo', 'olsn'], ['banco-externo', 'olsn']]); if (cj) s.p('nols', ['sofa-externo'], 'm', 0); else if (g) s.c([['guarda-sol', 0, 0, 0, { tecido: t.dest }], ['cadeira-corda', 0, -80, 0], ['cadeira-corda', 0, 80, 180]], .6, .6, [0, 90], 0); else s.um(() => s.p('nols', [['sofa-externo', 0, undefined], ['mesa-centro', 0, 115, 0, { L: 80, tampo: t.mad }, [['suculentas', 0, 0]]]], 'm', 0), () => s.p('nols', ['sofa-externo'], 'm', 0), () => 0); s.p('nols', ['churrasqueira'], 'f', 0); s.com({ c: ['cadeira-corda', m => lar(m) < 95 && alt(m) < 110], m: [s.rnd && modelosDe('mesa-lateral-externa').length ? 'mesa-lateral-externa' : 'mesa-lateral'] }, m => { const d = nativo(m.c) || nativo(m.m) ? lar(m.m) / 2 + prof(m.c) / 2 + 4 : 55; return s.c([[m.c, -d, 0, 90], [m.m, 0, 0, 0, {}, s.enfeita(m.m, [['suculentas', 0, 0]])], [m.c, d, 0, 270]], .3, .5, [0, 90], 0); }); s.p('nols', ['espreguicadeira'], 'm', 0); s.p('nols', ['palmeira'], 'i', 0); s.p('slno', ['floreira', { L: 120 }], 'm', 0); s.p('no', ['jardim-vertical', { L: 100 }], 'm', 0); s.p('losn', ['monstera'], 'f', 0); s.p('no', ['arandela'], 'f', 0); },
  estudio(s, t) {
    s.com({ b: ['cama-casal', m => lar(m) < 176 && alt(m) < 130], c: ['criado-mudo', m => lar(m) < 54] }, m => s.p('no', [[m.b, 0, undefined, 0, { L: 150, colcha: t.col, manta: t.man }], [m.c, nativo(m.b) || nativo(m.c) ? lar(m.b, { L: 150 }) / 2 + lar(m.c) / 2 + 4 : 100, undefined, 0, { corpo: t.mad }, s.enfeita(m.c, [['abajur', 0, 0]])]], 'i', 'cama')); s.um(...[150, 120, 100].map(L => () => s.p('no', ['guarda-roupa', { L, corpo: t.mad }], 'f', 0)));
    s.um(...[[150, 180, 230], [120, 180, 215], [120, 160, 200]].map(([r, f, d]) => () => s.com({ r: ['rack', m => lar(m) <= r + 40 && cabeTv(m) && alt(m) < 64], f: ['sofa', m => lar(m) <= f + 40] }, m => { const oR = { L: r, corpo: t.mad }, oS = { L: f, tecido: t.tec, almofada: t.alm }, y = nativo(m.r) || nativo(m.f) ? prof(m.r, oR) + d - 85 + prof(m.f, oS) / 2 : d; return s.p('lso', [[m.r, 0, undefined, 0, oR, s.enfeita(m.r, [['televisao', 0, -4]])], ['tapete', 0, d / 2 + 25, 0, { L: 220, P: 140, cor: t.tap }], [m.f, 0, y, 180, oS]], 'f', 0); })), () => s.p('ols', ['sofa', { L: 180, tecido: t.tec, almofada: t.alm }], 'f', 'sofá'));
    s.um(() => mesaNo(s, 'mesa-jantar-redonda', 2, 'cadeira-jantar', {}, {}, [['flores', 0, 0]], .5, .6, [0, 90]), () => mesaTrab(s, 'nosl', { L: 100, tampo: t.mad2 }, [['notebook', 0, 0]], 0, 'f', 0, t.dest));
    s.p('losn', ['monstera'], 'i', 0); s.p('no', ['quadro', { L: 90, A: 60, e: 150 }], 'i', 0); s.p('ol', ['quadros-trio'], 'm', 0); s.c(['ventilador-teto'], .5, .5, [0], 0); },
  copa(s, t) { const f = { frente: t.fr }, m = b => { let x = 0; const l = []; for (const [n, op, k] of [['geladeira', {}], ['fogao', {}], ['balcao-pia', { L: b, ...f }]]) { const w = lar(n, op); l.push([n, x + w / 2, undefined, 0, op]); x += w; } return l.map(q => (q[1] -= x / 2, q)); }; cozinhaM(s, 'los', 'm') || s.um(() => s.p('los', m(110), 'm', 0), () => s.p('los', m(100), 'm', 'copa')); s.p('nol', ['aereo-cozinha', { L: 100, ...f }], 'f', 0); s.p('ons', ['lixeira'], 'f', 0); s.p('no', ['quadro', { L: 50, A: 60, e: 140 }], 'm', 0); s.c(['plafon']); },
  hall(s, t) { s.p('o', ['elevador'], 95, 'elevador 1'); s.p('o', ['elevador'], 267, 'elevador 2'); s.p('l', ['aparador', { L: 90, tampo: t.mad2 }, [['flores', -20, 0], ['livros', 20, 0]]], 'm', 0); s.p('l', ['espelho-redondo'], 'm', 0); s.p('ls', ['monstera'], 'f', 0); s.p('l', ['extintor'], 'i', 0); s.c(['plafon'], .72, .5); },
  // núcleo dos prédios do quarteirão: t.w diz em que parede ficam os elevadores ou a escada
  elevs(s, t) { const m = G[t.w] % 180 ? s.D : s.W, c = t.em ?? m / 2; s.p(t.w, ['elevador'], c - 88, 'elevador 1'); s.p(t.w, ['elevador'], c + 88, 'elevador 2'); s.c(['plafon']); },
  escadaria(s, t) { s.p(t.w, ['escada-predio'], 'm', 'escada'); },
  escada(s, t) { s.p('s', ['escada-predio'], 'm', 'escada'); s.p('ol', ['extintor'], 'i', 0); },
  circula(s, t) { const k = Math.max(1, Math.round(s.W / 420)); for (let i = 0; i < k; i++) { const a = s.W * (i + .5) / k; s.p('ns', i % 3 === 1 ? ['cacto'] : i % 3 ? ['banco-cama', { L: 100, tecido: t.dest }] : ['aparador', { L: 90, tampo: t.mad2 }, [['flores', 0, 0]]], a, 0); s.p('ns', ['quadro', { L: 80, A: 60, e: 140 }], a, 0); s.c(['plafon'], (i + .5) / k, .5, [0], 0); } s.p('ns', ['extintor'], 'm', 0); s.p('ns', ['extintor'], 'f', 0); s.c(['tapete', { L: 300, P: 80, cor: t.tap }], .5, .5, [0], 0); },
  convivio(s, t) { s.p('sol', ['sofa', { L: 180, tecido: t.tec, almofada: t.alm }], 'm', 0); s.c(['tapete-redondo', { cor: t.dest }], .5, .55, [0], 0); s.c(['mesa-centro-redonda', {}, [['livros', 0, 0]]], .5, .55, [0], 0); s.p('olsn', ['poltrona', { tecido: t.dest }], 'm', 0); s.p('nols', ['estante-livros', { L: 90, corpo: t.mad2 }], 'f', 0); s.p('losn', ['monstera'], 'f', 0); s.p('on', ['quadros-trio'], 'm', 0); s.c(['plafon']); },
  portaria(s, t) {
    s.p('olsn', [['balcao-portaria', 0, 170, 0, {}, [['computador', -50, -14], ['flores', 70, -14]]], ['cadeira-escritorio', -50, 75, 0]], 'm', 'balcão'); s.p('sno', ['caixas-correio'], 'i', 0); s.p('sno', ['caixas-correio'], 'i', 0);
    s.c([['tapete', 0, 0, 0, { L: 300, P: 220, cor: t.tap }], ['mesa-centro', 0, 0, 0, { tampo: t.mad }, [['livros', -20, 0], ['flores', 20, 0]]], ['sofa', 0, 115, 180, { L: 210, tecido: t.tec, almofada: t.alm }], ['poltrona', -50, -100, 0, { tecido: t.dest }], ['poltrona', 50, -100, 0, { tecido: t.dest }]], .75, .5, [90, 270, 0, 180], 'estar');
    for (const k of ['i', 'f']) { s.p('nl', ['palmeira'], k, 0); s.p('sol', ['monstera'], k, 0); } s.p('ns', ['relogio'], 'm', 0); s.p('ls', ['quadro', { L: 120, A: 80, e: 140 }], 'm', 0); s.p('ns', ['extintor'], 'f', 0); s.c(['lustre'], .5, .5, [0], 0); },
  festas(s, t) { const [fm] = s.opcoes('mesa-jantar-redonda', m => lar(m) < 130, 1), [fc] = s.opcoes('cadeira-jantar', null, 1), festa = (x, y) => s.c(mesaCom(fm || 'mesa-jantar-redonda', 4, fc || 'cadeira-jantar', {}, {}, s.enfeita(fm || 'mesa-jantar-redonda', [['flores', 0, 0]]), true), x, y, [0], 0); for (const [x, y] of [[.25, .35], [.7, .35], [.25, .75], [.7, .75]]) festa(x, y); s.p('osl', ['buffet', { corpo: t.mad, frente: t.fr }, [['velas', -50, 0], ['fruteira', 40, 0]]], 'm', 0); s.p('osnl', ['carrinho-bar'], 'f', 0); s.p('nosl', ['palmeira'], 'f', 0); s.p('sol', ['quadros-trio'], 'm', 0); s.c(['pendente-trio'], .5, .5, [0], 0); },
  academia(s, t) { s.p('sol', ['esteira'], 'i', 0); s.p('sol', ['esteira', { cor: 'petroleo' }], 'i', 0); s.p('sol', ['esteira'], 'i', 0); s.p('olsn', ['halteres'], 'm', 0); s.p('olsn', ['halteres', { cor: 'marsala' }], 'm', 0); s.p('olsn', ['espelho-banheiro', { papel: '', L: 180, A: 120, e: 90 }], 'm', 0); s.c(['tapete', { L: 180, P: 65, cor: 'verde' }], .6, .4, [0], 0); s.c(['tapete', { L: 180, P: 65, cor: 'azul' }], .6, .6, [0], 0); s.c(['bicicleta'], .8, .8, [90, 0], 0); s.extras(3, [['banco-treino', 'lsn'], ['banco-treino', 'lsn'], ['climatizacao', 'lsn'], ['armario-hobby', 'lsn']]); s.p('ls', ['banco-jantar', { L: 120 }], 'f', 0); s.p('nosl', ['relogio'], 'm', 0); s.c(['ventilador-teto'], .5, .5, [0], 0); },
  brinca(s, t) { s.c(['tapete-redondo', { cor: t.dest }], .4, .5, [0], 0); s.com({ m: ['mesa-infantil'], c: ['cadeira-infantil'] }, m => s.c([['tapete-redondo', 0, 0, 0, { cor: t.dest }], ...mesaCom(m.m, 2, m.c, {}, {}, s.enfeita(m.m, [['blocos', 0, 0]]), true)], .4, .6, [0, 90], 0)) || s.c(['mesinha'], .4, .5, [0], 0); s.extras(2, [['banco-infantil', 'olsn'], ['estante-brinquedos', 'olsn', [['blocos', 0, 0]]], ['cama-casinha', 'olsn']]); s.c(['cabana', { tecido: t.dest }], .85, .8, [0, 270], 0); s.p('nols', ['estante-brinquedos', {}, [['blocos', -30, 0], ['globo', 25, 0]]], 'm', 0); s.p('nols', ['estante-brinquedos', {}, [['blocos', 0, 0]]], 'f', 0); s.c(['cavalinho'], .7, .5, [90, 0], 0); s.c(['urso'], .2, .8, [180, 90], 0); s.p('olsn', ['puff', { tecido: t.dest }], 'i', 0); s.p('nosl', ['quadro-branco', { L: 100, e: 120 }], 'm', 0); s.c(['plafon']); },
  cowork(s, t) { const [cm] = s.opcoes('mesa-jantar', m => lar(m) > 145 && lar(m) < 200, 1), [cc] = s.opcoes('cadeira-escritorio', m => lar(m) < 69, 1); for (const [x, y] of [[.25, .4], [.7, .4]]) if (cm && cc) s.c(mesaCom(cm, 4, cc, {}, {}, s.enfeita(cm, [['notebook', -40, 0], ['notebook', 40, 0]]), false), x, y, [0, 90], 0); else s.c([['mesa-jantar', 0, 0, 0, { L: 160, tampo: t.mad2, pe: t.mad2 }, [['notebook', -40, 0], ['notebook', 40, 0]]], ...[-40, 40].flatMap(a => [['cadeira-escritorio', a, -82, 0, { tecido: t.dest }], ['cadeira-escritorio', a, 82, 180, { tecido: t.dest }]])], x, y, [0, 90], 0); s.p('nosl', ['quadro-branco', { L: 120, e: 110 }], 'm', 0); s.p('nosl', ['estante-livros', { L: 90, corpo: t.mad2 }], 'f', 0); s.extras(2, [['armario-escritorio', 'olsn', [['impressora', 0, 0]]], ['aereo-escritorio', 'olsn'], ['biombo', 'olsn'], ['estante-livros', 'olsn', 0, { L: 160 }]]); s.p('losn', ['impressora-mesa' in MODULOS ? 'impressora-mesa' : 'arquivo-aco'], 'f', 0); s.p('losn', ['cacto'], 'i', 0); s.c(['pendente-trio'], .5, .5, [0, 90], 0); },
  jogos(s, t) { s.c(['sinuca', { corpo: t.mad }], .4, .55, [0, 90], 'sinuca'); s.p('losn', ['carrinho-bar'], 'f', 0); s.p('losn', ['poltrona', { tecido: t.dest }], 'm', 0); s.com({ m: ['mesa-jogos', m => lar(m) < 140 && prof(m) < 100], c: ['cadeira-jantar'] }, m => s.c(mesaCom(m.m, 2, m.c, {}, {}, [], true), .8, .7, [0, 90], 0)) || mesaNo(s, 'mesa-jantar-redonda', 4, 'cadeira-jantar', {}, {}, [], .8, .7, [0]); s.extras(3, [['poltrona-cinema', 'losn'], ['armario-hobby', 'losn'], ['movel-audio', 'losn', [['toca-discos', 0, 0]]], ['armario-bar', 'losn'], ['mesa-jogos', 'losn', 0, { L: 130 }]]); s.p('nosl', ['aparador', { tampo: t.mad2 }, [['toca-discos', -20, 0]]], 'm', 0); s.p('nosl', ['quadros-trio'], 'm', 0); s.c(['pendente-trio'], .4, .5, [0], 0); },
  lavacol(s, t) { s.p('sonl', [['lava-roupas'], ['secadora', 62], ['lava-roupas', 124]], 'm', 0) || s.p('sonl', [['lava-roupas'], ['secadora', 62]], 'm', 0); s.c(['cesto-lavanderia', { cor: t.dest }], .5, .6, [0, 90], 0); s.p('losn', ['cesto-roupa'], 'f', 0); s.c(['plafon']); },
  despensa(s, t) { s.extras(1, [['despensa', 'nol', 0, 0, 'm']]); s.p('no', ['estante-aberta', { L: 100, tampo: t.mad2 }, [['panelas', 0, 0, 0, 1], ['fruteira', -20, 0, 0, 2], ['livros', 25, 0, 0, 2]]], 'm'); s.p('nol', ['armario-lavanderia'], 'f', 0); s.p('lso', ['lixeira'], 'f', 0); s.c(['plafon']); }
};
export function gera({ nome, H = 260, tema, salas, externos = [], rnd = null, falta = 0 }) {
  const usados = new Set(), L = Math.max(...salas.map(r => r.x + r.w)), P = Math.max(...salas.map(r => r.y + r.d)), por = {}, ls = salas.map(r => { const s = new Sala(r, H); s.rnd = rnd; s.falta = falta; s.estilos = tema.estilos; s.usados = usados; por[r.id] = s; return s; }), rel = [];
  for (const s of ls) for (const txt of s.r.ab || []) {
    let [w, a, m = 'porta', l, e] = txt.split(':'); a = +a; l = +l || 0; m = { p: 'porta', v: 'passagem', b: 'porta-vidro', j: 'janela', c: 'janela-classica', a: 'janela-alta', '': 'porta' }[m] || m; const g = G[w], op = l ? { L: l } : {}; if (m === 'porta') { op.folha = tema.mad; if (!l) op.L = 84; } if (e) op.e = +e;
    const pf = prof(m) / 2, q = objeto(m, g === 90 ? pf : g === 270 ? s.W - pf : a, g === 0 ? pf : g === 180 ? s.D - pf : a, g, op), lg = medidasDe(q).largura, h0 = q.elevacao || 0, h1 = h0 + medidasDe(q).altura, f = fora(q);
    if (f[0] < -F || f[1] > s.W + F || f[2] < -F || f[3] > s.D + F) rel.push(`${s.r.nome}: ${txt} sai da parede`); const cq = caixas(q, H)[0]; if (s.cx.some(b => bate(b, cq))) rel.push(`${s.r.nome}: ${txt} bate em outra abertura`); s.obj.push([q, []]); s.cx.push(cq); s.abre(g, a, lg, h0, h1, true);
    // do outro lado
    const wx = g === 90 ? s.r.x : g === 270 ? s.r.x + s.W : s.r.x + a, wy = g === 0 ? s.r.y : g === 180 ? s.r.y + s.D : s.r.y + a, [dx, dy] = roda(0, -12, g), viz = ls.find(o => o !== s && wx + dx >= o.r.x && wx + dx <= o.r.x + o.W && wy + dy >= o.r.y && wy + dy <= o.r.y + o.D);
    if (viz) { const b = g % 180 ? s.r.y + a - viz.r.y : s.r.x + a - viz.r.x, mx = g % 180 ? viz.D : viz.W; if (b - lg / 2 < 0 || b + lg / 2 > mx) rel.push(`${s.r.nome}: ${txt} não cabe na parede de ${viz.r.nome}`); viz.abre((g + 180) % 360, b, lg, h0, h1, false); s.liga = [...s.liga || [], viz.r.id]; viz.liga = [...viz.liga || [], s.r.id]; } else if (h0 < 50 && !/entrada/.test(txt)) s.saida = true;
  }
  for (const [id, g, a, l] of externos) por[id].abre(g, a, l, 0, 214, false);
  const vis = new Set([ls[0].r.id]), f = [ls[0]]; while (f.length) for (const i of f.pop().liga || []) if (!vis.has(i)) { vis.add(i); f.push(por[i]); } for (const s of ls) if (!vis.has(s.r.id)) rel.push(`${s.r.nome} sem ligação com a casa`); if (!ls.some(s => s.saida)) rel.push('sem porta de entrada');
  for (let i = 0; i < ls.length; i++) for (let j = 0; j < i; j++) { const a = ls[i].r, b = ls[j].r; if (a.x < b.x + b.w + 9 && b.x < a.x + a.w + 9 && a.y < b.y + b.d + 9 && b.y < a.y + a.d + 9) rel.push(`${a.nome} encosta em ${b.nome}`); }
  const objetos = []; let n = 0;
  for (const s of ls) {
    const jan = s.obj.filter(([q]) => /^janela(-classica)?$/.test(q.modulo)).map(x => x[0]), t = { ...tema, ...s.r.t }; T[s.r.tipo]?.(s, t);
    if (['sala', 'casal', 'bebe', 'solteiro', 'escritorio'].includes(s.r.tipo)) for (const q of jan) { const L = medidasDe(q).largura + 60, w = { 0: 'n', 90: 'o', 180: 's', 270: 'l' }[q.giro], a = q.giro % 180 ? q.y : q.x, c = s.cx; s.cx = c.filter(b => !bate(b, caixas(q, H)[0])); for (const l of [L, L - 20]) { const antes = s.obj.length; const mx = q.giro % 180 ? s.D : s.W; if (a - l / 2 < 0 || a + l / 2 > mx) continue; const [x, y] = q.giro === 0 ? [a, 0] : q.giro === 180 ? [a, s.D] : q.giro === 90 ? [0, a] : [s.W, a]; s.tenta(x, y, q.giro, [['cortina', 0, undefined, 0, { L: l, tecido: t.cort || 'linho' }]]); if (s.obj.length > antes) break; } s.cx = [...c]; }
    if (s.falhas.length) rel.push(`${s.r.nome}: faltou ${s.falhas.join(', ')}`);
    for (const [q, dentro] of s.obj) { const id = 'c' + ++n; objetos.push({ id, sala: s.r.id, ...q }); for (const [m, x, y, g = 0, v = 0, op] of dentro) objetos.push({ id: 'c' + ++n, sobre: id, nivel: v, ...objeto(m, x, y, g, op) }); }
  }
  const casa = { versao: 3, estilo: 'atlas', nome, comodo: { largura: L, profundidade: P, altura: H, piso: 'carvalho', parede: 'claro' }, salas: salas.map(r => ({ id: r.id, nome: r.nome, x: r.x, y: r.y, largura: r.w, profundidade: r.d, piso: r.piso, parede: r.parede })), objetos };
  completaIluminacao(casa);
  return { rel, casa };
}

// Etapa final, sem sorteios. Também atende os andares preparados antes da
// instalação elétrica. Não altera os ids nem a ordem dos móveis já colocados.
export function completaIluminacao({ salas, objetos, comodo }) {
  const tecla = 'modelo-il-interruptor', quadro = 'modelo-il-quadro-de-luz', abajur = 'modelo-il-abajur-de-linho';
  if (!MODULOS[tecla] || !MODULOS[quadro] || !MODULOS[abajur]) return;
  const H = comodo.altura, por = new Map(salas.map(r => [r.id, new Sala({ ...r, w: r.largura, d: r.profundidade }, H)]));
  const filhos = new Map(), quadros = new Set(), ids = new Set();
  for (const o of objetos) {
    ids.add(o.id);
    if (o.sobre) { if (!filhos.has(o.sobre)) filhos.set(o.sobre, []); filhos.get(o.sobre).push(o); }
  }
  for (const o of objetos) {
    const s = por.get(o.sala);
    if (!s || !MODULOS[o.modulo]) continue;
    s.obj.push([o]); s.cx.push(...caixas(o, H));
    for (const f of filhos.get(o.id) || []) {
      const z = niveis(o)[f.nivel || 0]?.[4];
      if (z == null) continue;
      const [dx, dy] = roda(f.x, f.y, o.giro);
      s.cx.push(...caixas({ ...f, x: o.x + dx, y: o.y + dy, giro: o.giro + f.giro, elevacao: z }, H));
    }
    if (o.modulo === quadro) quadros.add(s.r.ap);
    if (MODULOS[o.modulo].apoio !== 'abertura' || o.elevacao > 50) continue;
    // A porta pode pertencer à sala vizinha. Reserve o vão dos dois lados.
    const g = o.giro, a = g % 180 ? o.y : o.x, l = medidasDe(o).largura;
    s.portas.push([g, a, l]);
    const [dx, dy] = roda(0, -prof(o.modulo) / 2 - 13, g);
    const x = s.r.x + o.x + dx, y = s.r.y + o.y + dy;
    for (const v of por.values()) if (v !== s && x >= v.r.x && x <= v.r.x + v.W && y >= v.r.y && y <= v.r.y + v.D) {
      const b = g % 180 ? y - v.r.y : x - v.r.x, giro = (g + 180) % 360;
      v.abre(giro, b, l, 0, 214, false); v.portas.pop(); v.portas.push([giro, b, l]); break;
    }
  }
  let n = 0;
  const inclui = o => { let id; do { id = 'luz' + ++n; } while (ids.has(id)); objetos.push({ id, ...o }); };
  for (const s of por.values()) {
    const antes = s.obj.length, tem = m => s.obj.some(([o]) => eh(o, m));
    const instala = m => {
      const naParede = (g, a) => {
        const [x, y] = g === 0 ? [a, 0] : g === 180 ? [a, s.D] : g === 90 ? [0, a] : [s.W, a];
        return s.tenta(x, y, g, [[m]]);
      };
      for (const [g, a, l] of s.portas) for (const lado of [1, -1]) if (naParede(g, a + lado * (l / 2 + lar(m) / 2 + 9))) return true;
      for (const g of [0, 90, 180, 270]) for (let a = lar(m) / 2 + 8; a < (g % 180 ? s.D : s.W); a += 12) if (naParede(g, a)) return true;
      return false;
    };
    if (!tem(tecla)) instala(tecla);
    if (!quadros.has(s.r.ap) && instala(quadro)) quadros.add(s.r.ap);
    if (!['plafon', 'lustre', 'pendente', 'pendente-trio'].some(tem)) {
      for (const [u, v] of [[.5,.5],[.25,.5],[.75,.5],[.5,.25],[.5,.75]]) {
        if (s.tenta(s.W * u, s.D * v, 0, [['plafon', 0, 0]])) break;
      }
    }
    for (const [o] of s.obj.slice(antes)) inclui({ ...o, sala: s.r.id });
    for (const [o] of s.obj) {
      if (!eh(o, 'criado-mudo', 'mesa-lateral') || filhos.has(o.id)) continue;
      const a = niveis(o)[0];
      if (!a || a[1] - a[0] < 28 || a[3] - a[2] < 28) continue;
      const x = (a[0] + a[1]) / 2, y = (a[2] + a[3]) / 2, [dx, dy] = roda(x, y, o.giro);
      const b = caixas(objeto(abajur, o.x + dx, o.y + dy, o.giro), H)[0]; b[2] += a[4]; b[3] += a[4];
      if (s.cx.some(c => bate(b, c))) continue;
      inclui({ ...objeto(abajur, x, y, 0), sobre: o.id, nivel: 0 }); break;
    }
  }
}

// Vida no quarteirão: carros que circulam, pássaros, pombos, borboletas e dois gatos.
// Tudo fica em F.grupo e não entra no mapa de colisão nem no GLB. As sombras são manchas no chão, porque o mapa de sombras não é refeito a cada quadro.
// Contas em coordenadas dos dados (x, y); na cena viram (x, altura, -y). Os bichos e os carros são modelados olhando para +x.
const PASSO = .5, CARROS = 5, POMBOS = 18, BANDO = 40, BORBOLETAS = 16, TAU = Math.PI * 2;
const limita = (v, a, b) => Math.min(b, Math.max(a, v)), ale = (a = 0, b = 1) => a + Math.random() * (b - a), giro = a => Math.atan2(Math.sin(a), Math.cos(a));

/* ---------- Geometria ---------- */
// Junta formas com cor por vértice em uma malha só
class Forma {
  constructor(T) { this.T = T; this.p = []; this.n = []; this.c = []; this.a = []; }
  poe(g, cor = '#fff', m, asa = 0) { const T = this.T; if (m) g.applyMatrix4(m); const q = g.index ? g.toNonIndexed() : g, P = q.attributes.position, N = q.attributes.normal, c = new T.Color(), f = typeof cor === 'function' ? cor : (c.set(cor), () => c); for (let i = 0; i < P.count; i++) { this.p.push(P.getX(i), P.getY(i), P.getZ(i)); this.n.push(N.getX(i), N.getY(i), N.getZ(i)); const k = f(P.getX(i), P.getY(i), P.getZ(i)); this.c.push(k.r, k.g, k.b); this.a.push(asa ? Math.abs(P.getZ(i)) : 0); } return this; }
  bola(x, y, z, a, b, c, cor, n = 12) { return this.poe(new this.T.SphereGeometry(1, n, Math.ceil(n * .7)), cor, new this.T.Matrix4().makeTranslation(x, y, z).scale(new this.T.Vector3(a, b, c))); }
  caixa(x, y, z, a, b, c, cor) { return this.poe(new this.T.BoxGeometry(a, b, c), cor, new this.T.Matrix4().makeTranslation(x, y, z)); }
  // faixas entre anéis de pontos; suaviza as normais dentro da faixa
  aneis(l, cor, quais, fecha = false) { const T = this.T, g = new T.BufferGeometry(), p = l.flat(2), n = l[0].length, ix = []; for (let i = 0; i + 1 < l.length; i++) for (let j = 0; j < n; j++) { if (quais && !quais(j)) continue; const a = i * n + j, b = i * n + (j + 1) % n; ix.push(a, b, b + n, a, b + n, a + n); } if (fecha) for (const i of fecha === 'topo' ? [l.length - 1] : [0, l.length - 1]) { const o = p.length / 3; p.push(...l[i].flat()); for (let j = 1; j + 1 < n; j++) ix.push(o, o + (i ? j : j + 1), o + (i ? j + 1 : j)); } g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); return this.poe(g, cor); }
  tri(l, cor, asa) { const g = new this.T.BufferGeometry(); g.setAttribute('position', new this.T.Float32BufferAttribute(l.flat(), 3)); g.computeVertexNormals(); return this.poe(g, cor, null, asa); }
  fim() { const T = this.T, g = new T.BufferGeometry(), f = (n, a, k) => g.setAttribute(n, new T.Float32BufferAttribute(a, k)); f('position', this.p, 3); f('normal', this.n, 3); f('color', this.c, 3); f('asa', this.a, 1); return g; }
}
function pecasCarro(T) {
  const lata = new Forma(T), vidro = new Forma(T), escuro = new Forma(T), frente = new Forma(T), tras = new Forma(T), roda = new Forma(T);
  // carroceria: seções ao longo do comprimento, com para-choques arredondados e ombro chanfrado
  const corte = ([x, w, b, t]) => { const m = [[.8, b], [.95, b + .07], [1, b + (t - b) * .5], [.985, t - .13], [.93, t - .045], [.8, t - .008], [.35, t + .012]].map(([k, y]) => [k * w, y]); return [...m.map(([z, y]) => [x, y, z]), ...m.slice().reverse().map(([z, y]) => [x, y, -z])].reverse(); };
  lata.aneis([[-2.13, .6, .44, .8], [-2.09, .72, .34, .88], [-1.97, .81, .28, .94], [-1.6, .855, .25, .965], [-1, .87, .23, .955], [0, .875, .23, .94], [.85, .87, .23, .925], [1.3, .855, .25, .88], [1.72, .83, .27, .81], [1.97, .77, .3, .735], [2.08, .68, .35, .67], [2.12, .56, .42, .6]].map(corte), '#fff', null, true);
  // cabine: anéis em planta; os cantos são colunas pintadas e os lados, vidro
  const plano = (y, x0, x1, w, r) => { const s = [], k = .7071, m0 = x0 + (x1 - x0) * .47, m1 = m0 + .07; for (const [x, z] of [[x1 - r, w], [m1, w], [m0, w], [x0 + r, w], [x0 + r * (1 - k), w - r * (1 - k)], [x0, w - r], [x0, r - w], [x0 + r * (1 - k), -w + r * (1 - k)], [x0 + r, -w], [m0, -w], [m1, -w], [x1 - r, -w], [x1 - r * (1 - k), -w + r * (1 - k)], [x1, r - w], [x1, w - r], [x1 - r * (1 - k), w - r * (1 - k)]]) s.push([x, y, z]); return s.reverse(); };
  const A = plano(.9, -1.72, 1.02, .775, .1), B = plano(1.36, -1.18, .27, .625, .12), n = A.length;
  const lado = j => { const a = A[j], b = A[(j + 1) % n], c = Math.hypot(a[0] - b[0], a[2] - b[2]); return c > .3; }; vidro.aneis([A, B], '#fff', lado); lata.aneis([A, B], '#fff', j => !lado(j)); lata.aneis([B, plano(1.415, -1.1, .17, .56, .12), plano(1.44, -.8, -.12, .3, .1)], '#fff', null, 'topo');
  for (const s of [-1, 1]) {
    lata.poe(new T.SphereGeometry(1, 8, 6), '#fff', new T.Matrix4().makeTranslation(.72, .98, s * .93).scale(new T.Vector3(.07, .065, .1))); escuro.caixa(-.35, .3, s * .855, 1.9, .1, .06, '#26282b');
    for (const x of [-1.3, 1.3]) escuro.poe(new T.CylinderGeometry(.385, .385, .03, 22).rotateX(Math.PI / 2), '#17191b', new T.Matrix4().makeTranslation(x, .33, s * .862));
    frente.poe(new T.SphereGeometry(1, 10, 6), '#fff', new T.Matrix4().makeTranslation(2.02, .625, s * .52).scale(new T.Vector3(.125, .065, .18))); tras.poe(new T.SphereGeometry(1, 10, 6), '#fff', new T.Matrix4().makeTranslation(-2.05, .77, s * .56).scale(new T.Vector3(.1, .065, .19)));
    for (const x of [-.35, .55]) escuro.caixa(x, .82, s * .874, .15, .022, .02, '#8d9296');
  }
  escuro.caixa(2.1, .45, 0, .06, .13, .95, '#1d1f21').caixa(-2.11, .47, 0, .05, .1, .9, '#1d1f21').caixa(2.135, .5, 0, .012, .1, .36, '#e8e8e2').caixa(-2.14, .6, 0, .012, .11, .38, '#e8e8e2');
  roda.poe(new T.CylinderGeometry(.33, .33, .2, 22).rotateX(Math.PI / 2), '#1c1d1f').poe(new T.CylinderGeometry(.215, .215, .215, 18).rotateX(Math.PI / 2), '#6d7276'); for (let i = 0; i < 5; i++) roda.poe(new T.BoxGeometry(.06, .2, .225), '#c9cdd0', new T.Matrix4().makeRotationZ(i * TAU / 5).multiply(new T.Matrix4().makeTranslation(0, .1, 0)));
  return { lata: lata.fim(), vidro: vidro.fim(), escuro: escuro.fim(), frente: frente.fim(), tras: tras.fim(), roda: roda.fim() };
}
// Ave de 1 m de envergadura; a escala da instância dá o tamanho
function ave(T) { const f = new Forma(T), P = '#e8e8ea'; f.bola(0, 0, 0, .2, .075, .075, P, 8).bola(.19, .06, 0, .06, .055, .05, '#b9bcc6', 8).tri([[.24, .07, 0], [.31, .045, .012], [.24, .04, 0], [.24, .07, 0], [.24, .04, 0], [.31, .045, -.012]], '#c98f4a').tri([[-.14, .03, 0], [-.36, .02, -.075], [-.36, .02, .075]], '#9a9da8'); for (const s of [-1, 1]) f.tri([[.1, .03, .04 * s], [-.1, .03, .04 * s], [.09, .03, .26 * s], [-.1, .03, .04 * s], [-.09, .03, .26 * s], [.09, .03, .26 * s]], P, 1).tri([[.09, .03, .26 * s], [-.09, .03, .26 * s], [-.07, .03, .5 * s]], '#8f929c', 1); return f.fim(); }
function borboleta(T) { const f = new Forma(T); f.bola(0, 0, 0, .3, .04, .04, '#2c2622', 6); for (const s of [-1, 1]) f.tri([[.12, 0, .02 * s], [.38, 0, .42 * s], [.02, 0, .5 * s], [.12, 0, .02 * s], [.02, 0, .5 * s], [-.02, 0, .02 * s]], '#fff', 1).tri([[0, 0, .02 * s], [-.05, 0, .42 * s], [-.36, 0, .3 * s], [0, 0, .02 * s], [-.36, 0, .3 * s], [-.16, 0, .02 * s]], '#d8d0c4', 1); return f.fim(); }
function gato(T, [pelo, claro, risca], mat, olho) {
  const c = [pelo, claro, risca].map(x => new T.Color(x)), g = new T.Group(), tronco = new T.Group(), listra = (x, y) => y < .145 ? c[1] : Math.sin(x * 62) > .55 && y > .19 ? c[2] : c[0], malha = f => new T.Mesh(f.fim(), mat);
  const corpo = malha(new Forma(T).bola(.13, 0, 0, .2, .088, .08, (x, y) => listra(x, y + .195), 16).bola(.24, .012, 0, .095, .095, .076, (x, y) => x > .28 && y < .03 ? c[1] : c[0], 14).bola(0, 0, 0, .115, .1, .09, (x, y) => listra(x, y + .195), 14));
  const cab = new Forma(T).bola(0, 0, 0, .088, .08, .092, (x, y) => y > .035 && Math.abs(Math.sin(x * 70)) > .75 ? c[2] : c[0], 16).bola(.066, -.026, 0, .04, .03, .045, c1(c[1]), 10).bola(.103, -.012, 0, .01, .008, .013, '#d98a86', 6);
  for (const s of [-1, 1]) cab.poe(new T.ConeGeometry(.036, .078, 8), pelo, new T.Matrix4().makeTranslation(-.005, .085, s * .055).multiply(new T.Matrix4().makeRotationX(s * .28))).poe(new T.ConeGeometry(.02, .05, 6), '#e0a59c', new T.Matrix4().makeTranslation(.013, .083, s * .055).multiply(new T.Matrix4().makeRotationX(s * .28))).bola(.074, .014, s * .04, .017, .021, .019, olho, 8).bola(.087, .014, s * .042, .007, .015, .008, '#101214', 6);
  const cabeca = malha(cab), curva = new T.CatmullRomCurve3([[0, 0, 0], [-.09, .02, 0], [-.16, .1, 0], [-.18, .2, 0], [-.15, .27, 0]].map(p => new T.Vector3(...p))), rabo = malha(new Forma(T).poe(new T.TubeGeometry(curva, 14, .02, 7), (x, y) => y > .22 ? c[1] : Math.sin(y * 90) > .5 ? c[2] : c[0]).bola(-.15, .27, 0, .02, .022, .02, claro, 6));
  const gp = new Forma(T).poe(new T.CylinderGeometry(.03, .022, .17, 8), pelo, new T.Matrix4().makeTranslation(0, -.085, 0)).bola(.012, -.172, 0, .034, .02, .026, claro, 8).fim(), pernas = [[.25, .045], [.25, -.045], [-.01, .052], [-.01, -.052]].map(([x, z]) => { const m = new T.Mesh(gp, mat); m.userData = { x, z }; g.add(m); return m; });
  cabeca.position.set(.335, .11, 0); rabo.position.set(-.1, .03, 0); tronco.add(corpo, cabeca, rabo); g.add(tronco); return { g, tronco, cabeca, rabo, pernas, senta: 0, olha: 0, fase: 0 };
  function c1(k) { return () => k; }
}

export function cria(F) {
  const { T, S, Q, PISO, u } = F, grupo = new T.Group(), gCarros = new T.Group(), gBichos = new T.Group(); grupo.name = 'vida'; grupo.add(gCarros, gBichos); F.grupo.add(grupo);
  const aux = new T.Object3D(), corAux = new T.Color(); aux.rotation.order = 'YZX'; const inst = (g, m, n, pai) => { const o = new T.InstancedMesh(g, m, n); o.frustumCulled = false; o.instanceMatrix.setUsage(T.DynamicDrawUsage); pai.add(o); return o; };
  const onde = new T.Vector3(), avisa = (nome, x, y, z, d) => { onde2.set(x, y, z); F.visivel?.cena(onde2, onde2); d.x = onde2.x; d.y = onde2.y; d.z = onde2.z; F.emite(nome, d); }, onde2 = new T.Vector3(); let miudo = 99;      // quem ouve os avisos usa as coordenadas da cena; aqui são as do quarteirão
  let nCarros = CARROS, nPombos = POMBOS, nBando = BANDO, nBorb = BORBOLETAS, nGatos = 2, solidos = null, par = 0;

  /* ---------- Terreno: altura do chão e o que está livre ---------- */
  const naCaixa = (x, y, [a, b, c, d], f = 0) => x > a - f && x < c + f && y > b - f && y < d + f, poligono = (x, y, p) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) d = !d; return d; };
  const altura = (x, y) => Q.gramados.some(r => naCaixa(x, y, r)) || Q.quadras.some(r => naCaixa(x, y, r)) ? PISO + .1 : Q.lotes.some(l => poligono(x, y, l.p)) ? PISO + .05 : poligono(x, y, Q.guia) || Q.calcadas.some(r => naCaixa(x, y, r)) ? PISO + .012 : 0;
  const caixas = [...Q.predios.map(b => [Math.min(...b.p.map(p => p[0])), Math.min(...b.p.map(p => p[1])), Math.max(...b.p.map(p => p[0])), Math.max(...b.p.map(p => p[1]))]), ...Q.baixos.map(b => b.c)];
  const livre = (x, y, r = .3) => { if (caixas.some(b => naCaixa(x, y, b, r + 1.2)) || Q.piscinas.some(b => naCaixa(x, y, b, r + .4))) return false; for (const s of S.solidos || []) { const d = s.d; if (s.t === 'circulo' ? Math.hypot(x - d[0], y - d[1]) < d[2] + r : s.t === 'caixa' ? naCaixa(x, y, d, r) : (() => { const X = d[2] - d[0], Y = d[3] - d[1], k = limita(((x - d[0]) * X + (y - d[1]) * Y) / (X * X + Y * Y || 1), 0, 1); return Math.hypot(x - d[0] - X * k, y - d[1] - Y * k) < d[4] / 2 + r; })()) return false; } return true; };

  /* ---------- Rota dos carros: uma volta na quadra, em mão única, que se afasta dos carros parados ---------- */
  let rota = null; const CANTOS = [[-68.3, -56.3], [78.9, -56.3], [78.9, 71.5], [-69.9, 71.5], [-69.9, -31]];
  function traca() {
    const cru = [], N = CANTOS.length; for (let i = 0; i < N; i++) { const a = CANTOS[(i + N - 1) % N], b = CANTOS[i], c = CANTOS[(i + 1) % N], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), r = i === 4 ? 5 : 7.5, p = [b[0] + (a[0] - b[0]) / la * r, b[1] + (a[1] - b[1]) / la * r], q = [b[0] + (c[0] - b[0]) / lc * r, b[1] + (c[1] - b[1]) / lc * r]; for (let k = 0; k <= 12; k++) { const t = k / 12, m = 1 - t, f = .28; const e = [b[0] + (p[0] - b[0]) * f, b[1] + (p[1] - b[1]) * f], g = [b[0] + (q[0] - b[0]) * f, b[1] + (q[1] - b[1]) * f]; cru.push([0, 1].map(j => m * m * m * p[j] + 3 * m * m * t * e[j] + 3 * m * t * t * g[j] + t * t * t * q[j])); } }
    const iguala = l => { const s = [0]; for (let i = 0; i < l.length; i++) { const b = l[(i + 1) % l.length]; s.push(s[i] + Math.hypot(b[0] - l[i][0], b[1] - l[i][1])); } const L = s[l.length], n = Math.round(L / PASSO), o = []; for (let i = 0, k = 0; i < n; i++) { const d = i * L / n; while (s[k + 1] < d) k++; const t = (d - s[k]) / (s[k + 1] - s[k] || 1), a = l[k], b = l[(k + 1) % l.length]; o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } return { p: o, L, n, ds: L / n }; };
    const b = iguala(cru), n = b.n, nor = b.p.map((_, i) => { const a = b.p[(i + n - 1) % n], c = b.p[(i + 1) % n], l = Math.hypot(c[0] - a[0], c[1] - a[1]); return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l]; }), lim = b.p.map(() => [-9, 9]);
    for (const s of S.solidos || []) if (s.que === 'carro') b.p.forEach((p, i) => { const dx = s.x - p[0], dy = s.y - p[1], [nx, ny] = nor[i], lat = dx * nx + dy * ny, lon = dx * ny - dy * nx; if (Math.abs(lon) < s.L + 2.9 && Math.abs(lat) < 6) { if (lat > 0) lim[i][1] = Math.min(lim[i][1], lat - 2.08); else lim[i][0] = Math.max(lim[i][0], lat + 2.08); } });
    let o = new Float32Array(n); for (let k = 0; k < 260; k++) { const q = new Float32Array(n); for (let i = 0; i < n; i++) { const v = (o[(i + n - 1) % n] + o[(i + 1) % n] + o[(i + n - 4) % n] + o[(i + 4) % n]) / 4 * .997, [a, c] = lim[i]; q[i] = a > c ? (a + c) / 2 : limita(v, a, c); } o = q; }
    const R = iguala(b.p.map((p, i) => [p[0] + nor[i][0] * o[i], p[1] + nor[i][1] * o[i]])), m = R.n, em = i => R.p[(i % m + m) % m]; R.v = R.p.map((_, i) => { const a = em(i - 4), c = em(i), d = em(i + 4), k = Math.abs(giro(Math.atan2(d[1] - c[1], d[0] - c[0]) - Math.atan2(c[1] - a[1], c[0] - a[0]))) / (4 * R.ds); return Math.min(8, Math.sqrt(2.6 / (k + 1e-4))); });
    for (let i = 2 * m; i--;) { const k = i % m; R.v[k] = Math.min(R.v[k], Math.sqrt(R.v[(k + 1) % m] ** 2 + 2 * 1.8 * R.ds)); }
    R.faixas = Q.pedestres.map(r => { const i = R.p.findIndex((p, i) => naCaixa(...p, r) && !naCaixa(...em(i - 1), r)); return { r, s: i * R.ds }; }).filter(f => f.s >= 0); return R;
  }
  const lugar = (s, o) => { const R = rota, f = ((s % R.L + R.L) % R.L) / R.ds, i = Math.floor(f) % R.n, t = f - Math.floor(f), a = R.p[i], b = R.p[(i + 1) % R.n]; o[0] = a[0] + (b[0] - a[0]) * t; o[1] = a[1] + (b[1] - a[1]) * t; return o; };

  const G = pecasCarro(T), tinta = new T.MeshPhysicalMaterial({ roughness: .38, metalness: .15, clearcoat: 1, clearcoatRoughness: .12 }), fosco = new T.MeshStandardMaterial({ roughness: .7, vertexColors: true }), vidro = new T.MeshStandardMaterial({ color: '#1c262d', roughness: .1, metalness: .3 }), brilho = () => new T.MeshBasicMaterial();
  const lata = inst(G.lata, tinta, CARROS, gCarros), vid = inst(G.vidro, vidro, CARROS, gCarros), esc = inst(G.escuro, fosco, CARROS, gCarros), farol = inst(G.frente, brilho(), CARROS, gCarros), lanterna = inst(G.tras, brilho(), CARROS, gCarros), rodas = inst(G.roda, fosco, CARROS * 4, gCarros);
  ['#b8402f', '#e9e6dd', '#3d6a86', '#d2a03c', '#5b6a5a', '#8c9196'].slice(0, CARROS).forEach((c, i) => { lata.setColorAt(i, corAux.set(c)); farol.setColorAt(i, corAux); lanterna.setColorAt(i, corAux); });
  // Manchas de sombra e clarão dos faróis, desenhados em canvas
  const pinta = (l, a, f) => { const c = document.createElement('canvas'); c.width = l; c.height = a; f(c.getContext('2d')); return new T.CanvasTexture(c); };
  const mancha = pinta(64, 64, g => { const d = g.createRadialGradient(32, 32, 0, 32, 32, 32); d.addColorStop(0, '#fff'); d.addColorStop(.55, '#bbb'); d.addColorStop(.8, '#444'); d.addColorStop(1, '#000'); g.fillStyle = d; g.fillRect(0, 0, 64, 64); });
  const facho = pinta(128, 64, g => { const I = g.createImageData(128, 64); for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) { const k = x / 127, w = (y - 31.5) / 32, L = .28 + k * .62; let v = 0; for (const s of [-1, 1]) { const q = (w - s * .2 * (1 - k * .4)) / (L * .75); v += Math.exp(-q * q * 5); } v *= Math.min(1, k * 7) * (1 - k) ** 1.6 * limita((1 - Math.abs(w)) * 4, 0, 1); I.data.set([v * 210, v * 210, v * 210, 255], (y * 128 + x) * 4); } g.putImageData(I, 0, 0); });
  const deitado = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), sombras = inst(deitado, new T.MeshBasicMaterial({ color: '#0b0d12', alphaMap: mancha, transparent: true, opacity: .5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), CARROS + POMBOS + 2, grupo); sombras.renderOrder = 2;
  const luzes = inst(deitado, new T.MeshBasicMaterial({ color: '#ffe2b0', map: facho, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), CARROS, gCarros); luzes.renderOrder = 3;
  const carros = Array.from({ length: CARROS }, (_, i) => ({ s: 0, v: 5, a: 0, pitch: 0, vp: 0, rola: 0, roda: 0, alto: [1, 1.09, .98, 1.02, 1.12][i % 5], x: 0, y: 0, g: 0, aviso: Math.random() * .25, fumo: 0, parado: 0, freio: false })), pa = [0, 0], pb = [0, 0];
  const comeca = () => { const n = nCarros; carros.forEach((c, i) => { c.s = 20 + i * rota.L / n; c.v = 5; }); };
  let nSombra = 0; const sombra = (x, h, y, g, a, b) => { aux.position.set(x, h, -y); aux.rotation.set(0, g, 0); aux.scale.set(a, 1, b); aux.updateMatrix(); sombras.setMatrixAt(nSombra++, aux.matrix); };
  function andaCarros(dt, E) {
    const R = rota, L = R.L, noite = u.uNoite.value, aceso = Math.max(limita(noite * 1.6 - .3, 0, 1), u.uChuva.value * .6), jx = E ? E.x : 0, jy = E ? -E.z : 0, naRua = E && !S.dentro && E.y < 1.6;
    for (let i = 0; i < nCarros; i++) {
      const c = carros[i]; let folga = 1e3; for (let j = 0; j < nCarros; j++) if (j !== i) { const d = ((carros[j].s - c.s) % L + L) % L; folga = Math.min(folga, d - 6); }
      if (naRua) {
        for (let d = 0; d < 19; d += 1) { lugar(c.s + d, pa); if (Math.hypot(pa[0] - jx, pa[1] - jy) < 1.75) { folga = Math.min(folga, d - 4.2); break; } }
        for (const f of R.faixas) if (naCaixa(jx, jy, f.r, .9)) { const d = ((f.s - c.s) % L + L) % L; if (d > 2 && d < 40) folga = Math.min(folga, d - 3.3); }
      }
      const k = Math.floor(((c.s + 1) % L) / R.ds) % R.n, quer = Math.min(R.v[k], folga <= .05 ? 0 : Math.sqrt(2 * 2.6 * folga)), arranca = c.v < .3 && quer > 1, alvo = limita((quer - c.v) / Math.max(dt, .12), folga < 1 ? -9 : -5.5, 1.9); c.a += (alvo - c.a) * Math.min(1, dt * 9); c.v = Math.max(0, c.v + c.a * dt); if (quer === 0 && c.v < .12) { c.v = 0; c.a = Math.max(c.a, 0) * .5; } if (folga < -.4) c.v = 0;
      c.s = (c.s + c.v * dt) % L; c.roda -= c.v * dt / .33; lugar(c.s + 1.3, pa); lugar(c.s - 1.3, pb); const g = Math.atan2(pa[1] - pb[1], pa[0] - pb[0]), curva = giro(g - c.g) / Math.max(dt, .001); c.g = g; c.x = (pa[0] + pb[0]) / 2; c.y = (pa[1] + pb[1]) / 2;
      // suspensão: mola amortecida puxada pela aceleração
      const pux = limita(c.a, -6, 3) * .0105; c.vp += ((pux - c.pitch) * 95 - c.vp * 9) * dt; c.pitch += c.vp * dt; c.rola += (limita(curva * c.v * .008, -.05, .05) - c.rola) * Math.min(1, dt * 5);
      c.freio = c.a < -.7 || c.v < .05; const cs = Math.cos(g), sn = Math.sin(g);
      if ((c.fumo -= dt) < 0 && (c.a < -3.4 && c.v > 1.5 || arranca && c.parado > 1)) { c.fumo = .28; const t = arranca ? -1.3 : 1.3; avisa('pneu', c.x + cs * t, .02, -(c.y + sn * t), { forca: arranca ? .5 : .8 }); } c.parado = c.v < .1 ? c.parado + dt : 0;
      if ((c.aviso -= dt) < 0) { c.aviso = .27; avisa('carro', c.x, .5, -c.y, { vel: c.v, id: i }); }
      aux.position.set(c.x, 0, -c.y); aux.rotation.set(c.rola, g, c.pitch); aux.scale.set(1, c.alto, 1); aux.updateMatrix(); for (const m of [lata, vid, esc, farol, lanterna]) m.setMatrixAt(i, aux.matrix);
      const vira = limita(curva * 2.6 / Math.max(2, c.v), -.5, .5); aux.scale.set(1, 1, 1); for (let w = 0; w < 4; w++) { const X = w < 2 ? 1.3 : -1.3, Z = w % 2 ? .79 : -.79; aux.position.set(c.x + cs * X + sn * Z, .33, -(c.y + sn * X - cs * Z)); aux.rotation.set(0, g + (w < 2 ? vira : 0), c.roda); aux.updateMatrix(); rodas.setMatrixAt(i * 4 + w, aux.matrix); }
      farol.setColorAt(i, corAux.setRGB(.82, .82, .78).lerp(brancoFarol, aceso)); const v = c.freio ? 3.6 : .3 + aceso * 1.5; lanterna.setColorAt(i, corAux.setRGB(v, v * .07, v * .05)); sombra(c.x, .02, c.y, g, 5.5, 2.75);
      aux.position.set(c.x + cs * 6.4, .035, -(c.y + sn * 6.4)); aux.rotation.set(0, g, 0); aux.scale.set(9, 1, 5.4); aux.updateMatrix(); luzes.setMatrixAt(i, aux.matrix);
    }
    luzes.visible = aceso > .02; luzes.material.opacity = aceso * .55; for (const m of [lata, vid, esc, farol, lanterna, rodas, luzes]) m.instanceMatrix.needsUpdate = true; farol.instanceColor.needsUpdate = lanterna.instanceColor.needsUpdate = true;
  }
  const brancoFarol = new T.Color(5, 4.5, 3.6);

  /* ---------- Asas: batem no vertex shader. aVida = fase, frequência, amplitude, asa fechada ---------- */
  const asas = (o, inseto) => {
    const m = new T.MeshStandardMaterial({ roughness: .85, vertexColors: true, side: T.DoubleSide }); m.onBeforeCompile = s => { F.injeta(s); s.uniforms.vTempo = u.uTempo; s.vertexShader = 'uniform float vTempo; attribute float asa; attribute vec4 aVida;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      if (asa > 0.) { float f = vTempo * aVida.y + aVida.x, L = sign(transformed.z); ${inseto ? 'float q = .35 + aVida.z * (.5 + .5 * sin(f)); transformed.y = asa * sin(q); transformed.z = L * asa * cos(q);' : 'transformed.y += asa * aVida.z * (sin(f) + .45 * sin(f - 1.1) * asa) + asa * .12; transformed.z *= mix(1. - .15 * aVida.z * abs(sin(f)), .2, aVida.w); transformed.x -= asa * .55 * aVida.w; transformed.y += (.035 - asa * .1) * aVida.w; '} }`); }; m.customProgramCacheKey = () => 'asas' + !!inseto; o.material = m;
    const a = new T.InstancedBufferAttribute(new Float32Array(o.count * 4), 4).setUsage(T.DynamicDrawUsage); o.geometry.setAttribute('aVida', a); return a;
  };
  const gAve = ave(T), bando = inst(gAve.clone(), null, BANDO, gBichos), aBando = asas(bando), pombas = inst(gAve, null, POMBOS, gBichos), aPombas = asas(pombas), borb = inst(borboleta(T), null, BORBOLETAS, gBichos), aBorb = asas(borb, true);

  /* ---------- Bando ---------- */
  const B = Array.from({ length: BANDO }, (_, i) => { bando.setColorAt(i, corAux.setHSL(.6, .06, ale(.16, .34))); aBando.setXYZW(i, ale(0, 6.28), ale(9, 12), .8, 0); return { x: -60 + ale(-9, 9), y: 52 + ale(-3, 3), z: ale(-9, 9), vx: 7, vy: 0, vz: 2, plana: ale(0, 6) }; }); let quanto = 0;
  function voa(dt, t) {
    const alvo = u.uNoite.value < .45 && u.uChuva.value < .5 ? 1 : 0; quanto += (alvo - quanto) * Math.min(1, dt * .8); bando.visible = quanto > .02 && !S.dentro && miudo > 1.5; if (!bando.visible) return; par ^= 1; const n = nBando, gx = Math.sin(t * .061) * 74, gz = Math.sin(t * .083 + 1) * 62, gy = 50 + Math.sin(t * .11) * 7;
    for (let i = 0; i < n; i++) {
      const b = B[i]; let fx = b.fx, fy = b.fy, fz = b.fz; if ((i & 1) === par || fx === undefined) {      // metade do bando pensa a cada quadro
        let sx = 0, sy = 0, sz = 0, cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, q = 0; for (let j = 0; j < n; j++) { if (j === i) continue; const o = B[j], dx = o.x - b.x, dy = o.y - b.y, dz = o.z - b.z, d = dx * dx + dy * dy + dz * dz; if (d > 150) continue; q++; cx += dx; cy += dy; cz += dz; ax += o.vx - b.vx; ay += o.vy - b.vy; az += o.vz - b.vz; if (d < 7) { const w = 1 / (d + .25); sx -= dx * w; sy -= dy * w; sz -= dz * w; } }
      fx = sx * 7; fy = sy * 6; fz = sz * 7; if (q) { fx += cx / q * .45 + ax / q * .9; fy += cy / q * .5 + ay / q * .8; fz += cz / q * .45 + az / q * .9; } const tx = gx - b.x, ty = gy - b.y, tz = gz - b.z, l = Math.hypot(tx, tz) + 1; fx += tx / l * 3.4; fz += tz / l * 3.4; fy += limita(ty * .3, -2, 2);
      for (let k = 0; k < Q.predios.length; k++) { const p = Q.predios[k], a = S.e.mudou?.[p.id]?.andares || p.andares, topo = a * 3 + 9; if (b.y > topo + 3) continue; const r = caixas[k], mx = (r[0] + r[2]) / 2, mz = -(r[1] + r[3]) / 2, dx = b.x - mx, dz = b.z - mz, d = Math.hypot(dx, dz), R = 22; if (d < R) { const f = (R - d) * 2.2 / (d + .1); fx += dx * f + -dz * f * .5; fz += dz * f + dx * f * .5; fy += 3; } }
      b.fx = fx; b.fy = fy; b.fz = fz; }
      b.vx += limita(fx, -14, 14) * dt; b.vy += limita(fy, -8, 8) * dt; b.vz += limita(fz, -14, 14) * dt; const v = Math.hypot(b.vx, b.vy, b.vz) || 1, w = limita(v, 6, 10.5) / v; b.vx *= w; b.vy = limita(b.vy * w, -3, 3); b.vz *= w; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      const g = Math.atan2(-b.vz, b.vx), plana = Math.sin(t * .5 + b.plana) > .55 && b.vy < .6 ? .06 : .85, i4 = i * 4 + 2; aBando.array[i4] += (plana - aBando.array[i4]) * Math.min(1, dt * 4); const lado = (b.vx * fz - b.vz * fx) / v; aux.position.set(b.x, b.y, b.z); aux.rotation.set(limita(lado * .07, -.7, .7), g, Math.atan2(b.vy, 8)); aux.scale.setScalar(.8 * quanto); aux.updateMatrix(); bando.setMatrixAt(i, aux.matrix);
    }
    bando.instanceMatrix.needsUpdate = aBando.needsUpdate = true;
  }

  /* ---------- Pombos: três grupos no chão. Voam quando alguém chega e pousam em outro canto ---------- */
  const CANTINHOS = [[-5, -50.4], [9, -50.4], [33, -50.4], [48.5, -50.4], [-25, -50.4], [-40, -50.4], [0, -45.5], [71.4, 24], [71.4, -12], [71.5, 44], [5, 65.8], [-30, 65.8], [48, 65.8], [-63.8, 8], [-63.7, 36], [-1, 9], [24, -20], [-16, 20], [0, 36], [25, 60]];
  const bandos = [0, 1, 2].map(i => ({ onde: i, espera: 0 })), M = Array.from({ length: POMBOS }, (_, i) => { pombas.setColorAt(i, corAux.set(['#7e8796', '#8f98a6', '#6b7280', '#a8a29a', '#5c636f'][i % 5])); aPombas.setXYZW(i, ale(0, 6.28), 23, 0, 1); return { b: i % 3, x: 0, y: 0, h: 0, g: ale(0, 6.28), t: ale(0, 2), de: [0, 0, 0], para: [0, 0, 0], u: 1, dura: 1, anda: 0, bica: 0, espera: 0, arco: 3 }; });
  const pousa = (c, m) => { const [a, b] = CANTINHOS[c]; for (let k = 0; k < 14; k++) { const g = ale(0, TAU), r = ale(.3, 2.4), x = a + Math.cos(g) * r, y = b + Math.sin(g) * r * .7; if (livre(x, y, .22) && altura(x, y) > 0 && !M.some(o => o !== m && Math.hypot(o.para[0] - x, o.para[1] - y) < .38)) { m.para = [x, y, altura(x, y)]; return; } } m.para = [a + ale(-1, 1), b + ale(-.4, .4), PISO + .012]; };
  function assusta(k, E) { const g = bandos[k]; let n = 0; do g.onde = Math.floor(ale(0, CANTINHOS.length)); while (n++ < 30 && (bandos.some((o, j) => j !== k && o.onde === g.onde) || E && Math.hypot(CANTINHOS[g.onde][0] - E.x, CANTINHOS[g.onde][1] + E.z) < 14)); g.espera = 1.5; let x = 0, y = 0, c = 0; for (let i = 0; i < nPombos; i++) { const m = M[i]; if (m.b !== k) continue; x += m.x; y += m.y; c++; m.de = [m.x, m.y, m.h]; pousa(g.onde, m); m.u = 0; m.espera = ale(0, .45); m.dura = Math.hypot(m.para[0] - m.x, m.para[1] - m.y) / ale(7.5, 9.5) + 1.6; m.arco = limita(m.dura * 1.3, 3, 9) + ale(0, 1.6); } if (c) avisa('passaros', x / c, .5, -y / c, {}); }
  function andaPombos(dt, t, E) {
    const dia = u.uNoite.value < .7; pombas.visible = dia && miudo > 3; if (!pombas.visible) return; for (let k = 0; k < 3; k++) { const g = bandos[k]; if ((g.espera -= dt) > 0) continue; let medo = false; for (let i = 0; i < nPombos && !medo; i++) { const m = M[i]; if (m.b !== k || m.u < 1) continue; medo = !!E && !S.dentro && Math.hypot(m.x - E.x, m.y + E.z) < 3.4; } if (medo) assusta(k, E); }
    const A = aPombas.array; for (let i = 0; i < nPombos; i++) {
      const m = M[i]; let pitch = 0, bate = 0, fecha = 1; if (m.u < 1) { if ((m.espera -= dt) < 0) { m.u = Math.min(1, m.u + dt / m.dura); const s = m.u * m.u * (3 - 2 * m.u), nx = m.de[0] + (m.para[0] - m.de[0]) * s, ny = m.de[1] + (m.para[1] - m.de[1]) * s, w = Math.sin(s * Math.PI) * 1.8, h0 = m.h; if (Math.hypot(nx - m.x, ny - m.y) > 1e-3) m.g += giro(Math.atan2(ny - m.y, nx - m.x) - m.g) * Math.min(1, dt * 9); m.x = nx; m.y = ny; m.h = m.de[2] + (m.para[2] - m.de[2]) * s + m.arco * Math.pow(Math.sin(Math.PI * Math.pow(m.u, .75)), .9) + w * .1; pitch = limita((m.h - h0) / Math.max(dt, .001) * .1, -.35, .7); bate = m.u > .9 || m.u < .5 ? 1.15 : .75; fecha = 0; if (m.u >= 1) m.h = m.para[2]; } }
      else { if ((m.t -= dt) < 0) { m.t = ale(.5, 2.6); m.anda = Math.random() < .5 ? ale(.2, .4) : 0; m.bica = !m.anda && Math.random() < .7 ? 1 : 0; if (m.anda) { const [a, b] = CANTINHOS[bandos[m.b].onde]; m.quer = Math.hypot(a - m.x, b - m.y) > 2.2 ? Math.atan2(b - m.y, a - m.x) : m.g + ale(-1.4, 1.4); } } if (m.anda) { m.g += giro(m.quer - m.g) * Math.min(1, dt * 5); const x = m.x + Math.cos(m.g) * m.anda * dt, y = m.y + Math.sin(m.g) * m.anda * dt; if (livre(x, y, .15) && Math.abs(altura(x, y) - m.h) < .02) { m.x = x; m.y = y; } else m.anda = 0; pitch = .16 + Math.sin(t * 16 + i) * .05; } else pitch = m.bica ? .1 - .75 * Math.pow(Math.max(0, Math.sin(t * 6 + i)), 3) : .2; }
      const j = i * 4, k = Math.min(1, dt * 12); A[j + 2] += (bate - A[j + 2]) * k; A[j + 3] += (fecha - A[j + 3]) * k; const e = .5; aux.position.set(m.x, m.h + .055 * (1 + A[j + 3] * .3), -m.y); aux.rotation.set(0, m.g, pitch); aux.scale.setScalar(e); aux.updateMatrix(); pombas.setMatrixAt(i, aux.matrix); if (m.u === 1) sombra(m.x, m.h + .012, m.y, m.g, .3, .17);
    } pombas.instanceMatrix.needsUpdate = aPombas.needsUpdate = true;
  }

  /* ---------- Borboletas ---------- */
  const jardins = Q.gramados, BO = Array.from({ length: BORBOLETAS }, (_, i) => { const [a, b, c, d] = jardins[i % jardins.length]; borb.setColorAt(i, corAux.set(['#f2a63b', '#f4efe2', '#e8d14f', '#7fb0e0', '#e58a6a'][i % 5])); aBorb.setXYZW(i, ale(0, 6.28), ale(17, 24), 1.15, 0); return { x: ale(a + 1, c - 1), y: ale(b + 1, d - 1), s: ale(0, 90), px: 0, py: 0, g: 0 }; });
  function borboletas(dt, t) { borb.visible = u.uNoite.value < .5 && u.uChuva.value < .3 && miudo > 4; if (!borb.visible) return; for (let i = 0; i < nBorb; i++) { const b = BO[i], q = t * .42 + b.s, x = b.x + Math.sin(q) * 1.3 + Math.sin(q * 2.7) * .55, y = b.y + Math.cos(q * .8) * 1.3 + Math.sin(q * 3.1) * .5; b.g += giro(Math.atan2(y - b.py, x - b.px) - b.g) * Math.min(1, dt * 6); b.px = x; b.py = y; aux.position.set(x, PISO + 1 + Math.sin(q * 1.9) * .45 + Math.sin(t * 7 + b.s) * .05, -y); aux.rotation.set(0, b.g, .25); aux.scale.setScalar(.17); aux.updateMatrix(); borb.setMatrixAt(i, aux.matrix); } borb.instanceMatrix.needsUpdate = true; }

  /* ---------- Gatos: passeiam, sentam e olham para quem passa ---------- */
  const mGato = new T.MeshStandardMaterial({ roughness: .95, vertexColors: true }), gatos = [[['#d98d48', '#f6eadb', '#b5692c'], '#8fbf5a', [-3, -45.4]], [['#3a3b41', '#f1efeb', '#2b2c31'], '#e2b93f', [-17.5, 14]]].map(([c, o, casa]) => { const k = gato(T, c, mGato, new T.Color(o)); Object.assign(k, { casa, x: casa[0], y: casa[1], r: ale(0, 6), v: 0, faz: 'senta', t: ale(3, 7), alvo: null }); k.g.scale.setScalar(1.25); gBichos.add(k.g); return k; });
  const caminho = k => { for (let i = 0; i < 24; i++) { const a = ale(0, TAU), d = ale(1.5, 6), x = k.x + Math.cos(a) * d, y = k.y + Math.sin(a) * d; if (Math.hypot(x - k.casa[0], y - k.casa[1]) > 9 || altura(x, y) < .1) continue; let ok = true; for (let s = .3; s <= d + .2 && ok; s += .3) ok = livre(k.x + Math.cos(a) * s, k.y + Math.sin(a) * s, .22); if (ok) return [x, y]; } return null; };
  function andaGatos(dt, t, E) {
    for (let i = 0; i < gatos.length; i++) {
      const k = gatos[i]; k.g.visible = i < nGatos && miudo > 2; if (!k.g.visible) continue; const dj = E && !S.dentro ? Math.hypot(E.x - k.x, -E.z - k.y) : 99; k.t -= dt;
      if (k.faz === 'anda') { const [x, y] = k.alvo, d = Math.hypot(x - k.x, y - k.y), g = giro(Math.atan2(y - k.y, x - k.x) - k.r); k.r += limita(g, -3 * dt, 3 * dt); k.v += ((Math.abs(g) < .6 ? Math.min(.62, d * 2) : .08) - k.v) * Math.min(1, dt * 4); k.x += Math.cos(k.r) * k.v * dt; k.y += Math.sin(k.r) * k.v * dt; if (d < .12 || k.t < 0 || dj < 1.3) { k.faz = Math.random() < .7 || dj < 4 ? 'senta' : 'para'; k.t = k.faz === 'senta' ? ale(5, 12) : ale(1, 3); } }
      else { k.v += -k.v * Math.min(1, dt * 6); if (k.t < 0) { if (!F.calmo && dj > 2.2 && (k.alvo = caminho(k))) { k.faz = 'anda'; k.t = 14; } else k.t = ale(1, 3); } }
      const quer = k.faz === 'senta' ? 1 : 0; k.senta += (quer - k.senta) * Math.min(1, dt * 4.5); k.fase += k.v * dt * 15; const s = k.senta, h = altura(k.x, k.y), y0 = .195 - s * .075, inc = s * .55, mov = limita(k.v * 2, 0, 1), T0 = k.tronco;
      k.g.position.set(k.x, h, -k.y); k.g.rotation.y = k.r; T0.position.set(-.13, y0 + Math.abs(Math.sin(k.fase)) * .008 * mov, 0); T0.rotation.z = inc; k.pernas.forEach((p, j) => { const X = p.userData.x, c = Math.cos(inc), n = Math.sin(inc), H = y0 + X * n - .02 * c; p.position.set(-.13 + X * c + (j > 1 ? s * .06 : s * .03), Math.max(.05, H), p.userData.z); p.scale.set(1, Math.max(.05, H) / .19, 1); p.rotation.z = Math.sin(k.fase + (j === 0 || j === 3 ? 0 : Math.PI)) * .5 * mov; });
      let olha = Math.sin(t * .37 + i * 3) * .6 * (1 - mov), cima = 0; if (dj < 7) { olha = limita(giro(Math.atan2(-E.z - k.y, E.x - k.x) - k.r), -1.35, 1.35); cima = limita(Math.atan2(1.3, dj), 0, .7); } k.olha += (olha - k.olha) * Math.min(1, dt * 4); k.cima = (k.cima || 0) + (cima - (k.cima || 0)) * Math.min(1, dt * 4); k.cabeca.rotation.set(0, k.olha, k.cima - inc, 'ZYX'); k.rabo.rotation.set(Math.sin(t * 1.3 + i) * .35, s * .7, -inc + s * .9 + Math.sin(t * 1.9 + i) * .08); sombra(k.x, h + .012, k.y, k.r, .72, .34);
    }
  }

  return {
    // Os carros parados mudam com o sorteio: refaz a rota só nesse caso
    refez() { if (solidos === S.solidos) return; const L = rota?.L; solidos = S.solidos; rota = traca(); if (!L) comeca(); M.forEach(m => { pousa(bandos[m.b].onde, m); [m.x, m.y, m.h] = m.para; m.u = 1; }); for (const k of gatos) { for (let i = 0; i < 60 && !livre(k.x, k.y, .3); i++) { k.x = k.casa[0] + ale(-4, 4); k.y = k.casa[1] + ale(-3, 3); } k.faz = 'senta'; k.t = ale(3, 7); } },
    nivel(n) { grupo.visible = n > 0; const q = n < 2 ? 0 : F.q?.vida ?? 2, k = [1 / 3, .6, 1][q], antes = nCarros; nCarros = [2, 4, CARROS][q]; nGatos = q ? 2 : 1; nPombos = Math.round(POMBOS * k); nBando = Math.round(BANDO * k); nBorb = Math.round(BORBOLETAS * k); if (F.calmo) nPombos = nBando = nBorb = 0; for (const [m, q] of [[lata, nCarros], [vid, nCarros], [esc, nCarros], [farol, nCarros], [lanterna, nCarros], [luzes, nCarros], [rodas, nCarros * 4], [pombas, nPombos], [bando, nBando], [borb, nBorb]]) m.count = q; if (rota && antes !== nCarros) comeca(); },
    passo(dt, t) {
      const D = S.dentro, J = F.jogo(), V = F.visivel, alto = !!D && (D.k > 0 || !J), longe = !!V && !V.ativo && V.longe > 40; grupo.visible = !alto && !longe; if (!grupo.visible || !rota) return; const E = J && !J.sumido ? V ? V.local(J.pos, onde) : J.pos : null, px = V && !J ? V.ponto(0, 0, 0) : 99;      // px: pontos da tela por metro; fora do jogo, o que é miúdo some de longe
      miudo = px; nSombra = 0; gCarros.visible = !F.calmo;
      if (!F.calmo) { andaCarros(dt, E); voa(dt, t); andaPombos(dt, t, E); borboletas(dt, t); } andaGatos(dt, t, E); sombras.count = nSombra; sombras.instanceMatrix.needsUpdate = true; sombras.material.opacity = .5 - .2 * u.uNoite.value;
    },
    carros, gatos, pombos: M, rota: () => rota      // para os testes
  };
}

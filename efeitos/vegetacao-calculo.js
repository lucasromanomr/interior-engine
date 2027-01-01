// Conta da vegetação: onde fica cada folha, tufo de grama, flor e pedra, com matriz, cor e atributos prontos para a placa de vídeo.
// Roda num Worker (operario.js) ou, sem Worker, em fatias na linha principal. Por isso não toca na página: recebe o three.js em T e a cena em D.
// São duas contas que não dependem uma da outra e podem correr ao mesmo tempo. D traz { v: 0..2, codigo, troncos, plantas: [{ nome, pos }] } e
//   { parte: 'folhas', cercas }   ou   { parte: 'chao', base, solidos, construcoes, terreno: [{ verde, pos, idx }] }, com pos e idx em arrays tipados.
// O mesmo D dá sempre o mesmo jardim. Mudou alguma conta aqui? O que estava guardado no navegador deixa de valer sozinho: veja cache.js.
export const COPAS = ['#4f7f45', '#5f9150', '#40703c', '#5a8a4a', '#6d9c55', '#497a42', '#47764a', '#568758', '#3a6640', '#c9607a'], FRONDES = ['#5c9150/folha', '#4c8047/folha'];
const FLOR = '#c9607a';
const VERDE_CHAO = { '#86a76a': .25, '#88a36d': .19, '#86a06c': .2 };        // cor do terreno com grama → altura do chão
const BLOCO = 7, LADO = 18, PASSO = .125;       // blocos da grama e das folhas, malha do mapa de chão, em metros
export function sorteio(txt) {
  let h = 2166136261; for (const c of txt) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const n = () => { h = h + 0x6D2B79F5 | 0; let t = Math.imul(h ^ h >>> 15, 1 | h); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return { n, de: (a, b) => a + n() * (b - a), um: l => l[Math.floor(n() * l.length)] };
}
function ruido(x, y, s = 0) {
  const g = (i, j) => { let h = Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 144665) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
}
export const suave = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

/* ---------- Formas repetidas ---------- */
export function formas(T) {
  const gFolha = new T.PlaneGeometry(1, 1, 2, 1), pf = gFolha.attributes.position; for (let i = 0; i < pf.count; i++) pf.setZ(i, pf.getX(i) ? -.16 : .06);
  // De longe e na sombra, o fim do índice desenha a mesma forma com menos triângulos: [começo, tamanho] em drawRange
  const grosso = (g, l) => { const n = g.index.count; g.setIndex([...g.index.array, ...l]); g.userData.faixas = [[0, n], [n, l.length]]; return g; }; grosso(gFolha, [0, 3, 2, 3, 5, 2]);
  const geo = (pos, ind, mais = {}) => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(pos.length), 3)); /* sem normal, o three troca para faces planas e o vNormal some; a de verdade vem de aNormal */ for (const k in mais) g.setAttribute(k, new T.Float32BufferAttribute(...mais[k])); g.setIndex(ind); return g; };
  const gFronde = geo([-.5, 0, 0, .5, 0, 0, -.42, .55, -.05, .42, .55, -.05, 0, 1, -.3], [0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const gGrama = (() => { const R = sorteio('tufo'), p = [], ind = [], fio = [], n = 8; for (let i = 0; i < n; i++) { const g = R.n() * 6.283, d = Math.sqrt(R.n()) * .17, x = Math.cos(g) * d, z = Math.sin(g) * d, a = R.n() * 6.283, L = R.de(.6, 1), w = R.de(.011, .018), cai = R.de(.03, .14), vx = Math.cos(a), vz = Math.sin(a), b = i * 5; for (const [h, l, c] of [[0, w, 0], [0, -w, 0], [.55, w * .8, .3], [.55, -w * .8, .3], [1, 0, 1]]) { p.push(x - vz * l + vx * cai * c, h * L, z + vx * l + vz * cai * c); fio.push(vx, vz); } ind.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4); } return grosso(geo(p, ind, { aFio: [fio, 2] }), Array.from({ length: n }, (_, i) => [i * 5, i * 5 + 1, i * 5 + 4]).flat()); })();
  const gChao = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), gPedra = new T.IcosahedronGeometry(1, 0);
  return { folha: gFolha, fronde: gFronde, grama: gGrama, chao: gChao, pedra: gPedra };
}

/* ---------- Conta ---------- */
// Cada yield é um ponto em que dá para parar e devolver a página
export function* calcula(T, D) {
  const G = formas(T), saida = {}, cores = new Map(), base = hex => { let c = cores.get(hex); if (!c) cores.set(hex, c = new T.Color(hex)); return c; };
  const M = new T.Matrix4(), qt = new T.Quaternion(), qg = new T.Quaternion(), P = new T.Vector3(), E = new T.Vector3(), N = new T.Vector3(), Z = new T.Vector3(0, 0, 1), Y = new T.Vector3(0, 1, 0), cor = new T.Color();
  // Instâncias de um bloco, direto em arrays que dobram de tamanho. `ordem` guarda, para cada uma, a posição em que ela aparece até sumir de longe
  const bloco = atrs => ({ n: 0, cabe: 0, m: new Float32Array(0), c: new Float32Array(0), a: atrs.map(([, t]) => new Float32Array(0)), atrs, ordem: [], caixa: new T.Box3() });
  const cresce = (b, n) => { const maior = (v, t) => { const w = new Float32Array(n * t); w.set(v.length > w.length ? v.subarray(0, w.length) : v); return w; }; b.cabe = n; b.m = maior(b.m, 16); b.c = maior(b.c, 3); b.atrs.forEach(([, t], i) => { b.a[i] = maior(b.a[i], t); }); };
  // Põe a matriz e, com a cor c e os atributos na ordem de atrs, no bloco de lado L que contém x, z
  const poe = (mapa, L, x, z, e, c, ordem, ...v) => {
    const k = (Math.floor(x / L) + 4096) * 8192 + Math.floor(z / L) + 4096; let b = mapa.get(k); if (!b) mapa.set(k, b = bloco(mapa.atrs)); const n = b.n++; if (n === b.cabe) cresce(b, n * 2 || 256);
    b.m.set(e, n * 16); b.c[n * 3] = c[0]; b.c[n * 3 + 1] = c[1]; b.c[n * 3 + 2] = c[2]; b.ordem.push(ordem); b.caixa.expandByPoint(P.set(e[12], e[13], e[14])); let i = 0; b.atrs.forEach(([, t], j) => { for (let q = 0; q < t; q++) b.a[j][n * t + q] = v[i++]; });
  };
  const novo = (...atrs) => Object.assign(new Map(), { atrs });      // atrs: [nome, tamanho]
  // Fecha os blocos. fila: a nova ordem das instâncias, em índices; sem ela, ficam como entraram
  function* junta(forma, blocos, fila, comOrdem) {
    const r = []; for (const b of blocos.values()) {
      const n = b.n, a = {}, im = new T.InstancedMesh(forma, null, 0); let { m, c } = b, atr = b.a; cresce(b, n); m = b.m; c = b.c; atr = b.a; const l = fila?.(b);
      if (l) { const M = new Float32Array(n * 16), C = new Float32Array(n * 3), A = atr.map(v => new Float32Array(v.length)); for (let i = 0; i < n; i++) { const j = l[i]; for (let q = 0; q < 16; q++) M[i * 16 + q] = m[j * 16 + q]; for (let q = 0; q < 3; q++) C[i * 3 + q] = c[j * 3 + q]; b.atrs.forEach(([, t], k) => { for (let q = 0; q < t; q++) A[k][i * t + q] = atr[k][j * t + q]; }); } m = M; c = C; atr = A; }
      b.atrs.forEach(([k], i) => { a[k] = atr[i]; }); if (comOrdem) a.aOrdem = Float32Array.from(l, (j, i) => b.ordem[j] ?? i / n);
      im.instanceMatrix = new T.InstancedBufferAttribute(m, 16); im.count = n; im.computeBoundingSphere(); const e = im.boundingSphere; r.push({ n, m, c, a, esfera: [...e.center, e.radius], caixa: [...b.caixa.min, ...b.caixa.max] }); yield;
    } return r;
  }
  const matriz = (x, y, z, q, a, b, c) => M.compose(P.set(x, y, z), q, E.set(a, b, c)).elements;
  const pinta = (hex, dh, ds, dl) => { cor.copy(base(hex)).offsetHSL(dh, ds, dl); return [cor.r, cor.g, cor.b]; };
  // Embaralha com sorteio próprio, para o começo da lista ser uma amostra do bloco inteiro
  const mistura = R => b => { const l = new Int32Array(b.n).map((_, i) => i); for (let i = b.n - 1; i > 0; i--) { const j = Math.floor(R.n() * (i + 1)), a = l[i]; l[i] = l[j]; l[j] = a; } return l; };
  const porOrdem = b => b.ordem.map((_, i) => i).sort((i, j) => b.ordem[i] - b.ordem[j]);

  /* ---------- Copas, arbustos, sebes e palmeiras ---------- */
  // Cada copa da cena é um icosaedro de 240 vértices: aqui saem o centro, o raio e as irmãs da mesma árvore
  const copas = [], arvores = new Map(), troncos = D.troncos; for (const { nome, pos } of D.plantas) {
    const p = new T.BufferAttribute(pos, 3); if (COPAS.includes(nome)) for (let i = 0; i + 240 <= p.count; i += 240) {
      let x = 0, y = 0, z = 0, r = 0; for (let j = i; j < i + 240; j++) { x += p.getX(j) / 240; y += p.getY(j) / 240; z += p.getZ(j) / 240; } for (let j = i; j < i + 240; j++) r += Math.hypot(p.getX(j) - x, p.getZ(j) - z) / 240;
      const c = { x, y, z, r: r * 1.24, nome, baixo: y < 1.3 }; copas.push(c); c.i = i; c.p = p; if (c.baixo) continue; let t = 0, d = 1e9; troncos.forEach(([a, b], k) => { const e = Math.hypot(a - x, b + z); if (e < d) { d = e; t = k; } }); c.t = t; if (!arvores.has(t)) arvores.set(t, []); arvores.get(t).push(c);
    }
  }
  function* folhagem(R, v) {
    const dens = [.27, .55, 1][v];
    const blocos = novo(['aNormal', 4], ['aLado', 1]), miolos = new Map(), frondes = novo(['aNormal', 4]);
    const cartao = (x, y, z, n, dir, ao, tam, c) => { qt.setFromUnitVectors(Z, dir).multiply(qg.setFromAxisAngle(Z, R.n() * 6.283)); poe(blocos, LADO, x, z, matriz(x, y, z, qt, tam, tam, tam), c, undefined, n.x, n.y, n.z, ao, R.n() < .5 ? 0 : 1); };
    for (const { nome, pos } of D.plantas) {
      const p = new T.BufferAttribute(pos, 3); yield;
      if (FRONDES.includes(nome)) for (let i = 0; i + 48 <= p.count; i += 48) {      // cada folha: 4 trechos × 2 lados × 6 vértices; o eixo passa pelos dois primeiros de cada quadra
        const eixo = [0, 1, 2, 3].map(j => new T.Vector3().fromBufferAttribute(p, i + j * 12)); eixo.push(new T.Vector3().fromBufferAttribute(p, i + 37)); const n = [11, 17, 24][v], tom = R.de(-.02, .03);
        for (let j = 0; j < n; j++) for (const l of [1, -1]) {
          const u = (j + .6) / n * 3.98, k = Math.floor(u), a = eixo[k], b = eixo[k + 1], c = a.clone().lerp(b, u - k), tg = b.clone().sub(a).normalize(), lat = new T.Vector3().crossVectors(tg, Y).normalize().multiplyScalar(l), dir = lat.clone().multiplyScalar(.9).addScaledVector(tg, .55 + u * .12).addScaledVector(Y, -.42 - R.n() * .2).normalize(), L = (.35 + .75 * Math.sin(Math.min(1, u / 4 + .16) * 2.75)) * R.de(.85, 1.1), nz = new T.Vector3().crossVectors(dir, tg).normalize(); if (nz.y < 0) nz.negate();
          const lado = new T.Vector3().crossVectors(dir, nz); M.makeBasis(lado, dir, nz); const e = M.elements, w = [.2, .14, .1][v]; for (let q = 0; q < 3; q++) { e[q] *= w; e[4 + q] *= L; e[8 + q] *= L; } e[12] = c.x; e[13] = c.y; e[14] = c.z;
          poe(frondes, LADO, c.x, c.z, M.elements, pinta(nome.split('/')[0], tom + R.de(-.012, .012), .06, R.de(-.03, .06)), undefined, nz.x * .6, nz.y * .6 + .4, nz.z * .6, R.n());
        }
      }
    }
    // Agrupa copas vizinhas no Worker. Uma árvore visível não deve trazer
    // os vértices de todas as árvores do quarteirão para a GPU.
    for (const { x, y, z, nome, i, p } of copas) {
      const id = Math.floor(x / 32) * 8192 + Math.floor(z / 32);
      if (!miolos.has(id)) miolos.set(id, { mp: [], mn: [], mc: [] });
      const { mp, mn, mc } = miolos.get(id), k = pinta(nome === FLOR ? '#4f7f45' : nome, 0, .04, 0).map(v => v * .36); for (let j = i; j < i + 240; j++) { const a = p.getX(j) - x, b = p.getY(j) - y, d = p.getZ(j) - z, l = Math.hypot(a, b, d) || 1; mp.push(x + a * .84, y + b * .84, z + d * .84); mn.push(a / l, b / l, d / l); mc.push(...k); }
    }
    for (const c of copas) {
      yield;
      const irmas = arvores.get(c.t) || [c], g = c.baixo ? [c] : irmas, cx = g.reduce((s, a) => s + a.x, 0) / g.length, cz = g.reduce((s, a) => s + a.z, 0) / g.length, y0 = Math.min(...g.map(a => a.y - a.r * .8)), y1 = Math.max(...g.map(a => a.y + a.r * .8)), cy = y0 + (y1 - y0) * .35, tam = (c.baixo ? .46 : .58 + c.r * .15), n = Math.round(4 * Math.PI * c.r * c.r * (c.baixo ? 17 : 14) * dens / (tam * tam * 2.2)) + 6, tom = R.de(-.015, .015);
      for (let i = 0; i < n; i++) {
        const v = R.de(c.baixo ? -.45 : -.82, 1), a = R.n() * 6.283, h = Math.sqrt(1 - v * v); N.set(Math.cos(a) * h, v, Math.sin(a) * h); const f = R.de(.82, 1.12), x = c.x + N.x * c.r * f, y = c.y + N.y * c.r * f * .82, z = c.z + N.z * c.r * f; if (y < .3) continue;
        if (g.some(b => b !== c && Math.hypot(x - b.x, (y - b.y) / .82, z - b.z) < b.r * .78)) continue;       // dentro de outra copa: ninguém vê
        const dir = N.clone().add(new T.Vector3(R.de(-1, 1), R.de(-.8, 1), R.de(-1, 1)).multiplyScalar(.75)).normalize(), n2 = new T.Vector3(x - cx, (y - cy) * 1.15, z - cz).normalize().multiplyScalar(.55).addScaledVector(N, .65).normalize();
        const alto = (y - y0) / (y1 - y0), ao = Math.min(1, Math.max(0, .12 + suave(-.05, .95, alto) * .55 + (N.y * .5 + .5) * .3 + (f - .95) * 1.1)), flor = c.nome === FLOR && R.n() < .62;
        cartao(x, y, z, n2, dir, ao, tam * R.de(.8, 1.25), flor ? pinta(R.um(['#d8597f', '#c9487a', '#e07a98']), R.de(-.02, .02), .05, R.de(-.03, .06)) : pinta(c.nome === FLOR ? '#4f7f45' : c.nome, tom + R.de(-.025, .012) - alto * .012, .07 + R.de(-.05, .06), R.de(-.045, .03) + alto * .035));
      }
    }
    for (const [a, b, tipo] of D.cercas) if (tipo === 'sebe') {
      yield;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; for (let i = 0, n = L * [20, 42, 75][v]; i < n; i++) { const u = R.n() * L, topo = R.n() < .3, l = R.n() < .5 ? 1 : -1, w = topo ? R.de(-.45, .45) : l * R.de(.42, .52), y = topo ? R.de(2.24, 2.36) : R.de(.35, 2.3), x = a[0] + ux * u - uy * w, z = -(a[1] + uy * u + ux * w); N.set(topo ? 0 : -uy * l, topo ? 1 : .25, topo ? 0 : -ux * l).normalize(); const dir = N.clone().add(new T.Vector3(R.de(-.6, .6), R.de(-.5, .6), R.de(-.6, .6))).normalize(); cartao(x, y, z, N, dir, .25 + y / 3.2, R.de(.36, .5), pinta('#4f7d47', R.de(-.02, .015), .06, R.de(-.03, .04))); }
    }
    // O miolo é a copa original, menor e escura. A original sai da vista por camada, e não por `visible`, para continuar no GLB
    saida.miolos = [];
    for (const { mp, mn, mc } of miolos.values()) {
      saida.miolos.push({ position: new Float32Array(mp), normal: new Float32Array(mn), color: new Float32Array(mc) });
      yield;
    }
    saida.folhas = yield* junta(G.folha, blocos, mistura(sorteio(D.codigo + 'folhasordem')), true); saida.frondes = yield* junta(G.fronde, frondes);
   
  }

  /* ---------- Onde há grama ---------- */
  function* mapaChao() {      // a peça mais alta do terreno em cada quadradinho diz se ali é grama; obstáculos e construções apagam
    const [x0, y0, x1, y1] = D.base, W = Math.ceil((x1 - x0) / PASSO), H = Math.ceil((y1 - y0) / PASSO), alt = new Float32Array(W * H).fill(-9), tipo = new Uint8Array(W * H), nomes = Object.keys(VERDE_CHAO), ix = x => Math.floor((x - x0) / PASSO), iy = y => Math.floor((y - y0) / PASSO);
    const tri = (a, b, c, h, t) => { const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (Math.abs(area) < 1e-6) return; const i1 = Math.min(W - 1, ix(Math.max(a[0], b[0], c[0]))), j1 = Math.min(H - 1, iy(Math.max(a[1], b[1], c[1]))), i0 = Math.max(0, ix(Math.min(a[0], b[0], c[0]))); for (let j = Math.max(0, iy(Math.min(a[1], b[1], c[1]))); j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = x0 + (i + .5) * PASSO, y = y0 + (j + .5) * PASSO, u = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area, v = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / area; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const k = j * W + i; if (h >= alt[k]) { alt[k] = h; tipo[k] = t; } } };
    for (const { verde, pos, idx } of D.terreno) {
      const t = nomes.indexOf(verde) + 1, n = idx ? idx.length : pos.length / 3, v = i => { i = (idx ? idx[i] : i) * 3; return [pos[i], -pos[i + 2], pos[i + 1]]; }; yield;
      for (let i = 0; i < n; i += 3) { const a = v(i), b = v(i + 1), c = v(i + 2), h = Math.max(a[2], b[2], c[2]); if (h < .5 && h - Math.min(a[2], b[2], c[2]) < .02) tri(a, b, c, h, t); }
    }
    const apaga = (a, b, c, d, f) => { for (let j = Math.max(0, iy(b)); j <= Math.min(H - 1, iy(d)); j++) for (let i = Math.max(0, ix(a)); i <= Math.min(W - 1, ix(c)); i++) if (!f || f(x0 + (i + .5) * PASSO, y0 + (j + .5) * PASSO)) tipo[j * W + i] = 0; }, e = .12;
    for (const { t, d } of D.solidos) if (t === 'caixa') apaga(d[0] - e, d[1] - e, d[2] + e, d[3] + e); else if (t === 'circulo') apaga(d[0] - d[2], d[1] - d[2], d[0] + d[2], d[1] + d[2], (x, y) => Math.hypot(x - d[0], y - d[1]) < d[2]); else { const [a, b, c, f, w] = d, r = w / 2 + e, L = (c - a) ** 2 + (f - b) ** 2 || 1; apaga(Math.min(a, c) - r, Math.min(b, f) - r, Math.max(a, c) + r, Math.max(b, f) + r, (x, y) => { const u = Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (f - b)) / L)); return Math.hypot(x - a - u * (c - a), y - b - u * (f - b)) < r; }); }
    for (const B of D.construcoes) { if (B.c) { apaga(B.c[0] - .25, B.c[1] - .25, B.c[2] + .25, B.c[3] + .25); continue; } const p = B.p, xs = p.map(q => q[0]), ys = p.map(q => q[1]); apaga(Math.min(...xs) - .3, Math.min(...ys) - .3, Math.max(...xs) + .3, Math.max(...ys) + .3, (x, y) => { let d = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[i], [c, f] = p[j]; if (b > y !== f > y && x < (c - a) * (y - b) / (f - b) + a) d = !d; } return d; }); }
    const em = (x, y) => { const i = ix(x), j = iy(y); return i < 0 || j < 0 || i >= W || j >= H ? 0 : tipo[j * W + i]; };
    return { x0, y0, x1, y1, nomes, altura: (x, y) => { const i = ix(x), j = iy(y); return i < 0 || j < 0 || i >= W || j >= H ? -9 : alt[j * W + i]; }, em, folga: (x, y, r) => em(x, y) && em(x - r, y) && em(x + r, y) && em(x, y - r) && em(x, y + r) };
  }
  function* gramado(R, v) {
    const leve = !v;
    const mapa = yield* mapaChao(), blocos = novo(), chao = novo(['aLado', 1]), pedras = novo(), d = [.4, .27, .2][v], tons = ['#7fa556', '#6f9a4c', '#8fae5f', '#a3b066'];
    const solta = (x, y, h, i, tam, c, incl = .5) => { N.set(R.de(-incl, incl), 1, R.de(-incl, incl)).normalize(); qt.setFromUnitVectors(Y, N).multiply(qg.setFromAxisAngle(Y, R.n() * 6.283)); poe(chao, LADO, x, -y, matriz(x, h, -y, qt, tam, tam, tam), c, R.n() * .8, i); };
    const pedra = (x, y, h, s) => { qt.setFromAxisAngle(Y, R.n() * 6.283); poe(pedras, LADO, x, -y, matriz(x, h + s * .2, -y, qt, s * R.de(.8, 1.4), s * .6, s), pinta(R.um(['#a29c90', '#8b8579', '#b9b2a4', '#7d776d']), 0, 0, R.de(-.05, .05)), R.n() * .8); };
    for (let y = mapa.y0; y < mapa.y1; y += d) { yield; for (let x = mapa.x0; x < mapa.x1; x += d) {
      if (!mapa.em(x, y)) continue; const X = x + R.n() * d, Yy = y + R.n() * d, sorte = R.n(); if (!mapa.folga(X, Yy, .13)) continue; const h = mapa.altura(X, Yy), m1 = ruido(X * .22, Yy * .22, 1), m2 = ruido(X * .9, Yy * .9, 2), m3 = ruido(X * .5, Yy * .5, 3), ralo = suave(.18, .42, m2 * .6 + m1 * .4);
      if (sorte < .35 + .65 * ralo) { qt.setFromAxisAngle(Y, R.n() * 6.283); const alto = (.13 + .13 * m1 + .1 * m2 * m2) * R.de(.75, 1.2), l = [1.7, 1.3, 1.05][v] * R.de(.85, 1.2), i = Math.min(2.999, Math.max(0, m1 * 2.4 + m3 * 1.2 - .3)), a = tons[Math.floor(i)], b = tons[Math.floor(i) + 1]; cor.copy(base(a)).lerp(base(b), i % 1).offsetHSL(R.de(-.012, .012), 0, R.de(-.035, .025)); poe(blocos, BLOCO, X, -Yy, matriz(X, h - .01, -Yy, qt, l, alto, l), [cor.r, cor.g, cor.b]); }
      const k = [2, 1.4, 1][v], f = ruido(X * .35, Yy * .35, 7), g = ruido(X * .28, Yy * .28, 9), s = R.n();
      if (f > .66 && s < (f - .6) * .9 * k) { const t = Math.floor(ruido(X * .12, Yy * .12, 11) * 3.99); solta(X, Yy, h + R.de(.17, .3), t === 1 || t === 3 ? 1 : 0, R.de(.09, .15), pinta(['#ffffff', '#f2c43c', '#fff4d8', '#c98be0'][t], 0, 0, R.de(-.04, 0))); }
      else if (g > .62 && s < (g - .56) * 1.6 * k) solta(X, Yy, h + R.de(.08, .17), 2, R.de(.09, .15), pinta('#5f9a4a', R.de(-.02, .02), 0, R.de(-.03, .07)), .35);
      else if (s > 1 - .006 * k - (1 - ralo) * .03) pedra(X, Yy, h, R.de(.02, .06));
    } }
    // Folhas secas caídas: mais perto do tronco, também na calçada
    for (const c of copas) if (!c.baixo) for (let i = 0, n = c.r * (leve ? 3 : 9); i < n; i++) { const a = R.n() * 6.283, r = c.r * 1.5 * Math.sqrt(R.n()), x = c.x + Math.cos(a) * r, y = -c.z + Math.sin(a) * r, h = mapa.altura(x, y); if (h < .14 || h > .3) continue; const v = mapa.em(x, y); solta(x, y, h + (v ? R.de(.05, .16) : .015), 3, R.de(.1, .19), pinta(R.um(['#b98544', '#a4692f', '#c9a14e', '#8c6a3c', '#93984c']), 0, 0, R.de(-.05, .05)), v ? .5 : .12); }
    saida.grama = yield* junta(G.grama, blocos, mistura(R), true); saida.chao = yield* junta(G.chao, chao, porOrdem, true); saida.pedras = yield* junta(G.pedra, pedras, porOrdem, true);
  }

  if (D.parte === 'folhas') yield* folhagem(sorteio(D.codigo + 'folhas'), D.v); else yield* gramado(sorteio(D.codigo + 'grama'), D.v); return saida;
}
export const FONTES = [sorteio, ruido, suave, formas, calcula, COPAS, FRONDES, FLOR, VERDE_CHAO, BLOCO, LADO, PASSO];

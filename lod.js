// Desenho leve dos interiores: junção adiada das malhas, versões com menos triângulos (LOD) e o que aparece de cada cômodo.
//
// Um andar fundido é uma malha só por programa de shader. Cada móvel é uma PARTE dela: um trecho seguido da lista de triângulos, repetido em
// cada nível de detalhe. A cada desenho, `Faixas` escolhe as partes que a câmera vê e o nível de cada uma, e pede todos os trechos em uma chamada
// (WEBGL_multi_draw). Esconder uma parede ou trocar de nível não refaz malha nenhuma.
//
// Quem quiser saber o que aparece em terceira pessoa: visto(x, z), em coordenadas da cena.
import * as T from 'three';

/* ---------- Junção adiada ---------- */
// compacta() devolve malhas cujos vértices só são calculados quando alguém os lê. Quem funde o andar usa as fontes e nunca paga por essa conta.
const tamanho = g => g.junta ? [g.junta.nv, g.junta.ni] : [g.attributes.position.count, g.index ? g.index.count : g.attributes.position.count];
const reto = (a, n) => a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === n ? a.array : null;
const solta = (a, n) => { const r = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) { r[i * n] = a.getX(i); r[i * n + 1] = a.getY(i); if (n > 2) r[i * n + 2] = a.getZ(i); } return r; };
const lista = (a, n) => reto(a, n) || solta(a, n), nm = new T.Matrix3();
const VAZIO = new Float32Array(0), VAZIO16 = new Uint16Array(0);

// l: malhas do mesmo material; inv: leva do mundo para o grupo; guarda: mantém as fontes depois da conta, para fundir mais tarde
export function junta(l, inv, guarda) {
  const fontes = []; let nv = 0, ni = 0; for (const o of l) { const geo = o.geometry, [v, i] = tamanho(geo); if (!('normal' in geo.attributes)) geo.computeVertexNormals(); const mt = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld), k = o.parent?.userData.k; fontes.push({ geo, mt, nv: v, ni: i, dono: o.parent, k: k && k + '#' + o.parent.children.indexOf(o) }); nv += v; ni += i; }
  const b = new T.BufferGeometry(), cor = 'color' in l[0].geometry.attributes, l2 = [['position', 3], ['normal', 3], ['uv', 2], ...(cor ? [['color', 3]] : []), ['index', 1]], A = {}; b.junta = { fontes, nv, ni };
  // Os atributos existem desde já, com a contagem certa. Só o vetor de cada um espera o primeiro uso.
  const faz = () => { const r = mescla(b.junta, cor); for (const [k] of l2) Object.defineProperty(A[k], 'array', { value: r[k], writable: true, configurable: true, enumerable: true }); if (!guarda) b.junta = null; };
  for (const [k, n] of l2) { const a = A[k] = new T.BufferAttribute(k === 'index' && nv <= 65535 ? VAZIO16 : VAZIO, n); a.count = k === 'index' ? ni : nv; Object.defineProperty(a, 'array', { configurable: true, enumerable: true, get() { faz(); return a.array; }, set(v) { faz(); a.array = v; } }); if (k === 'index') b.setIndex(a); else b.setAttribute(k, a); } return b;
}
function mescla({ fontes, nv, ni }, cor) {
  const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), K = cor ? new Float32Array(nv * 3) : null, I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0;
  for (const { geo, mt } of fontes) {
    const A = geo.attributes, n = A.position.count, p = lista(A.position, 3), q = lista(A.normal, 3), e = mt.elements; nm.getNormalMatrix(mt); const m = nm.elements;
    for (let j = 0, a = 0, b = v * 3; j < n; j++, a += 3, b += 3) {
      let x = p[a], y = p[a + 1], z = p[a + 2]; const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]); P[b] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w; P[b + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w; P[b + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      const r = q[a], s = q[a + 1], t = q[a + 2]; x = m[0] * r + m[3] * s + m[6] * t; y = m[1] * r + m[4] * s + m[7] * t; z = m[2] * r + m[5] * s + m[8] * t; const c = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); N[b] = x * c; N[b + 1] = y * c; N[b + 2] = z * c;
    }
    if (A.uv) U.set(lista(A.uv, 2), v * 2); if (K) K.set(lista(A.color, 3), v * 3); i = indices(geo, mt, I, i, v); v += n;
  }
  return { position: P, normal: N, uv: U, color: K, index: I };
}
// Copia a lista de triângulos, com os vértices a partir de v. Peça espelhada tem a ordem invertida.
function indices(geo, mt, I, i, v) {
  const a = geo.index?.array, n = a ? geo.index.count : geo.attributes.position.count; if (mt.determinant() < 0) for (let j = 0; j < n; j++) { const q = j - j % 3 + 2 - j % 3; I[i + j] = v + (a ? a[q] : q); } else if (a) for (let j = 0; j < n; j++) I[i + j] = v + a[j]; else for (let j = 0; j < n; j++) I[i + j] = v + j; return i + n;
}

/* ---------- Versões leves ---------- */
// Listas de triângulos já simplificadas, por móvel (o mesmo móvel vale para qualquer andar). O Worker só nasce quando um andar é fundido.
const leves = new Set(), pedidos = new Map(); let obreiro, vez = 0;
function pede(malhas, bloco) {
  if (obreiro === null) return Promise.resolve();
  const cai = () => {
    obreiro?.terminate(); obreiro = null; leves.clear();
    for (const f of pedidos.values()) f();
    pedidos.clear();
  };
  try {
    obreiro ||= Object.assign(new Worker(new URL('./lod-worker.js', import.meta.url), { type: 'module' }), {
      onerror: cai, onmessageerror: cai,
      onmessage({ data: { vez, chaves, resultado, erro } }) {
        if (erro) console.warn('versões leves', erro);
        for (const k of chaves || []) leves.add(k);
        while (leves.size > 6000) leves.delete(leves.values().next().value);
        pedidos.get(vez)?.(resultado); pedidos.delete(vez);
      }
    });
    const id = ++vez;
    obreiro.postMessage({ vez: id, malhas, bloco, guardar: true });
    return new Promise(f => pedidos.set(id, f));
  } catch { cai(); return Promise.resolve(); }
}

/* ---------- Faixas: uma malha, muitos trechos ---------- */
// O three.js põe uma matriz por trecho, lida de textura. Aqui todas são a identidade, e os materiais próprios nem leem: semLote() tira a leitura.
const MATRIZES = new T.DataTexture(new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 4, 1, T.RGBAFormat, T.FloatType), QUAIS = new T.DataTexture(new Uint32Array(4096), 64, 64, T.RedIntegerFormat, T.UnsignedIntType); MATRIZES.needsUpdate = QUAIS.needsUpdate = true;
// Cada parede sobe e desce com o que está preso nela. A escala e a altura de cada grupo ficam em uma textura, e o vértice sabe o seu grupo (aCam.zw).
const alturas = { value: null };
export const criaAlturas = muros => { const t = new T.DataTexture(new Float32Array(muros.length * 2 + 2).fill(0), muros.length + 1, 1, T.RGFormat, T.FloatType); t.image.data[0] = 1; t.needsUpdate = true; return t; };
export function poeAlturas(t, muros) { const d = t.image.data; let mudou = false; for (let i = 0, j = 2; i < muros.length; i++, j += 2) { const { scale, position } = muros[i].g, s = Math.fround(scale.y), y = Math.fround(position.y); if (d[j] !== s || d[j + 1] !== y) { d[j] = s; d[j + 1] = y; mudou = true; } } if (mudou) t.needsUpdate = true; alturas.value = t; }
export const semLote = s => {
  s.uniforms.uAlturas = alturas; s.vertexShader = s.vertexShader.replace('#include <batching_pars_vertex>', 'attribute vec4 aCam; uniform highp sampler2D uAlturas;').replace('#include <batching_vertex>', 'mat4 batchingMatrix=mat4(1.); vec2 altura=texelFetch(uAlturas,ivec2(int(aCam.z+aCam.w*256.+.5),0),0).rg;')
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal.y/=max(altura.x,.001);').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y=transformed.y*altura.x+altura.y;');
};
const mFundo = new T.MeshDepthMaterial(); mFundo.onBeforeCompile = semLote; mFundo.customProgramCacheKey = () => 'faixas_fundo';
// Até quantos pixels o contorno pode mudar, e o menor móvel que vale desenhar
export const AJUSTE = { erro: .35, erroSombra: 1, menor: 2, nivel: null };
const mvp = new T.Matrix4(), mv = new T.Matrix4(), corpo = new T.Frustum();

// Na ortográfica, todos os raios para a câmera são paralelos. Projeta a caixa
// inteira do móvel no meio da parede. Na dúvida (até um canto no vão), desenha.
// Coordenadas locais do andar. A posição da câmera e o zoom não mudam o resultado.
export function tapado(p, paredes, dx, dy, dz) {
  const [x0, z0, x1, z1] = p.chao;
  for (const m of paredes) {
    const eixo = m.eixo, normal = eixo ? dx : dz;
    if (Math.abs(normal) < .01) continue;
    const plano = (m.r[1 - eixo] + m.r[3 - eixo]) / 2;
    const t0 = (plano - (eixo ? x0 : z0)) / normal, t1 = (plano - (eixo ? x1 : z1)) / normal;
    const perto = Math.min(t0, t1), longe = Math.max(t0, t1);
    if (perto <= .02 || p.y1 + longe * dy >= m.H - .02 || p.y0 + perto * dy < .02) continue;
    const d = eixo ? dz : dx;
    const a = p.chao[eixo] + Math.min(perto * d, longe * d) - .02;
    const b = p.chao[eixo + 2] + Math.max(perto * d, longe * d) + .02;
    if (a < m.r[eixo] || b > m.r[eixo + 2]) continue;
    const s = m.deslize[eixo];
    if (!m.vaos.some(v => b >= v[0] + s && a <= v[1] + s)) return true;
  }
  return false;
}

export class Faixas extends T.Mesh {
  // partes: [{ muro, cel, sombra, l: [{ k, v0, i0, n }], esfera, chao: [x0, z0, x1, z1] }], já na ordem da lista de triângulos; muros: [{ g: grupo }]
  constructor(geo, mat, partes, muros) {
    super(geo, mat); const n = partes.length; Object.assign(this, { isBatchedMesh: true, _matricesTexture: MATRIZES, _indirectTexture: QUAIS, _colorsTexture: null, colorTexture: null, _multiDrawInstances: null, _multiDrawStarts: new Int32Array(n), _multiDrawCounts: new Int32Array(n), _multiDrawCount: 0, partes, muros, niveis: 1, nivel: new Int8Array(n), fora: new Uint8Array(n), vivos: new Uint8Array(muros.length + 1) });
    this.frustumCulled = false; this.matrixAutoUpdate = false; this.customDepthMaterial = mFundo; this.raycast = () => { };
    this.muro = Int16Array.from(partes, p => p.muro); this.x = new Float32Array(n * 4); partes.forEach((p, i) => this.x.set(p.esfera, i * 4)); this.erro = new Float32Array(n); this.ini = Uint32Array.from(partes, p => p.i0); this.qtd = Uint32Array.from(partes, p => p.n);
    // trechos vizinhos, para desenhar do mais perto para o mais longe
    this.blocos = []; partes.forEach((p, i) => { const b = this.blocos.at(-1); if (b?.cel === p.cel) b.b = i + 1; else this.blocos.push({ cel: p.cel, a: i, b: i + 1, z: 0 }); });
  }
  oculta(e) {
    const M = this.paredes;
    if (!M || M.pedido || !M.g.visible || e[6] <= 0) return null;
    const dx = Math.fround(e[2]), dy = Math.fround(e[6]), dz = Math.fround(e[10]), versao = M.capas.instanceMatrix.version;
    if (this.dx === dx && this.dy === dy && this.dz === dz && this.versao === versao) return this.ocultas;
    // Durante o giro, desenha tudo até a direção se repetir.
    if (this.dx !== dx || this.dy !== dy || this.dz !== dz) {
      this.dx = dx; this.dy = dy; this.dz = dz; this.versao = -1; return null;
    }
    this.versao = versao;
    const paredes = M.fixos.flatMap(w => w.v === 1 && w.objs?.[0]?.o.visible ? w.paredes : []);
    this.ocultas = Uint8Array.from(this.partes, p => p.muro < 0 && p.y0 >= -.01 && tapado(p, paredes, dx, dy, dz));
    return this.ocultas;
  }
  onBeforeRender(R, cena, cam) { this.escolhe(R, cam, false); }
  onBeforeShadow(R, o, cam, luz) { this.escolhe(R, luz, true); }
  escolhe(R, cam, sombra) {
    const { partes, x, nivel, niveis: L, erro, ini, qtd, muro, muros, vivos, fora, _multiDrawStarts: S, _multiDrawCounts: C } = this, n = partes.length, tl = R.getRenderTarget(), pe = cam.projectionMatrix.elements, orto = !!cam.isOrthographicCamera, principal = !sombra && cam === AJUSTE.camera, px = (tl && !principal ? tl.height : R.domElement.height) * pe[5] / 2, vistas = principal ? comodosVistos : null;
    mv.multiplyMatrices(cam.matrixWorldInverse, this.matrixWorld); mvp.multiplyMatrices(cam.projectionMatrix, mv); corpo.setFromProjectionMatrix(mvp, R.coordinateSystem); const e = mv.elements, pl = corpo.planes, tol = (sombra ? AJUSTE.erroSombra : AJUSTE.erro) / px, menor = (sombra ? 1 : AJUSTE.menor) / px, by = this.geometry.index.array.BYTES_PER_ELEMENT;
    const ocultas = principal && orto ? this.oculta(e) : null;
    vivos[0] = 1; for (let i = 0; i < muros.length; i++) vivos[i + 1] = muros[i].g.visible ? 1 : 0;
    if (vistas && this.emSalas !== salasVistas) { this.emSalas = salasVistas; const w = this.matrixWorld.elements; for (const p of partes) { const [a, b, c, d] = p.chao; p.salas = salasVistas.flatMap(({ r }, j) => c + w[12] > r[0] - .14 && a + w[12] < r[2] + .14 && d + w[14] > r[1] - .14 && b + w[14] < r[3] + .14 ? [j] : []); } }
    for (const b of this.blocos) b.z = -(e[2] * x[b.a * 4] + e[10] * x[b.a * 4 + 2]); if (!sombra) this.blocos.sort((a, b) => a.z - b.z);
    let q = 0, fim = -1; for (const { a, b } of this.blocos) for (let i = a; i < b; i++) {
      if (!vivos[muro[i] + 1] || ocultas?.[i]) continue; const p = partes[i]; if (sombra && !p.sombra) continue; if (vistas && p.salas.length && !p.salas.some(s => vistas[s])) continue;
      const X = x[i * 4], Y = x[i * 4 + 1], Z = x[i * 4 + 2], r = x[i * 4 + 3]; let dentro = true; for (let k = 0; k < 6; k++) { const t = pl[k], m = t.normal; if (m.x * X + m.y * Y + m.z * Z + t.constant < -r) { dentro = false; break; } } if (!dentro) continue;
      const longe = orto ? 1 : Math.max(cam.near, -(e[2] * X + e[6] * Y + e[10] * Z + e[14]) - r), u = tol * longe, d = r * 2 / (menor * longe);
      if (principal) { if (d < (fora[i] ? 1.15 : 1)) { fora[i] = 1; continue; } fora[i] = 0; } else if (d < 1) continue;
      // O nível mais leve cujo erro não se vê. Para ficar mais leve é preciso uma folga, e assim ele não fica indo e voltando.
      let l = 0; if (AJUSTE.nivel !== null) l = Math.min(L - 1, AJUSTE.nivel); else if (L > 1) { l = L - 1; while (l > 0 && erro[l * n + i] > u) l--; if (principal) { const v = nivel[i]; if (l > v) { while (l > v && erro[l * n + i] > u * .8) l--; } nivel[i] = l; } }
      const c = qtd[l * n + i], j = ini[l * n + i]; if (!c) continue; if (j === fim) C[q - 1] += c; else { S[q] = j * by; C[q++] = c; } fim = j + c;
    }
    this._multiDrawCount = q;
  }
  // O Worker já tem as simplificações. Manda só os trechos e uma cópia
  // dos índices originais, que continuam sendo desenhados enquanto ele trabalha.
  refina() {
    const bloco = { partes: this.partes.map(p => p.l), ini: this.ini, qtd: this.qtd, velha: this.geometry.index.array };
    return pede(null, bloco);
  }
  aplica(r) {
    if (!r) return;
    if (r.I) this.geometry.setIndex(new T.BufferAttribute(r.I, 1));
    Object.assign(this, { erro: r.erro, ini: r.ini, qtd: r.qtd, niveis: r.niveis });
    this.nivel.fill(0);
  }
}

/* ---------- Fusão de um andar ---------- */
const u16 = v => Math.round(Math.min(1, Math.max(0, v)) * 65535), i16 = v => Math.round(Math.min(1, Math.max(-1, v)) * 32767), BLOCO = 65535;
// originais: [{ o: malha, muro: índice em muros ou -1, camada }]; mat(lado): material do andar, que lê cor, aspereza, metal e camada do vértice.
// Devolve { malhas, pede }. Aos poucos: cada yield é uma parada possível. pede() manda o próximo lote de móveis ao Worker, ou devolve null no fim.
export function* fundeAndar(originais, muros, mat) {
  const lados = new Map(); for (const { o, muro, camada } of originais) {
    const geo = o.geometry, lado = o.material.side; if (!lados.has(lado)) lados.set(lado, new Map()); const L = lados.get(lado), n = geo.junta ? 0 : geo.attributes.position.count;
    for (const f of geo.junta?.fontes || [{ geo, mt: new T.Matrix4(), nv: n, ni: geo.index?.count ?? n, dono: o }]) { const k = muro + '|' + f.dono?.uuid + (o.castShadow ? 's' : ''), e = f.mt.elements; let p = L.get(k); if (!p) L.set(k, p = { muro, cel: Math.floor(e[12] / 4) * 100 + Math.floor(e[14] / 4), sombra: o.castShadow, l: [], nv: 0, ni: 0 }); p.l.push({ f, m: o.material, camada }); p.nv += f.nv; p.ni += f.ni; }
  }
  yield; const malhas = [], faltam = new Map();
  for (const [lado, L] of lados) {
    // Por região e, dentro dela, primeiro o que não some com parede: assim os trechos emendam. Cada bloco cabe em índices de 16 bits e sobe em um quadro.
    const blocos = []; for (const p of [...L.values()].sort((a, b) => a.cel - b.cel || a.muro - b.muro || b.ni - a.ni)) { let b = blocos.at(-1); if (!b || b.nv + p.nv > BLOCO) blocos.push(b = { l: [], nv: 0, ni: 0 }); b.l.push(p); b.nv += p.nv; b.ni += p.ni; }
    for (const { l: partes, nv: n, ni } of blocos) {
      const P = new Float32Array(n * 3), N = new Int16Array(n * 4), U = new Float32Array(n * 2), c = new Uint16Array(n * 4), a = new Uint8Array(n * 4), I = n > BLOCO ? new Uint32Array(ni) : new Uint16Array(ni); let v = 0, i = 0;
      for (const p of partes) {
        const i0 = i, l = []; let x0 = 1e9, y0 = 1e9, z0 = 1e9, x1 = -1e9, y1 = -1e9, z1 = -1e9;
        for (const { f, m, camada } of p.l) {
          const A = f.geo.attributes, q = lista(A.position, 3), M = lista(A.normal, 3), uv = A.uv && lista(A.uv, 2), e = f.mt.elements, v0 = v, ii = i; nm.getNormalMatrix(f.mt); const s = nm.elements;
          const r = u16(m.color.r), g = u16(m.color.g), b = u16(m.color.b), as = u16(m.roughness), me = Math.round(m.metalness * 255);
          for (let j = 0, d = v * 3, w = v * 4; j < q.length; j += 3, d += 3, w += 4) {
            const x = q[j], y = q[j + 1], z = q[j + 2], X = P[d] = e[0] * x + e[4] * y + e[8] * z + e[12], Y = P[d + 1] = e[1] * x + e[5] * y + e[9] * z + e[13], Z = P[d + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z;
            const t = M[j], u = M[j + 1], o = M[j + 2], nx = s[0] * t + s[3] * u + s[6] * o, ny = s[1] * t + s[4] * u + s[7] * o, nz = s[2] * t + s[5] * u + s[8] * o, k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1); N[w] = i16(nx * k); N[w + 1] = i16(ny * k); N[w + 2] = i16(nz * k);
            c[w] = r; c[w + 1] = g; c[w + 2] = b; c[w + 3] = as; a[w] = camada; a[w + 1] = me; a[w + 2] = p.muro + 1 & 255; a[w + 3] = p.muro + 1 >> 8;
          }
          if (uv && camada) U.set(uv, v * 2); i = indices(f.geo, f.mt, I, i, v); v += f.nv; const k = f.k && f.ni > 120 && f.mt.determinant() > 0 ? f.k : null; l.push({ k, v0, i0: ii, n: i - ii });
          if (k && !leves.has(k) && !faltam.has(k)) faltam.set(k, { k, P: q, N: M, U: uv || new Float32Array(f.nv * 2), I: f.geo.index ? f.geo.index.array : Uint32Array.from({ length: f.ni }, (_, j) => j) }); yield;
        }
        Object.assign(p, { l, i0, y0, y1, n: i - i0, esfera: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2], chao: [x0, z0, x1, z1], salas: [] });
      }
      const geo = new T.BufferGeometry(); for (const [k, x, m, norma] of [['position', P, 3], ['normal', N, 4, true], ['color', c, 4, true], ['aUv', U, 2], ['aCam', a, 4]]) geo.setAttribute(k, new T.BufferAttribute(x, m, !!norma)); geo.setIndex(new T.BufferAttribute(I, 1)); geo.boundingSphere = new T.Sphere(new T.Vector3(...partes[0].esfera), 100);
      const o = new Faixas(geo, mat(lado), partes, muros); o.castShadow = partes.some(p => p.sombra); o.receiveShadow = true; malhas.push(o); yield;
    }
  }
  const fila = [...faltam.values()]; return { malhas, pede() { if (!fila.length) return null; const l = []; for (let n = 0; fila.length && n < 3e4;) { const m = fila.pop(); l.push(m); n += m.P.length / 3; } return pede(l); } };
}

/* ---------- Visibilidade por cômodo ---------- */
// Campo de visão em planta: [direita, esquerda]
const canto = new T.Vector3();
export function campo(cam) {
  const l = [[-1.05, -1], [-1.05, 1], [1.05, -1], [1.05, 1]].map(([x, y]) => { canto.set(x, y, .5).unproject(cam).sub(cam.position); return [canto.x, canto.z]; }), cruz = (a, b) => a[0] * b[1] - a[1] * b[0]; canto.set(0, 0, .5).unproject(cam).sub(cam.position); const m = [canto.x, canto.z];
  if (l.some(a => a[0] * m[0] + a[1] * m[1] <= 0)) return null; l.sort((a, b) => cruz(m, a) / (a[0] * m[0] + a[1] * m[1]) - cruz(m, b) / (b[0] * m[0] + b[1] * m[1])); return [l[0], l[3]];      // olhando quase para baixo, vale tudo
}

// Em terceira pessoa, com a câmera abaixo do topo das paredes, só se vê outro cômodo por um vão. A conta é em planta: do cômodo da câmera,
// o campo de visão passa por cada porta, janela ou parede escondida e se estreita a cada uma. Na dúvida, o cômodo aparece.
// salas: [{ id, r: [x0, z0, x1, z1] }] e vaos: [{ x, z, giro, L }], como em jogo.js (J.andar.salas e as aberturas de J.infos); cam: posição da câmera.
// abertas: paredes que não estão tapando a vista agora, como 'm:sala:giro'. Devolve um Uint8Array por sala, ou null se é para mostrar tudo.
// olhar: o campo de visão em planta, de campo(câmera).
export function comodosVisiveis(salas, vaos, cam, piso, abertas, olhar = null) {
  if (cam.y > piso + 2.6) return null; const n = salas.length, em = (x, z, f = .02) => salas.findIndex(({ r }) => x > r[0] - f && x < r[2] + f && z > r[1] - f && z < r[3] + f), aqui = em(cam.x, cam.z, .05); if (aqui < 0) return null;
  const portas = Array.from({ length: n + 1 }, () => []), liga = (a, b, s) => { if (a === b) return; portas[a < 0 ? n : a].push([b < 0 ? n : b, s]); portas[b < 0 ? n : b].push([a < 0 ? n : a, s]); };      // n: lado de fora
  for (const { x, z, giro, L } of vaos) { const v = giro % 180 !== 0, m = L / 2 + .12, nx = v ? .35 : 0, nz = v ? 0 : .35; liga(em(x + nx, z + nz), em(x - nx, z - nz), v ? [x, z - m, x, z + m] : [x - m, z, x + m, z]); }
  for (const k of abertas) {
    const [, id, g] = k.split(':'), a = salas.findIndex(s => s.id === id); if (a < 0) continue; const [x0, z0, x1, z1] = salas[a].r, s = { 0: [x0, z0, x1, z0], 180: [x0, z1, x1, z1], 90: [x0, z0, x0, z1], 270: [x1, z0, x1, z1] }[g]; if (!s) continue; liga(a, -1, s);
    salas.forEach(({ r }, b) => { if (b !== a && r[0] < s[2] + .3 && r[2] > s[0] - .3 && r[1] < s[3] + .3 && r[3] > s[1] - .3) liga(a, b, s); });
  }
  const vis = new Uint8Array(n + 1), vistos = Array.from(vis, () => []), cx = cam.x, cz = cam.z; let voltas = 0; const cruz = (a, b) => a[0] * b[1] - a[1] * b[0];
  const perto = ([a, b, c, d]) => { const u = c - a, v = d - b, t = Math.min(1, Math.max(0, ((cx - a) * u + (cz - b) * v) / (u * u + v * v || 1))); return Math.hypot(a + u * t - cx, b + v * t - cz) < .5; };
  const visita = (q, leque, fundo, fora) => {      // leque: [direita, esquerda], direções que ainda passam; null: todas
    vis[q] = 1; if (fundo > 20 || ++voltas > 3000) return;
    if (vistos[q].some(v => (fora || !v.fora) && (!v.l || leque && leque.every(p => cruz(v.l[0], p) >= 0 && cruz(p, v.l[1]) >= 0)))) return; vistos[q].push({ l: leque, fora });      // já passou por aqui vendo isto ou mais
    for (const [para, s] of portas[q]) {
      if (para === n && fora) continue; if (perto(s)) { visita(para, leque, fundo + 2, fora || para === n); continue; }
      let p = [s[0] - cx, s[1] - cz], r = [s[2] - cx, s[3] - cz]; if (leque) { const [d, e] = leque; let t0 = 0, t1 = 1; for (const [f0, f1] of [[cruz(d, p), cruz(d, r)], [cruz(p, e), cruz(r, e)]]) { if (f0 < 0 && f1 < 0) { t0 = 2; break; } if (f0 < 0) t0 = Math.max(t0, f0 / (f0 - f1)); else if (f1 < 0) t1 = Math.min(t1, f0 / (f0 - f1)); } if (t0 >= t1) continue; const u = r[0] - p[0], v = r[1] - p[1]; r = [p[0] + u * t1, p[1] + v * t1]; p = [p[0] + u * t0, p[1] + v * t0]; }
      const c = cruz(p, r); visita(para, Math.abs(c) < 1e-4 ? leque : c > 0 ? [p, r] : [r, p], fundo + 1, fora || para === n);
    }
  };
  visita(aqui, olhar, 0, false); return voltas > 3000 ? null : vis;
}
let comodosVistos = null, salasVistas = null;
// Chamado uma vez por quadro por quem desenha. Sem salas, mostra tudo.
export function poeVisiveis(salas, vis) { salasVistas = salas; comodosVistos = vis; }
// Este ponto da cena está em um cômodo que aparece agora? Serve para esconder portas, efeitos e luzes que ficam fora da fusão.
export const visto = (x, z) => { if (!comodosVistos) return true; let achou = false; for (let i = 0; i < salasVistas.length; i++) { const r = salasVistas[i].r; if (x > r[0] - .2 && x < r[2] + .2 && z > r[1] - .2 && z < r[3] + .2) { if (comodosVistos[i]) return true; achou = true; } } return !achou; };

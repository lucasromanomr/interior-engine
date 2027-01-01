// Floor rendering combines deferred mesh merging, triangle LOD and room visibility.
// Each merged mesh holds one index range per object at each level of detail.
// Faixas submits visible ranges with WEBGL_multi_draw without rebuilding geometry.
import * as T from 'three';
import { hasSimplifiedMesh, requestLod } from '../assets/loading/lod-worker-client.js';

/* Deferred mesh merging */
// Geometry produced by compacta() is lazy. Floor batching can use the source meshes directly.
const geometrySize = (g) =>
  g.junta
    ? [g.junta.nv, g.junta.ni]
    : [g.attributes.position.count, g.index ? g.index.count : g.attributes.position.count];
const packedFloats = (a, n) =>
  a.array instanceof Float32Array &&
  !a.isInterleavedBufferAttribute &&
  !a.normalized &&
  a.itemSize === n
    ? a.array
    : null;
const copyFloats = (a, n) => {
  const r = new Float32Array(a.count * n);
  for (let i = 0; i < a.count; i++) {
    r[i * n] = a.getX(i);
    r[i * n + 1] = a.getY(i);
    if (n > 2) r[i * n + 2] = a.getZ(i);
  }
  return r;
};
const floatArray = (a, n) => packedFloats(a, n) || copyFloats(a, n),
  nm = new T.Matrix3();
const EMPTY_FLOATS = new Float32Array(0),
  EMPTY_INDICES = new Uint16Array(0);

// Merge meshes of one material in group space. Optionally retain the sources for floor batching.
export function* mergeGeometryInSteps(l, inv, guarda) {
  const fontes = [];
  let nv = 0,
    ni = 0;
  for (const o of l) {
    const geo = o.geometry,
      [v, i] = geometrySize(geo);
    if (!('normal' in geo.attributes)) geo.computeVertexNormals();
    const mt = new T.Matrix4().multiplyMatrices(inv, o.matrixWorld),
      k = o.parent?.userData.k;
    fontes.push({
      geo,
      mt,
      nv: v,
      ni: i,
      dono: o.parent,
      k: k && k + '#' + o.parent.children.indexOf(o),
    });
    nv += v;
    ni += i;
    if (fontes.length % 128 === 0) yield;
  }
  const b = new T.BufferGeometry(),
    cor = 'color' in l[0].geometry.attributes,
    l2 = [['position', 3], ['normal', 3], ['uv', 2], ...(cor ? [['color', 3]] : []), ['index', 1]],
    A = {};
  b.junta = { fontes, nv, ni };
  // Publish attribute counts immediately and allocate their arrays on first access.
  const faz = () => {
    const r = mergeAttributes(b.junta, cor);
    for (const [k] of l2)
      Object.defineProperty(A[k], 'array', {
        value: r[k],
        writable: true,
        configurable: true,
        enumerable: true,
      });
    if (!guarda) b.junta = null;
  };
  for (const [k, n] of l2) {
    const a = (A[k] = new T.BufferAttribute(
      k === 'index' && nv <= 65535 ? EMPTY_INDICES : EMPTY_FLOATS,
      n,
    ));
    a.count = k === 'index' ? ni : nv;
    Object.defineProperty(a, 'array', {
      configurable: true,
      enumerable: true,
      get() {
        faz();
        return a.array;
      },
      set(v) {
        faz();
        a.array = v;
      },
    });
    if (k === 'index') b.setIndex(a);
    else b.setAttribute(k, a);
  }
  return b;
}
function mergeAttributes({ fontes, nv, ni }, cor) {
  const P = new Float32Array(nv * 3),
    N = new Float32Array(nv * 3),
    U = new Float32Array(nv * 2),
    K = cor ? new Float32Array(nv * 3) : null,
    I = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0,
    i = 0;
  for (const { geo, mt } of fontes) {
    const A = geo.attributes,
      n = A.position.count,
      p = floatArray(A.position, 3),
      q = floatArray(A.normal, 3),
      e = mt.elements;
    nm.getNormalMatrix(mt);
    const m = nm.elements;
    for (let j = 0, a = 0, b = v * 3; j < n; j++, a += 3, b += 3) {
      let x = p[a],
        y = p[a + 1],
        z = p[a + 2];
      const w = 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
      P[b] = (e[0] * x + e[4] * y + e[8] * z + e[12]) * w;
      P[b + 1] = (e[1] * x + e[5] * y + e[9] * z + e[13]) * w;
      P[b + 2] = (e[2] * x + e[6] * y + e[10] * z + e[14]) * w;
      const r = q[a],
        s = q[a + 1],
        t = q[a + 2];
      x = m[0] * r + m[3] * s + m[6] * t;
      y = m[1] * r + m[4] * s + m[7] * t;
      z = m[2] * r + m[5] * s + m[8] * t;
      const c = 1 / (Math.sqrt(x * x + y * y + z * z) || 1);
      N[b] = x * c;
      N[b + 1] = y * c;
      N[b + 2] = z * c;
    }
    if (A.uv) U.set(floatArray(A.uv, 2), v * 2);
    if (K) K.set(floatArray(A.color, 3), v * 3);
    i = copyIndices(geo, mt, I, i, v);
    v += n;
  }
  return { position: P, normal: N, uv: U, color: K, index: I };
}
// Offset source copyIndices and reverse triangle winding for mirrored geometry.
function copyIndices(geo, mt, I, i, v) {
  const a = geo.index?.array,
    n = a ? geo.index.count : geo.attributes.position.count;
  if (mt.determinant() < 0)
    for (let j = 0; j < n; j++) {
      const q = j - (j % 3) + 2 - (j % 3);
      I[i + j] = v + (a ? a[q] : q);
    }
  else if (a) for (let j = 0; j < n; j++) I[i + j] = v + a[j];
  else for (let j = 0; j < n; j++) I[i + j] = v + j;
  return i + n;
}

// Keep the worker URL relative to this entry point.
const requestSimplification = (meshes, batch) =>
  requestLod(new URL('../workers/lod-worker.js', import.meta.url), meshes, batch);

/* Multi-draw meshes */
// Three.js normally reads one matrix per range. These ranges have identity matrices, so custom shaders skip the lookup.
const IDENTITY_MATRIX_TEXTURE = new T.DataTexture(
    new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]),
    4,
    1,
    T.RGBAFormat,
    T.FloatType,
  ),
  DRAW_ID_TEXTURE = new T.DataTexture(
    new Uint32Array(4096),
    64,
    64,
    T.RedIntegerFormat,
    T.UnsignedIntType,
  );
IDENTITY_MATRIX_TEXTURE.needsUpdate = DRAW_ID_TEXTURE.needsUpdate = true;
// Each wall and its attached objects share a vertical transform. The vertex attribute aCam.zw encodes its texture slot.
const alturas = { value: null };
export const criaAlturas = (muros) => {
  const t = new T.DataTexture(
    new Float32Array(muros.length * 2 + 2).fill(0),
    muros.length + 1,
    1,
    T.RGFormat,
    T.FloatType,
  );
  t.image.data[0] = 1;
  t.needsUpdate = true;
  return t;
};
export function poeAlturas(t, muros) {
  const d = t.image.data;
  let mudou = false;
  for (let i = 0, j = 2; i < muros.length; i++, j += 2) {
    const { scale, position } = muros[i].g,
      s = Math.fround(scale.y),
      y = Math.fround(position.y);
    if (d[j] !== s || d[j + 1] !== y) {
      d[j] = s;
      d[j + 1] = y;
      mudou = true;
    }
  }
  if (mudou) t.needsUpdate = true;
  alturas.value = t;
}
export const semLote = (s) => {
  s.uniforms.uAlturas = alturas;
  s.vertexShader = s.vertexShader
    .replace(
      '#include <batching_pars_vertex>',
      'attribute vec4 aCam; uniform highp sampler2D uAlturas;',
    )
    .replace(
      '#include <batching_vertex>',
      'mat4 batchingMatrix=mat4(1.); vec2 altura=texelFetch(uAlturas,ivec2(int(aCam.z+aCam.w*256.+.5),0),0).rg;',
    )
    .replace(
      '#include <beginnormal_vertex>',
      '#include <beginnormal_vertex>\nobjectNormal.y/=max(altura.x,.001);',
    )
    .replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\ntransformed.y=transformed.y*altura.x+altura.y;',
    );
};
const depthMaterial = new T.MeshDepthMaterial();
depthMaterial.onBeforeCompile = semLote;
depthMaterial.customProgramCacheKey = () => 'faixas_fundo';
// Control the maximum visible error and minimum projected object size in pixels.
export const AJUSTE = { erro: 0.35, erroSombra: 1, menor: 2, nivel: null };
const mvp = new T.Matrix4(),
  mv = new T.Matrix4(),
  frustum = new T.Frustum();

// Project the full object bounds onto the wall's midplane along parallel camera rays.
// All coordinates are floor-local. If any corner might be visible, keep the object.
export function tapado(p, paredes, dx, dy, dz) {
  const [x0, z0, x1, z1] = p.chao;
  for (const m of paredes) {
    const eixo = m.eixo,
      normal = eixo ? dx : dz;
    if (Math.abs(normal) < 0.01) continue;
    const plano = (m.r[1 - eixo] + m.r[3 - eixo]) / 2;
    const t0 = (plano - (eixo ? x0 : z0)) / normal,
      t1 = (plano - (eixo ? x1 : z1)) / normal;
    const perto = Math.min(t0, t1),
      longe = Math.max(t0, t1);
    if (perto <= 0.02 || p.y1 + longe * dy >= m.H - 0.02 || p.y0 + perto * dy < 0.02) continue;
    const d = eixo ? dz : dx;
    const a = p.chao[eixo] + Math.min(perto * d, longe * d) - 0.02;
    const b = p.chao[eixo + 2] + Math.max(perto * d, longe * d) + 0.02;
    if (a < m.r[eixo] || b > m.r[eixo + 2]) continue;
    const s = m.deslize[eixo];
    if (!m.vaos.some((v) => b >= v[0] + s && a <= v[1] + s)) return true;
  }
  return false;
}

export class Faixas extends T.Mesh {
  // Parts are in index-buffer order. Wall records expose their Three.js group as g.
  constructor(geo, mat, partes, muros) {
    super(geo, mat);
    const n = partes.length;
    Object.assign(this, {
      isBatchedMesh: true,
      _matricesTexture: IDENTITY_MATRIX_TEXTURE,
      _indirectTexture: DRAW_ID_TEXTURE,
      _colorsTexture: null,
      colorTexture: null,
      _multiDrawInstances: null,
      _multiDrawStarts: new Int32Array(n),
      _multiDrawCounts: new Int32Array(n),
      _multiDrawCount: 0,
      partes,
      muros,
      niveis: 1,
      nivel: new Int8Array(n),
      fora: new Uint8Array(n),
      vivos: new Uint8Array(muros.length + 1),
    });
    this.frustumCulled = false;
    this.matrixAutoUpdate = false;
    this.customDepthMaterial = depthMaterial;
    this.raycast = () => {};
    this.muro = Int16Array.from(partes, (p) => p.muro);
    this.x = new Float32Array(n * 4);
    partes.forEach((p, i) => this.x.set(p.esfera, i * 4));
    this.erro = new Float32Array(n);
    this.ini = Uint32Array.from(partes, (p) => p.i0);
    this.qtd = Uint32Array.from(partes, (p) => p.n);
    // Group adjacent ranges for front-to-back drawing.
    this.blocos = [];
    partes.forEach((p, i) => {
      const b = this.blocos.at(-1);
      if (b?.cel === p.cel) b.b = i + 1;
      else this.blocos.push({ cel: p.cel, a: i, b: i + 1, z: 0 });
    });
  }
  oculta(e) {
    const M = this.paredes;
    if (!M || M.pedido || !M.g.visible || e[6] <= 0) return null;
    const dx = Math.fround(e[2]),
      dy = Math.fround(e[6]),
      dz = Math.fround(e[10]),
      versao = M.capas.instanceMatrix.version;
    if (this.dx === dx && this.dy === dy && this.dz === dz && this.versao === versao)
      return this.ocultas;
    // Draw all ranges until the camera direction stabilizes.
    if (this.dx !== dx || this.dy !== dy || this.dz !== dz) {
      this.dx = dx;
      this.dy = dy;
      this.dz = dz;
      this.versao = -1;
      return null;
    }
    this.versao = versao;
    const paredes = M.fixos.flatMap((w) => (w.v === 1 && w.objs?.[0]?.o.visible ? w.paredes : []));
    this.ocultas = Uint8Array.from(
      this.partes,
      (p) => p.muro < 0 && p.y0 >= -0.01 && tapado(p, paredes, dx, dy, dz),
    );
    return this.ocultas;
  }
  onBeforeRender(R, cena, cam) {
    this.escolhe(R, cam, false);
  }
  onBeforeShadow(R, o, cam, luz) {
    this.escolhe(R, luz, true);
  }
  escolhe(R, cam, sombra) {
    const {
        partes,
        x,
        nivel,
        niveis: L,
        erro,
        ini,
        qtd,
        muro,
        muros,
        vivos,
        fora,
        _multiDrawStarts: S,
        _multiDrawCounts: C,
      } = this,
      n = partes.length,
      tl = R.getRenderTarget(),
      pe = cam.projectionMatrix.elements,
      orto = !!cam.isOrthographicCamera,
      principal = !sombra && cam === AJUSTE.camera,
      px = ((tl && !principal ? tl.height : R.domElement.height) * pe[5]) / 2,
      vistas = principal ? roomVisibility : null;
    mv.multiplyMatrices(cam.matrixWorldInverse, this.matrixWorld);
    mvp.multiplyMatrices(cam.projectionMatrix, mv);
    frustum.setFromProjectionMatrix(mvp, R.coordinateSystem);
    const e = mv.elements,
      pl = frustum.planes,
      tol = (sombra ? AJUSTE.erroSombra : AJUSTE.erro) / px,
      menor = (sombra ? 1 : AJUSTE.menor) / px,
      by = this.geometry.index.array.BYTES_PER_ELEMENT;
    const ocultas = principal && orto ? this.oculta(e) : null;
    vivos[0] = 1;
    for (let i = 0; i < muros.length; i++) vivos[i + 1] = muros[i].g.visible ? 1 : 0;
    if (vistas && this.emSalas !== activeRooms) {
      this.emSalas = activeRooms;
      const w = this.matrixWorld.elements;
      for (const p of partes) {
        const [a, b, c, d] = p.chao;
        p.salas = activeRooms.flatMap(({ r }, j) =>
          c + w[12] > r[0] - 0.14 &&
          a + w[12] < r[2] + 0.14 &&
          d + w[14] > r[1] - 0.14 &&
          b + w[14] < r[3] + 0.14
            ? [j]
            : [],
        );
      }
    }
    for (const b of this.blocos) b.z = -(e[2] * x[b.a * 4] + e[10] * x[b.a * 4 + 2]);
    if (!sombra) this.blocos.sort((a, b) => a.z - b.z);
    let q = 0,
      fim = -1;
    for (const { a, b } of this.blocos)
      for (let i = a; i < b; i++) {
        if (!vivos[muro[i] + 1] || ocultas?.[i]) continue;
        const p = partes[i];
        if (sombra && !p.sombra) continue;
        if (vistas && p.salas.length && !p.salas.some((s) => vistas[s])) continue;
        const X = x[i * 4],
          Y = x[i * 4 + 1],
          Z = x[i * 4 + 2],
          r = x[i * 4 + 3];
        let dentro = true;
        for (let k = 0; k < 6; k++) {
          const t = pl[k],
            m = t.normal;
          if (m.x * X + m.y * Y + m.z * Z + t.constant < -r) {
            dentro = false;
            break;
          }
        }
        if (!dentro) continue;
        const longe = orto ? 1 : Math.max(cam.near, -(e[2] * X + e[6] * Y + e[10] * Z + e[14]) - r),
          u = tol * longe,
          d = (r * 2) / (menor * longe);
        if (principal) {
          if (d < (fora[i] ? 1.15 : 1)) {
            fora[i] = 1;
            continue;
          }
          fora[i] = 0;
        } else if (d < 1) continue;
        // Hysteresis prevents oscillation when switching to a coarser level.
        let l = 0;
        if (AJUSTE.nivel !== null) l = Math.min(L - 1, AJUSTE.nivel);
        else if (L > 1) {
          l = L - 1;
          while (l > 0 && erro[l * n + i] > u) l--;
          if (principal) {
            const v = nivel[i];
            if (l > v) {
              while (l > v && erro[l * n + i] > u * 0.8) l--;
            }
            nivel[i] = l;
          }
        }
        const c = qtd[l * n + i],
          j = ini[l * n + i];
        if (!c) continue;
        if (j === fim) C[q - 1] += c;
        else {
          S[q] = j * by;
          C[q++] = c;
        }
        fim = j + c;
      }
    this._multiDrawCount = q;
  }
  // The worker already has the simplified meshes. Send the ranges and copy the
  // original indices so the renderer can keep drawing while the worker runs.
  refina() {
    const bloco = {
      partes: this.partes.map((p) => p.l),
      ini: this.ini,
      qtd: this.qtd,
      velha: this.geometry.index.array,
    };
    return requestSimplification(null, bloco);
  }
  aplica(r) {
    if (!r) return;
    if (r.I) this.geometry.setIndex(new T.BufferAttribute(r.I, 1));
    Object.assign(this, { erro: r.erro, ini: r.ini, qtd: r.qtd, niveis: r.niveis });
    this.nivel.fill(0);
  }
}

/* Floor batching */
const u16 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535),
  i16 = (v) => Math.round(Math.min(1, Math.max(-1, v)) * 32767),
  MAX_16_BIT_VERTICES = 65535;
// Source records contain a mesh, its wall index (-1 for independent geometry), and a material layer.
// The generator yields between batches. The result's pede() sends one group of meshes to the worker.
export function* fundeAndar(originais, muros, mat) {
  const lados = new Map();
  for (const { o, muro, camada } of originais) {
    const geo = o.geometry,
      lado = o.material.side;
    if (!lados.has(lado)) lados.set(lado, new Map());
    const L = lados.get(lado),
      n = geo.junta ? 0 : geo.attributes.position.count;
    for (const f of geo.junta?.fontes || [
      { geo, mt: new T.Matrix4(), nv: n, ni: geo.index?.count ?? n, dono: o },
    ]) {
      const k = muro + '|' + f.dono?.uuid + (o.castShadow ? 's' : ''),
        e = f.mt.elements;
      let p = L.get(k);
      if (!p)
        L.set(
          k,
          (p = {
            muro,
            cel: Math.floor(e[12] / 4) * 100 + Math.floor(e[14] / 4),
            sombra: o.castShadow,
            l: [],
            nv: 0,
            ni: 0,
          }),
        );
      p.l.push({ f, m: o.material, camada });
      p.nv += f.nv;
      p.ni += f.ni;
    }
  }
  yield;
  const malhas = [],
    faltam = new Map();
  for (const [lado, L] of lados) {
    // Sort by cell and wall to keep common draw ranges adjacent. Prefer batches that fit 16-bit indices.
    const blocos = [];
    for (const p of [...L.values()].sort(
      (a, b) => a.cel - b.cel || a.muro - b.muro || b.ni - a.ni,
    )) {
      let b = blocos.at(-1);
      if (!b || b.nv + p.nv > MAX_16_BIT_VERTICES) blocos.push((b = { l: [], nv: 0, ni: 0 }));
      b.l.push(p);
      b.nv += p.nv;
      b.ni += p.ni;
    }
    for (const { l: partes, nv: n, ni } of blocos) {
      const P = new Float32Array(n * 3),
        N = new Int16Array(n * 4),
        U = new Float32Array(n * 2),
        c = new Uint16Array(n * 4),
        a = new Uint8Array(n * 4),
        I = n > MAX_16_BIT_VERTICES ? new Uint32Array(ni) : new Uint16Array(ni);
      let v = 0,
        i = 0;
      for (const p of partes) {
        const i0 = i,
          l = [];
        let x0 = 1e9,
          y0 = 1e9,
          z0 = 1e9,
          x1 = -1e9,
          y1 = -1e9,
          z1 = -1e9;
        for (const { f, m, camada } of p.l) {
          const A = f.geo.attributes,
            q = floatArray(A.position, 3),
            M = floatArray(A.normal, 3),
            uv = A.uv && floatArray(A.uv, 2),
            e = f.mt.elements,
            v0 = v,
            ii = i;
          nm.getNormalMatrix(f.mt);
          const s = nm.elements;
          const r = u16(m.color.r),
            g = u16(m.color.g),
            b = u16(m.color.b),
            as = u16(m.roughness),
            me = Math.round(m.metalness * 255);
          for (let j = 0, d = v * 3, w = v * 4; j < q.length; j += 3, d += 3, w += 4) {
            const x = q[j],
              y = q[j + 1],
              z = q[j + 2],
              X = (P[d] = e[0] * x + e[4] * y + e[8] * z + e[12]),
              Y = (P[d + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]),
              Z = (P[d + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]);
            if (X < x0) x0 = X;
            if (X > x1) x1 = X;
            if (Y < y0) y0 = Y;
            if (Y > y1) y1 = Y;
            if (Z < z0) z0 = Z;
            if (Z > z1) z1 = Z;
            const t = M[j],
              u = M[j + 1],
              o = M[j + 2],
              nx = s[0] * t + s[3] * u + s[6] * o,
              ny = s[1] * t + s[4] * u + s[7] * o,
              nz = s[2] * t + s[5] * u + s[8] * o,
              k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
            N[w] = i16(nx * k);
            N[w + 1] = i16(ny * k);
            N[w + 2] = i16(nz * k);
            c[w] = r;
            c[w + 1] = g;
            c[w + 2] = b;
            c[w + 3] = as;
            a[w] = camada;
            a[w + 1] = me;
            a[w + 2] = (p.muro + 1) & 255;
            a[w + 3] = (p.muro + 1) >> 8;
          }
          if (uv && camada) U.set(uv, v * 2);
          i = copyIndices(f.geo, f.mt, I, i, v);
          v += f.nv;
          const k = f.k && f.ni > 120 && f.mt.determinant() > 0 ? f.k : null;
          l.push({ k, v0, i0: ii, n: i - ii });
          if (k && !hasSimplifiedMesh(k) && !faltam.has(k))
            faltam.set(k, {
              k,
              P: q,
              N: M,
              U: uv || new Float32Array(f.nv * 2),
              I: f.geo.index ? f.geo.index.array : Uint32Array.from({ length: f.ni }, (_, j) => j),
            });
          yield;
        }
        Object.assign(p, {
          l,
          i0,
          y0,
          y1,
          n: i - i0,
          esfera: [
            (x0 + x1) / 2,
            (y0 + y1) / 2,
            (z0 + z1) / 2,
            Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2,
          ],
          chao: [x0, z0, x1, z1],
          salas: [],
        });
      }
      const geo = new T.BufferGeometry();
      for (const [k, x, m, norma] of [
        ['position', P, 3],
        ['normal', N, 4, true],
        ['color', c, 4, true],
        ['aUv', U, 2],
        ['aCam', a, 4],
      ])
        geo.setAttribute(k, new T.BufferAttribute(x, m, !!norma));
      geo.setIndex(new T.BufferAttribute(I, 1));
      geo.boundingSphere = new T.Sphere(new T.Vector3(...partes[0].esfera), 100);
      const o = new Faixas(geo, mat(lado), partes, muros);
      o.castShadow = partes.some((p) => p.sombra);
      o.receiveShadow = true;
      malhas.push(o);
      yield;
    }
  }
  const fila = [...faltam.values()];
  return {
    malhas,
    pede() {
      if (!fila.length) return null;
      const l = [];
      for (let n = 0; fila.length && n < 3e4;) {
        const m = fila.pop();
        l.push(m);
        n += m.P.length / 3;
      }
      return requestSimplification(l);
    },
  };
}

/* Room visibility */
// Horizontal field of view as [right, left] direction vectors.
const viewCorner = new T.Vector3();
export function campo(cam) {
  const l = [
      [-1.05, -1],
      [-1.05, 1],
      [1.05, -1],
      [1.05, 1],
    ].map(([x, y]) => {
      viewCorner.set(x, y, 0.5).unproject(cam).sub(cam.position);
      return [viewCorner.x, viewCorner.z];
    }),
    cruz = (a, b) => a[0] * b[1] - a[1] * b[0];
  viewCorner.set(0, 0, 0.5).unproject(cam).sub(cam.position);
  const m = [viewCorner.x, viewCorner.z];
  if (l.some((a) => a[0] * m[0] + a[1] * m[1] <= 0)) return null;
  l.sort(
    (a, b) => cruz(m, a) / (a[0] * m[0] + a[1] * m[1]) - cruz(m, b) / (b[0] * m[0] + b[1] * m[1]),
  );
  return [l[0], l[3]]; // Near-vertical views can see all directions.
}

// Below wall height, narrow the horizontal view as it passes through doors, windows and hidden walls.
// Rooms carry floor bounds in r; openings carry position, rotation and width. Hidden wall keys have the form m:<room ID>:<rotation>.
// Return room visibility flags, or null when all rooms should draw.
export function comodosVisiveis(
  rooms,
  openings,
  cameraPosition,
  floorY,
  hiddenWalls,
  fieldOfView = null,
) {
  if (cameraPosition.y > floorY + 2.6) return null;
  const n = rooms.length,
    findRoom = (x, z, f = 0.02) =>
      rooms.findIndex(({ r }) => x > r[0] - f && x < r[2] + f && z > r[1] - f && z < r[3] + f),
    cameraRoom = findRoom(cameraPosition.x, cameraPosition.z, 0.05);
  if (cameraRoom < 0) return null;
  const portals = Array.from({ length: n + 1 }, () => []),
    connect = (a, b, s) => {
      if (a === b) return;
      portals[a < 0 ? n : a].push([b < 0 ? n : b, s]);
      portals[b < 0 ? n : b].push([a < 0 ? n : a, s]);
    }; // The last node represents the exterior.
  for (const { x, z, giro, L } of openings) {
    const v = giro % 180 !== 0,
      m = L / 2 + 0.12,
      nx = v ? 0.35 : 0,
      nz = v ? 0 : 0.35;
    connect(
      findRoom(x + nx, z + nz),
      findRoom(x - nx, z - nz),
      v ? [x, z - m, x, z + m] : [x - m, z, x + m, z],
    );
  }
  for (const k of hiddenWalls) {
    const [, id, g] = k.split(':'),
      a = rooms.findIndex((s) => s.id === id);
    if (a < 0) continue;
    const [x0, z0, x1, z1] = rooms[a].r,
      s = {
        0: [x0, z0, x1, z0],
        180: [x0, z1, x1, z1],
        90: [x0, z0, x0, z1],
        270: [x1, z0, x1, z1],
      }[g];
    if (!s) continue;
    connect(a, -1, s);
    rooms.forEach(({ r }, b) => {
      if (
        b !== a &&
        r[0] < s[2] + 0.3 &&
        r[2] > s[0] - 0.3 &&
        r[1] < s[3] + 0.3 &&
        r[3] > s[1] - 0.3
      )
        connect(a, b, s);
    });
  }
  const visible = new Uint8Array(n + 1),
    visits = Array.from(visible, () => []),
    cx = cameraPosition.x,
    cz = cameraPosition.z;
  let visitCount = 0;
  const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
  const nearPortal = ([a, b, c, d]) => {
    const u = c - a,
      v = d - b,
      t = Math.min(1, Math.max(0, ((cx - a) * u + (cz - b) * v) / (u * u + v * v || 1)));
    return Math.hypot(a + u * t - cx, b + v * t - cz) < 0.5;
  };
  const visit = (q, view, depth, outside) => {
    // The remaining field of view is [right, left], or null for all directions.
    visible[q] = 1;
    if (depth > 20 || ++visitCount > 3000) return;
    if (
      visits[q].some(
        (v) =>
          (outside || !v.outside) &&
          (!v.l || (view && view.every((p) => cross(v.l[0], p) >= 0 && cross(p, v.l[1]) >= 0))),
      )
    )
      return;
    visits[q].push({ l: view, outside }); // A previous visit covered this view.
    for (const [destination, s] of portals[q]) {
      if (destination === n && outside) continue;
      if (nearPortal(s)) {
        visit(destination, view, depth + 2, outside || destination === n);
        continue;
      }
      let p = [s[0] - cx, s[1] - cz],
        r = [s[2] - cx, s[3] - cz];
      if (view) {
        const [d, e] = view;
        let t0 = 0,
          t1 = 1;
        for (const [f0, f1] of [
          [cross(d, p), cross(d, r)],
          [cross(p, e), cross(r, e)],
        ]) {
          if (f0 < 0 && f1 < 0) {
            t0 = 2;
            break;
          }
          if (f0 < 0) t0 = Math.max(t0, f0 / (f0 - f1));
          else if (f1 < 0) t1 = Math.min(t1, f0 / (f0 - f1));
        }
        if (t0 >= t1) continue;
        const u = r[0] - p[0],
          v = r[1] - p[1];
        r = [p[0] + u * t1, p[1] + v * t1];
        p = [p[0] + u * t0, p[1] + v * t0];
      }
      const c = cross(p, r);
      visit(
        destination,
        Math.abs(c) < 1e-4 ? view : c > 0 ? [p, r] : [r, p],
        depth + 1,
        outside || destination === n,
      );
    }
  };
  visit(cameraRoom, fieldOfView, 0, false);
  return visitCount > 3000 ? null : visible;
}
let roomVisibility = null,
  activeRooms = null;
// Set the active room visibility once per frame.
export function poeVisiveis(rooms, visible) {
  activeRooms = rooms;
  roomVisibility = visible;
}
// Query visibility for scene objects outside the merged floor, such as doors, effects and lights.
export const visto = (x, z) => {
  if (!roomVisibility) return true;
  let insideRoom = false;
  for (let i = 0; i < activeRooms.length; i++) {
    const r = activeRooms[i].r;
    if (x > r[0] - 0.2 && x < r[2] + 0.2 && z > r[1] - 0.2 && z < r[3] + 0.2) {
      if (roomVisibility[i]) return true;
      insideRoom = true;
    }
  }
  return !insideRoom;
};

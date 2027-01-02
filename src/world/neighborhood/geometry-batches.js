import * as T from 'three';
import { isQuad, Peca, VIDROS, VERDES } from '../block-geometry.js';
import { clipGroup } from '../visibility.js';
import { CURB, GRASS, ROOF_TILE_COLORS, SLAB_COLORS } from './scenery.js';

const FINISHES = {
    calcada: ['#c6c1b5', '#cfc8ba #d3cdc0 #c9c3b6 #ddd6ca #e9e2d3 #efe8da'],
    asfalto: ['#55595d', '#8f9191'],
    telha: ['#c0663f', '#a65332 #3f7fb3 ' + ROOF_TILE_COLORS.join(' ')],
    janela: [VIDROS[1], VIDROS.join(' ')],
    grama: [GRASS, '#7f9f64 #88a36d'],
    carro: ['#c4c8cb', '#e9e9e6 #9aa0a5 #3a3e43 #24272b #b23a35 #34537e #d8d3c4'],
    vitrine: ['#2c363e', '#506674'],
    faixa: ['#e2b84a', '#eceae3'],
    metal: [
      '#8d9296',
      '#f4f4f1 #d6d5ce #b7b6ae #6f7a80 #8c9195 #dfe1df #e4e6e4 #4f7fb0 #f3f2ee #5d6b62 #f4f2ec #d5574b #e9b441 #6b7b85 #33373a #e8ecef #b9bdc0 #1d1f21 #f3efdc #a32b28 #fbfaf6 #d9dcdc #c9c8c2 #9c9b95 #b7c4ca #8fa1aa #aebcc3',
    ],
    piso: [
      CURB,
      '#6f6357 #f3f1ea #dbb98a #b4b1a9 #c6c3ba #b5ad9c #cbc4b4 #a9a69d #c9bfae #f2efe8 #7b6a58 #a8434a #7d8a55 #3f8a63 #3f6fa3 ' +
        SLAB_COLORS.join(' '),
    ],
    natural: [VERDES[0][0], VERDES.flat().join(' ') + ' #7a614c #93806a #7d6a55 #4db4cf #66c6dc'],
    folha: [null],
    vidro: ['#9db3a5/vidro'],
    reboco: ['#e6e1d6'],
  },
  FINISH_BY_COLOR = new Map(
    Object.entries(FINISHES).flatMap(([f, [a, b = '']]) => [a, ...b.split(' ')].map((c) => [c, f])),
  );
const getFinish = (cor, torre) => {
  const f = /vidro$/.test(cor)
    ? 'vidro'
    : /folha$/.test(cor)
      ? 'folha'
      : FINISH_BY_COLOR.get(cor) || 'reboco';
  return torre && (f === 'telha' || f === 'calcada') ? 'reboco' : f;
}; // Roof tile colors are plain paint on tower facades.
// Store the night-light palette in vertex alpha, which opaque pieces leave available.
const LIT_COLOR_ALPHA = { [VIDROS[0]]: 0.25, [VIDROS[3]]: 0.5, '#d9dcdc': 0.75 },
  nightLight = { value: 0 },
  baseMaterials = new Map(),
  batchMaterials = new Map(),
  liteMaterials = new Map();
let liteMode = false;
const material = (cor) => {
  if (!baseMaterials.has(cor)) {
    const P = new Peca();
    P.tri(cor, [0, 0, 0], [0, 0, 0], [0, 0, 0]);
    baseMaterials.set(cor, P.grupo('').children[0].material);
  }
  return baseMaterials.get(cor);
};
// Multi-draw requires a batched mesh. Its vertices already include each piece’s transform.
const disableShaderBatching = (s) => {
  s.vertexShader = '#undef USE_BATCHING\n' + s.vertexShader;
};
const depthMaterial = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
depthMaterial.onBeforeCompile = disableShaderBatching;
depthMaterial.customProgramCacheKey = () => 'bairro_sombra';
function getBatchMaterial(f) {
  let m = batchMaterials.get(f);
  if (m) return m;
  const [cor] = FINISHES[f],
    base = () => {
      const b = cor && material(cor);
      return b && Object.hasOwn(b, 'onBeforeCompile') && !b.onBeforeCompile.veg ? b : null;
    };
  m = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: f === 'vidro' ? 0.15 : 0.88,
    side: f === 'folha' ? T.DoubleSide : T.FrontSide,
    ...(f === 'vidro' && { transparent: true, opacity: 0.55 }),
  });
  m.name = 'bairro_' + f;
  m.onBeforeCompile = function (s, r) {
    (base()?.onBeforeCompile || T.Material.prototype.onBeforeCompile).call(this, s, r);
    disableShaderBatching(s);
    if (f !== 'janela' && f !== 'metal') return;
    s.uniforms.uAcesa = nightLight;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uAcesa;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\nif (vColor.a < .9) totalEmissiveRadiance += uAcesa * (vColor.a < .4 ? vec3(1., .571, .133) : vColor.a < .6 ? vec3(1., .738, .342) : vec3(1., .871, .578));',
      );
  };
  m.customProgramCacheKey = function () {
    return (
      'bairro' +
      (f === 'janela' || f === 'metal' ? f : '') +
      (base()?.customProgramCacheKey.call(this) || '')
    );
  };
  m.userData.base = base;
  m.userData.era = base()?.onBeforeCompile;
  batchMaterials.set(f, m);
  return m;
}

function getSceneMaterial(finish) {
  // Keep translucent glass and the vertex-alpha night lighting on their existing shaders.
  if (!liteMode || finish === 'vidro' || finish === 'janela' || finish === 'metal')
    return getBatchMaterial(finish);
  if (!liteMaterials.has(finish)) {
    const material = new T.MeshLambertMaterial({
      vertexColors: true,
      side: finish === 'folha' ? T.DoubleSide : T.FrontSide,
    });
    material.name = `bairro_lite_${finish}`;
    material.onBeforeCompile = disableShaderBatching;
    liteMaterials.set(finish, material);
  }
  return liteMaterials.get(finish);
}

function updateSceneMaterial(mesh, finish) {
  const material = getSceneMaterial(finish);
  const clipped = mesh.userData.inteiro && mesh.material;
  if ((mesh.userData.inteiro || mesh.material) === material) return;
  delete mesh.userData.inteiro;
  mesh.material = material;
  if (clipped?.clippingPlanes)
    clipGroup(mesh, clipped.clipIntersection ? clipped.clippingPlanes : clipped.clippingPlanes[0]);
}

export function setNeighborhoodLiteMaterials(neighborhood, active) {
  liteMode = active;
  if (!neighborhood) return;
  for (const batch of neighborhood.batches.values()) updateSceneMaterial(batch.o, batch.finish);
  for (const mesh of neighborhood.grupo.aberta.children)
    updateSceneMaterial(mesh, mesh.userData.lote.finish);
}

/* ---------- Batch memory and draw ranges ---------- */
class FreeRanges {
  // Free buffer intervals, kept in ascending order.
  constructor() {
    this.l = [];
    this.fim = 0;
  }
  allocate(n) {
    for (let i = 0; i < this.l.length; i++) {
      const t = this.l[i];
      if (t[1] < n) continue;
      const a = t[0];
      t[0] += n;
      t[1] -= n;
      if (!t[1]) this.l.splice(i, 1);
      return a;
    }
    return -1;
  }
  release(a, n) {
    let i = 0;
    while (i < this.l.length && this.l[i][0] < a) i++;
    this.l.splice(i, 0, [a, n]);
    const u = this.l[i + 1],
      t = this.l[i],
      v = this.l[i - 1];
    if (u && t[0] + t[1] === u[0]) {
      t[1] += u[1];
      this.l.splice(i + 1, 1);
    }
    if (v && v[0] + v[1] === t[0]) {
      v[1] += t[1];
      this.l.splice(i, 1);
    }
  }
  grow(n) {
    this.release(this.fim, n - this.fim);
    this.fim = n;
  }
}
const VERTEX_ATTRIBUTES = [
    ['position', Float32Array, 3],
    ['normal', Int16Array, 4],
    ['color', Uint16Array, 4],
    ['aQ', Float32Array, 4],
  ],
  createDrawRanges = (n) => ({ de: new Int32Array(n), quanto: new Int32Array(n), n: 0 });
function createBatchMesh(nome, m) {
  const o = new T.Mesh(new T.BufferGeometry(), m);
  Object.assign(o, {
    name: nome,
    isBatchedMesh: true,
    _multiDrawInstances: null,
    _multiDrawStarts: null,
    _multiDrawCounts: null,
    _multiDrawCount: 0,
    _colorsTexture: null,
    colorTexture: null,
    frustumCulled: false,
    matrixAutoUpdate: false,
    receiveShadow: true,
    castShadow: m.name !== 'bairro_vidro',
    customDepthMaterial: depthMaterial,
  });
  o.raycast = () => {};
  return o;
}
class GeometryBatch {
  constructor(nome, f) {
    this.finish = f;
    this.v = new FreeRanges();
    this.i = new FreeRanges();
    this.a = {};
    this.partes = 0;
    this.vista = createDrawRanges(64);
    this.luz = createDrawRanges(64);
    this.o = createBatchMesh(nome, getSceneMaterial(f));
    this.atrs = VERTEX_ATTRIBUTES.filter(
      ([k]) => k !== 'aQ' || !['natural', 'folha', 'vidro'].includes(f),
    );
  }
  reserve(nv, ni) {
    if (nv <= this.v.fim && ni <= this.i.fim) return;
    nv = Math.max(nv, this.v.fim);
    ni = Math.max(ni, this.i.fim);
    const g = new T.BufferGeometry();
    for (const [k, V, n] of this.atrs) {
      const a = new V(nv * n);
      if (this.a[k]) a.set(this.a[k]);
      this.a[k] = a;
      g.setAttribute(k, new T.BufferAttribute(a, n, V !== Float32Array));
    }
    const x = new Uint32Array(ni);
    if (this.x) x.set(this.x);
    this.x = x;
    g.setIndex(new T.BufferAttribute(x, 1));
    g.boundingSphere = new T.Sphere();
    for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(a.clearUpdateRanges);
    if (nv > this.v.fim) this.v.grow(nv);
    if (ni > this.i.fim) this.i.grow(ni);
    this.o.geometry.dispose();
    this.o.geometry = g;
  }
  allocate(nv, ni) {
    let v = this.v.allocate(nv);
    if (v < 0) {
      this.reserve(Math.ceil(this.v.fim * 1.5) + nv, 0);
      v = this.v.allocate(nv);
    }
    let i = this.i.allocate(ni);
    if (i < 0) {
      this.reserve(0, Math.ceil(this.i.fim * 1.5) + ni);
      i = this.i.allocate(ni);
    }
    this.partes++;
    return { l: this, v, nv, i, ni };
  }
  release(p) {
    this.v.release(p.v, p.nv);
    this.i.release(p.i, p.ni);
    this.partes--;
  }
  upload(p) {
    const g = this.o.geometry;
    for (const [k, , n] of this.atrs) {
      const a = g.attributes[k];
      a.addUpdateRange(p.v * n, p.nv * n);
      a.needsUpdate = true;
    }
    g.index.addUpdateRange(p.i, p.ni);
    g.index.needsUpdate = true;
  }
  ensureDrawCapacity() {
    for (const k of ['vista', 'luz'])
      if (this[k].de.length < this.partes) this[k] = createDrawRanges(this.partes + 64);
  }
}
const appendDrawRange = (f, p) => {
  const a = p.i * 4,
    n = f.n;
  if (n && f.de[n - 1] + f.quanto[n - 1] * 4 === a) f.quanto[n - 1] += p.ni;
  else {
    f.de[n] = a;
    f.quanto[n] = p.ni;
    f.n = n + 1;
  }
};
const u16 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535),
  vertexColor = new T.Color();
// Count vertices, storing two adjacent triangles as four vertices when they form a quad.
function countVertices(l) {
  let nv = 0,
    n = l.length / 3;
  for (let i = 0; i < n;)
    if (isQuad(l, i, n)) {
      nv += 4;
      i += 6;
    } else {
      nv += 3;
      i += 3;
    }
  return nv;
}
// Write triangles in scene coordinates (x, height, -y). aQ stores face-local coordinates, dimensions, and a window index for the material shader.
const FACE_VERTEX_ORDER = [0, 1, 2, 5];
function writeGeometry(p, v, x, l, cor, m, caixa) {
  const { a } = p.l,
    P = a.position,
    N = a.normal,
    K = a.color,
    Q = a.aQ,
    I = p.l.x,
    n = l.length / 3,
    janela = VIDROS.includes(cor);
  vertexColor.set(cor.split('/')[0]);
  const r = u16(vertexColor.r),
    g = u16(vertexColor.g),
    b = u16(vertexColor.b),
    alfa = u16(LIT_COLOR_ALPHA[cor] || 1),
    C = m ? Math.cos(m.a) : 1,
    S = m ? Math.sin(m.a) : 0,
    mx = m ? m.x : 0,
    mz = m ? -m.y : 0;
  for (let i = 0; i < n;) {
    const quad = isQuad(l, i, n),
      k = quad ? 4 : 3,
      o = i * 3,
      ax = l[o],
      ay = l[o + 1],
      az = l[o + 2];
    let ux = l[o + 3] - ax,
      uy = l[o + 4] - ay,
      uz = l[o + 5] - az;
    const ex = l[o + 6] - ax,
      ey = l[o + 7] - ay,
      ez = l[o + 8] - az,
      w = Math.hypot(ux, uy, uz) || 1;
    ux /= w;
    uy /= w;
    uz /= w;
    let nx = uy * ez - uz * ey,
      ny = uz * ex - ux * ez,
      nz = ux * ey - uy * ex;
    const L = Math.hypot(nx, ny, nz) || 1;
    nx /= L;
    ny /= L;
    nz /= L;
    const vx = ny * uz - nz * uy,
      vy = nz * ux - nx * uz,
      vz = nx * uy - ny * ux,
      n0 = Math.round((nx * C + nz * S) * 32767),
      n1 = Math.round(ny * 32767),
      n2 = Math.round((nz * C - nx * S) * 32767);
    let h = 0,
      s = 0;
    for (let j = 0; j < k; j++) {
      const c = (i + FACE_VERTEX_ORDER[j]) * 3,
        e = v + j,
        X = l[c],
        Y = l[c + 1],
        Z = l[c + 2],
        A = X * C + Z * S + mx,
        B = Z * C - X * S + mz;
      P[e * 3] = A;
      P[e * 3 + 1] = Y;
      P[e * 3 + 2] = B;
      if (A < caixa.x0) caixa.x0 = A;
      if (A > caixa.x1) caixa.x1 = A;
      if (Y < caixa.y0) caixa.y0 = Y;
      if (Y > caixa.y1) caixa.y1 = Y;
      if (B < caixa.z0) caixa.z0 = B;
      if (B > caixa.z1) caixa.z1 = B;
      N[e * 4] = n0;
      N[e * 4 + 1] = n1;
      N[e * 4 + 2] = n2;
      K[e * 4] = r;
      K[e * 4 + 1] = g;
      K[e * 4 + 2] = b;
      K[e * 4 + 3] = alfa;
      if (Q) {
        Q[e * 4] = (X - ax) * ux + (Y - ay) * uy + (Z - az) * uz;
        const q = (Q[e * 4 + 1] = (X - ax) * vx + (Y - ay) * vy + (Z - az) * vz);
        if (q > h) h = q;
      }
    }
    if (Q) {
      if (janela) {
        const A = P[v * 3],
          B = P[v * 3 + 2];
        s = Math.sin(A * 12.9898 + ay * 78.233 + B * 37.719) * 43758.5453;
        s = Math.floor((s - Math.floor(s)) * 1024) * 32;
      }
      for (let j = 0; j < k; j++) {
        Q[(v + j) * 4 + 2] = w + s;
        Q[(v + j) * 4 + 3] = quad ? h : -h;
      }
    }
    I[x++] = v;
    I[x++] = v + 1;
    I[x++] = v + 2;
    if (quad) {
      I[x++] = v;
      I[x++] = v + 2;
      I[x++] = v + 3;
    }
    v += k;
    i += quad ? 6 : 3;
  }
  return [v, x];
}
// Read geometry by color from either a piece or a built tower group.
const getColorGeometry = (P) =>
  P.v ? [...P.v] : P.children.map((m) => [m.material.name, m.geometry.attributes.position.array]);

export function refreshBatchMaterials() {
  for (const material of batchMaterials.values()) {
    const compile = material.userData.base()?.onBeforeCompile;
    if (compile !== material.userData.era) {
      material.userData.era = compile;
      material.needsUpdate = true;
    }
  }
}

export {
  GeometryBatch,
  nightLight,
  getFinish,
  createBatchMesh,
  appendDrawRange,
  countVertices,
  writeGeometry,
  getColorGeometry,
};

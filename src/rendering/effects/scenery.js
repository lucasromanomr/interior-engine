// Scenery includes street furniture, rooftop props, facades, and small scenes.
// Each kit piece is modeled once with vertex colors and instanced. Pieces with few copies are merged into one mesh.
// aSup holds roughness, metalness, emissive intensity (0 to 1 at night, 2 to 4 for traffic signals), and instance tint weight.
// aInst holds building index (0 for street), base height, traffic signal phase, and the size in meters used for distance culling (99 disables culling).
import * as T from 'three';
import { RoundedBoxGeometry } from '../../../vendor/RoundedBoxGeometry.js';
import { mergeVertices } from '../../../vendor/BufferGeometryUtils.js';

const PI = Math.PI,
  FLOOR_HEIGHT = 3,
  GROUND_FLOOR_HEIGHT = 3.4;
const IRON = '#2d3836',
  WOOD = '#a56c3c',
  LIGHT_WOOD = '#bd854f',
  GRAY = '#a9aeac',
  STAINLESS_STEEL = '#c3c9ca',
  BLACK = '#24272a',
  CREAM = '#efe8d6',
  LEAF_COLORS = ['#4f7f45', '#6a9a52', '#3f6d3e'];
function seededRandom(txt) {
  let h = 1779033703;
  for (const c of txt)
    ((h = Math.imul(h ^ c.charCodeAt(0), 3432918353)), (h = (h << 13) | (h >>> 19)));
  const n = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    n,
    de: (a, b) => a + n() * (b - a),
    um: (l) => l[Math.floor(n() * l.length)],
    chance: (p) => n() < p,
  };
}

/* Modeling */
// Weight normals by face area so large faces dominate and bevels only soften the edges.
function weightNormals(g, ang = 48) {
  const p = g.attributes.position,
    n = p.count / 3,
    F = [],
    em = new Map(),
    lim = Math.cos((ang * PI) / 180),
    a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    N = new Float32Array(p.count * 3),
    k = (i) =>
      `${Math.round(p.getX(i) * 5e3)},${Math.round(p.getY(i) * 5e3)},${Math.round(p.getZ(i) * 5e3)}`;
  for (let f = 0; f < n; f++) {
    a.fromBufferAttribute(p, f * 3);
    b.fromBufferAttribute(p, f * 3 + 1).sub(a);
    c.fromBufferAttribute(p, f * 3 + 2).sub(a);
    const v = b.clone().cross(c),
      l = v.length();
    F.push({ v, u: v.clone().divideScalar(l || 1) });
    for (let j = 0; j < 3; j++) {
      const q = k(f * 3 + j);
      em.has(q) ? em.get(q).push(f) : em.set(q, [f]);
    }
  }
  for (let i = 0; i < p.count; i++) {
    const eu = F[(i / 3) | 0].u;
    a.set(0, 0, 0);
    for (const f of em.get(k(i))) if (F[f].u.dot(eu) > lim) a.add(F[f].v);
    if (a.lengthSq() < 1e-20) a.copy(eu);
    a.normalize().toArray(N, i * 3);
  }
  g.setAttribute('normal', new T.BufferAttribute(N, 3));
}
// A 44-triangle beveled box for thin parts.
function beveledBox(w, h, d, c) {
  const m = [w / 2, h / 2, d / 2],
    P = [],
    p = (ax, s) => new T.Vector3(...s.map((v, i) => v * (m[i] - (i === ax ? 0 : c)))),
    face = (...q) => {
      const n = q[1].clone().sub(q[0]).cross(q[2].clone().sub(q[0]));
      if (n.dot(q[0]) < 0) q.reverse();
      for (let i = 1; i + 1 < q.length; i++)
        P.push(...q[0].toArray(), ...q[i].toArray(), ...q[i + 1].toArray());
    },
    S = [-1, 1];
  const mk = (o) => [0, 1, 2].map((i) => o[i]);
  for (const a of [0, 1, 2]) {
    const b = (a + 1) % 3,
      e = (a + 2) % 3;
    for (const s of S) {
      face(
        ...[
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].map(([i, j]) => p(a, mk({ [a]: s, [b]: i, [e]: j }))),
      );
      for (const t of S)
        face(
          p(a, mk({ [a]: s, [b]: t, [e]: -1 })),
          p(a, mk({ [a]: s, [b]: t, [e]: 1 })),
          p(b, mk({ [a]: s, [b]: t, [e]: 1 })),
          p(b, mk({ [a]: s, [b]: t, [e]: -1 })),
        );
    }
  }
  for (const x of S)
    for (const y of S) for (const z of S) face(...[0, 1, 2].map((i) => p(i, [x, y, z])));
  return new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(P, 3));
}
const V = (p) => new T.Vector3(...p),
  EU = new T.Euler(),
  QT = new T.Quaternion(),
  VS = new T.Vector3(),
  colorScratch = new T.Color();
class Kit {
  constructor() {
    this.o = [];
    this.v = [];
    this.d = [];
  }
  place(
    em,
    g,
    cor,
    pos = [0, 0, 0],
    { rx = 0, ry = 0, rz = 0, e = 1, r = 0.8, m = 0, b = 0, t = 0, ang } = {},
  ) {
    if (g.index) g = g.toNonIndexed();
    g.applyMatrix4(
      new T.Matrix4().compose(
        V(pos),
        QT.setFromEuler(EU.set(rx, ry, rz)),
        Array.isArray(e) ? VS.set(...e) : VS.set(e, e, e),
      ),
    );
    if (em !== 'd') weightNormals(g, ang);
    colorScratch.set(cor);
    const n = g.attributes.position.count,
      C = new Float32Array(n * 3),
      A = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      colorScratch.toArray(C, i * 3);
      A.set([r, m, b, t], i * 4);
    }
    g.setAttribute('color', new T.BufferAttribute(C, 3));
    g.setAttribute('aSup', new T.BufferAttribute(A, 4));
    if (em !== 'd') g.deleteAttribute('uv');
    g.morphAttributes = {};
    this[em].push(g);
    return this;
  }
  b(cor, [w, h, d], pos, o = {}) {
    const k = Math.min(w, h, d),
      c = o.c ?? Math.min(0.03, k * 0.28);
    return this.place(
      o.em || 'o',
      o.g
        ? new RoundedBoxGeometry(w, h, d, 1, o.c ?? Math.min(0.06, k * 0.3))
        : beveledBox(w, h, d, c),
      cor,
      pos,
      o,
    );
  }
  l(cor, perfil, pos, o = {}) {
    return this.place(
      o.em || 'o',
      new T.LatheGeometry(
        perfil.map((p) => new T.Vector2(...p)),
        o.n || 12,
        o.f0 || 0,
        o.f1 || PI * 2,
      ),
      cor,
      pos,
      o,
    );
  }
  c(cor, r0, r1, h, pos, o = {}) {
    const q = Math.min(0.02, r0 * 0.3, h * 0.3);
    return this.l(
      cor,
      [
        [0, 0],
        [r0 - q, 0],
        [r0, q],
        [r1, h - q],
        [Math.max(0.001, r1 - q), h],
        [0, h],
      ],
      pos,
      o,
    );
  }
  // Straight rod between two points.
  h(cor, a, b, r, o = {}) {
    const A = V(a),
      D = V(b).sub(A),
      l = D.length(),
      g = new T.CylinderGeometry(r, r, l, o.n || 6, 1);
    g.translate(0, l / 2, 0);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), D.normalize()));
    return this.place('o', g, cor, a, o);
  }
  t(cor, pts, r, o = {}) {
    return this.place(
      'o',
      new T.TubeGeometry(
        new T.CatmullRomCurve3(pts.map(V), !!o.fecha),
        o.s || pts.length * 3,
        r,
        o.n || 6,
        !!o.fecha,
      ),
      cor,
      [0, 0, 0],
      o,
    );
  }
  e(cor, pts, fundo, pos, o = {}) {
    const c = o.c ?? 0.015,
      g = new T.ExtrudeGeometry(new T.Shape(pts.map((p) => new T.Vector2(...p))), {
        depth: fundo - 2 * c,
        bevelEnabled: true,
        bevelSize: c,
        bevelThickness: c,
        bevelOffset: -c,
        bevelSegments: 1,
        curveSegments: 4,
      });
    g.translate(0, 0, -fundo / 2 + c);
    return this.place('o', g, cor, pos, o);
  }
  // Foliage cluster.
  f(cor, r, pos, o = {}) {
    const g = new T.IcosahedronGeometry(r, o.d ?? 1),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k =
          1 +
          0.2 *
            Math.sin((x / r) * 5.1 + pos[0] * 9) *
            Math.cos((z / r) * 4.3 + (y / r) * 3.7 + pos[2] * 7);
      p.setXYZ(i, x * k, y * k, z * k);
    }
    return this.place('o', g, cor, pos, { r: 0.95, ang: 62, ...o });
  }
  ring(cor, R, r, pos, o = {}) {
    return this.place('o', new T.TorusGeometry(R, r, o.nr || 5, o.nt || 16), cor, pos, {
      ang: 80,
      ...o,
    });
  }
  // Atlas image on a plane facing +z.
  g(cel, [w, h], pos, o = {}) {
    const g = o.arco
        ? new T.CylinderGeometry(o.arco, o.arco, h, 6, 1, true, -w / 2 / o.arco, w / o.arco)
        : new T.PlaneGeometry(w, h),
      uv = g.attributes.uv,
      [a, b, c, d] = o.uv || [0, 0, 1, 1];
    for (let i = 0; i < uv.count; i++)
      uv.setXY(
        i,
        ((cel % 4) + 0.01 + 0.98 * (a + (c - a) * uv.getX(i))) / 4,
        1 - ((cel >> 2) + 0.99 - 0.98 * (b + (d - b) * uv.getY(i))) / 4,
      );
    return this.place('d', g, '#ffffff', pos, { r: 0.7, ...o });
  }
}
function mergeGeometry(l, uv) {
  if (!l.length) return null;
  const g = new T.BufferGeometry();
  for (const [k, n] of [
    ['position', 3],
    ['normal', 3],
    ['color', 3],
    ['aSup', 4],
    ...(uv ? [['uv', 2]] : []),
  ]) {
    const A = new Float32Array(l.reduce((s, x) => s + x.attributes[k].array.length, 0));
    let i = 0;
    for (const x of l) {
      A.set(x.attributes[k].array, i);
      i += x.attributes[k].array.length;
    }
    g.setAttribute(k, new T.BufferAttribute(A, n));
  }
  return mergeVertices(g, 1e-4);
}

/* Image atlas for signs, posters, magazines, and pavement markings */
function atlas() {
  const c = document.createElement('canvas');
  c.width = c.height = 1024;
  const x = c.getContext('2d'),
    R = seededRandom('atlas');
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const cel = (i, f) => {
      x.save();
      x.translate((i % 4) * 256, (i >> 2) * 256);
      x.beginPath();
      x.rect(0, 0, 256, 256);
      x.clip();
      f();
      x.restore();
    },
    r = (cor, a, b, w, h) => {
      x.fillStyle = cor;
      x.fillRect(a, b, w, h);
    },
    t = (cor, s, a, b, px, w = 240, peso = 800) => {
      x.fillStyle = cor;
      x.font = `${peso} ${px}px system-ui, sans-serif`;
      x.fillText(s, a, b, w);
    },
    o = (cor, a, b, q) => {
      x.fillStyle = cor;
      x.beginPath();
      x.arc(a, b, q, 0, 7);
      x.fill();
    },
    linhas = (cor, a, b, w, n, d, h = 5) => {
      for (let i = 0; i < n; i++) r(cor, a, b + i * d, w * (i === n - 1 ? 0.6 : 1), h);
    };
  const gato = (cor, a, b, k) => {
    x.fillStyle = cor;
    x.beginPath();
    x.ellipse(a, b + 26 * k, 24 * k, 30 * k, 0, 0, 7);
    x.fill();
    o(cor, a, b - 12 * k, 20 * k);
    for (const s of [-1, 1]) {
      x.beginPath();
      x.moveTo(a + s * 19 * k, b - 16 * k);
      x.lineTo(a + s * 17 * k, b - 42 * k);
      x.lineTo(a + s * 4 * k, b - 28 * k);
      x.fill();
      o('#fff', a + s * 8 * k, b - 14 * k, 4 * k);
    }
  };
  const oito = (cor, q) => {
    x.fillStyle = cor;
    x.beginPath();
    for (let i = 0; i < 8; i++)
      x.lineTo(
        128 + Math.cos(PI / 8 + (i * PI) / 4) * q,
        128 + Math.sin(PI / 8 + (i * PI) / 4) * q,
      );
    x.fill();
  };
  cel(0, () => {
    oito('#fff', 136);
    oito('#c4262e', 124);
    t('#fff', 'PARE', 128, 134, 82, 190, 900);
  });
  cel(1, () => {
    ['Rua das Acácias', 'Av. do Mirante', 'Rua do Sossego', 'Rua da Feira'].forEach((s, i) => {
      r('#1c4f8f', 0, i * 64, 256, 64);
      r('#fff', 5, i * 64 + 5, 246, 54);
      r('#1c4f8f', 8, i * 64 + 8, 240, 48);
      t('#fff', s, 128, i * 64 + 33, 30, 226, 700);
    });
  });
  cel(2, () => {
    const g = x.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#f2a65a');
    g.addColorStop(0.6, '#d6455d');
    g.addColorStop(1, '#452a5e');
    x.fillStyle = g;
    x.fillRect(0, 0, 256, 256);
    o('#ffe9b8', 128, 104, 46);
    x.fillStyle = '#2b1b45';
    x.beginPath();
    x.moveTo(0, 190);
    x.lineTo(70, 120);
    x.lineTo(130, 180);
    x.lineTo(190, 134);
    x.lineTo(256, 196);
    x.lineTo(256, 256);
    x.lineTo(0, 256);
    x.fill();
    t('#fff', 'VERÃO NA SERRA', 128, 220, 28);
  });
  cel(3, () => {
    r('#fbf7ea', 0, 0, 256, 256);
    t('#b3282d', 'PROCURA-SE', 128, 30, 38);
    r('#d9d2bd', 58, 54, 140, 126);
    gato('#e08a3c', 128, 116, 1.15);
    t('#333', 'Mingau', 128, 202, 34);
    linhas('#777', 50, 226, 156, 2, 12);
  });
  cel(4, () => {
    r('#f3c53c', 0, 0, 256, 256);
    o('#e2543f', 128, 112, 84);
    t('#fff', 'SAMBA', 128, 100, 58);
    t('#fff', 'na praça', 128, 144, 34);
    t('#333', 'SÁBADO 18H', 128, 226, 34);
  });
  cel(5, () => {
    r('#dff0ee', 0, 0, 256, 256);
    t('#1f5f66', 'AULA DE', 128, 36, 36);
    t('#1f5f66', 'VIOLÃO', 128, 82, 56);
    linhas('#6a8f91', 34, 122, 188, 3, 16);
    for (let i = 0; i < 8; i++)
      if (i !== 2 && i !== 5) {
        r('#f8fbfa', i * 32 + 2, 184, 28, 72);
        r('#6a8f91', i * 32 + 13, 194, 5, 50);
      } else x.clearRect(i * 32, 184, 32, 72);
  });
  cel(6, () => {
    r('#3b2d25', 0, 0, 256, 256);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 6; i++) {
        const a = i * 42 + 5,
          b = j * 63 + 4;
        r(
          R.um(['#d94f3d', '#3a7fb5', '#f0c04a', '#5a9c63', '#e8e2d2', '#8c5aa0', '#e58bab']),
          a,
          b,
          36,
          52,
        );
        r('#ffffffcc', a + 4, b + 4, 28, 9);
        o(R.um(['#f3d3b4', '#fff4', '#2b2b2b88']), a + 18, b + 31, 11);
      }
  });
  cel(7, () => {
    x.lineWidth = 7;
    x.textBaseline = 'middle';
    const q = (a, b, s, cor) => {
      x.strokeStyle = '#fffdf4';
      x.fillStyle = cor + '66';
      x.fillRect(a, b, 64, 28);
      x.strokeRect(a, b, 64, 28);
      t('#fffdf4', s, a + 32, b + 15, 25);
    };
    q(96, 220, '1', '#f0a0b0');
    q(96, 190, '2', '#9fd4e8');
    q(64, 160, '3', '#f4dc80');
    q(128, 160, '4', '#a8dca8');
    q(96, 130, '5', '#f0a0b0');
    q(64, 100, '6', '#9fd4e8');
    q(128, 100, '7', '#f4dc80');
    q(96, 70, '8', '#a8dca8');
    x.beginPath();
    x.arc(128, 66, 58, PI, 0);
    x.closePath();
    x.strokeStyle = '#fffdf4';
    x.stroke();
    t('#fffdf4', 'CÉU', 128, 40, 28);
  });
  cel(8, () => {
    r('#ece7d9', 0, 0, 256, 256);
    t('#222', 'O QUARTEIRÃO', 128, 28, 32, 236, 900);
    r('#222', 10, 48, 236, 3);
    r('#9b9a94', 12, 60, 130, 90);
    r('#c8c6be', 20, 100, 114, 42);
    linhas('#8a887f', 154, 62, 90, 8, 11, 4);
    for (const a of [12, 94, 176]) linhas('#8a887f', a, 164, 68, 7, 12, 4);
  });
  cel(9, () => {
    r('#6b4a30', 0, 0, 256, 256);
    r('#27302d', 12, 12, 232, 232);
    t('#f6f0dc', 'CAFÉ', 128, 50, 54);
    t('#f0c04a', 'pão de queijo', 128, 98, 30);
    linhas('#cfd6cf', 40, 130, 176, 5, 20, 6);
  });
  cel(10, () => {
    r('#1f6b52', 0, 0, 256, 128);
    t('#fff', 'BANCA DO ZÉ', 128, 68, 44);
    r('#c4322f', 0, 128, 256, 128);
    t('#fff5dc', 'PIPOCA', 128, 196, 62);
  });
  cel(11, () => {
    r('#f4f4f0', 0, 0, 256, 256);
    r('#1c4f8f', 0, 0, 256, 74);
    t('#fff', 'ÔNIBUS', 128, 40, 46);
    ['12  Centro', '27  Parque', '41  Serra'].forEach((s, i) => {
      t('#223', s, 128, 108 + i * 48, 32, 220, 700);
      r('#c9c9c2', 20, 130 + i * 48, 216, 3);
    });
  });
  cel(12, () => {
    for (let i = 0; i < 26; i++) {
      const a = R.n() * 6.3,
        d = R.n() * 58;
      o(
        `rgba(24,25,28,${R.de(0.15, 0.4)})`,
        128 + Math.cos(a) * d * 1.3,
        128 + Math.sin(a) * d,
        R.de(14, 44),
      );
    }
  });
  const m = new T.CanvasTexture(c);
  m.colorSpace = T.SRGBColorSpace;
  m.anisotropy = 8;
  return m;
}

/* Kit pieces */
// pe is the footprint ([width, depth] or radius). so enables collisions, so2 gives a smaller collision footprint, and tam is the culling size (99 large, .9 medium, .35 small). Parts face +z.
const PIECES = {
  banco: {
    pe: [1.75, 0.62],
    so: 1,
    tam: 99,
    f(K) {
      for (const s of [-1, 1]) {
        K.t(
          IRON,
          [
            [s * 0.68, 0, 0.24],
            [s * 0.68, 0.22, 0.19],
            [s * 0.68, 0.42, 0.2],
            [s * 0.68, 0.42, -0.12],
            [s * 0.68, 0.62, -0.2],
            [s * 0.68, 0.86, -0.27],
          ],
          0.026,
          { s: 9, n: 5, m: 0.3, r: 0.5 },
        );
        K.t(
          IRON,
          [
            [s * 0.68, 0, -0.28],
            [s * 0.68, 0.2, -0.17],
            [s * 0.68, 0.4, -0.1],
          ],
          0.026,
          { s: 5, m: 0.3, r: 0.5 },
        );
        K.t(
          IRON,
          [
            [s * 0.68, 0.43, 0.2],
            [s * 0.68, 0.62, 0.2],
            [s * 0.68, 0.64, 0.02],
            [s * 0.68, 0.63, -0.2],
          ],
          0.02,
          { s: 6, n: 5, m: 0.3, r: 0.5 },
        );
      }
      for (let i = 0; i < 4; i++)
        K.b(i % 2 ? WOOD : LIGHT_WOOD, [1.7, 0.035, 0.085], [0, 0.45 - i * 0.003, 0.19 - i * 0.1], {
          t: 0.5,
        });
      for (let i = 0; i < 3; i++)
        K.b(
          i % 2 ? LIGHT_WOOD : WOOD,
          [1.7, 0.085, 0.03],
          [0, 0.58 + i * 0.11, -0.16 - i * 0.035],
          { rx: -0.3, t: 0.5 },
        );
    },
  },
  lixeira: {
    pe: 0.27,
    so: 1,
    tam: 0.9,
    shadow: 1,
    f(K) {
      K.c(IRON, 0.2, 0.17, 0.05, [0, 0, 0]);
      K.l(
        '#ffffff',
        [
          [0, 0.05],
          [0.2, 0.05],
          [0.23, 0.1],
          [0.25, 0.72],
          [0.27, 0.75],
          [0.27, 0.8],
          [0.24, 0.81],
          [0.2, 0.78],
          [0, 0.77],
        ],
        [0, 0, 0],
        { n: 14, t: 1, r: 0.55, m: 0.15 },
      );
      for (let i = 0; i < 10; i++)
        K.b(
          '#d8d8d2',
          [0.03, 0.52, 0.012],
          [Math.sin((i * PI) / 5) * 0.243, 0.41, Math.cos((i * PI) / 5) * 0.243],
          { ry: (i * PI) / 5, t: 0.8 },
        );
      K.l(
        BLACK,
        [
          [0.24, 0.81],
          [0.25, 0.9],
          [0.14, 1.0],
          [0, 1.02],
        ],
        [0, 0.04, 0],
        { n: 14 },
      );
      for (const s of [-1, 1]) K.b(BLACK, [0.03, 0.12, 0.04], [s * 0.22, 0.86, 0]);
    },
  },
  hidrante: {
    pe: 0.24,
    so: 1,
    tam: 0.9,
    shadow: 1,
    f(K) {
      const q = { t: 1, r: 0.45, n: 12 };
      K.l(
        '#ffffff',
        [
          [0, 0],
          [0.2, 0],
          [0.2, 0.05],
          [0.13, 0.07],
          [0.125, 0.46],
          [0.17, 0.48],
          [0.17, 0.53],
          [0.13, 0.55],
          [0.11, 0.66],
          [0.05, 0.72],
          [0, 0.73],
        ],
        [0, 0, 0],
        q,
      );
      K.c('#e8e4d8', 0.045, 0.035, 0.07, [0, 0.72, 0], { n: 6 });
      for (const s of [-1, 1])
        K.c('#e8e4d8', 0.06, 0.055, 0.1, [s * 0.11, 0.36, 0], { rz: (-s * PI) / 2, n: 8 });
      K.c('#ffffff', 0.085, 0.08, 0.1, [0, 0.3, 0.1], { rx: PI / 2, ...q, n: 10 });
      K.c('#e8e4d8', 0.05, 0.045, 0.05, [0, 0.3, 0.19], { rx: PI / 2, n: 6 });
    },
  },
  correio: {
    pe: [0.55, 0.5],
    so: 1,
    tam: 99,
    f(K) {
      const a = Array.from({ length: 9 }, (_, i) => [
        Math.cos((PI * i) / 8) * 0.22,
        1.02 + Math.sin((PI * i) / 8) * 0.22,
      ]);
      K.e('#f0b92c', [[-0.22, 0.42], [0.22, 0.42], ...a], 0.5, [0, 0, 0], {
        ry: PI / 2,
        r: 0.45,
        c: 0.025,
      });
      K.b('#1d4f91', [0.52, 0.1, 0.46], [0, 0.62, 0], { r: 0.5 });
      K.b(BLACK, [0.3, 0.035, 0.02], [0, 1.03, 0.225]);
      K.b('#d59f1f', [0.34, 0.02, 0.07], [0, 1.08, 0.24], { rx: 0.4 });
      K.b('#d59f1f', [0.3, 0.24, 0.015], [0, 0.8, 0.226]);
      for (const x of [-0.19, 0.19])
        for (const z of [-0.16, 0.16]) K.b(IRON, [0.05, 0.44, 0.05], [x, 0.22, z]);
    },
  },
  suporte: {
    pe: [2.3, 1.7],
    tam: 99,
    so: 1,
    f(K) {
      for (let i = 0; i < 4; i++)
        K.t(
          STAINLESS_STEEL,
          [
            [-0.9 + i * 0.6, 0, 0.32],
            [-0.9 + i * 0.6, 0.6, 0.3],
            [-0.9 + i * 0.6, 0.78, 0],
            [-0.9 + i * 0.6, 0.6, -0.3],
            [-0.9 + i * 0.6, 0, -0.32],
          ],
          0.025,
          { s: 12, m: 0.4, r: 0.35 },
        );
      for (const z of [-0.32, 0.32]) K.b(GRAY, [2.1, 0.03, 0.08], [0, 0.015, z]);
    },
  },
  bicicleta: {
    pe: [0.5, 1.7],
    tam: 0.9,
    shadow: 1,
    f(K) {
      const q = { t: 1, r: 0.4, m: 0.2, n: 5 },
        c = [0, 0.34, -0.03],
        s = [0, 0.8, -0.2],
        g = [0, 0.78, 0.36],
        rt = [0, 0.33, -0.52],
        rd = [0, 0.33, 0.5];
      for (const z of [-0.52, 0.5]) {
        K.ring(BLACK, 0.31, 0.02, [0, 0.33, z], { ry: PI / 2, nr: 5, nt: 18 });
        K.ring(STAINLESS_STEEL, 0.285, 0.009, [0, 0.33, z], {
          ry: PI / 2,
          nr: 3,
          nt: 18,
          m: 0.4,
          r: 0.4,
        });
        for (let i = 0; i < 5; i++)
          K.b(STAINLESS_STEEL, [0.006, 0.56, 0.006], [0, 0.33, z], { rx: (i * PI) / 5, c: 0.001 });
        K.c(STAINLESS_STEEL, 0.03, 0.03, 0.08, [-0.04, 0.33, z], { rz: -PI / 2, n: 6 });
      }
      for (const [a, b] of [
        [c, s],
        [s, g],
        [c, g],
        [c, rt],
        [rt, [0, 0.7, -0.17]],
        [g, rd],
      ])
        K.h('#ffffff', a, b, 0.018, q);
      K.h(STAINLESS_STEEL, [0, 0.8, -0.2], [0, 0.92, -0.24], 0.014, { n: 5 });
      K.b(BLACK, [0.12, 0.05, 0.26], [0, 0.94, -0.24], { c: 0.02 });
      K.h(STAINLESS_STEEL, g, [0, 0.96, 0.33], 0.014, { n: 5 });
      K.t(
        STAINLESS_STEEL,
        [
          [-0.26, 0.97, 0.18],
          [-0.18, 1, 0.32],
          [0, 0.97, 0.33],
          [0.18, 1, 0.32],
          [0.26, 0.97, 0.18],
        ],
        0.013,
        { s: 8, n: 5 },
      );
      for (const x of [-1, 1])
        K.h(BLACK, [x * 0.26, 0.97, 0.18], [x * 0.25, 0.98, 0.1], 0.02, { n: 5 });
      K.c(STAINLESS_STEEL, 0.09, 0.09, 0.02, [0.03, 0.34, -0.03], { rz: -PI / 2, n: 10 });
      K.b(BLACK, [0.1, 0.02, 0.06], [0.1, 0.2, -0.03]);
      K.b(BLACK, [0.1, 0.02, 0.06], [-0.1, 0.48, -0.03]);
      K.t(
        WOOD,
        [
          [-0.13, 0.82, 0.46],
          [-0.13, 0.82, 0.7],
          [0.13, 0.82, 0.7],
          [0.13, 0.82, 0.46],
        ],
        0.012,
        { fecha: 1, s: 10, n: 4 },
      );
      K.b(LIGHT_WOOD, [0.28, 0.16, 0.24], [0, 0.73, 0.58], { r: 0.9 });
    },
  },
  ponto: {
    pe: [3.8, 1.3],
    so: 1,
    tam: 99,
    f(K) {
      for (const x of [-1.7, 0, 1.7]) {
        K.h(IRON, [x, 0, -0.52], [x, 2.35, -0.52], 0.045, { n: 8, m: 0.3, r: 0.4 });
        K.t(
          IRON,
          [
            [x, 2.2, -0.52],
            [x, 2.42, -0.35],
            [x, 2.55, 0.25],
            [x, 2.52, 0.72],
          ],
          0.035,
          { s: 8, m: 0.3, r: 0.4 },
        );
      }
      const a = Array.from({ length: 7 }, (_, i) => [
        -0.72 + i * 0.25,
        2.42 + Math.sin((i / 6) * 2.4) * 0.17,
      ]);
      K.e(
        '#2f7f7a',
        [
          ...a,
          ...a
            .slice()
            .reverse()
            .map(([x, y]) => [x, y + 0.07]),
        ],
        3.9,
        [0, 0, 0],
        { ry: -PI / 2, r: 0.45, c: 0.02 },
      );
      K.b('#e6ece9', [0.05, 0.06, 3.9], [0, 2.49, 0.8], { ry: PI / 2 });
      for (const x of [-0.85, 0.85]) {
        K.b('#bfe0e6', [1.58, 1.5, 0.02], [x, 1.32, -0.52], { em: 'v', r: 0.1, c: 0.004 });
        K.b(STAINLESS_STEEL, [1.6, 0.04, 0.04], [x, 0.56, -0.52]);
        K.b(STAINLESS_STEEL, [1.6, 0.04, 0.04], [x, 2.08, -0.52]);
      }
      K.b('#bfe0e6', [0.02, 1.5, 0.9], [-1.78, 1.32, -0.05], { em: 'v', r: 0.1, c: 0.004 });
      K.b(IRON, [0.16, 2.05, 1.05], [1.82, 1.1, 0], { g: 1, c: 0.035, r: 0.5 });
      for (const s of [-1, 1])
        K.g(2, [0.88, 1.62], [1.82 + s * 0.083, 1.2, 0], {
          ry: (s * PI) / 2,
          b: 0.9,
          uv: [0.1, 0, 0.9, 1],
        });
      for (let i = 0; i < 3; i++)
        K.b(i % 2 ? WOOD : LIGHT_WOOD, [2.2, 0.04, 0.12], [-0.35, 0.48, -0.34 + i * 0.14]);
      for (const x of [-1.2, 0.5]) K.b(IRON, [0.06, 0.46, 0.3], [x, 0.23, -0.2]);
      K.b('#1c4f8f', [0.5, 0.5, 0.03], [-1.35, 2.86, 0.5], { r: 0.5 });
      K.h(IRON, [-1.35, 2.5, 0.5], [-1.35, 2.7, 0.5], 0.02);
      K.g(11, [0.46, 0.46], [-1.35, 2.86, 0.518]);
      K.g(11, [0.5, 0.7], [0.4, 1.5, -0.505]);
    },
  },
  placaRua: {
    pe: 0.12,
    tam: 99,
    so: 1,
    f(K, i) {
      K.h(GRAY, [0, 0, 0], [0, 2.75, 0], 0.032, { n: 7, m: 0.3, r: 0.4 });
      K.c(GRAY, 0.1, 0.08, 0.04, [0, 0, 0], { n: 8 });
      K.f(GRAY, 0.045, [0, 2.78, 0], { d: 0 });
      for (const [h, ry, c] of [
        [2.55, 0, 0.75],
        [2.3, PI / 2, 0.5],
      ]) {
        K.b('#1c4f8f', [0.86, 0.2, 0.02], [0, h, 0], { ry, r: 0.5 });
        for (const s of [0, PI])
          K.g(1, [0.84, 0.19], [Math.sin(ry + s) * 0.036, h, Math.cos(ry + s) * 0.036], {
            ry: ry + s,
            uv: [0, c, 1, c + 0.25],
          });
      }
    },
  },
  pare: {
    pe: 0.12,
    tam: 99,
    so: 1,
    f(K) {
      K.h(GRAY, [0, 0, 0], [0, 2.5, 0], 0.03, { n: 7, m: 0.3, r: 0.4 });
      K.c('#c9ccca', 0.38, 0.38, 0.02, [0, 2.2, 0.034], { rx: PI / 2, n: 8, ry: (PI / 8) * 0 });
      K.g(0, [0.78, 0.78], [0, 2.2, 0.062]);
    },
  },
  semaforoD: { pe: 0.2, tam: 99, so: 1, f: (K) => buildTrafficLight(K, 1) },
  semaforoE: { pe: 0.2, tam: 99, so: 1, f: (K) => buildTrafficLight(K, -1) },
  cone: {
    pe: 0.2,
    tam: 0.35,
    f(K) {
      K.b('#d9541e', [0.36, 0.035, 0.36], [0, 0.018, 0]);
      K.l(
        '#e8621f',
        [
          [0.14, 0.03],
          [0.105, 0.2],
        ],
        [0, 0, 0],
        { n: 12 },
      );
      K.l(
        '#f6f3ea',
        [
          [0.105, 0.2],
          [0.075, 0.36],
        ],
        [0, 0, 0],
        { n: 12, b: 0.25 },
      );
      K.l(
        '#e8621f',
        [
          [0.075, 0.36],
          [0.035, 0.56],
          [0.02, 0.58],
          [0, 0.58],
        ],
        [0, 0, 0],
        { n: 12 },
      );
    },
  },
  cavalete: {
    pe: [1.2, 0.3],
    tam: 0.9,
    shadow: 1,
    so: 1,
    f(K) {
      for (const s of [-1, 1])
        for (const z of [-1, 1])
          K.h(LIGHT_WOOD, [s * 0.5, 0, z * 0.2], [s * 0.5, 0.95, z * 0.02], 0.024, { n: 5 });
      for (const h of [0.86, 0.55])
        for (let i = 0; i < 6; i++)
          K.b(
            i % 2 ? '#f5f2ea' : '#dd5a24',
            [0.2, 0.16, 0.03],
            [-0.5 + i * 0.2, h, 0.07 + (0.86 - h) * 0.2],
            { c: 0.005, b: 0.15 },
          );
      K.c('#f2a72c', 0.06, 0.05, 0.1, [0.45, 0.95, 0.05], { n: 8, b: 0.9 });
    },
  },
  reparo: {
    pe: [1.8, 0.75],
    tam: 99,
    so: 1,
    f(K) {
      K.b('#59483a', [1.75, 0.035, 0.72], [0, 0.012, 0], { r: 1 });
      for (const [x, z, r] of [
        [-0.7, -0.2, 0.3],
        [-0.35, 0.22, -0.2],
        [0.1, -0.24, 0.5],
        [0.35, 0.2, 0.1],
      ])
        K.b('#b9b3a6', [0.3, 0.06, 0.3], [x, 0.06, z], { ry: r, rz: 0.1 * r });
      for (let i = 0; i < 4; i++)
        K.b(
          i % 2 ? '#c6c0b3' : '#aaa497',
          [0.32, 0.06, 0.32],
          [-0.62 + i * 0.012, 0.1 + i * 0.064, 0.12],
          { ry: i * 0.13 },
        );
      K.l(
        '#d9b77e',
        [
          [0.36, 0],
          [0.27, 0.13],
          [0.12, 0.27],
          [0, 0.31],
        ],
        [0.6, 0.02, 0.02],
        { n: 9, r: 1 },
      );
      K.h(LIGHT_WOOD, [0.62, 0.2, 0.02], [0.86, 1.1, -0.16], 0.018);
      K.b('#7e868a', [0.2, 0.26, 0.02], [0.6, 0.14, 0.04], { rx: 0.15, rz: -0.25, m: 0.4, r: 0.5 });
      K.b('#e0ad2e', [0.3, 0.17, 0.2], [0.05, 0.12, 0.08], { ry: 0.4 });
    },
  },
  bueiro: {
    tam: 0.9,
    f(K) {
      K.l(
        '#5a5d5f',
        [
          [0.4, 0],
          [0.39, 0.018],
          [0.34, 0.02],
          [0.335, 0.008],
          [0.32, 0.008],
          [0.315, 0.02],
          [0, 0.022],
        ],
        [0, 0, 0],
        { n: 16, m: 0.4, r: 0.5 },
      );
      for (let i = -2; i <= 2; i++)
        K.b('#484b4d', [0.46 - Math.abs(i) * 0.09, 0.012, 0.04], [0, 0.024, i * 0.1], {
          c: 0.003,
          m: 0.4,
          r: 0.5,
        });
    },
  },
  grelha: {
    tam: 0.35,
    f(K) {
      K.b('#2a2c2e', [0.95, 0.012, 0.36], [0, 0.006, 0]);
      for (let i = 0; i < 8; i++)
        K.b('#6a6e70', [0.05, 0.022, 0.34], [-0.42 + i * 0.12, 0.014, 0], { m: 0.4, r: 0.5 });
    },
  },
  floreira: {
    pe: [1.3, 0.45],
    tam: 99,
    so: 1,
    f(K) {
      for (let i = 0; i < 3; i++)
        for (const z of [-1, 1])
          K.b(i % 2 ? WOOD : LIGHT_WOOD, [1.24, 0.13, 0.03], [0, 0.1 + i * 0.14, z * 0.19]);
      for (const x of [-1, 1]) K.b(WOOD, [0.05, 0.46, 0.42], [x * 0.62, 0.23, 0]);
      K.b('#54402f', [1.2, 0.05, 0.36], [0, 0.4, 0], { r: 1 });
      for (let i = 0; i < 5; i++) {
        const x = -0.46 + i * 0.23;
        K.f(LEAF_COLORS[i % 3], 0.17, [x, 0.52 + (i % 2) * 0.05, ((i % 2) - 0.5) * 0.1]);
        for (let j = 0; j < 3; j++)
          K.f(
            '#ffffff',
            0.042,
            [
              x + Math.sin(j * 2.1 + i) * 0.11,
              0.69 + (i % 2) * 0.05 - j * 0.02,
              Math.cos(j * 2.1 + i) * 0.12,
            ],
            { d: 0, t: 1 },
          );
      }
    },
  },
  orelhao: {
    pe: [0.7, 0.6],
    tam: 99,
    so: 1,
    f(K) {
      K.h(GRAY, [0, 0, -0.26], [0, 1.85, -0.26], 0.045, { n: 8, m: 0.3, r: 0.4 });
      K.c(GRAY, 0.16, 0.13, 0.04, [0, 0, -0.26], { n: 10 });
      const o = (r, cor, rev) => {
        const p = Array.from({ length: 9 }, (_, i) => {
          const g = -0.75 + (i * (PI / 2 + 0.75)) / 8;
          return [Math.max(0, Math.cos(g) * r * 0.92), Math.sin(g) * r * 1.12];
        });
        K.l(cor, rev ? p.reverse() : p, [0, 1.62, 0], {
          f0: 0.72,
          f1: PI * 2 - 1.44,
          n: 16,
          t: rev ? 0 : 1,
          r: 0.35,
        });
      };
      o(0.47, '#ffffff');
      o(0.44, '#e9e6da', 1);
      for (const s of [-1, 1])
        K.t(
          '#e9e6da',
          Array.from({ length: 6 }, (_, i) => {
            const g = -0.75 + (i * 2.1) / 5,
              a = s * 0.72;
            return [
              Math.sin(a) * Math.cos(g) * 0.42,
              1.62 + Math.sin(g) * 0.51,
              Math.cos(a) * Math.cos(g) * 0.42,
            ];
          }),
          0.022,
          { s: 10, n: 5 },
        );
      K.b('#2b6fae', [0.26, 0.38, 0.14], [0, 1.5, -0.2], { r: 0.4 });
      K.b(STAINLESS_STEEL, [0.15, 0.13, 0.02], [0.03, 1.5, -0.12]);
      K.t(
        BLACK,
        [
          [-0.1, 1.65, -0.1],
          [-0.14, 1.55, -0.05],
          [-0.1, 1.42, -0.1],
        ],
        0.026,
        { s: 6 },
      );
    },
  },
  banca: {
    pe: [3.3, 2],
    tam: 99,
    so: 1,
    f(K) {
      K.b('#8f918c', [3.3, 0.12, 2], [0, 0.06, 0], { g: 1 });
      K.b('#23775b', [3.1, 2.2, 1.6], [0, 1.2, -0.15], { g: 1, c: 0.07, r: 0.5 });
      K.b(BLACK, [2.3, 1.15, 0.06], [0, 1.65, 0.64]);
      const a = Array.from({ length: 7 }, (_, i) => [
        -1 + i / 3,
        2.3 + Math.sin((i / 6) * PI) * 0.3,
      ]);
      K.e(
        '#e8e2cf',
        [
          ...a,
          ...a
            .slice()
            .reverse()
            .map(([x, y]) => [x, y + 0.07]),
        ],
        3.4,
        [0, 0, -0.12],
        { ry: -PI / 2, c: 0.02, r: 0.6 },
      );
      K.b('#d8c9a4', [2.5, 0.06, 0.55], [0, 1.02, 0.8]);
      for (let i = 0; i < 8; i++)
        K.b(
          ['#d94f3d', '#e8e2d2', '#3a7fb5', '#f0c04a'][i % 4],
          [0.24, 0.05 + (i % 3) * 0.03, 0.32],
          [-1.05 + i * 0.3, 1.08 + (i % 3) * 0.015, 0.8],
          { ry: ((i % 3) - 1) * 0.1 },
        );
      for (const s of [-1, 1]) {
        K.b('#1a5c46', [0.05, 1.7, 0.9], [s * 1.36, 1.35, 1.06], { ry: s * 0.5 });
        K.g(6, [0.84, 1.55], [s * 1.33, 1.35, 1.09], {
          ry: s * 0.5 - (s * PI) / 2,
          uv: [0, 0, 0.8, 1],
        });
        K.g(6, [1.4, 1.6], [s * 1.556, 1.4, -0.15], { ry: (s * PI) / 2 });
      }
      K.g(6, [2.2, 0.9], [0, 1.68, 0.675]);
      K.b('#1f6b52', [2.5, 0.42, 0.06], [0, 2.52, 0.87], { r: 0.5 });
      K.g(10, [2.44, 0.38], [0, 2.52, 0.903], { uv: [0, 0.5, 1, 1], b: 0.6 });
    },
  },
  pipoqueira: {
    pe: [1.35, 0.85],
    tam: 99,
    so: 1,
    f(K) {
      K.b('#c4322f', [1.15, 0.5, 0.66], [0, 0.75, 0], { g: 1, r: 0.4 });
      K.b('#f0c04a', [1.2, 0.05, 0.7], [0, 0.49, 0]);
      K.b(STAINLESS_STEEL, [1.2, 0.04, 0.7], [0, 1.02, 0], { m: 0.4, r: 0.3 });
      for (const x of [-0.52, 0.52])
        for (const z of [-0.28, 0.28]) K.h('#f0c04a', [x, 1.02, z], [x, 1.78, z], 0.018);
      K.b('#d9eef2', [1.02, 0.62, 0.56], [0, 1.36, 0], { em: 'v', r: 0.05 });
      K.f('#fff3c4', 0.26, [-0.15, 1.12, 0], { e: [1.4, 0.6, 0.9] });
      K.c(STAINLESS_STEEL, 0.13, 0.15, 0.15, [0.28, 1.35, 0], { m: 0.4, r: 0.3 });
      for (let i = 0; i < 8; i++)
        K.b(
          i % 2 ? '#f8f2e2' : '#c4322f',
          [0.17, 0.05, 0.95],
          [-0.595 + i * 0.17, 1.86 - Math.abs(i - 3.5) * 0.02, 0],
          { rz: (3.5 - i) * 0.05, c: 0.012 },
        );
      for (let i = 0; i < 8; i++)
        K.b(
          i % 2 ? '#f8f2e2' : '#c4322f',
          [0.16, 0.12, 0.02],
          [-0.595 + i * 0.17, 1.77 - Math.abs(i - 3.5) * 0.02, 0.46],
        );
      K.g(10, [0.9, 0.34], [0, 0.76, 0.334], { uv: [0, 0, 1, 0.5] });
      for (const s of [-1, 1]) {
        K.ring(BLACK, 0.3, 0.025, [0.25, 0.32, s * 0.4], { nt: 18 });
        for (let i = 0; i < 4; i++)
          K.b('#f0c04a', [0.02, 0.58, 0.02], [0.25, 0.32, s * 0.4], { rz: (i * PI) / 4 });
        K.h(IRON, [-0.45, 0, s * 0.25], [-0.45, 0.5, s * 0.25], 0.022);
      }
      K.t(
        IRON,
        [
          [-0.57, 0.9, -0.25],
          [-0.85, 1, -0.25],
          [-0.85, 1, 0.25],
          [-0.57, 0.9, 0.25],
        ],
        0.02,
        { s: 10 },
      );
    },
  },
  mesa: {
    pe: 0.42,
    tam: 99,
    so: 1,
    f(K) {
      K.c('#e9e2d0', 0.4, 0.4, 0.035, [0, 0.72, 0], { n: 18, r: 0.4 });
      K.ring(IRON, 0.39, 0.014, [0, 0.735, 0], { rx: PI / 2, nt: 18, nr: 4 });
      K.h(IRON, [0, 0.04, 0], [0, 0.72, 0], 0.03);
      K.l(
        IRON,
        [
          [0.24, 0],
          [0.22, 0.03],
          [0.05, 0.07],
          [0, 0.08],
        ],
        [0, 0, 0],
        { n: 10 },
      );
      K.c('#ffffff', 0.035, 0.042, 0.08, [0.16, 0.755, 0.06], { n: 8 });
      K.c('#ffffff', 0.07, 0.075, 0.012, [0.16, 0.753, 0.06], { n: 8 });
      K.c('#4a8c7a', 0.04, 0.025, 0.14, [-0.12, 0.755, -0.08], { n: 8 });
      K.f('#d9566a', 0.05, [-0.12, 0.93, -0.08], { d: 0 });
    },
  },
  cadeira: {
    pe: 0.22,
    tam: 0.9,
    shadow: 1,
    so: 1,
    f(K) {
      const q = { t: 1, r: 0.5, n: 5 };
      for (const x of [-0.17, 0.17]) {
        K.h('#ffffff', [x, 0, 0.19], [x * 0.95, 0.44, 0.16], 0.014, q);
        K.t(
          '#ffffff',
          [
            [x, 0, -0.22],
            [x * 0.97, 0.44, -0.17],
            [x, 0.7, -0.21],
            [x * 0.8, 0.87, -0.25],
            [0, 0.9, -0.26],
          ],
          0.014,
          { ...q, s: 8 },
        );
      }
      K.b(LIGHT_WOOD, [0.4, 0.03, 0.38], [0, 0.45, 0]);
      for (let i = 0; i < 3; i++)
        K.b(WOOD, [0.33, 0.06, 0.018], [0, 0.6 + i * 0.1, -0.2 - i * 0.02], { rx: -0.15 });
    },
  },
  guardasol: {
    pe: 0.16,
    tam: 99,
    so: 1,
    f(K) {
      K.h(LIGHT_WOOD, [0, 0, 0], [0, 2.42, 0], 0.024);
      K.c('#8f918c', 0.26, 0.22, 0.09, [0, 0, 0], { n: 10 });
      for (let i = 0; i < 8; i++) {
        const c = i % 2;
        K.l(
          c ? '#f8f2e4' : '#ffffff',
          [
            [0.02, 2.36],
            [0.7, 2.22],
            [1.27, 1.93],
            [1.28, 1.83],
            [1.31, 1.83],
            [1.31, 1.95],
            [0.72, 2.26],
            [0.02, 2.42],
          ],
          [0, 0, 0],
          { f0: (i * PI) / 4, f1: PI / 4, n: 2, t: c ? 0 : 1, r: 0.85 },
        );
        K.h(
          WOOD,
          [0, 2.3, 0],
          [Math.sin((i * PI) / 4) * 1.25, 1.93, Math.cos((i * PI) / 4) * 1.25],
          0.009,
          { n: 3 },
        );
      }
      K.f(WOOD, 0.05, [0, 2.46, 0], { d: 0 });
    },
  },
  vaso: {
    pe: 0.32,
    tam: 0.9,
    shadow: 1,
    so: 1,
    f(K) {
      K.l(
        '#ffffff',
        [
          [0, 0],
          [0.17, 0],
          [0.19, 0.03],
          [0.27, 0.4],
          [0.31, 0.42],
          [0.31, 0.48],
          [0.27, 0.49],
          [0.24, 0.44],
          [0, 0.43],
        ],
        [0, 0, 0],
        { n: 14, t: 1 },
      );
      K.f(LEAF_COLORS[0], 0.32, [0, 0.74, 0]);
      K.f(LEAF_COLORS[1], 0.22, [0.15, 0.94, 0.06]);
      K.f(LEAF_COLORS[2], 0.24, [-0.16, 0.86, -0.07], { d: 0 });
      for (let i = 0; i < 4; i++)
        K.f(
          '#f0b8c4',
          0.045,
          [Math.sin(i * 1.6) * 0.28, 0.86 + (i % 2) * 0.12, Math.cos(i * 1.6) * 0.28],
          { d: 0 },
        );
    },
  },
  saco: {
    pe: 0.3,
    tam: 0.9,
    shadow: 1,
    f(K) {
      K.l(
        '#ffffff',
        [
          [0, 0],
          [0.2, 0],
          [0.29, 0.08],
          [0.31, 0.22],
          [0.24, 0.38],
          [0.09, 0.49],
          [0.045, 0.53],
          [0.09, 0.6],
          [0.06, 0.61],
          [0, 0.55],
        ],
        [0, 0, 0],
        { n: 9, t: 1, r: 0.35, ang: 60 },
      );
    },
  },
  papelao: {
    pe: 0.34,
    tam: 0.9,
    shadow: 1,
    f(K) {
      K.b('#b98a56', [0.56, 0.4, 0.42], [0, 0.2, 0], { c: 0.012, r: 0.95, t: 0.4 });
      K.b('#d6b482', [0.57, 0.005, 0.06], [0, 0.402, 0], { c: 0.001 });
      K.b('#a87a49', [0.55, 0.01, 0.2], [0, 0.43, 0.28], { rx: -0.5, c: 0.003 });
      K.b('#c49561', [0.36, 0.26, 0.3], [0.06, 0.54, -0.03], { ry: 0.4, c: 0.01, r: 0.95 });
      K.b('#e4c797', [0.37, 0.005, 0.05], [0.06, 0.672, -0.03], { ry: 0.4, c: 0.001 });
    },
  },
  palete: {
    pe: [1.2, 1],
    tam: 0.9,
    shadow: 1,
    so: 1,
    f(K) {
      for (let j = 0; j < 3; j++) {
        const h = j * 0.15,
          g = { ry: (j - 1) * 0.06 };
        for (let i = 0; i < 5; i++)
          K.b(
            i % 2 ? LIGHT_WOOD : '#c79a68',
            [1.15, 0.022, 0.13],
            [0, h + 0.13, -0.4 + i * 0.2],
            g,
          );
        for (const z of [-0.42, 0, 0.42]) K.b(WOOD, [1.1, 0.09, 0.09], [0, h + 0.06, z], g);
      }
    },
  },
  caixadagua: {
    tam: 99,
    f(K) {
      K.l(
        '#3b78b4',
        [
          [0, 0],
          [0.66, 0],
          [0.7, 0.04],
          [0.76, 0.5],
          [0.74, 0.54],
          [0.78, 0.58],
          [0.84, 1.05],
          [0.88, 1.08],
          [0.88, 1.15],
          [0.8, 1.2],
          [0.3, 1.36],
          [0.28, 1.42],
          [0, 1.44],
        ],
        [0, 0.14, 0],
        { n: 16, r: 0.5 },
      );
      for (const x of [-0.45, 0, 0.45]) K.b('#9b978d', [0.14, 0.14, 1.4], [x, 0.07, 0]);
      K.t(
        '#e8e8e2',
        [
          [0.8, 0.3, 0.1],
          [1, 0.3, 0.1],
          [1.02, 0.1, 0.1],
          [1.02, 0.02, 0.1],
        ],
        0.03,
        { s: 8 },
      );
      K.h('#e8e8e2', [0.84, 1.2, -0.1], [1.05, 1.2, -0.1], 0.025);
    },
  },
  arcond: {
    tam: 0.9,
    f(K) {
      K.b('#eef0ed', [0.8, 0.54, 0.28], [0, 0.29, 0.22], { r: 0.5, c: 0.025 });
      K.l(
        '#3a4145',
        [
          [0.21, 0],
          [0.21, 0.012],
          [0, 0.012],
        ],
        [-0.12, 0.3, 0.352],
        { rx: PI / 2, n: 10 },
      );
      K.ring('#d2d6d3', 0.21, 0.012, [-0.12, 0.3, 0.365], { nt: 10, nr: 3 });
      for (const z of [0.8, -0.8])
        K.h(
          '#c4c9c6',
          [-0.12 - Math.cos(z) * 0.2, 0.3 - Math.sin(z) * 0.2, 0.37],
          [-0.12 + Math.cos(z) * 0.2, 0.3 + Math.sin(z) * 0.2, 0.37],
          0.008,
          { n: 3 },
        );
      for (let i = 0; i < 3; i++)
        K.h('#aab0ad', [0.17, 0.18 + i * 0.1, 0.36], [0.35, 0.18 + i * 0.1, 0.36], 0.012, { n: 3 });
      K.b(GRAY, [0.62, 0.04, 0.34], [0, 0, 0.18]);
      K.t(
        '#dcdcd4',
        [
          [0.42, 0.15, 0.2],
          [0.47, 0.15, 0.1],
          [0.47, 0.5, 0.01],
        ],
        0.02,
        { s: 3, n: 3 },
      );
    },
  },
  parabolica: {
    tam: 0.9,
    shadow: 1,
    f(K) {
      K.c(GRAY, 0.16, 0.14, 0.04, [0, 0, 0], { n: 8 });
      K.h(GRAY, [0, 0, 0], [0, 0.7, 0], 0.03);
      const o = { rx: 0.95, n: 12, r: 0.5 };
      K.l(
        '#dfe2df',
        [
          [0, 0],
          [0.2, 0.02],
          [0.42, 0.1],
          [0.58, 0.22],
          [0.6, 0.22],
          [0.6, 0.235],
          [0.57, 0.235],
          [0.41, 0.125],
          [0.2, 0.045],
          [0, 0.025],
        ],
        [0, 0.78, 0.03],
        o,
      );
      for (const x of [-0.4, 0.4]) K.h(GRAY, [x, 0.85, 0.3], [0, 1.2, 0.6], 0.01, { n: 4 });
      K.b(BLACK, [0.08, 0.08, 0.12], [0, 1.2, 0.6], { rx: 0.5 });
    },
  },
  antena: {
    tam: 0.9,
    shadow: 1,
    f(K) {
      K.h(GRAY, [0, 0, 0], [0, 2.3, 0], 0.025);
      K.h(STAINLESS_STEEL, [0, 2.15, -0.6], [0, 2.15, 0.75], 0.016, { n: 4 });
      for (let i = 0; i < 7; i++) {
        const l = 0.42 - i * 0.04;
        K.h(STAINLESS_STEEL, [-l, 2.15, -0.55 + i * 0.2], [l, 2.15, -0.55 + i * 0.2], 0.009, {
          n: 4,
        });
      }
      K.h(STAINLESS_STEEL, [0, 1.7, -0.35], [0, 1.7, 0.35], 0.012, { n: 4 });
      for (const z of [-0.3, 0, 0.3])
        K.h(STAINLESS_STEEL, [-0.25, 1.7, z], [0.25, 1.7, z], 0.008, { n: 4 });
    },
  },
  duto: {
    tam: 99,
    f(K) {
      const c = '#b5bbb9',
        q = { r: 0.4, m: 0.3, c: 0.025 };
      K.b(c, [2.4, 0.42, 0.5], [0, 0.42, 0], q);
      K.b(c, [0.5, 0.9, 0.5], [1.2, 0.47, 0], q);
      K.b(c, [0.42, 0.42, 1.1], [-1.05, 0.42, 0.6], q);
      for (const x of [-0.5, 0.3]) K.b('#d0d5d3', [0.05, 0.48, 0.56], [x, 0.42, 0], q);
      K.b('#d0d5d3', [0.6, 0.06, 0.6], [1.2, 0.94, 0], q);
      K.b('#848b8c', [0.42, 0.12, 0.42], [1.2, 1.02, 0]);
      K.b(c, [0.7, 0.05, 0.7], [1.2, 1.12, 0], q);
      for (const x of [-0.8, 0.1]) K.b('#7c7f7a', [0.12, 0.22, 0.5], [x, 0.11, 0]);
      K.b('#5a6163', [0.34, 0.34, 0.02], [-1.05, 0.42, 1.15]);
    },
  },
  exaustor: {
    tam: 0.9,
    shadow: 1,
    f(K) {
      K.b('#a8ada9', [0.62, 0.12, 0.62], [0, 0.06, 0]);
      K.c('#b9bfbd', 0.22, 0.22, 0.24, [0, 0.1, 0], { n: 12, m: 0.3, r: 0.4 });
      K.l(
        '#ced3d1',
        [
          [0.22, 0],
          [0.33, 0.1],
          [0.35, 0.22],
          [0.25, 0.36],
          [0.08, 0.42],
          [0, 0.43],
        ],
        [0, 0.34, 0],
        { n: 10, m: 0.3, r: 0.35 },
      );
      for (let i = 0; i < 10; i++)
        K.h(
          '#8d9493',
          [Math.sin((i * PI) / 5) * 0.32, 0.42, Math.cos((i * PI) / 5) * 0.32],
          [Math.sin((i * PI) / 5 + 0.3) * 0.3, 0.68, Math.cos((i * PI) / 5 + 0.3) * 0.3],
          0.014,
          { n: 3 },
        );
    },
  },
  solar: {
    tam: 99,
    f(K) {
      for (const x of [-0.8, 0.8]) {
        K.h(GRAY, [x, 0, 0.5], [x, 0.24, 0.5], 0.022, { n: 4 });
        K.h(GRAY, [x, 0, -0.5], [x, 0.74, -0.5], 0.022, { n: 4 });
      }
      K.b('#d2d6d6', [2.06, 0.05, 1.2], [0, 0.5, 0], { rx: 0.46, r: 0.4 });
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 2; j++)
          K.b(
            (i + j) % 2 ? '#20375c' : '#26406a',
            [0.47, 0.012, 0.54],
            [-0.75 + i * 0.5, 0.5 + (j ? 0.125 : -0.125) + 0.026, j ? -0.25 : 0.25],
            { rx: 0.46, r: 0.2, c: 0.003 },
          );
    },
  },
  claraboia: {
    tam: 99,
    f(K) {
      K.b('#d6d3c8', [1.7, 0.3, 1.2], [0, 0.15, 0]);
      K.b('#7ba3b5', [1.5, 0.16, 1], [0, 0.36, 0], { r: 0.15, c: 0.07, b: 0.35 });
      K.b('#eceae2', [0.04, 0.18, 1.04], [0, 0.37, 0]);
      K.b('#eceae2', [1.54, 0.18, 0.04], [0, 0.37, 0]);
    },
  },
  varal: {
    tam: 0.9,
    shadow: 1,
    f(K) {
      for (const s of [-1, 1]) {
        K.h(GRAY, [s * 1.5, 0, 0], [s * 1.5, 1.75, 0], 0.03);
        K.h(GRAY, [s * 1.5, 1.7, -0.4], [s * 1.5, 1.7, 0.4], 0.022, { n: 4 });
        K.c('#8f918c', 0.16, 0.13, 0.08, [s * 1.5, 0, 0], { n: 8 });
      }
      for (const z of [-0.35, 0.35])
        K.t(
          '#e9e6dc',
          [
            [-1.5, 1.72, z],
            [0, 1.64, z],
            [1.5, 1.72, z],
          ],
          0.008,
          { s: 5, n: 3 },
        );
      const pano = (cor, x, z, w, h, t) => {
        K.b(cor, [w, h, 0.018], [x, 1.66 - h / 2, z], {
          rx: 0.06 * (z < 0 ? 1 : -1),
          rz: 0.02,
          c: 0.004,
          t,
          r: 0.95,
        });
      };
      pano('#ffffff', -0.95, 0.35, 0.7, 0.9, 1);
      pano('#e9edf2', -0.1, 0.35, 0.75, 0.62);
      pano('#f0c04a', 0.8, 0.35, 0.45, 0.5);
      for (const s of [-1, 1])
        K.b('#f0c04a', [0.2, 0.16, 0.018], [0.8 + s * 0.28, 1.55, 0.35], { rz: s * 0.6, c: 0.004 });
      pano('#5c86b5', -0.7, -0.35, 0.5, 0.55);
      for (const s of [-1, 1])
        K.b('#3f5f8f', [0.17, 0.75, 0.02], [0.35 + s * 0.1, 1.26, -0.35], {
          rz: s * 0.04,
          c: 0.004,
        });
      pano('#e4a0a8', 1.05, -0.35, 0.42, 0.7);
    },
  },
  varalzinho: {
    tam: 0.35,
    f(K) {
      for (const s of [-1, 1]) {
        K.h(STAINLESS_STEEL, [s * 0.32, 0, -0.25], [s * 0.32, 0.85, 0.2], 0.012, { n: 4 });
        K.h(STAINLESS_STEEL, [s * 0.32, 0, 0.25], [s * 0.32, 0.85, -0.2], 0.012, { n: 4 });
      }
      for (let i = 0; i < 4; i++)
        K.h(STAINLESS_STEEL, [-0.32, 0.85, -0.2 + i * 0.13], [0.32, 0.85, -0.2 + i * 0.13], 0.006, {
          n: 3,
        });
      K.b('#ffffff', [0.5, 0.42, 0.016], [0, 0.64, 0.2], { t: 1, c: 0.003 });
      K.b('#f2efe6', [0.4, 0.5, 0.016], [0.05, 0.6, -0.06], { c: 0.003 });
    },
  },
  jardineira: {
    tam: 0.9,
    f(K) {
      K.b('#ffffff', [1.05, 0.2, 0.24], [0, 0.1, 0.15], { t: 1, c: 0.025 });
      for (const s of [-1, 1])
        K.f(LEAF_COLORS[s < 0 ? 0 : 1], 0.17, [s * 0.23, 0.27, 0.16], { e: [1.5, 0.75, 0.75] });
      for (let i = 0; i < 4; i++) {
        const x = -0.36 + i * 0.24;
        if (i % 2)
          K.f(LEAF_COLORS[(i + 1) % 3], 0.1, [x - 0.06, 0.1 - (i % 2) * 0.07, 0.29], {
            d: 0,
            e: [0.8, 1.6, 0.5],
          });
        K.f(['#e25b6a', '#f3c53c', '#f2efe8', '#d98ad0'][i], 0.05, [x + 0.03, 0.38, 0.19], {
          d: 0,
        });
      }
    },
  },
  toldo: {
    tam: 99,
    f(K) {
      for (let i = 0; i < 7; i++) {
        const c = i % 2,
          x = -0.849 + i * 0.283;
        K.b(c ? '#f7f1e3' : '#ffffff', [0.285, 0.025, 0.95], [x, -0.2, 0.44], {
          rx: 0.42,
          t: c ? 0 : 1,
          c: 0.004,
          r: 0.9,
        });
      }
      K.b('#ffffff', [1.98, 0.15, 0.02], [0, -0.45, 0.87], { t: 1, c: 0.004, r: 0.9 });
      for (const s of [-1, 1])
        K.h(GRAY, [s * 0.96, -0.55, 0.02], [s * 0.96, -0.4, 0.85], 0.014, { n: 4 });
      K.b('#e6e2d6', [2.02, 0.1, 0.1], [0, 0.02, 0.05]);
    },
  },
  // Small props and scenes.
  bola: {
    pe: 0.13,
    tam: 0.35,
    f(K) {
      K.place('o', new T.IcosahedronGeometry(0.12, 2), '#ffffff', [0, 0.12, 0], {
        t: 1,
        r: 0.5,
        ang: 80,
      });
      K.ring('#2c3138', 0.118, 0.008, [0, 0.12, 0], { rx: 0.6, nt: 16, nr: 4 });
      K.ring('#2c3138', 0.118, 0.008, [0, 0.12, 0], { ry: 1.1, nt: 16, nr: 4 });
    },
  },
  triciclo: {
    pe: 0.4,
    tam: 0.35,
    f(K) {
      const q = { r: 0.4 };
      for (const [x, z, r] of [
        [0, 0.28, 0.15],
        [-0.17, -0.22, 0.1],
        [0.17, -0.22, 0.1],
      ]) {
        K.ring(BLACK, r, 0.022, [x, r + 0.02, z], { ry: PI / 2, nt: 14 });
        K.c('#f3c53c', r * 0.8, r * 0.8, 0.02, [x - 0.01, r + 0.02, z], { rz: -PI / 2, n: 10 });
      }
      K.h('#d63b35', [0, 0.4, 0.22], [0, 0.2, -0.2], 0.022, q);
      K.h('#d63b35', [-0.16, 0.13, -0.22], [0.16, 0.13, -0.22], 0.018, q);
      K.h('#d63b35', [0, 0.17, 0.28], [0, 0.52, 0.19], 0.02, q);
      K.h(STAINLESS_STEEL, [-0.16, 0.53, 0.17], [0.16, 0.53, 0.17], 0.013);
      for (const s of [-1, 1]) {
        K.h('#3a7fb5', [s * 0.16, 0.53, 0.17], [s * 0.22, 0.52, 0.15], 0.02);
        K.b('#3a7fb5', [0.07, 0.02, 0.05], [s * 0.09, 0.17 + s * 0.05, 0.28]);
      }
      K.b('#3a7fb5', [0.17, 0.04, 0.18], [0, 0.32, -0.1], { c: 0.015 });
    },
  },
  gato: {
    tam: 0.35,
    f(K) {
      const q = { t: 1, r: 0.18, n: 12 };
      K.l(
        '#ffffff',
        [
          [0, 0],
          [0.1, 0],
          [0.115, 0.03],
          [0.105, 0.13],
          [0.065, 0.24],
          [0.05, 0.27],
          [0, 0.28],
        ],
        [0, 0, -0.02],
        q,
      );
      K.place('o', new T.IcosahedronGeometry(0.078, 1), '#ffffff', [0, 0.31, 0.02], {
        ...q,
        ang: 80,
      });
      for (const s of [-1, 1]) {
        K.c('#ffffff', 0.032, 0.004, 0.07, [s * 0.045, 0.355, 0.01], { ...q, n: 4, rz: -s * 0.2 });
        K.b('#26352c', [0.016, 0.022, 0.01], [s * 0.03, 0.32, 0.093], { c: 0.003, r: 0.1 });
        K.c('#ffffff', 0.025, 0.025, 0.16, [s * 0.035, 0, 0.08], { ...q, n: 6 });
      }
      K.t(
        '#ffffff',
        [
          [0.05, 0.02, -0.1],
          [0.15, 0.03, -0.08],
          [0.17, 0.05, 0.05],
          [0.1, 0.05, 0.12],
        ],
        0.02,
        { ...q, n: 5, s: 8 },
      );
    },
  },
  jornal: {
    tam: 0.35,
    f(K) {
      K.b('#e6e1d2', [0.3, 0.035, 0.38], [0, 0.018, 0], { c: 0.008 });
      K.g(8, [0.28, 0.36], [0, 0.037, 0], { rx: -PI / 2 });
    },
  },
  jornalRolo: {
    tam: 0.35,
    f(K) {
      K.c('#e9e4d6', 0.035, 0.035, 0.34, [-0.17, 0.036, 0], { rz: -PI / 2, n: 8 });
      K.ring('#d0433b', 0.037, 0.004, [0, 0.036, 0], { ry: PI / 2, nt: 10, nr: 3 });
    },
  },
  pipa: {
    tam: 0.9,
    f(K) {
      K.e(
        '#ffffff',
        [
          [0, -0.4],
          [0.32, 0.08],
          [0, 0.36],
          [-0.32, 0.08],
        ],
        0.014,
        [0, 0, 0],
        { t: 1, c: 0.003 },
      );
      K.e(
        '#f8f2e2',
        [
          [0, -0.4],
          [0.32, 0.08],
          [0, 0.08],
        ],
        0.016,
        [0, 0, 0.002],
        { c: 0.003 },
      );
      K.h(WOOD, [0, -0.4, 0.012], [0, 0.36, 0.012], 0.006, { n: 3 });
      K.t(
        '#f8f2e2',
        [
          [0, -0.4, 0],
          [0.08, -0.65, 0.05],
          [-0.06, -0.95, 0],
          [0.05, -1.3, 0.06],
        ],
        0.006,
        { s: 9, n: 3 },
      );
      for (let i = 0; i < 4; i++)
        K.b(
          i % 2 ? '#f3c53c' : '#d94f3d',
          [0.15, 0.06, 0.01],
          [[0.05, 0.06, -0.03, 0.02][i], -0.55 - i * 0.21, 0.03],
          { rz: 0.5 - i * 0.4, c: 0.002 },
        );
    },
  },
  tenis: {
    tam: 0.35,
    f(K) {
      for (const s of [-1, 1]) {
        const y = -0.45 - s * 0.06;
        K.b('#ffffff', [0.09, 0.08, 0.26], [s * 0.07, y, 0.02], { t: 1, rx: 0.9, c: 0.025 });
        K.b('#f4f1ea', [0.095, 0.025, 0.27], [s * 0.07, y - 0.035, -0.02], { rx: 0.9 });
        K.h('#f4f1ea', [s * 0.06, y + 0.08, -0.03], [0, 0.02, 0], 0.005, { n: 3 });
      }
    },
  },
  cartaz1: {
    tam: 0.35,
    f(K) {
      K.g(3, [0.32, 0.42], [0, 0, 0], { arco: 0.205 });
    },
  },
  cartaz2: {
    tam: 0.35,
    f(K) {
      K.g(4, [0.36, 0.5], [0, 0, 0], { arco: 0.204 });
    },
  },
  cartaz3: {
    tam: 0.35,
    f(K) {
      K.g(5, [0.3, 0.36], [0, 0, 0], { arco: 0.206 });
    },
  },
  amarelinha: {
    pe: [1.4, 2.8],
    tam: 0.9,
    f(K) {
      K.g(7, [2.8, 2.8], [0, 0.006, 0], { rx: -PI / 2, r: 0.95 });
    },
  },
  mancha: {
    tam: 0.9,
    f(K) {
      K.g(12, [2.4, 1.8], [0, 0.004, 0], { rx: -PI / 2, r: 0.5 });
    },
  },
  lousa: {
    pe: 0.3,
    tam: 0.9,
    shadow: 1,
    f(K) {
      for (const s of [-1, 1]) {
        K.b(WOOD, [0.6, 0.95, 0.03], [0, 0.48, s * 0.14], { rx: -s * 0.22 });
        K.g(9, [0.54, 0.86], [0, 0.48, s * 0.16], {
          rx: -s * 0.22,
          ry: s < 0 ? PI : 0,
          uv: [0, 0, 1, 1],
        });
      }
    },
  },
};
function buildTrafficLight(K, s) {
  K.c(GRAY, 0.16, 0.14, 0.1, [0, 0, 0], { n: 8 });
  K.h('#5d6663', [0, 0, 0], [0, 5, 0], 0.07, { n: 8, m: 0.2, r: 0.5 });
  K.t(
    '#5d6663',
    [
      [0, 4.6, 0],
      [s * 0.5, 5.05, 0],
      [s * 1.6, 5.2, 0],
      [s * 3.4, 5.25, 0],
    ],
    0.05,
    { s: 10, m: 0.2, r: 0.5 },
  );
  for (const [x, y, k] of [
    [s * 3.2, 5.05, 1],
    [0, 2.95, 0.85],
  ]) {
    K.b('#f0b62e', [0.46 * k, 1.22 * k, 0.04], [x, y, 0.06], { r: 0.6 });
    K.b(BLACK, [0.36 * k, 1.12 * k, 0.24], [x, y, 0.15], { c: 0.04 });
    [
      ['#ff3126', 2],
      ['#ffb300', 3],
      ['#1fdc6a', 4],
    ].forEach(([c, b], i) => {
      const h = y + (1 - i) * 0.35 * k;
      K.c(c, 0.135 * k, 0.12 * k, 0.05, [x, h, 0.265], { rx: PI / 2, n: 14, b, r: 0.3 });
      K.l(
        BLACK,
        [
          [0.15 * k, 0],
          [0.155 * k, 0.1],
        ],
        [x, h, 0.26],
        { rx: PI / 2, f0: PI / 2, f1: PI, n: 8 },
      );
      K.l(
        BLACK,
        [
          [0.145 * k, 0.1],
          [0.14 * k, 0],
        ],
        [x, h, 0.26],
        { rx: PI / 2, f0: PI / 2, f1: PI, n: 8 },
      );
    });
  }
  K.b('#d9d6cc', [0.2, 0.3, 0.14], [0, 1.2, 0.09]);
  K.c('#f0b62e', 0.035, 0.03, 0.03, [0, 1.22, 0.16], { rx: PI / 2, n: 8 });
}

export function cria(F) {
  const { S, Q, PISO } = F,
    ids = ['', ...Q.predios.map((b) => b.id), ...Q.baixos.filter((b) => b.id).map((b) => b.id)],
    sceneryGroup = new T.Group(),
    smallPropsGroup = new T.Group();
  sceneryGroup.name = 'cenario';
  sceneryGroup.add(smallPropsGroup);
  F.grupo.add(sceneryGroup);
  const u = {
      uCenLim: { value: new Float32Array(16).fill(1e4) },
      uCenLimS: { value: new Float32Array(16).fill(1e4) },
      uCenFrente: { value: new T.Vector4(0, 0, 0, 1) },
      uCenAlto: { value: 1e4 },
      uCenAltura: { value: 760 },
      uCenMin: { value: 1 },
      uCenT: F.u.uTempo,
      uCenNoite: F.u.uNoite,
    },
    geos = new Map();

  /* Materials */
  const VERT =
      'attribute vec4 aInst;\nuniform float uCenAltura, uCenMin;\nvarying vec3 vCen;\nvarying vec2 vCenS;\n',
    WORLD_POSITION =
      'vec4 cenM = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ncenM = instanceMatrix * cenM;\n#endif\n';
  function patch(sh) {
    F.injeta(sh);
    Object.assign(sh.uniforms, u);
    sh.vertexShader =
      'attribute vec4 aSup;\nattribute vec3 aCor;\nvarying vec4 vSup;\nvarying float vCenF;\nuniform float uCenLim[16];\n' +
      VERT +
      sh.vertexShader
        .replace(
          '#include <color_vertex>',
          '#include <color_vertex>\nvColor.rgb *= mix(vec3(1.0), aCor, aSup.w); vSup = aSup; vCenF = aInst.z;',
        )
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\n' +
            WORLD_POSITION +
            `vCen = (modelMatrix * cenM).xyz;
        // Projected size in pixels for both orthographic (w = 1) and perspective cameras.
        float cenP = projectionMatrix[1][1] * uCenAltura * .5 / max(gl_Position.w, .01) * aInst.w; vCenS = vec2(smoothstep(2.4, 3.9, cenP * uCenMin), aInst.x < .5 ? 1.0 : 0.0);
        if (aInst.y > uCenLim[int(aInst.x + .5)] || vCenS.x <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`,
        );
    sh.fragmentShader =
      'uniform vec4 uCenFrente;\nuniform float uCenAlto, uCenT, uCenNoite;\nvarying vec3 vCen;\nvarying vec2 vCenS;\nvarying vec4 vSup;\nvarying float vCenF;\n' +
      sh.fragmentShader
        .replace(
          '#include <clipping_planes_fragment>',
          `#include <clipping_planes_fragment>
        if (vCenS.x < 1.0 && vCenS.x <= fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715))))) discard;
        if (vCenS.y > .5 && vCen.y > uCenAlto && dot(vCen, uCenFrente.xyz) + uCenFrente.w < 0.0) discard;`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor = vSup.x;',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor = vSup.y;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
        if (vSup.z > 1.5) { float c = fract(uCenT / 26.0 + vCenF), q = floor(vSup.z + .5), l = c < .4 ? 4.0 : c < .5 ? 3.0 : 2.0; if (abs(q - l) < .5) totalEmissiveRadiance += diffuseColor.rgb * 1.5; else diffuseColor.rgb *= .16; }
        else totalEmissiveRadiance += diffuseColor.rgb * vSup.z * uCenNoite;`,
        );
  }
  const mat = (name, p) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, ...p });
    m.name = 'cenario_' + name;
    m.onBeforeCompile = patch;
    m.customProgramCacheKey = () => 'cenario_' + name;
    return m;
  };
  const M = {
    o: mat('pecas', {}),
    v: mat('vidro', { transparent: true, opacity: 0.34, depthWrite: false }),
    d: mat('figuras', {
      map: atlas(),
      transparent: true,
      alphaTest: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2,
    }),
  };
  M.d.alphaTest = 0.2;
  const mSombra = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  mSombra.customProgramCacheKey = () => 'cenario_sombra';
  mSombra.onBeforeCompile = (sh) => {
    sh.uniforms.uCenLimS = u.uCenLimS;
    sh.vertexShader =
      'attribute vec4 aInst;\nuniform float uCenLimS[16];\n' +
      sh.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nif (aInst.y > uCenLimS[int(aInst.x + .5)]) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
      );
  };
  const getPiece = (n) => {
    if (!geos.has(n)) {
      const K = new Kit();
      PIECES[n].f(K);
      geos.set(n, { o: mergeGeometry(K.o), v: mergeGeometry(K.v), d: mergeGeometry(K.d, true) });
    }
    return geos.get(n);
  };

  /* Placement */
  let instances,
    occupied,
    newObstacles,
    sceneKey = '',
    obstacleSource = null,
    sceneryObstacles = [];
  const facingAngle = (dx, dy) => Math.atan2(dx, -dy),
    S0 = 0,
    N0 = PI,
    L0 = PI / 2,
    O0 = -PI / 2; // Front-facing directions are south (avenue), north, east, and west.
  const insidePolygon = (x, y, p) => {
    let d = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [a, b] = p[i],
        [c, e] = p[j];
      if (b > y !== e > y && x < ((c - a) * (y - b)) / (e - b) + a) d = !d;
    }
    return d;
  };
  const distanceToSegment = (x, y, a, b, c, d) => {
      const l = (c - a) ** 2 + (d - b) ** 2,
        t = l ? Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (d - b)) / l)) : 0;
      return Math.hypot(x - a - (c - a) * t, y - b - (d - b) * t);
    },
    distanceToRectangle = (x, y, [a, b, c, d]) =>
      Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d));
  const distanceToPolygon = (x, y, p) =>
      insidePolygon(x, y, p)
        ? 0
        : Math.min(...p.map((a, i) => distanceToSegment(x, y, ...a, ...p[(i + 1) % p.length]))),
    distanceToObstacle = (x, y, { t, d }) =>
      t === 'caixa'
        ? distanceToRectangle(x, y, d)
        : t === 'circulo'
          ? Math.hypot(x - d[0], y - d[1]) - d[2]
          : distanceToSegment(x, y, d[0], d[1], d[2], d[3]) - d[4] / 2;
  const gates = Q.cercas.flatMap(([a, b, , l = []]) => {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        k = (s) => [a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L];
      return l.map(([g, w]) => [...k(g), ...k(g + w)]);
    }),
    entryBounds = ([ex, ey, w, d, g]) => {
      const W = g % 180 ? d : w,
        D = g % 180 ? w : d,
        sx = g === 270 ? -1 : g === 90 ? 1 : 0,
        sy = g === 0 ? -1 : g === 180 ? 1 : 0,
        x = sx < 0 ? ex - W : sx > 0 ? ex : ex - W / 2,
        y = sy < 0 ? ey - D : sy > 0 ? ey : ey - D / 2;
      return [x, y, x + W, y + D];
    },
    entries = Q.predios.filter((b) => b.entrada).map((b) => entryBounds(b.entrada));
  const isReserved = (x, y, r) =>
    Math.hypot(x - 3.4, y + 50.4) < r + 1.6 ||
    gates.some((p) => distanceToSegment(x, y, ...p) < r + 1.7) ||
    Q.pedestres.some(
      ([a, b, c, d, v]) =>
        distanceToRectangle(x, y, v ? [a, b - 2, c, d + 2] : [a - 2, b, c + 2, d]) < r + 0.3,
    ) ||
    Q.vagas.some((v) => distanceToRectangle(x, y, v) < r + 0.3) ||
    entries.some((e) => distanceToRectangle(x, y, e) < r + 1) ||
    Q.piscinas.some((p) => distanceToRectangle(x, y, p) < r + 0.1) ||
    [...Q.quadras, ...Q.parquinhos].some((p) => distanceToRectangle(x, y, p) < r + 0.2);
  const intersectsWalls = (x, y, r) =>
    Q.predios.some((b) => distanceToPolygon(x, y, b.p) < r + 0.05) ||
    Q.baixos.some((b) => distanceToRectangle(x, y, b.c) < r - 0.02);
  const groundHeightAt = (x, y) => {
    const d = (r) => distanceToRectangle(x, y, r) === 0;
    if (Q.piscinas.some(([a, b, c, e]) => d([a - 1.3, b - 1.3, c + 1.3, e + 1.3])))
      return PISO + 0.12;
    if (Q.gramados.some(d)) return PISO + 0.1;
    if (Q.lotes.some((l) => insidePolygon(x, y, l.p))) return PISO + 0.05;
    if (insidePolygon(x, y, Q.guia)) return PISO + 0.01;
    for (const [a, b, c, e] of Q.calcadas)
      if (d([a, b, c, e]))
        return d(
          c - a > e - b
            ? [a + 1, e > 0 ? b + 2.6 : b + 0.6, c - 1, e > 0 ? e - 0.5 : e - 2.8]
            : [a + (a < 0 ? 0.6 : 2.4), b + 1, c - (a < 0 ? 2.8 : 0.4), e - 1],
        )
          ? PISO + 0.04
          : PISO + 0.01;
    return 0;
  };
  const MX = new T.Matrix4(),
    QX = new T.Quaternion(),
    EX = new T.Euler();
  function place(
    name,
    x,
    y,
    h,
    rotation = 0,
    { e = 1, cor = '#ffffff', fase = 0, predio = '', rx = 0, rz = 0 } = {},
  ) {
    if (!instances.has(name)) instances.set(name, []);
    instances.get(name).push({
      m: new T.Matrix4().compose(
        new T.Vector3(x, h, -y),
        QX.setFromEuler(EX.set(rx, rotation, rz, 'YXZ')),
        Array.isArray(e) ? new T.Vector3(...e) : new T.Vector3(e, e, e),
      ),
      cor: new T.Color(cor),
      i: [Math.max(0, ids.indexOf(predio)), h, fase, PIECES[name].tam],
    });
  }
  // Place on the ground, sliding sideways if necessary. Return the position if one fits.
  function placeOnGround(name, x, y, rotation = 0, o = {}) {
    const D = PIECES[name],
      e = o.e || 1,
      c = Math.cos(rotation),
      s = Math.sin(rotation);
    let [w, d] = Array.isArray(D.pe) ? D.pe : [D.pe * 2, D.pe * 2];
    w *= e;
    d *= e;
    const halfSpan = Math.abs(w - d) / 2,
      [ax, ay] = w > d ? [c, s] : [s, -c],
      r = Math.min(w, d) / 2;
    for (const k of o.fixo ? [0] : [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3]) {
      const X = x + (o.anda ? o.anda[0] : c) * k,
        Y = y + (o.anda ? o.anda[1] : s) * k,
        n = Math.ceil(halfSpan / 0.25);
      let ok = true;
      for (let i = -n; ok && i <= n; i++) {
        const px = X + ax * halfSpan * (n ? i / n : 0),
          py = Y + ay * halfSpan * (n ? i / n : 0);
        if (
          intersectsWalls(px, py, r) ||
          (!o.pode && isReserved(px, py, r)) ||
          occupied.some(
            (q) => distanceToObstacle(px, py, q) < r + (q.que === 'cenario' ? 0.02 : 0.08),
          )
        )
          ok = false;
      }
      if (!ok) continue;
      const q = {
        t: halfSpan > 0.05 ? 'barra' : 'circulo',
        d:
          halfSpan > 0.05
            ? [X - ax * halfSpan, Y - ay * halfSpan, X + ax * halfSpan, Y + ay * halfSpan, r * 2]
            : [X, Y, r],
        que: 'cenario',
      };
      occupied.push(q);
      if (D.so) newObstacles.push(q);
      place(name, X, Y, o.h ?? groundHeightAt(X, Y), rotation, o);
      return [X, Y];
    }
  }

  /* Street */
  const BRIGHT_COLORS = ['#c8493a', '#2f7f7a', '#e0a02e', '#3a6ea5', '#5c8c4a', '#b5577a'],
    POT_COLORS = ['#b9643f', '#c98560', '#e4ddd0', '#51626b', '#8a4f3a'],
    SAND_COLORS = ['#ffffff', '#e8d9c4', '#d8c0a4', '#c9b8a8'];
  function placeStreetProps(c) {
    const R = seededRandom(c + 'cenario rua'),
      v = (a = 0.08) => R.de(-a, a),
      placeBench = (x, y, g) => {
        const p = placeOnGround('banco', x, y, g + v(0.03), { cor: R.um(SAND_COLORS) });
        if (p && R.chance(0.4))
          place(
            'jornal',
            p[0] + Math.cos(g) * R.de(-0.5, 0.5),
            p[1] + Math.sin(g) * 0.2,
            groundHeightAt(...p) + 0.47,
            g + v(0.6),
          );
        return p;
      },
      placeTrashCan = (x, y) =>
        placeOnGround('lixeira', x, y, R.de(0, 6), {
          cor: R.um(['#3f6f5a', '#52606a', '#3f6f5a', '#8a4b3c']),
          e: R.de(0.94, 1.06),
        });
    // Keep props against the curb on the avenue's narrow sidewalk.
    for (const x of [-9.9, 19.2, 47.6]) placeBench(x, -51.2, N0);
    for (const x of [-30.4, 8.6, 34, 50.6]) placeTrashCan(x, -51.25);
    for (const [x, y] of [
      [-12.6, -51.25],
      [58.6, -51.25],
      [-62.4, 22.4],
      [71.75, 26],
    ])
      placeOnGround('hidrante', x, y, R.de(0, 6), { cor: R.um(['#c8322b', '#d9a02a', '#c8322b']) });
    placeOnGround('correio', 25.8, -51.2, N0);
    placeOnGround('orelhao', 29.8, -51.15, N0, { cor: '#2f7dc0' });
    placeOnGround('orelhao', -77.4, -4, L0, { cor: '#e8852c' });
    placeOnGround('semaforoD', 66.2, -51.2, O0, { fixo: 1, pode: 1 });
    placeOnGround('semaforoD', -55.1, -61.4, L0, { fixo: 1, pode: 1 });
    placeOnGround('semaforoE', -62.2, -44.8, S0, { fixo: 1, pode: 1, fase: 0.5 });
    placeOnGround('semaforoE', -75.4, -39.8, N0, { fixo: 1, pode: 1, fase: 0.5 });
    placeOnGround('semaforoD', 72.45, -45.2, S0, { fixo: 1, pode: 1, fase: 0.5 });
    for (const [x, y, g] of [
      [-61.3, -47.9, 0.1],
      [64.8, -51.25, 0],
      [71.6, 59.7, 0],
      [-64.4, 61.5, 0.05],
      [-54, -61.5, 0],
    ])
      placeOnGround('placaRua', x, y, g, { pode: 1 });
    for (const [x, y] of [
      [-64.5, 54.4],
      [71.6, 57.9],
    ])
      placeOnGround('pare', x, y, S0, { pode: 1 });
    placeOnGround('pare', -57.6, 66.45, L0);
    placeOnGround('pare', 62, 74.95, O0);
    const roadwork = placeOnGround('reparo', -37.4, -51.18, 0);
    if (roadwork) {
      placeOnGround('cavalete', roadwork[0] - 1.6, -51.2, L0 + 0.1, { fixo: 1, e: 0.75 });
      for (const [a, b] of [
        [1.15, -0.1],
        [1.2, 0.3],
        [-1.05, 0.42],
      ])
        placeOnGround('cone', roadwork[0] + a, roadwork[1] + b, R.de(0, 3), { e: R.de(0.9, 1.1) });
    }
    for (const [x, y] of [
      [-20, -57.3],
      [31, -55.4],
      [-68.2, 12],
      [-72.4, 38],
      [77.6, -12],
      [75.8, 34],
      [-8, 70.4],
      [36, 71.4],
      [50, -57.6],
    ])
      place('bueiro', x, y, 0.004, R.de(0, 3), { e: R.de(0.95, 1.15) });
    for (const [x, y, g] of [
      [-24, -51.82, 0],
      [24, -51.82, 0],
      [60, -51.82, 0],
      [-20, 67.02, 0],
      [26, 67.02, 0],
      [-30, -60.78, 0],
      [40, -60.78, 0],
    ])
      place('grelha', x, y, 0.004, g);
    for (let i = 0; i < 9; i++) {
      const [a, b] = R.um([
        [R.de(-50, 60), R.de(-59, -53)],
        [R.de(-73, -67), R.de(-25, 50)],
        [R.de(74, 80), R.de(-35, 50)],
        [R.de(-45, 60), R.de(68.5, 73)],
      ]);
      place('mancha', a, b, 0.02, R.de(0, 6), { e: R.de(0.6, 1.2) });
    }
    // Across the street the sidewalk is wider.
    placeOnGround('ponto', 0, -63.95, N0);
    placeOnGround('ponto', -5, 77.5, S0);
    placeOnGround('banca', 21.4, -65, N0);
    placeOnGround('pipoqueira', 27, -63.4, N0 + 0.15);
    placeTrashCan(3, -63.6);
    placeTrashCan(-8.6, 77.2);
    placeTrashCan(24.2, -63.8);
    for (const x of [-42, -20.5, 43.5, 60]) {
      placeBench(x, -63.6, N0);
      if (R.chance(0.6)) placeTrashCan(x + 1.5, -63.6);
    }
    for (const y of [22, -17, 40.5, 56]) {
      placeBench(-77.6, y, L0);
      if (R.chance(0.5)) placeTrashCan(-77.6, y + 1.5);
    }
    for (const x of [-31, 25.5, 49]) {
      placeBench(x, 77, S0);
      if (R.chance(0.5)) placeTrashCan(x - 1.5, 77);
    }
    for (const y of [1, -25, 28]) placeBench(83.5, y, O0);
    for (const x of [-37, -26, 14.5, 38, 56.5])
      placeOnGround('floreira', x, -63.7, N0, {
        cor: R.um(['#e25b6a', '#f3c53c', '#f4efe6', '#c779c9']),
      });
    for (const y of [34.5, 15, -36])
      placeOnGround('floreira', -77.5, y, L0, { cor: R.um(['#e25b6a', '#f3c53c', '#f4efe6']) });
    // Put planters by the storefront, tables in the side patio, and a bike rack on the opposite side.
    for (const x of [26, 30.8, 35.5])
      placeOnGround('floreira', x, -48.98, S0, {
        cor: R.um(['#e25b6a', '#f3c53c', '#f4efe6', '#c779c9']),
        e: 0.95,
      });
    placeOnGround('lousa', 38.9, -49.3, 0.3);
    for (const [x, y] of [
      [42, -46.6],
      [45.4, -45],
      [42.2, -42.6],
      [45.3, -40.6],
      [42.3, -38.4],
    ]) {
      const p = placeOnGround('mesa', x, y, R.de(0, 6));
      if (!p) continue;
      const cor = R.um(BRIGHT_COLORS);
      if (R.chance(0.8))
        place('guardasol', p[0], p[1], groundHeightAt(...p), R.de(0, 6), {
          cor,
          rz: v(0.04),
          e: R.de(0.92, 1.02),
        });
      const n = (2 + R.n() * 2.6) | 0,
        g0 = R.de(0, 6);
      for (let i = 0; i < n; i++) {
        const g = g0 + (i / n) * 6.283 + v(0.25),
          d = R.de(0.66, 0.82);
        placeOnGround(
          'cadeira',
          p[0] + Math.cos(g) * d,
          p[1] + Math.sin(g) * d,
          facingAngle(-Math.cos(g), -Math.sin(g)) + v(0.25),
          { fixo: 1, cor: R.chance(0.85) ? '#33413d' : cor },
        );
      }
    }
    const bi = placeOnGround('suporte', 21.4, -45.8, O0);
    if (bi)
      for (const k of [-0.9, -0.3, 0.9])
        if (R.chance(0.92))
          place(
            'bicicleta',
            bi[0] + v(0.05),
            bi[1] + k + 0.13,
            groundHeightAt(...bi),
            O0 + (R.chance(0.4) ? PI : 0) + v(0.06),
            { cor: R.um(BRIGHT_COLORS), rz: 0.07 },
          );
    const b2 = placeOnGround('suporte', -8.6, -40.2 + 4.2, 0);
    if (b2)
      for (const k of [-0.3, 0.3])
        place('bicicleta', b2[0] + k + 0.13, b2[1], groundHeightAt(...b2), v(0.08), {
          cor: R.um(BRIGHT_COLORS),
          rz: 0.07,
        });
    // Place trash, cardboard, and pallets behind the buildings.
    for (const [x, y, n] of [
      [24, -34.5, 5],
      [23.9, -20, 3],
      [35.4, -20, 4],
      [-42.1, 43.6, 4],
      [46.4, -12, 4],
      [29.5, 8.7, 3],
      [57.2, 24.6, 3],
      [-36, 49.2, 3],
    ])
      for (let i = 0; i < n; i++) {
        const s = R.chance(0.6);
        placeOnGround(s ? 'saco' : 'papelao', x + v(0.8), y + v(1), R.de(0, 6), {
          cor: s ? R.um(['#2b2e31', '#2b2e31', '#33506b', '#4b4d48']) : R.um(SAND_COLORS),
          e: R.de(0.75, 1.15),
        });
      }
    for (const [x, y] of [
      [22.2, -30.5],
      [35.4, -28],
      [-41.6, 47.5],
      [58.3, 52.6],
    ])
      placeOnGround('palete', x, y, v(0.3) + (R.chance(0.5) ? L0 : 0));
    // Place a pair of pots and the day's newspaper at building entrances.
    for (const B of Q.predios)
      if (B.entrada) {
        const e = entryBounds(B.entrada),
          g = B.entrada[4],
          cor = R.um(POT_COLORS);
        for (const s of [0, 1]) {
          const [x, y] =
            g % 180
              ? [g === 270 ? e[0] + 0.5 : e[2] - 0.5, s ? e[3] + 0.5 : e[1] - 0.5]
              : [s ? e[2] + 0.5 : e[0] - 0.5, g ? e[3] - 0.5 : e[1] + 0.5];
          placeOnGround('vaso', x, y, R.de(0, 6), { cor, e: R.de(0.95, 1.2), pode: 1, fixo: 1 });
        }
        if (R.chance(0.75))
          place(
            R.um(['jornal', 'jornalRolo']),
            (e[0] + e[2]) / 2 + R.de(0.8, 1.6),
            (e[1] + e[3]) / 2 + R.de(-1, 1),
            PISO + 0.12,
            R.de(0, 6),
          );
      }
    for (const [a, b, c1, d] of Q.piscinas)
      for (const [x, y] of [
        [a - 0.8, b + 2.2],
        [c1 + 0.8, d - 1.5],
        [a + 1.5, b - 0.8],
      ])
        if (R.chance(0.7))
          placeOnGround('guardasol', x, y, R.de(0, 6), {
            cor: R.um(BRIGHT_COLORS),
            rz: v(0.05),
            h: PISO + 0.12,
          });
    for (const [x, y, g] of [
      [-6, 47.4, N0],
      [-17.8, 42.9, N0],
      [-37.6, -20.4, L0],
      [-22.2, 28, O0],
      [-0.2, 20, O0],
      [57, 32.4, S0],
      [56.5, 3, S0],
    ])
      placeBench(x, y, g);
    // Small scenes.
    placeOnGround('amarelinha', -9.6, 45.9, 0.2);
    placeOnGround('triciclo', -2.6, 46.4, R.de(0, 6));
    placeOnGround('bola', -8.2, -32.4, R.de(0, 6), { cor: '#e05a3e' });
    placeOnGround('bola', 55.5, -34.8, 0, { cor: '#f4f1e8' });
    place('gato', 58.6, -49.3, 2.3, 0.4, { cor: '#f1ede2' });
    place('gato', 14.2, -48.9 + 0.1, 2.9, -0.3, { cor: '#e39a4c' });
    place('gato', -61.4, 11.6, 2.9, -1.2, { cor: '#3a3d42' });
    const wirePoint = (l, i, t, o, z, q) => {
      const a = Q.postes[l][i],
        b = Q.postes[l][i + 1],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      return [
        a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / L) * o,
        a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / L) * o,
        z - 4 * q * t * (1 - t),
      ];
    };
    for (const [l, i, t, cor] of [
      [1, 2, 0.42, '#d9433b'],
      [2, 1, 0.6, '#3a7fc0'],
      [3, 2, 0.3, '#8a4fb0'],
    ]) {
      const p = wirePoint(l, i, t, 0.9, 8.9, 0.5);
      place('pipa', p[0], p[1], p[2] - 0.12, R.de(-0.6, 1.4), {
        cor,
        rz: R.de(-0.7, 0.7),
        e: 1.25,
      });
    }
    for (const [l, i, t] of [
      [1, 1, 0.8],
      [0, 1, 0.3],
    ]) {
      const p = wirePoint(l, i, t, 0.15, 6.2, 0.8);
      place('tenis', ...p, R.de(0, 3), { cor: R.um(['#c8493a', '#3a6ea5', '#44484c']), e: 1.2 });
    }
    for (const l of Q.postes)
      l.forEach(([x, y], i) => {
        if (!i && l !== Q.postes[0] && l !== Q.postes[3]) return;
        const g = y < -40 ? 0 : x > 60 ? O0 : y > 60 ? N0 : L0;
        for (const n of [1, 2, 3])
          if (R.chance(0.42))
            place(
              'cartaz' + n,
              x,
              y,
              PISO + 1.15 + n * 0.22 + v(0.05),
              g + (n - 2) * 1.6 + v(0.3),
              { rz: v(0.05) },
            );
      });
  }

  /* Facades and rooftops */
  const isRecessed = (p, i) => {
    const n = p.length,
      [z, a, b, c] = [-1, 0, 1, 2].map((k) => p[(i + k + n) % n]),
      g = (s, q, e) => (q[0] - s[0]) * (e[1] - q[1]) - (q[1] - s[1]) * (e[0] - q[0]);
    return g(z, a, b) < 0 && g(a, b, c) < 0;
  };
  // Match the openings made by quarteirao.js on each side: [distance, width, sill height].
  function windowOpenings(B, i, L) {
    if (B.semJanela?.includes(i) || B.varandas?.some((v) => v[0] === i)) return [];
    if (B.cegas?.includes(i)) return L > 4 ? [[L / 2, 1.3, 1]] : [];
    if (B.pilares) {
      const k = Math.round(L / 3.7);
      return Array.from({ length: k }, (_, j) => [(L * (j + 0.5)) / k, L / k - 0.9, 1.05]);
    }
    if (L < 2.2) return [];
    if (isRecessed(B.p, i))
      return L > 5
        ? [
            [L * 0.27, 2, 0.85],
            [L * 0.73, 2, 0.85],
          ]
        : [[L / 2, Math.min(2, L - 0.9), 0.9]];
    if (L < 4) return [[L / 2, Math.min(1.5, L - 1), 1]];
    if (L < 7.9)
      return [
        [L * 0.27, 1.35, 1],
        [L * 0.73, 1.35, 1],
      ];
    const n = Math.max(3, Math.round(L / 3.3));
    return Array.from({ length: n }, (_, j) => [(L * (j + 0.5)) / n, 1.5, 1, j % 5 === 2]).filter(
      (v) => !v[3],
    );
  }
  function decorateTower(B, c) {
    const g = S.predios.get(B.id);
    if (!g) return;
    const R = seededRandom(c + 'cenario ' + B.id),
      topo = g.userData.topo - (B.telhado ? 4 : 6),
      h0 = B.baixo ? PISO : PISO + GROUND_FLOOR_HEIGHT,
      n = Math.round((topo - h0) / FLOOR_HEIGHT),
      p = B.p,
      predio = B.id;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        m = [t[1], -t[0]],
        rotation = facingAngle(...m),
        em = (s, d) => [a[0] + t[0] * s + m[0] * d, a[1] + t[1] * s + m[1] * d];
      for (const [s, w, pe] of windowOpenings(B, i, L))
        for (let f = 0; f < n; f++) {
          const r = R.n(),
            k = R.n(),
            h = h0 + f * FLOOR_HEIGHT + pe,
            cor = R.um(POT_COLORS);
          if (w < 1) continue;
          if (r < 0.135)
            place('arcond', ...em(s + (k - 0.5) * Math.max(0, w - 0.9), 0.01), h - 0.76, rotation, {
              predio,
            });
          else if (r < 0.23)
            place('jardineira', ...em(s, 0.005), h - 0.2, rotation, {
              predio,
              cor,
              e: [Math.min(1.25, w / 1.15) * (0.8 + k * 0.2), 1, 1],
            });
        }
      const v = B.varandas?.find((x) => x[0] === i);
      if (v)
        for (let f = 0; f < n; f++)
          for (const lado of [-1, 1]) {
            const r = R.n(),
              k = R.n(),
              cor = R.um(POT_COLORS),
              viva = R.um(BRIGHT_COLORS);
            if (r > 0.62) continue;
            const q = PI / 2 + lado * (0.55 + k * 0.35),
              P = em(
                L * v[1] - ((Math.cos(q) * v[2]) / 2) * 0.74,
                Math.sin(q) ** 0.7 * v[3] * 0.66,
              ),
              h = h0 + f * FLOOR_HEIGHT + 0.02;
            if (r < 0.38) place('vaso', ...P, h, k * 6, { predio, cor, e: 0.62 + k * 0.3 });
            else if (r < 0.5)
              place('cadeira', ...P, h, rotation + k - 0.5, { predio, cor: viva, e: 0.95 });
            else place('varalzinho', ...P, h, rotation + k * 0.4, { predio, cor: viva });
          }
    });
    if (B.telhado) {
      place('antena', 58, -12.4, topo + 3.4, R.de(0, 6), { predio });
      place('parabolica', 58, -10.6, topo + 3.38, 0.6, { predio });
      return;
    }
    const X = g.userData.centro[0],
      Y = g.userData.centro[1],
      ax = B.arco ? [-0.6, -22.5, 6.2, -14] : [X - 4.2, Y - 3.6, X + 4.2, Y + 3.6],
      excludedAreas = [ax];
    if (B.arco) excludedAreas.push([-1.5, -29.6, 7.7, -11.6]);
    else
      for (let i = 0; i < 3; i++)
        excludedAreas.push(
          [ax[0] - 2.9, ax[1] + 0.5 + i * 2.4, ax[0] - 1.9, ax[1] + 1.5 + i * 2.4],
          [ax[2] + 1.6, ax[1] + 0.6 + i * 2.4, ax[2] + 2.5, ax[1] + 1.4 + i * 2.4],
        );
    const xs = p.map((q) => q[0]),
      ys = p.map((q) => q[1]),
      placedProps = [],
      placeRoofProp = (name, r, o = {}) => {
        for (let k = 0; k < 40; k++) {
          const x = R.de(Math.min(...xs), Math.max(...xs)),
            y = R.de(Math.min(...ys), Math.max(...ys));
          if (
            excludedAreas.some((e) => distanceToRectangle(x, y, e) < r + 0.12) ||
            placedProps.some((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + r + 0.1) ||
            !insidePolygon(x, y, p) ||
            p.some((a, i) => distanceToSegment(x, y, ...a, ...p[(i + 1) % p.length]) < r + 0.3)
          )
            continue;
          placedProps.push([x, y, r]);
          place(name, x, y, topo + 0.02, o.rotation ?? R.um([0, L0, N0, O0]), { predio, ...o });
          return [x, y];
        }
      };
    placeRoofProp('duto', 1.55);
    if (R.chance(0.7)) placeRoofProp('duto', 1.55);
    for (let i = 0; i < 3; i++) placeRoofProp('solar', 1.2, { rotation: S0 });
    if (R.chance(0.75)) placeRoofProp('varal', 1.65, { cor: R.um(BRIGHT_COLORS) });
    if (R.chance(0.6)) placeRoofProp('claraboia', 1.05);
    for (let i = 0; i < 4; i++) placeRoofProp('exaustor', 0.42, { e: R.de(0.85, 1.25) });
    for (let i = 0; i < 2; i++)
      placeRoofProp('parabolica', 0.65, { rotation: R.de(-0.3, 0.9), e: R.de(0.9, 1.3) });
    if (R.chance(0.5)) {
      const q = placeRoofProp('cadeira', 0.6, { cor: R.um(BRIGHT_COLORS) });
      if (q)
        place('vaso', q[0] + 0.5, q[1], topo + 0.02, 0, { predio, cor: R.um(POT_COLORS), e: 0.7 });
    }
    if (R.chance(0.35)) placeRoofProp('bola', 0.2, { cor: '#f3c53c' });
    for (const s of [-1, 1])
      B.arco
        ? place('caixadagua', 2.8, -19 + s * 0.98, topo + 5.4, s, { predio, e: 0.95 })
        : place('caixadagua', X - 1.35, Y + s * 1.02, topo + 5.4, R.de(0, 6), { predio, e: 0.95 });
    place('parabolica', ax[2] - 0.8, ax[1] + 0.8, topo + 3.1, 0.5, { predio, e: 1.2 });
    place('antena', ax[0] + 0.8, ax[3] - 0.7, topo + 3.1, R.de(0, 6), { predio });
    place('arcond', ax[0] + 3.4, ax[1] - 0.02, topo + 1.7, S0, { predio });
    place('arcond', ax[0] + 4.5, ax[1] - 0.02, topo + 1.7, S0, { predio });
  }
  function decorateLowBuilding(C, k, c) {
    const R = seededRandom(c + 'cenario baixo' + k),
      [x0, y0, x1, y1] = C.c,
      p = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      n = Math.max(1, Math.round(C.h / 3)),
      alto = C.h / n,
      predio = C.id || '',
      cor = R.um(BRIGHT_COLORS),
      isClear = (x, y) =>
        !Q.baixos.some((b) => b !== C && distanceToRectangle(x, y, b.c) < 0.3) &&
        !occupied.some((q) => q.que !== 'cenario' && distanceToObstacle(x, y, q) < 0.55);
    p.forEach((a, i) => {
      const b = p[(i + 1) % 4],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
        m = [t[1], -t[0]],
        rotation = facingAngle(...m),
        em = (s, d) => [a[0] + t[0] * s + m[0] * d, a[1] + t[1] * s + m[1] * d],
        vit = C.vitrine && i === 0,
        q = Math.max(1, Math.floor(L / 3.6));
      for (const s of vit
        ? [3, 7.7, 12.4]
        : Array.from({ length: q }, (_, j) => (L * (j + 0.5)) / q))
        for (let f = vit ? 1 : 0; f < n; f++) {
          const r = R.n(),
            h = PISO + f * alto;
          if (!isClear(...em(s, 0.7))) continue;
          if (vit || r < (f ? 0.12 : 0.4))
            place('toldo', ...em(s, 0.01), h + (vit ? 2.55 : 2.42), rotation, {
              predio,
              cor: vit ? '#c8493a' : cor,
              e: [0.95, 1, 0.9],
            });
          if (vit || (r > 0.3 && r < 0.55))
            place('jardineira', ...em(s, 0.005), h + (vit ? 0.8 : 0.85), rotation, {
              predio,
              cor: R.um(POT_COLORS),
              e: [1.2, 1, 1],
            });
          else if (r > 0.82) place('arcond', ...em(s, 0.01), h + 0.28, rotation, { predio });
        }
    });
    const X = (x0 + x1) / 2,
      Y = (y0 + y1) / 2,
      w = x1 - x0 + 1.1,
      d = y1 - y0 + 1.1,
      z = PISO + C.h;
    if (C.telhado !== 'reto') {
      const q = Math.min(w, d) / 2,
        roofRidge =
          C.telhado === 'quatro' ? z + q * 0.42 : z + ((C.telhado === 'duasX' ? d : w) / 2) * 0.4,
        longAxisX = C.telhado === 'duasX' || (C.telhado === 'quatro' && w > d),
        s = (Math.abs(w - d) / 2) * 0.6;
      place('antena', X + (longAxisX ? s : 0), Y + (longAxisX ? 0 : s), roofRidge, R.de(0, 6), {
        predio,
        e: 0.9,
      });
      if (C.id === 'casa2')
        place('gato', X - (longAxisX ? s : 0), Y, roofRidge + 0.16, 0.6, {
          predio,
          cor: '#e8e2d4',
        });
      return;
    }
    const placedProps = [
        [x0 + 2, y1 - 2, 1],
        [x1 - 2, y0 + 1.8, 0.8],
        [x1 - 2, y0 + 3.8, 0.8],
      ],
      placeRoofProp = (name, r, o = {}) => {
        for (let j = 0; j < 30; j++) {
          const x = R.de(x0 + r + 0.3, x1 - r - 0.3),
            y = R.de(y0 + r + 0.3, y1 - r - 0.3);
          if (placedProps.some((e) => Math.hypot(e[0] - x, e[1] - y) < e[2] + r + 0.1)) continue;
          placedProps.push([x, y, r]);
          place(name, x, y, z + 0.02, R.um([0, L0, N0, O0]), { predio, ...o });
          return;
        }
      },
      isLarge = w * d > 120;
    if (C.id === 'casa1') placeRoofProp('varal', 1.65, { cor: '#e8edf2' });
    else placeRoofProp('duto', 1.55);
    if (isLarge) {
      placeRoofProp('duto', 1.55);
      placeRoofProp('claraboia', 1.05);
      placeRoofProp('claraboia', 1.05);
    }
    for (let i = 0; i < (isLarge ? 5 : 2); i++)
      placeRoofProp('exaustor', 0.42, { e: R.de(0.85, 1.3) });
    placeRoofProp('parabolica', 0.65, { e: 1.2 });
    placeRoofProp('bola', 0.2, { cor: '#e05a3e' });
    place('gato', x1 - 1, y0 + 0.1, z + 0.6, 0.3, { predio, cor: '#e39a4c' });
  }

  /* Meshes */
  function buildMeshes() {
    for (const { capture } of culledBatches) {
      capture.removeFromParent();
      capture.geometry.dispose();
      capture.dispose();
    }
    culledBatches.length = 0;
    for (const g of [sceneryGroup, smallPropsGroup])
      for (const m of [...g.children])
        if (m.isMesh) {
          g.remove(m);
          m.geometry.dispose();
          m.dispose?.();
        }
    const mergedBatches = new Map();
    for (const [name, l] of instances) {
      const G = getPiece(name),
        D = PIECES[name],
        parent = D.tam < 0.5 ? smallPropsGroup : sceneryGroup,
        shadow = D.tam > 50 || !!D.shadow;
      for (const k of ['o', 'v', 'd']) {
        if (!G[k]) continue;
        if (k !== 'o' || l.length <= 3) {
          const c = `${k}${parent === smallPropsGroup ? 'm' : ''}${k === 'o' && shadow ? 's' : ''}`;
          if (!mergedBatches.has(c))
            mergedBatches.set(c, { k, parent, shadow: k === 'o' && shadow, l: [] });
          for (const x of l) mergedBatches.get(c).l.push([G[k], x]);
          continue;
        }
        const g = new T.BufferGeometry();
        g.setIndex(G.o.index);
        for (const a in G.o.attributes) g.setAttribute(a, G.o.attributes[a]);
        const A = new Float32Array(l.length * 4),
          C = new Float32Array(l.length * 3),
          m = new T.InstancedMesh(g, M.o, l.length);
        l.forEach((x, i) => {
          m.setMatrixAt(i, x.m);
          A.set(x.i, i * 4);
          x.cor.toArray(C, i * 3);
        });
        g.setAttribute('aInst', new T.InstancedBufferAttribute(A, 4));
        g.setAttribute('aCor', new T.InstancedBufferAttribute(C, 3));
        addMesh(m, 'cenario_' + name, shadow, parent);
        registerCulling(m, l, D.tam, ['jardineira', 'arcond', 'toldo'].includes(name));
      }
    }
    for (const [c, { k, parent, shadow, l }] of mergedBatches) {
      const nv = l.reduce((s, [g]) => s + g.attributes.position.count, 0),
        ni = l.reduce((s, [g]) => s + g.index.count, 0),
        at = {
          position: 3,
          normal: 3,
          color: 3,
          aSup: 4,
          aInst: 4,
          aCor: 3,
          ...(k === 'd' && { uv: 2 }),
        },
        B = {},
        I = new Uint32Array(ni),
        p = new T.Vector3(),
        N = new T.Matrix3();
      for (const a in at) B[a] = new Float32Array(nv * at[a]);
      let v = 0,
        j = 0;
      for (const [g, x] of l) {
        const n = g.attributes.position.count;
        N.getNormalMatrix(x.m);
        for (const a in at) if (g.attributes[a]) B[a].set(g.attributes[a].array, v * at[a]);
        for (let i = 0; i < n; i++) {
          p.fromArray(B.position, (v + i) * 3)
            .applyMatrix4(x.m)
            .toArray(B.position, (v + i) * 3);
          p.fromArray(B.normal, (v + i) * 3)
            .applyMatrix3(N)
            .normalize()
            .toArray(B.normal, (v + i) * 3);
          B.aInst.set(x.i, (v + i) * 4);
          x.cor.toArray(B.aCor, (v + i) * 3);
        }
        for (let i = 0; i < g.index.count; i++) I[j++] = g.index.getX(i) + v;
        v += n;
      }
      const g = new T.BufferGeometry();
      for (const a in at) g.setAttribute(a, new T.BufferAttribute(B[a], at[a]));
      g.setIndex(new T.BufferAttribute(I, 1));
      addMesh(new T.Mesh(g, M[k]), 'cenario_juntos_' + c, shadow, parent);
    }
  }
  /* Instances outside the frame or too small move to the end of the list and are skipped by the main pass. All instances are drawn in the shadow pass.
     The culling calculation and shader use the same pixel size. */
  const culledBatches = [],
    frustum = new T.Frustum(),
    PV = new T.Matrix4(),
    VC = new T.Matrix4();
  let savedViewportHeight = null;
  function registerCulling(m, l, tam, facade) {
    // Facade pieces are occluded by the building when viewed from behind.
    m.geometry.computeBoundingSphere();
    const s = m.geometry.boundingSphere,
      e = {
        m,
        l,
        tam,
        vis: new Uint8Array(l.length).fill(1),
        bounds: l.map((x) => s.clone().applyMatrix4(x.m)),
        A: m.geometry.attributes.aInst,
        C: m.geometry.attributes.aCor,
        facing: facade && l.map((x) => new T.Vector3(0, 0, 1).transformDirection(x.m)),
      };
    m.computeBoundingSphere();
    // Share the piece geometry and give captures their own compacted instance attributes.
    const g = new T.BufferGeometry().setIndex(m.geometry.index);
    for (const name in m.geometry.attributes) g.setAttribute(name, m.geometry.attributes[name]);
    const capture = new T.InstancedMesh(g, m.material, l.length);
    e.captureA = new T.InstancedBufferAttribute(new Float32Array(l.length * 4), 4);
    e.captureC = new T.InstancedBufferAttribute(new Float32Array(l.length * 3), 3);
    e.captureA.setUsage(T.DynamicDrawUsage);
    e.captureC.setUsage(T.DynamicDrawUsage);
    g.setAttribute('aInst', e.captureA);
    g.setAttribute('aCor', e.captureC);
    capture.instanceMatrix.setUsage(T.DynamicDrawUsage);
    capture.boundingSphere = m.boundingSphere;
    capture.frustumCulled = capture.visible = false;
    addMesh(capture, m.name, false, m);
    e.capture = capture;
    e.captureOrder = new Int32Array(l.length).fill(-1);
    e.savedLayers = null;
    culledBatches.push(e);
    let n = 0;
    if (m.castShadow) {
      m.onBeforeShadow = () => {
        n = m.count;
        m.count = l.length;
      };
      m.onAfterShadow = () => {
        m.count = n;
      };
    }
  }
  function nearestClipW(e, b, orto) {
    const { x, y, z } = b.center;
    return Math.max(0.01, e[3] * x + e[7] * y + e[11] * z + e[15] - (orto ? 0 : b.radius));
  }
  function cullInstances(cam) {
    const W = S.mundo.matrixWorld;
    PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(W);
    VC.copy(W).invert().multiply(cam.matrixWorld);
    /* The neighborhood rotates the world, so culling uses city-block coordinates. */ frustum.setFromProjectionMatrix(
      PV,
    );
    const k = cam.projectionMatrix.elements[5] * u.uCenAltura.value * 0.5 * u.uCenMin.value,
      e = PV.elements,
      C = VC.elements,
      orto = e[15] === 1 && !cam.isPerspectiveCamera;
    for (const x of culledBatches) {
      if (!x.m.parent.visible) continue;
      let n = 0,
        changed = false;
      for (let i = 0; i < x.l.length; i++) {
        const b = x.bounds[i],
          c = b.center,
          w = nearestClipW(e, b, orto);
        let v = (k / w) * x.tam > 2.4 && frustum.intersectsSphere(b) ? 1 : 0;
        if (v && x.facing) {
          const f = x.facing[i],
            X = orto ? C[8] : C[12] - c.x,
            Y = orto ? C[9] : C[13] - c.y,
            Z = orto ? C[10] : C[14] - c.z;
          if (f.x * X + f.y * Y + f.z * Z < -0.3 * Math.hypot(X, Y, Z)) v = 0;
        }
        n += v;
        if (v !== x.vis[i]) {
          x.vis[i] = v;
          changed = true;
        }
      }
      x.m.count = n;
      if (!changed) continue;
      let a = 0,
        z = n;
      for (let i = 0; i < x.l.length; i++) {
        const j = x.vis[i] ? a++ : z++,
          q = x.l[i];
        x.m.setMatrixAt(j, q.m);
        x.A.set(q.i, j * 4);
        q.cor.toArray(x.C.array, j * 3);
      }
      x.m.instanceMatrix.needsUpdate = x.A.needsUpdate = x.C.needsUpdate = true;
    }
  }
  function insideCapture(b, planeCount) {
    for (let i = 0; i < planeCount; i++)
      if (frustum.planes[i].distanceToPoint(b.center) < -b.radius) return false;
    return true;
  }
  function beginCapture(cam, height, sidePlanesOnly) {
    if (!sceneryGroup.visible) return;
    savedViewportHeight = u.uCenAltura.value;
    u.uCenAltura.value = height;
    PV.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(S.mundo.matrixWorld);
    frustum.setFromProjectionMatrix(PV);
    const k = cam.projectionMatrix.elements[5] * height * 0.5 * u.uCenMin.value,
      e = PV.elements,
      orto = !cam.isPerspectiveCamera,
      planeCount = sidePlanesOnly ? 4 : 6;
    for (const x of culledBatches) {
      if (!x.m.visible || !x.m.parent.visible) continue;
      const { capture, captureOrder, captureA, captureC } = x;
      let n = 0,
        changed = false;
      for (let i = 0; i < x.l.length; i++) {
        const b = x.bounds[i];
        if ((k / nearestClipW(e, b, orto)) * x.tam <= 2.4 || !insideCapture(b, planeCount))
          continue;
        if (captureOrder[n] !== i) {
          const q = x.l[i];
          captureOrder[n] = i;
          capture.setMatrixAt(n, q.m);
          captureA.set(q.i, n * 4);
          q.cor.toArray(captureC.array, n * 3);
          changed = true;
        }
        n++;
      }
      if (changed)
        capture.instanceMatrix.needsUpdate = captureA.needsUpdate = captureC.needsUpdate = true;
      capture.count = n;
      // Three.js still visits the capture child when the main mesh is masked out by layers.
      capture.layers.mask = x.savedLayers = x.m.layers.mask;
      capture.visible = n > 0;
      x.m.layers.mask = 0;
    }
  }
  function endCapture() {
    if (savedViewportHeight === null) return;
    u.uCenAltura.value = savedViewportHeight;
    savedViewportHeight = null;
    for (const x of culledBatches) {
      if (x.savedLayers === null) continue;
      x.capture.visible = false;
      x.m.layers.mask = x.savedLayers;
      x.savedLayers = null;
    }
  }
  const antes = S.cena.onBeforeRender;
  S.cena.onBeforeRender = function (r, c, cam, alvo) {
    antes.call(this, r, c, cam, alvo);
    if (cam !== S.cam) return;
    if (F.nivel) {
      if (!F.visivel || F.visivel.ativo) cullInstances(cam);
      else for (const x of culledBatches) x.m.count = 0;
    } else for (const x of culledBatches) x.m.count = x.l.length;
  };
  function addMesh(m, name, shadow, parent) {
    m.name = name;
    m.castShadow = shadow;
    m.receiveShadow = true;
    if (shadow) m.customDepthMaterial = mSombra;
    m.matrixAutoUpdate = false;
    m.raycast = () => {};
    parent.add(m);
  }
  // Obstacles exist only while scenery is visible. Scene generation rebuilds S.solidos, while floor changes reuse it.
  function updateObstacles(n) {
    if (!S.solidos) return;
    const l = S.solidos.filter((s) => s.que !== 'cenario');
    S.solidos.length = 0;
    S.solidos.push(...l, ...(n ? sceneryObstacles : []));
  }

  return {
    beginCapture,
    endCapture,
    refez() {
      const c = S.e.codigo,
        k = c + Q.predios.map((b) => S.predios.get(b.id)?.userData.topo).join();
      if (k === sceneKey && S.solidos === obstacleSource) return;
      sceneKey = k;
      obstacleSource = S.solidos;
      instances = new Map();
      newObstacles = [];
      occupied = S.solidos.filter((s) => s.que !== 'cenario');
      placeStreetProps(c);
      for (const B of Q.predios) decorateTower(B, c);
      Q.baixos.forEach((b, i) => decorateLowBuilding(b, i, c));
      sceneryObstacles = newObstacles;
      updateObstacles(F.nivel);
      buildMeshes();
      F.sombra();
    },
    nivel(n) {
      u.uCenMin.value = [0.36, 0.6, 1][n < 2 ? 0 : (F.q?.vegetacao ?? 2)];
      smallPropsGroup.visible = n > 1;
      sceneryGroup.visible = n > 0;
      updateObstacles(n);
    },
    passo() {
      const D = S.dentro,
        L = u.uCenLim.value,
        LS = u.uCenLimS.value;
      let changed = false;
      u.uCenAltura.value = S.canvas.clientHeight || 760;
      for (let i = 1; i < ids.length; i++) {
        const g = S.predios.get(ids[i]),
          eu = D?.id === ids[i],
          v = !g || !g.visible ? -99 : eu ? D.h - 0.3 : g.children[0]?.userData.inteiro ? 1 : 1e4,
          s = v === 1 ? 1e4 : v;
        L[i] = v;
        if (LS[i] !== s) {
          LS[i] = s;
          changed = true;
        }
      }
      if (D) {
        const a = Math.sin(S.az),
          b = Math.cos(S.az);
        u.uCenFrente.value.set(-a, 0, -b, D.h < 13 ? a * D.centro[0] - b * D.centro[1] : 1e4);
        u.uCenAlto.value = S.jogo ? Math.max(1.1, D.h - 0.2) : -99;
      } else u.uCenAlto.value = 1e4;
      if (changed) F.sombra();
    },
  };
}

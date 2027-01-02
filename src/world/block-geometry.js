import * as T from 'three';
import { QUARTEIRAO } from './city-block-data.js';

export const ANDAR = 3,
  TERREO = 3.4,
  PISO = 0.15;
// Record street obstacles while building the scene so the player can navigate around them.
// { t: 'caixa' | 'circulo' | 'barra', d: dimensions, que: obstacle type, ... }
let obstacles = [];
const addObstacle = (t, d, que, mais) => {
  obstacles.push({ t, d, que, ...mais });
};
// Collect obstacles from a separate build without changing the city block obstacles.
export function semSolidos(f) {
  const antes = obstacles;
  obstacles = [];
  try {
    f();
    return obstacles;
  } finally {
    obstacles = antes;
  }
}
export function sorteio(txt) {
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

/* ---------- Geometry batching ---------- */
const sameVertex = (p, a, b) =>
  p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2];

// Peca emits quads as consecutive triangles (a, b, c) and (a, c, d).
export const isQuad = (positions, vertex, count) =>
  vertex + 5 < count &&
  sameVertex(positions, vertex, vertex + 3) &&
  sameVertex(positions, vertex + 2, vertex + 4);

const materials = new Map();
function material(cor) {
  if (!materials.has(cor)) {
    const [c, o] = cor.split('/'),
      m = new T.MeshStandardMaterial({
        color: c,
        roughness: o === 'vidro' ? 0.15 : 0.88,
        metalness: 0,
        side: o === 'folha' ? T.DoubleSide : T.FrontSide,
        ...(o === 'vidro' && { transparent: true, opacity: 0.55 }),
      });
    m.name = cor;
    materials.set(cor, m);
  }
  return materials.get(cor);
}
export class Peca {
  constructor() {
    this.v = new Map();
    this.m = null;
  }
  // Rotate and translate the geometry created by the callback.
  em(x, y, a, f) {
    const antes = this.m;
    this.m = [x, y, Math.cos(a), Math.sin(a)];
    try {
      f();
    } finally {
      this.m = antes;
    }
  }
  tri(cor, ...p) {
    let l = this.v.get(cor);
    if (!l) this.v.set(cor, (l = []));
    const m = this.m;
    for (const [x, y, h] of p)
      m ? l.push(m[0] + x * m[2] - y * m[3], h, -(m[1] + x * m[3] + y * m[2])) : l.push(x, h, -y);
  }
  quad(cor, a, b, c, d) {
    this.tri(cor, a, b, c, a, c, d);
  }
  // Extrude the counterclockwise footprint.
  prisma(cor, p, h0, h1, topo = cor, baixo) {
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length];
      this.quad(cor, [...a, h0], [...b, h0], [...b, h1], [...a, h1]);
    });
    const vs = p.map(([x, y]) => new T.Vector2(x, y));
    for (const f of T.ShapeUtils.triangulateShape(vs, [])) {
      if (topo) this.tri(topo, ...f.map((i) => [...p[i], h1]));
      if (baixo)
        this.tri(
          cor,
          ...f
            .slice()
            .reverse()
            .map((i) => [...p[i], h0]),
        );
    }
  }
  caixa(cor, x0, y0, x1, y1, h0, h1, topo) {
    this.prisma(
      cor,
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      h0,
      h1,
      topo,
      h0 > 0.3,
    );
  }
  // Build a box along segment a-b with thickness e.
  barra(cor, a, b, e, h0, h1, topo) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1,
      nx = ((dy / l) * e) / 2,
      ny = ((-dx / l) * e) / 2;
    this.prisma(
      cor,
      [
        [a[0] + nx, a[1] + ny],
        [b[0] + nx, b[1] + ny],
        [b[0] - nx, b[1] - ny],
        [a[0] - nx, a[1] - ny],
      ],
      h0,
      h1,
      topo,
      h0 > 0.3,
    );
  }
  cilindro(cor, x, y, r0, r1, h0, h1, n = 8) {
    const c = (r, i) => [
      x + Math.cos((i / n) * Math.PI * 2) * r,
      y + Math.sin((i / n) * Math.PI * 2) * r,
    ];
    for (let i = 0; i < n; i++) {
      this.quad(
        cor,
        [...c(r0, i), h0],
        [...c(r0, i + 1), h0],
        [...c(r1, i + 1), h1],
        [...c(r1, i), h1],
      );
      this.tri(cor, [x, y, h1], [...c(r1, i), h1], [...c(r1, i + 1), h1]);
    }
  }
  // Draw a thin line between two points in the air.
  fio(cor, a, b, e = 0.05) {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy) || 1,
      nx = ((dy / l) * e) / 2,
      ny = ((-dx / l) * e) / 2,
      P = (p, s, h) => [p[0] + nx * s, p[1] + ny * s, p[2] + h];
    this.quad(cor, P(a, 1, 0), P(b, 1, 0), P(b, 1, e), P(a, 1, e));
    this.quad(cor, P(b, -1, 0), P(a, -1, 0), P(a, -1, e), P(b, -1, e));
    this.quad(cor, P(a, 1, e), P(b, 1, e), P(b, -1, e), P(a, -1, e));
  }
  grupo(nome) {
    const g = new T.Group();
    g.name = nome;
    for (const [cor, l] of this.v) {
      const b = new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(l, 3));
      b.computeVertexNormals();
      const m = new T.Mesh(b, material(cor));
      m.name = nome + '_' + cor.replace(/\W/g, '');
      m.castShadow = !/vidro/.test(cor);
      m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }
}

/* ---------- Facades ---------- */
export const VIDROS = ['#5f7785', '#6d8794', '#54697a', '#7c95a0', '#4b5f6e'],
  ESQUADRIA = '#f4f4f1',
  PERSIANA = '#d6d5ce';
const SETBACK = 0.2;
// Build a wall from p to q, with the interior on the left and inset windows.
export function parede(
  P,
  R,
  p,
  q,
  h0,
  andares,
  cor,
  vaos,
  { borda = 0, corBorda, alto = ANDAR } = {},
) {
  const L = Math.hypot(q[0] - p[0], q[1] - p[1]),
    t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L],
    n = [t[1], -t[0]],
    H1 = h0 + andares * alto;
  const pt = (u, h, d = 0) => [p[0] + t[0] * u - n[0] * d, p[1] + t[1] * u - n[1] * d, h];
  const face = (c, a, b, h, k, d = 0) => {
    if (b - a > 0.001 && k - h > 0.001)
      P.quad(c, pt(a, h, d), pt(b, h, d), pt(b, k, d), pt(a, k, d));
  };
  const pilar = (a, b) => {
    if (!borda) return face(cor, a, b, h0, H1);
    const c = [a, Math.min(b, Math.max(a, borda)), Math.max(a, Math.min(b, L - borda)), b];
    face(corBorda, c[0], c[1], h0, H1);
    face(cor, c[1], c[2], h0, H1);
    face(corBorda, c[2], c[3], h0, H1);
  };
  let u = 0;
  for (const v of vaos) {
    const a = v.u - v.w / 2,
      b = v.u + v.w / 2;
    pilar(u, a);
    u = b;
    let base = h0;
    for (let f = 0; f < andares; f++) {
      const z = h0 + f * alto,
        s = z + v.peitoril,
        k = s + v.h;
      face(v.cor || cor, a, b, base, s);
      base = k;
      P.quad(cor, pt(a, s, SETBACK), pt(a, k, SETBACK), pt(a, k), pt(a, s));
      P.quad(cor, pt(b, s), pt(b, k), pt(b, k, SETBACK), pt(b, s, SETBACK));
      P.quad(cor, pt(a, k, SETBACK), pt(b, k, SETBACK), pt(b, k), pt(a, k));
      P.quad('#d9d7d0', pt(a, s), pt(b, s), pt(b, s, SETBACK), pt(a, s, SETBACK));
      face(R.um(VIDROS), a, b, s, k, SETBACK);
      const e = 0.07,
        D = SETBACK - 0.03;
      if (v.w < 1) {
        face(ESQUADRIA, a, b, s, s + e, D);
        face(ESQUADRIA, a, b, k - e, k, D);
        continue;
      }
      face(ESQUADRIA, a, b, s, s + e, D);
      face(ESQUADRIA, a, b, k - e, k, D);
      face(ESQUADRIA, a, a + e, s, k, D);
      face(ESQUADRIA, b - e, b, s, k, D);
      const m = (a + b) / 2;
      face(ESQUADRIA, m - e / 2, m + e / 2, s, k, D);
      const r = R.n();
      if (v.persiana !== false && r < 0.62) {
        const c = R.chance(0.5),
          fim = r < 0.2 ? [a + e, b - e] : c ? [a + e, m] : [m, b - e];
        for (let i = 0; i < 4; i++) {
          const y0 = s + e + ((v.h - 2 * e) * i) / 4,
            y1 = s + e + ((v.h - 2 * e) * (i + 1)) / 4 - 0.05;
          face(PERSIANA, ...fim, y0, y1, D - 0.02);
          face('#b7b6ae', ...fim, y1, y1 + 0.05, D - 0.02);
        }
      }
    }
    face(v.cor || cor, a, b, base, H1);
  }
  pilar(u, L);
}
export const janela = (u, w = 1.5, h = 1.25, peitoril = 1) => ({ u, w, h, peitoril });
export function vaosPara(L, recuada) {
  if (L < 2.2) return [];
  if (recuada) {
    const w = Math.min(2.1, L / 2 - 0.75);
    if (L > 5) return [janela(L * 0.27, w, 1.45, 0.85), janela(L * 0.73, w, 1.45, 0.85)];
  }
  if (recuada) return [janela(L / 2, Math.min(2, L - 0.9), 1.4, 0.9)];
  if (L < 4) return [janela(L / 2, Math.min(1.5, L - 1))];
  if (L < 7.9) return [janela(L * 0.27, 1.35), janela(L * 0.73, 1.35)];
  const n = Math.max(3, Math.round(L / 3.3)),
    r = [];
  for (let i = 0; i < n; i++)
    r.push(i % 5 === 2 ? janela((L * (i + 0.5)) / n, 0.7, 0.7, 1.5) : janela((L * (i + 0.5)) / n));
  return r;
}
const ROOF_TILE = '#c0663f',
  RIDGE = '#a65332';
export function telhado(P, tipo, x0, y0, x1, y1, h, cor = ROOF_TILE, simples) {
  const b = 0.55;
  x0 -= b;
  y0 -= b;
  x1 += b;
  y1 += b;
  const w = x1 - x0,
    d = y1 - y0,
    a = [x0, y0, h],
    c = [x1, y0, h],
    e = [x1, y1, h],
    f = [x0, y1, h];
  P.quad('#e9e4d8', f, e, c, a);
  let l;
  if (tipo === 'quatro') {
    const m = Math.min(w, d) / 2,
      k = h + m * 0.42;
    l =
      w > d
        ? [
            [x0 + m, (y0 + y1) / 2, k],
            [x1 - m, (y0 + y1) / 2, k],
          ]
        : [
            [(x0 + x1) / 2, y0 + m, k],
            [(x0 + x1) / 2, y1 - m, k],
          ];
    if (w > d) {
      P.quad(cor, a, c, l[1], l[0]);
      P.quad(cor, e, f, l[0], l[1]);
      P.tri(cor, c, e, l[1]);
      P.tri(cor, f, a, l[0]);
    } else {
      P.quad(cor, c, e, l[1], l[0]);
      P.quad(cor, f, a, l[0], l[1]);
      P.tri(cor, a, c, l[0]);
      P.tri(cor, e, f, l[1]);
    }
    if (!simples)
      for (const [q, r] of [
        [a, l[0]],
        [f, w > d ? l[0] : l[1]],
        [c, w > d ? l[1] : l[0]],
        [e, l[1]],
        [l[0], l[1]],
      ])
        P.fio(RIDGE, [q[0], q[1], q[2] - 0.02], [r[0], r[1], r[2] - 0.02], 0.2);
  } else {
    const x = tipo === 'duasX',
      m = (x ? d : w) / 2,
      k = h + m * 0.4;
    l = x
      ? [
          [x0, y0 + m, k],
          [x1, y0 + m, k],
        ]
      : [
          [x0 + m, y0, k],
          [x0 + m, y1, k],
        ];
    if (x) {
      P.quad(cor, a, c, l[1], l[0]);
      P.quad(cor, e, f, l[0], l[1]);
      P.tri('#e2d8c4', c, e, l[1]);
      P.tri('#e2d8c4', f, a, l[0]);
    } else {
      P.quad(cor, c, e, l[1], l[0]);
      P.quad(cor, f, a, l[0], l[1]);
      P.tri('#e2d8c4', a, c, l[0]);
      P.tri('#e2d8c4', e, f, l[1]);
    }
    if (simples) return;
    P.fio(RIDGE, l[0], l[1], 0.24);
    const N = Math.round((x ? w : d) / 1.1);
    for (let i = 1; i < N; i++) {
      const s = i / N;
      for (const v of x
        ? [
            [x0 + w * s, y0, y0 + m],
            [x0 + w * s, y1, y0 + m],
          ]
        : [
            [y0 + d * s, x0, x0 + m],
            [y0 + d * s, x1, x0 + m],
          ])
        x
          ? P.fio(RIDGE, [v[0], v[1], h - 0.03], [v[0], v[2], k - 0.03], 0.07)
          : P.fio(RIDGE, [v[1], v[0], h - 0.03], [v[2], v[0], k - 0.03], 0.07);
    }
  }
}
export const recorta = (p, k) => {
  const c = p.reduce((a, b) => [a[0] + b[0] / p.length, a[1] + b[1] / p.length], [0, 0]);
  return p.map((q) => [c[0] + (q[0] - c[0]) * k, c[1] + (q[1] - c[1]) * k]);
};
// Offset the footprint outward by d meters. Negative values inset it.
export function desloca(p, d) {
  return p.map((b, i) => {
    const a = p[(i + p.length - 1) % p.length],
      c = p[(i + 1) % p.length],
      N = (s, e) => {
        const l = Math.hypot(e[0] - s[0], e[1] - s[1]);
        return [(e[1] - s[1]) / l, -(e[0] - s[0]) / l];
      },
      n = N(a, b),
      m = N(b, c),
      k = d / (1 + n[0] * m[0] + n[1] * m[1]);
    return [b[0] + (n[0] + m[0]) * k, b[1] + (n[1] + m[1]) * k];
  });
}
function balconyArc(a, b, centro, larg, prof, k = 1, N = 10) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
    n = [t[1], -t[0]];
  return Array.from({ length: N + 1 }, (_, i) => {
    const g = (Math.PI * i) / N,
      u = L * centro - ((Math.cos(g) * larg) / 2) * k,
      d = Math.sin(g) ** 0.7 * prof * k;
    return [a[0] + t[0] * u + n[0] * d, a[1] + t[1] * u + n[1] * d];
  });
}
function buildCurvedBalcony(P, a, b, centro, larg, prof, h0, andares, cor) {
  const N = 10,
    arco = (k) => balconyArc(a, b, centro, larg, prof, k);
  const fora = arco(),
    dentro = arco(0.94);
  for (let f = 0; f < andares; f++) {
    const z = h0 + f * ANDAR;
    P.prisma('#e9e6dd', fora, z - 0.16, z + 0.02, '#d9d3c6', true);
    for (let i = 0; i < N; i++) {
      P.quad(
        cor,
        [...fora[i], z],
        [...fora[i + 1], z],
        [...fora[i + 1], z + 0.62],
        [...fora[i], z + 0.62],
      );
      P.quad(
        '#e9e6dd',
        [...dentro[i + 1], z],
        [...dentro[i], z],
        [...dentro[i], z + 0.62],
        [...dentro[i + 1], z + 0.62],
      );
      P.quad(
        cor,
        [...fora[i], z + 0.62],
        [...fora[i + 1], z + 0.62],
        [...dentro[i + 1], z + 0.62],
        [...dentro[i], z + 0.62],
      );
      P.fio('#e8ecef', [...fora[i], z + 0.82], [...fora[i + 1], z + 0.82], 0.05);
      P.fio('#e8ecef', [...fora[i], z + 1.02], [...fora[i + 1], z + 1.02], 0.06);
    }
  }
}
export const ehRecuada = (p, i) => {
  const n = p.length,
    [z, a, b, c] = [-1, 0, 1, 2].map((k) => p[(i + k + n) % n]),
    giro = (s, q, e) => (q[0] - s[0]) * (e[1] - q[1]) - (q[1] - s[1]) * (e[0] - q[0]);
  return giro(z, a, b) < 0 && giro(a, b, c) < 0;
};
// Window openings on edge i are shared by the facade and floor plan.
export function vaosDoLado(B, i) {
  const a = B.p[i],
    b = B.p[(i + 1) % B.p.length],
    L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    vs = B.varandas?.filter((x) => x[0] === i) || [];
  if (B.semJanela?.includes(i)) return [];
  if (B.cegas?.includes(i)) return L > 4 ? [janela(L / 2, 1.3)] : [];
  if (B.pilares) {
    const k = Math.round(L / 3.7);
    return Array.from({ length: k }, (_, j) =>
      janela((L * (j + 0.5)) / k, L / k - 0.9, 1.35, 1.05),
    );
  }
  return vs.length
    ? vs.map((v) => ({
        u: L * v[1],
        w: Math.min(L - 1, v[2] - 1.8),
        h: 2.2,
        peitoril: 0.1,
        persiana: false,
      }))
    : vaosPara(L, ehRecuada(B.p, i));
}
// Convert openings on straight edges to floor-plan centimeters.
function floorOpenings(B) {
  const x0 = Math.min(...B.p.map((q) => q[0])),
    y1 = Math.max(...B.p.map((q) => q[1]));
  return B.p.flatMap((a, i) => {
    const b = B.p[(i + 1) % B.p.length],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      lado = t[0] > 0.98 ? 's' : t[0] < -0.98 ? 'n' : t[1] > 0.98 ? 'l' : t[1] < -0.98 ? 'o' : null;
    if (!lado) return [];
    return vaosDoLado(B, i).map((v) => {
      const x = (a[0] + t[0] * v.u - x0) * 100,
        y = (y1 - a[1] - t[1] * v.u) * 100,
        h = lado === 'n' || lado === 's';
      return { lado, linha: h ? y : x, pos: h ? x : y, w: v.w * 100, h: v.h * 100 };
    });
  });
}
export function torre(B, codigo, andares = B.andares, cores = B.cores) {
  const P = new Peca(),
    R = sorteio(codigo + B.id),
    p = B.p,
    n = andares - (B.baixo ? 0 : 1),
    h0 = B.baixo ? PISO : PISO + TERREO,
    topo = h0 + n * ANDAR,
    comp = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length],
      L = comp(a, b),
      recuada = ehRecuada(p, i);
    const vaos = vaosDoLado(B, i),
      cor = recuada ? cores.fundo : cores.parede;
    const op = B.bordas && !recuada && L > 3 ? { borda: 0.75, corBorda: cores.fundo } : {};
    if (B.faixas && !recuada && L > 6) for (const w of vaos) if (w.w > 1) w.cor = cores.fundo;
    if (n > 0) parede(P, R, a, b, h0, n, cor, vaos, op);
    if (n > 0)
      for (const v of B.varandas || [])
        if (v[0] === i) buildCurvedBalcony(P, a, b, v[1], v[2], v[3], h0, n, cores.detalhe);
    if (B.pilares) {
      const k = Math.round(L / 3.7),
        t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      for (let j = 0; j <= k; j++) {
        const u = (L * j) / k;
        P.barra(
          cores.detalhe,
          [a[0] + t[0] * (u - 0.22), a[1] + t[1] * (u - 0.22)],
          [a[0] + t[0] * (u + 0.22), a[1] + t[1] * (u + 0.22)],
          0.5,
          PISO,
          topo + 0.1,
        );
      }
    }
  });
  if (!B.baixo) {
    // The recessed lobby sits behind the ground-floor columns.
    P.prisma(cores.parede, p, h0 - 0.45, h0, null, true);
    const nucleo = recorta(p, 0.74),
      V = cores.detalhe;
    nucleo.forEach((a, i) => {
      const b = nucleo[(i + 1) % nucleo.length],
        L = comp(a, b);
      parede(
        P,
        R,
        a,
        b,
        PISO,
        1,
        '#e5dfd2',
        L > 3 ? [{ u: L / 2, w: L * 0.62, h: 2.3, peitoril: 0.1, persiana: false }] : [],
        { alto: TERREO - 0.4 },
      );
    });
    const col = desloca(p, -0.45);
    col.forEach((a, i) => {
      const b = col[(i + 1) % col.length],
        L = comp(a, b),
        k = Math.max(1, Math.round(L / 6));
      for (let j = 0; j < k; j++) {
        const x = a[0] + ((b[0] - a[0]) * j) / k,
          y = a[1] + ((b[1] - a[1]) * j) / k;
        P.caixa(cores.parede, x - 0.28, y - 0.28, x + 0.28, y + 0.28, PISO, h0 - 0.4);
      }
    });
    const [ex, ey, w, d, g] = B.entrada,
      W = g % 180 ? d : w,
      D = g % 180 ? w : d,
      sx = g === 270 ? -1 : g === 90 ? 1 : 0,
      sy = g === 0 ? -1 : g === 180 ? 1 : 0,
      x0 = sx < 0 ? ex - W : sx > 0 ? ex : ex - W / 2,
      y0 = sy < 0 ? ey - D : sy > 0 ? ey : ey - D / 2;
    P.caixa(V, x0, y0, x0 + W, y0 + D, PISO + 2.75, PISO + 3.3, '#cfcabf');
    for (const [x, y] of [
      [x0 + 0.35, y0 + 0.35],
      [x0 + W - 0.35, y0 + 0.35],
      [x0 + 0.35, y0 + D - 0.35],
      [x0 + W - 0.35, y0 + D - 0.35],
    ])
      P.caixa('#f1eee6', x - 0.16, y - 0.16, x + 0.16, y + 0.16, PISO, PISO + 2.75);
    P.caixa('#c9bfae', x0, y0, x0 + W, y0 + D, PISO, PISO + 0.12);
  }
  // Roof.
  const cx = p.map((q) => q[0]),
    cy = p.map((q) => q[1]),
    X = (Math.min(...cx) + Math.max(...cx)) / 2,
    Y = (Math.min(...cy) + Math.max(...cy)) / 2;
  if (B.telhado)
    telhado(
      P,
      B.telhado,
      Math.min(...cx),
      Math.min(...cy),
      Math.max(...cx),
      Math.max(...cy),
      topo + 0.1,
    );
  else {
    const dentro = desloca(p, -0.22),
      k = topo + 1.05;
    P.prisma('#b4b1a9', p, topo - 0.02, topo + 0.02);
    p.forEach((a, i) => {
      const j = (i + 1) % p.length;
      P.quad(cores.parede, [...a, topo], [...p[j], topo], [...p[j], k], [...a, k]);
      P.quad(
        '#d9d6cd',
        [...dentro[j], topo],
        [...dentro[i], topo],
        [...dentro[i], k],
        [...dentro[j], k],
      );
      P.quad(cores.detalhe, [...a, k], [...p[j], k], [...dentro[j], k], [...dentro[i], k]);
    });
    const ax = B.arco ? [-0.6, -22.5, 6.2, -14] : [X - 4.2, Y - 3.6, X + 4.2, Y + 3.6];
    P.caixa(cores.parede, ...ax, topo, topo + 3.1, '#c6c3ba');
    P.caixa(
      cores.fundo,
      ax[0] + 1.6,
      ax[1] + 1.4,
      ax[2] - 1.6,
      ax[3] - 1.4,
      topo + 3.1,
      topo + 5.4,
      '#c6c3ba',
    );
    P.caixa(
      cores.detalhe,
      ax[0] - 0.1,
      ax[1] - 0.1,
      ax[2] + 0.1,
      ax[3] + 0.1,
      topo + 2.8,
      topo + 3.05,
      '#c6c3ba',
    );
    P.caixa('#6f7a80', ax[0] + 0.8, ax[1] - 0.03, ax[0] + 1.8, ax[1] + 0.02, topo, topo + 2.1);
    P.cilindro('#8c9195', ax[2] - 2.2, ax[3] - 2, 0.05, 0.03, topo + 5.4, topo + 9, 5);
    P.fio('#8c9195', [ax[2] - 2.8, ax[3] - 2, topo + 8], [ax[2] - 1.6, ax[3] - 2, topo + 8]);
    P.fio('#8c9195', [ax[2] - 2.6, ax[3] - 2, topo + 8.5], [ax[2] - 1.8, ax[3] - 2, topo + 8.5]);
    for (let i = 0; i < 3; i++) {
      const x = ax[0] - 2.4,
        y = ax[1] + 1 + i * 2.4;
      if (!B.arco) {
        P.caixa('#dfe1df', x - 0.5, y - 0.5, x + 0.5, y + 0.5, topo + 0.1, topo + 0.9);
        P.caixa('#dfe1df', ax[2] + 1.6, y - 0.4, ax[2] + 2.5, y + 0.4, topo + 0.1, topo + 0.8);
      }
    }
    if (B.arco) {
      // Blue roof arch and front facade bands.
      const N = 14,
        r = 5.6,
        yc = -20.6,
        xs = [-0.95, 7.2];
      for (const x of xs)
        for (let i = 0; i < N; i++) {
          const g = (j) => (Math.PI * j) / N,
            A = (j, q) => [
              x,
              yc - Math.cos(g(j)) * (r + q) * 1.5,
              topo + 1 + Math.sin(g(j)) * (r + q) * 0.62,
            ],
            o = 0.28,
            s = (a, dx) => [a[0] + dx, a[1], a[2]];
          for (const [q, l] of [
            [0.35, 1],
            [-0.35, -1],
          ]) {
            const a = A(i, q),
              b = A(i + 1, q);
            l > 0
              ? P.quad(cores.detalhe, s(a, -o), s(a, o), s(b, o), s(b, -o))
              : P.quad(cores.detalhe, s(a, o), s(a, -o), s(b, -o), s(b, o));
          }
          P.quad(
            cores.detalhe,
            s(A(i, -0.35), o),
            s(A(i + 1, -0.35), o),
            s(A(i + 1, 0.35), o),
            s(A(i, 0.35), o),
          );
          P.quad(
            cores.detalhe,
            s(A(i, 0.35), -o),
            s(A(i + 1, 0.35), -o),
            s(A(i + 1, -0.35), -o),
            s(A(i, -0.35), -o),
          );
        }
      for (const [a, b] of [
        [
          [-1.04, -36.6],
          [-1.04, -35.4],
        ],
        [
          [-1.04, -28.6],
          [-1.04, -27.4],
        ],
      ])
        P.barra(cores.detalhe, a, b, 0.12, h0, topo + 1.1);
      for (const [a, b] of [
        [
          [1.4, -5.76],
          [2.6, -5.76],
        ],
      ])
        P.barra(cores.detalhe, a, b, 0.12, h0, topo + 1.1);
    }
  }
  const g = P.grupo('predio_' + B.id);
  g.userData = { id: B.id, topo: topo + (B.telhado ? 4 : 6), centro: [X, Y], andares };
  return g;
}
function buildLowRise(C, codigo, i) {
  const P = new Peca(),
    R = sorteio(codigo + 'b' + i),
    [x0, y0, x1, y1] = C.c,
    p = [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    n = Math.max(1, Math.round(C.h / 3)),
    alto = C.h / n;
  p.forEach((a, k) => {
    const b = p[(k + 1) % 4],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      q = Math.max(1, Math.floor(L / 3.6)),
      v = Array.from({ length: q }, (_, j) => janela((L * (j + 0.5)) / q, 1.5, 1.1, 1.05));
    if (C.vitrine && k === 0) {
      parede(
        P,
        R,
        a,
        b,
        PISO,
        1,
        '#eceae4',
        [
          { u: 3.4, w: 4.4, h: 2.2, peitoril: 0.25, persiana: false },
          { u: 8.4, w: 3.6, h: 2.2, peitoril: 0.25, persiana: false },
          { u: 12.6, w: 1.8, h: 2.3, peitoril: 0.05, persiana: false },
        ],
        { alto },
      );
      parede(
        P,
        R,
        a,
        b,
        PISO + alto,
        1,
        C.parede,
        [janela(3, 1.8), janela(7.7, 1.8), janela(12.4, 1.8)],
        { alto },
      );
      P.caixa('#f0eee8', x0, y0 - 1, x1, y0, PISO + alto - 0.35, PISO + alto - 0.1);
      P.caixa(
        '#5560a0',
        x0 + 1,
        y0 - 1.05,
        x1 - 1,
        y0 - 0.95,
        PISO + alto - 0.75,
        PISO + alto + 0.25,
      );
    } else parede(P, R, a, b, PISO, n, C.parede, v, { alto });
  });
  if (C.telhado === 'reto') {
    const k = PISO + C.h;
    P.prisma(C.parede, p, k, k + 0.02, C.laje);
    const d = desloca(p, -0.2);
    p.forEach((a, j) => {
      const m = (j + 1) % 4;
      P.quad(C.parede, [...a, k], [...p[m], k], [...p[m], k + 0.6], [...a, k + 0.6]);
      P.quad(C.parede, [...d[m], k], [...d[j], k], [...d[j], k + 0.6], [...d[m], k + 0.6]);
      P.quad(
        '#f0ede5',
        [...a, k + 0.6],
        [...p[m], k + 0.6],
        [...d[m], k + 0.6],
        [...d[j], k + 0.6],
      );
    });
    P.cilindro('#4f7fb0', x0 + 2, y1 - 2, 0.9, 0.8, k, k + 1.4, 12);
    for (let j = 0; j < 2; j++)
      P.caixa('#e4e6e4', x1 - 2.6, y0 + 1.4 + j * 2, x1 - 1.4, y0 + 2.2 + j * 2, k, k + 0.8);
  } else telhado(P, C.telhado, x0, y0, x1, y1, PISO + C.h);
  const g = P.grupo('predio_' + (C.id || 'anexo' + i));
  g.userData = { id: C.id, topo: C.h + 4, centro: [(x0 + x1) / 2, (y0 + y1) / 2] };
  return g;
}

/* ---------- Landscaping, vehicles, and streets ---------- */
export const VERDES = [
  ['#4f7f45', '#5f9150', '#40703c'],
  ['#5a8a4a', '#6d9c55', '#497a42'],
  ['#47764a', '#568758', '#3a6640'],
];
const ico = new T.IcosahedronGeometry(1, 1).toNonIndexed().attributes.position;
// Faces share each icosahedron corner and its random offset. ICO maps vertices to corners.
const ICO = (() => {
  const ids = new Map();
  return Array.from({ length: ico.count }, (_, i) => {
    const k = [ico.getX(i), ico.getY(i), ico.getZ(i)].map((a) => a.toFixed(2)).join();
    if (!ids.has(k)) ids.set(k, ids.size);
    return { k: ids.get(k), x: ico.getX(i), y: ico.getY(i), z: ico.getZ(i) };
  });
})();
export function copa(P, R, cor, x, y, h, r, achata = 0.8) {
  const s = [],
    q = (i) => {
      const v = ICO[i],
        e = r * (s[v.k] ??= R.de(0.84, 1.12));
      return [x + v.x * e, y - v.z * e, h + v.y * e * achata];
    };
  for (let i = 0; i < ico.count; i += 3) P.tri(cor, q(i), q(i + 1), q(i + 2));
}
export function arvore(P, R, x, y, t) {
  addObstacle('circulo', [x, y, 0.28], 'arvore');
  t *= R.de(0.88, 1.12);
  const c = R.um(VERDES),
    tr = t * 0.42,
    r = t * 0.27;
  P.cilindro('#7a614c', x, y, t * 0.035 + 0.05, t * 0.02 + 0.03, PISO, tr + r * 0.6, 6);
  copa(P, R, c[0], x, y, tr + r * 0.9, r * 1.1);
  const n = 3 + Math.floor(R.n() * 2),
    g0 = R.n() * 6.3;
  for (let i = 0; i < n; i++) {
    const g = g0 + (i / n) * 6.28;
    copa(
      P,
      R,
      c[1 + (i % 2)],
      x + Math.cos(g) * r * 0.8,
      y + Math.sin(g) * r * 0.8,
      tr + r * R.de(0.5, 1.1),
      r * R.de(0.6, 0.82),
    );
  }
  copa(P, R, c[1], x + R.de(-0.2, 0.2) * r, y, tr + r * 1.65, r * 0.72);
}
export function palmeira(P, R, x, y, t) {
  addObstacle('circulo', [x, y, 0.24], 'arvore');
  t *= R.de(0.9, 1.1);
  P.cilindro('#93806a', x, y, 0.2, 0.13, PISO, t, 7);
  const n = 11;
  for (let i = 0; i < n; i++) {
    const g = (i / n) * 6.28 + R.de(-0.2, 0.2),
      L = t * 0.3 + 1,
      c = Math.cos(g),
      s = Math.sin(g),
      sobe = R.de(0.3, 0.7),
      pt = (u, l) => {
        const d = L * u;
        return [
          x + c * d - s * l,
          y + s * d + c * l,
          t + sobe * Math.sin(u * 2.2) * 1.1 - u * u * L * 0.62 - Math.abs(l) * 0.35,
        ];
      };
    for (let j = 0; j < 4; j++) {
      const a = j / 4,
        b = (j + 1) / 4,
        w = (u) => 0.42 * Math.sin(Math.min(1, u + 0.12) * 2.9) + 0.03;
      for (const l of [1, -1])
        P.quad(
          (i % 2 ? '#5c9150' : '#4c8047') + '/folha',
          pt(a, 0),
          pt(b, 0),
          pt(b, w(b) * l),
          pt(a, w(a) * l),
        );
    }
  }
}
const CAR_COLORS = [
  '#e9e9e6',
  '#e9e9e6',
  '#c4c8cb',
  '#c4c8cb',
  '#9aa0a5',
  '#3a3e43',
  '#24272b',
  '#24272b',
  '#b23a35',
  '#34537e',
  '#d8d3c4',
];
const CAR_GLASS = '#2c363e',
  CAR_DARK = '#1d1f21',
  CAR_RIM = '#b9bdc0';

function carBody(P, paint, length, width, rear, front, axles) {
  // Stations share the same shoulder height between the two bumper corners.
  const stations = [
    [-length + 0.004, 0.66, 0.58, 0.68],
    [-length + 0.23, width, 0.72, 0.86],
    [rear, width, 0.72, 0.93],
    [front, width, 0.72, 0.93],
    [length - 0.22, width, 0.72, 0.77],
    [length - 0.004, 0.64, 0.54, 0.66],
  ];
  const arch = CAR_WHEEL_ARCH,
    sill = 0.32,
    shoulder = ([u, w, z], side) => [u, side * w, z],
    deck = ([u, w, , z], side) => [u, side * (w - 0.09), z];

  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1],
      b = stations[i];
    P.quad(paint, deck(a, -1), deck(b, -1), deck(b, 1), deck(a, 1));
    P.quad(paint, shoulder(a, -1), shoulder(b, -1), deck(b, -1), deck(a, -1));
    P.quad(paint, shoulder(b, 1), shoulder(a, 1), deck(a, 1), deck(b, 1));
  }

  const nose = stations.at(-1),
    tail = stations[0],
    lower = ([u, w], side) => [u, side * w, sill];
  P.quad(paint, lower(nose, -1), lower(nose, 1), shoulder(nose, 1), shoulder(nose, -1));
  P.quad(paint, shoulder(nose, -1), shoulder(nose, 1), deck(nose, 1), deck(nose, -1));
  P.quad(paint, lower(tail, 1), lower(tail, -1), shoulder(tail, -1), shoulder(tail, 1));
  P.quad(paint, shoulder(tail, 1), shoulder(tail, -1), deck(tail, -1), deck(tail, 1));

  const start = stations[1][0],
    end = stations[4][0],
    rearArch = arch.map(([u, z]) => [axles[0] + u, sill + z]),
    frontArch = arch.map(([u, z]) => [axles[1] + u, sill + z]),
    rockerStart = rearArch.at(-1)[0],
    rockerEnd = frontArch[0][0],
    rocker = sill + 0.07,
    panel = [
      [start, 0.72],
      [start, sill],
      ...rearArch,
      [rockerStart, rocker],
      [rockerEnd, rocker],
      ...frontArch,
      [end, sill],
      [end, 0.72],
    ];
  // The two arches and the rocker cutout share one flat side panel.
  const faces = T.ShapeUtils.triangulateShape(
    panel.map(([u, z]) => new T.Vector2(u, z)),
    [],
  );

  for (const side of [-1, 1]) {
    const quad = (color, ...points) => P.quad(color, ...(side > 0 ? points : points.reverse()));
    const outer = (u, z) => [u, side * width, z];
    quad(
      paint,
      lower(tail, side),
      shoulder(tail, side),
      shoulder(stations[1], side),
      lower(stations[1], side),
    );
    quad(
      paint,
      lower(stations[4], side),
      shoulder(stations[4], side),
      shoulder(nose, side),
      lower(nose, side),
    );

    const panelPoint = (i) => {
      const [u, z] = panel[i];
      return outer(u, z);
    };
    for (const [a, b, c] of faces) {
      P.tri(paint, panelPoint(a), panelPoint(side > 0 ? c : b), panelPoint(side > 0 ? b : c));
    }
    quad(
      CAR_DARK,
      outer(rockerStart, sill),
      outer(rockerStart, rocker),
      outer(rockerEnd, rocker),
      outer(rockerEnd, sill),
    );
    // An inset panel darkens both openings behind the wheels.
    const liner = (u, z) => [u, side * (width - 0.22), z];
    quad(CAR_DARK, liner(start, sill), liner(start, 0.72), liner(end, 0.72), liner(end, sill));
  }
}

function carCabin(P, paint, rear, front, roofRear, roofFront, height, roofWidth) {
  const ring = (back, nose, w, z) => [
    [back, -w, z],
    [nose, -w, z],
    [nose, w, z],
    [back, w, z],
  ];
  const belt = ring(rear, front, 0.72, 0.93),
    eaves = ring(roofRear, roofFront, roofWidth, height - 0.065),
    roof = ring(roofRear + 0.055, roofFront - 0.065, roofWidth - 0.065, height);

  for (let i = 0; i < belt.length; i++) {
    const j = (i + 1) % belt.length;
    P.quad(paint, belt[i], belt[j], eaves[j], eaves[i]);
    P.quad(paint, eaves[i], eaves[j], roof[j], roof[i]);

    // Inset each pane within its sloped face. Leave the painted pillars exposed.
    const panePoint = (u, v) =>
      belt[i].map((a, k) => {
        const bottom = a + (belt[j][k] - a) * u,
          top = eaves[i][k] + (eaves[j][k] - eaves[i][k]) * u;
        return bottom + (top - bottom) * v;
      });
    const offset = [
      [0, -0.006, 0],
      [0.006, 0, 0],
      [0, 0.006, 0],
      [-0.006, 0, 0],
    ][i];
    const glass = (u, v) => panePoint(u, v).map((a, k) => a + offset[k]);
    const panes =
      i % 2
        ? [[0.09, 0.91]]
        : [
            [0.05, 0.47],
            [0.51, 0.95],
          ];
    for (const [a, b] of panes) {
      P.quad(CAR_GLASS, glass(a, 0.1), glass(b, 0.1), glass(b, 0.92), glass(a, 0.92));
    }
  }
  P.quad(paint, ...roof);
}

const CAR_WHEEL_RING = [
  [1, 0],
  [Math.SQRT1_2, Math.SQRT1_2],
  [0, 1],
  [-Math.SQRT1_2, Math.SQRT1_2],
  [-1, 0],
  [-Math.SQRT1_2, -Math.SQRT1_2],
  [0, -1],
  [Math.SQRT1_2, -Math.SQRT1_2],
];
const CAR_WHEEL_ARCH = CAR_WHEEL_RING.slice(0, 5)
  .reverse()
  .map(([u, z]) => [u * 0.35, z * 0.35]);

function carWheel(P, axle, width, side) {
  const ring = (radius, w) =>
    CAR_WHEEL_RING.map(([u, z]) => [axle + radius * u, w * side, 0.32 + radius * z]);
  const tread = ring(0.32, width - 0.19),
    tire = ring(0.31, width - 0.02),
    rim = ring(0.177, width - 0.009);
  const tri = (color, ...points) => P.tri(color, ...(side > 0 ? points : points.reverse()));

  for (let i = 1; i < tire.length - 1; i++) {
    tri(CAR_DARK, tire[0], tire[i + 1], tire[i]);
    tri(CAR_RIM, rim[0], rim[i + 1], rim[i]);
  }
  // The wheel well backs the upper half. Keep the exposed tread and its ground contact.
  for (const i of [4, 6]) {
    const middle = i + 1,
      end = (i + 2) % tire.length;
    tri(CAR_DARK, tire[i], tire[middle], tread[i]);
    tri(CAR_DARK, tire[middle], tread[end], tread[i]);
    tri(CAR_DARK, tire[middle], tire[end], tread[end]);
  }
  // Four recessed-looking pockets pick out the spokes in the silver rim.
  const pocket = (i, radius) => {
    const [u, z] = CAR_WHEEL_RING[i % CAR_WHEEL_RING.length];
    return [axle + radius * u, side * (width - 0.006), 0.32 + radius * z];
  };
  for (let i = 0; i < rim.length; i += 2) {
    tri(CAR_DARK, pocket(i + 1, 0.065), pocket(i + 2, 0.139), pocket(i, 0.139));
  }
}

function carDetails(P, paint, length, rear, front, width) {
  const fascia = (color, side, a, b, bottom, top) => {
    const u = side * length,
      face = [
        [u, a, bottom],
        [u, b, bottom],
        [u, b, top],
        [u, a, top],
      ];
    P.quad(color, ...(side > 0 ? face : face.reverse()));
  };
  for (const [a, b] of [
    [-0.56, -0.29],
    [0.29, 0.56],
  ]) {
    fascia('#f3efdc', 1, a, b, 0.554, 0.62);
    fascia('#a32b28', -1, a, b, 0.592, 0.661);
  }
  fascia(CAR_DARK, 1, -0.26, 0.26, 0.555, 0.607);
  for (const side of [-1, 1]) {
    fascia(CAR_DARK, side, -0.49, 0.49, 0.372, 0.445);
    // Plates sit above the lower bumper trim.
    fascia(CAR_RIM, side, -0.14, 0.14, 0.468, 0.529);

    const doorJoint = (rear + front) / 2,
      rearHandle = Math.max(rear + 0.15, -length * 0.62 + 0.38);
    const doorDetail = (color, a, b, bottom, top) => {
      const w = side * width,
        face = [
          [a, w, bottom],
          [a, w, top],
          [b, w, top],
          [b, w, bottom],
        ];
      P.quad(color, ...(side > 0 ? face : face.reverse()));
    };
    doorDetail(CAR_DARK, doorJoint - 0.008, doorJoint + 0.008, 0.427, 0.711);
    for (const u of [rearHandle, doorJoint + 0.15])
      doorDetail(CAR_RIM, u - 0.055, u + 0.055, 0.656, 0.68);

    const u = front - 0.19,
      inner = side * 0.66,
      outer = side * width;
    const mirror = [
      [u - 0.07, inner, 1.025],
      [u + 0.09, inner, 1.045],
      [u + 0.035, outer, 1.035],
      [u - 0.05, outer, 1.09],
    ];
    for (const [color, a, b, c] of [
      [paint, 0, 2, 1],
      [paint, 0, 1, 3],
      [paint, 1, 2, 3],
      [CAR_GLASS, 2, 0, 3],
    ]) {
      const face = [mirror[a], mirror[b], mirror[c]];
      P.tri(color, ...(side > 0 ? face : face.reverse()));
    }
  }
}

export function carro(P, R, x, y, ang, h = 0) {
  const cor = R.um(CAR_COLORS),
    c = Math.cos(ang),
    s = Math.sin(ang),
    suv = R.chance(0.3),
    A = suv ? 1.68 : 1.46,
    L = R.de(1.95, 2.2),
    W = 0.86;
  addObstacle('barra', [x - c * L, y - s * L, x + c * L, y + s * L, W * 2], 'carro', {
    x,
    y,
    ang,
    L,
    W,
    A,
    h,
  });
  const hatchback = !suv && L < 2.04,
    rear = L * (suv ? -0.82 : hatchback ? -0.76 : -0.52),
    front = L * (suv ? 0.39 : 0.46),
    roofRear = rear + (suv || hatchback ? 0.27 : 0.51),
    roofFront = front - (suv ? 0.51 : 0.63),
    axles = [-L * 0.62, L * 0.62];

  // All modules share the same local coordinates and publish into the existing material batches.
  const point = ([u, w, z]) => [x + c * u - s * w, y + s * u + c * w, h + z],
    local = {
      tri: (color, ...points) => P.tri(color, ...points.map(point)),
      quad: (color, ...points) => P.quad(color, ...points.map(point)),
    };
  carBody(local, cor, L, W - 0.004, rear, front, axles);
  carCabin(local, cor, rear, front, roofRear, roofFront, A, suv ? 0.65 : 0.59);
  for (const axle of axles) {
    for (const side of [-1, 1]) carWheel(local, axle, W, side);
  }
  carDetails(local, cor, L, rear, front, W);
}

function roundCorners(p, r) {
  const s = [];
  p.forEach((b, i) => {
    const a = p[(i + p.length - 1) % p.length],
      c = p[(i + 1) % p.length],
      u = (q, k) => {
        const l = Math.hypot(q[0] - b[0], q[1] - b[1]);
        return [b[0] + ((q[0] - b[0]) / l) * k, b[1] + ((q[1] - b[1]) / l) * k];
      },
      d0 = Math.atan2(b[1] - a[1], b[0] - a[0]),
      d1 = Math.atan2(c[1] - b[1], c[0] - b[0]),
      g = Math.abs(Math.atan2(Math.sin(d1 - d0), Math.cos(d1 - d0)));
    if (g < 0.5) {
      s.push(b);
      return;
    }
    const A = u(a, r),
      C = u(c, r);
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      s.push([
        (1 - t) ** 2 * A[0] + 2 * t * (1 - t) * b[0] + t * t * C[0],
        (1 - t) ** 2 * A[1] + 2 * t * (1 - t) * b[1] + t * t * C[1],
      ]);
    }
  });
  return s;
}
export function quadra(P, [a, b, c, d, cor, borda]) {
  P.caixa(borda, a, b, c, d, PISO, PISO + 0.08);
  P.caixa(cor, a + 1, b + 1, c - 1, d - 1, PISO, PISO + 0.1);
  const h = PISO + 0.1,
    L = '#f2efe8',
    e = 0.1,
    q = [a + 1.4, b + 1.4, c - 1.4, d - 1.4];
  for (const [s, t] of [
    [
      [q[0], q[1]],
      [q[2], q[1]],
    ],
    [
      [q[2], q[1]],
      [q[2], q[3]],
    ],
    [
      [q[2], q[3]],
      [q[0], q[3]],
    ],
    [
      [q[0], q[3]],
      [q[0], q[1]],
    ],
  ])
    P.barra(L, s, t, e, h, h + 0.012);
  const v = d - b > c - a,
    mx = (a + c) / 2,
    my = (b + d) / 2;
  P.barra(L, v ? [q[0], my] : [mx, q[1]], v ? [q[2], my] : [mx, q[3]], e, h, h + 0.012);
  for (let i = 0; i < 20; i++) {
    const t = (i / 20) * 6.283,
      s = ((i + 1) / 20) * 6.283;
    P.barra(
      L,
      [mx + Math.cos(t) * 1.6, my + Math.sin(t) * 1.6],
      [mx + Math.cos(s) * 1.6, my + Math.sin(s) * 1.6],
      e,
      h,
      h + 0.012,
    );
  }
  for (const s of [0, 1]) {
    const X = v ? mx : s ? q[2] : q[0],
      Y = v ? (s ? q[3] : q[1]) : my,
      dx = v ? 1.4 : 0,
      dy = v ? 0 : 1.4;
    addObstacle('barra', [X - dx, Y - dy, X - dx + 0.01, Y - dy, 0.14], 'trave');
    addObstacle('barra', [X + dx, Y + dy, X + dx + 0.01, Y + dy, 0.14], 'trave');
    for (const k of [-1, 1])
      P.caixa(
        '#f4f2ec',
        X + dx * k - 0.06,
        Y + dy * k - 0.06,
        X + dx * k + 0.06,
        Y + dy * k + 0.06,
        h,
        h + 2,
      );
    P.barra('#f4f2ec', [X - dx, Y - dy], [X + dx, Y + dy], 0.12, h + 1.95, h + 2.07);
  }
  for (const [s, t] of [
    [
      [a, b],
      [c, b],
    ],
    [
      [c, b],
      [c, d],
    ],
    [
      [c, d],
      [a, d],
    ],
    [
      [a, d],
      [a, b],
    ],
  ]) {
    const l = Math.hypot(t[0] - s[0], t[1] - s[1]),
      n = Math.round(l / 3),
      em = (u) => [s[0] + ((t[0] - s[0]) * u) / l, s[1] + ((t[1] - s[1]) * u) / l],
      q0 = l / 2 - 0.9,
      q1 = l / 2 + 0.9;
    for (let i = 0; i < n; i++)
      if (Math.abs((l * i) / n - l / 2) > 0.95)
        P.cilindro('#5d6b62', ...em((l * i) / n), 0.05, 0.05, PISO, 3.4, 5);
    for (const u of [q0, q1]) P.cilindro('#5d6b62', ...em(u), 0.06, 0.06, PISO, 3.4, 5);
    P.fio('#5d6b62', [...s, 3.35], [...t, 3.35], 0.05);
    P.quad(
      '#9db3a5/vidro',
      [...em(q0), 2.3],
      [...em(q1), 2.3],
      [...em(q1), 3.35],
      [...em(q0), 3.35],
    ); // Place a gate in the center of each side.
    for (const [a, b] of [
      [em(0), em(q0)],
      [em(q1), em(l)],
    ]) {
      for (const z of [1.2, 2.3]) P.fio('#5d6b62', [...a, z], [...b, z], 0.05);
      P.quad('#9db3a5/vidro', [...a, 0.3], [...b, 0.3], [...b, 3.35], [...a, 3.35]);
      addObstacle('barra', [...a, ...b, 0.1], 'alambrado');
    }
  }
}
export function piscina(P, esta) {
  const [a, b, c, d] = esta,
    outra = (X, Y) =>
      QUARTEIRAO.piscinas.includes(esta) &&
      QUARTEIRAO.piscinas.some(
        (o) => o !== esta && X > o[0] - 0.7 && X < o[2] + 0.7 && Y > o[1] - 0.7 && Y < o[3] + 0.3,
      );
  P.caixa('#e9e2d3', a - 1.3, b - 1.3, c + 1.3, d + 1.3, PISO, PISO + 0.12);
  P.caixa('#f3f1ea', a - 0.3, b - 0.3, c + 0.3, d + 0.3, PISO, PISO + 0.16);
  P.caixa('#4db4cf', a, b, c, d, PISO, PISO + 0.17);
  P.caixa('#66c6dc', a + 0.5, b + 0.5, c - 0.5, d - 0.5, PISO, PISO + 0.175);
  const v = d - b > c - a;
  for (let i = 0; i < 3; i++) {
    const X = v ? c + 0.55 : a + 1 + i * 2,
      Y = v ? b + 1 + i * 2 : d + 0.55;
    if (c - a > 4 && d - b > 4 && !outra(X, Y)) {
      addObstacle(
        'caixa',
        [X - 0.25, Y - 0.25, X + (v ? 0.7 : 0.45), Y + (v ? 0.45 : 0.7)],
        'espreguicadeira',
        { v },
      );
      P.caixa(
        '#fbfaf6',
        X - 0.25,
        Y - 0.25,
        X + (v ? 0.7 : 0.45),
        Y + (v ? 0.45 : 0.7),
        PISO + 0.2,
        PISO + 0.42,
      );
    }
  }
}
export function parquinho(P, [a, b, c, d]) {
  P.caixa('#dbb98a', a, b, c, d, PISO, PISO + 0.1);
  const x = a + 1.4,
    y = b + 1.4;
  for (const [i, j] of [
    [0, 0],
    [1.4, 0],
    [0, 1.4],
    [1.4, 1.4],
  ])
    P.caixa('#d5574b', x + i - 0.07, y + j - 0.07, x + i + 0.07, y + j + 0.07, PISO, 2.6);
  addObstacle('caixa', [x - 0.1, y - 0.1, x + 1.5, y + 1.5], 'escorregador', { x, y });
  addObstacle('caixa', [x + 1.5, y + 0.3, x + 3.6, y + 1.1], 'escorregador', { x, y });
  P.caixa('#e9b441', x - 0.1, y - 0.1, x + 1.5, y + 1.5, 1.2, 1.32);
  telhado(P, 'quatro', x + 0.3, y + 0.3, x + 1.1, y + 1.1, 2.55, '#3f7fb3');
  P.quad(
    '#4aa3c4/folha',
    [x + 1.5, y + 0.3, 1.3],
    [x + 1.5, y + 1.1, 1.3],
    [x + 3.6, y + 1.1, 0.3],
    [x + 3.6, y + 0.3, 0.3],
  );
  const s = d - 1.6;
  P.fio('#6b7b85', [a + 1, s, 2.2], [c - 1, s, 2.2], 0.1);
  for (const X of [a + 1, c - 1])
    for (const k of [-0.7, 0.7]) P.fio('#6b7b85', [X, s + k, PISO], [X + 0.01, s, 2.2], 0.09);
  for (const X of [a + 2, a + 3.4]) {
    addObstacle('caixa', [X - 0.3, s - 0.15, X + 0.3, s + 0.15], 'balanco', { x: X, y: s });
    P.caixa('#d5574b', X - 0.3, s - 0.15, X + 0.3, s + 0.15, 0.6, 0.66);
  }
}
function buildGround(Q, codigo) {
  const P = new Peca(),
    ASF = '#55595d',
    CAL = '#c6c1b5',
    GUIA = '#dedad0';
  if (Q.base) {
    const [x0, y0, x1, y1] = Q.base;
    P.caixa('#6f6357', x0, y0, x1, y1, -2.2, -0.25);
    P.caixa(ASF, x0, y0, x1, y1, -0.25, 0);
  }
  const g = roundCorners(Q.guia, 5);
  P.prisma(GUIA, g, 0, PISO);
  P.prisma(CAL, desloca(g, -0.3), PISO, PISO + 0.01);
  for (const [a, b, c, d] of Q.calcadas) {
    P.caixa(GUIA, a, b, c, d, 0, PISO);
    P.caixa(CAL, a + 0.3, b + 0.3, c - 0.3, d - 0.3, PISO, PISO + 0.01);
    const o = Math.min(c - a, d - b) > 6;
    if (c - a > d - b)
      P.caixa(
        '#88a36d',
        a + 1,
        d > 0 ? b + 2.6 : b + 0.6,
        c - 1,
        d > 0 ? d - 0.5 : d - 2.8,
        PISO,
        PISO + 0.04,
      );
    else
      P.caixa(
        '#88a36d',
        a + (a < 0 ? 0.6 : 2.4),
        b + 1,
        c - (a < 0 ? 2.8 : 0.4),
        d - 1,
        PISO,
        PISO + 0.04,
      );
  }
  Q.lotes.forEach((l, i) => {
    const ccw =
      T.ShapeUtils.area(l.p.map((a) => new T.Vector2(...a))) > 0 ? l.p : l.p.slice().reverse();
    P.prisma(l.cor, ccw, PISO, PISO + 0.05);
  });
  for (const r of Q.ruas) {
    const L = Math.hypot(r.ate[0] - r.de[0], r.ate[1] - r.de[1]),
      k = (u) => [
        r.de[0] + ((r.ate[0] - r.de[0]) * u) / L,
        r.de[1] + ((r.ate[1] - r.de[1]) * u) / L,
      ];
    for (let u = 0.8; u + 2 < L; u += 4.4) P.barra('#e2b84a', k(u), k(u + 2), 0.16, 0, 0.015);
  }
  for (const [a, b, c, d, eixo] of Q.pedestres) {
    P.caixa(ASF, a, b, c, d, 0, 0.02);
    if (eixo)
      for (let y = b + 0.5; y < d - 0.6; y += 1.1) P.caixa('#eceae3', a, y, c, y + 0.55, 0, 0.03);
    else
      for (let x = a + 0.5; x < c - 0.6; x += 1.1) P.caixa('#eceae3', x, b, x + 0.55, d, 0, 0.03);
  }
  for (const [a, b, c, d] of Q.gramados) P.caixa('#86a76a', a, b, c, d, PISO, PISO + 0.1);
  for (const x of Q.quadras) quadra(P, x);
  for (const x of Q.piscinas) piscina(P, x);
  for (const x of Q.parquinhos) parquinho(P, x);
  return P.grupo('terreno');
}
function buildFences(Q, codigo) {
  const portas = [],
    P = new Peca(),
    R = sorteio(codigo + 'cercas');
  for (const [a, b, tipo, portoes = []] of Q.cercas) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      k = (u) => [a[0] + ((b[0] - a[0]) * u) / L, a[1] + ((b[1] - a[1]) * u) / L];
    let u = 0;
    const trechos = [];
    for (const [g, w] of portoes) {
      trechos.push([u, g]);
      u = g + w;
      for (const s of [g, g + w]) {
        const c = k(s);
        P.caixa('#ece7da', c[0] - 0.22, c[1] - 0.22, c[0] + 0.22, c[1] + 0.22, PISO, 2.6);
      }
      const G = new Peca();
      G.barra('#f3f2ee', k(g + 0.25), k(g + w - 0.25), 0.07, 0.35, 0.5);
      G.barra('#f3f2ee', k(g + 0.25), k(g + w - 0.25), 0.07, 2.15, 2.28);
      for (let i = g + 0.35; i < g + w - 0.25; i += 0.2) {
        const c = k(i);
        G.caixa('#f3f2ee', c[0] - 0.03, c[1] - 0.03, c[0] + 0.03, c[1] + 0.03, 0.35, 2.2);
      }
      const gr = G.grupo('portao');
      gr.userData.portao = { a: k(g), b: k(g + w), w, t: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] };
      portas.push(gr);
    }
    trechos.push([u, L]);
    for (const [s, e] of trechos) {
      if (e - s < 0.3) continue;
      const p = k(s),
        q = k(e);
      addObstacle('barra', [...p, ...q, { sebe: 0.9, pedra: 0.5 }[tipo] || 0.24], 'cerca');
      if (tipo === 'grade') {
        P.barra('#e8e1d1', p, q, 0.24, PISO, 0.75);
        P.barra('#f3f2ee', p, q, 0.06, 2.1, 2.18);
        for (let i = s + 0.1; i < e; i += 0.22) {
          const c = k(i);
          P.caixa('#f3f2ee', c[0] - 0.025, c[1] - 0.025, c[0] + 0.025, c[1] + 0.025, 0.75, 2.25);
        }
      } else if (tipo === 'sebe') {
        P.barra('#4f7d47', p, q, 0.9, PISO, 2.3, '#639256');
      } else if (tipo === 'pedra') {
        P.barra('#a89e8f', p, q, 0.5, PISO, 2, '#c4bbac');
        for (let i = s + 0.3; i < e - 0.4; i += 0.62)
          for (let z = 0; z < 3; z++) {
            const c = k(i + R.de(-0.1, 0.1)),
              d = k(i + R.de(0.32, 0.5));
            P.barra(
              R.um(['#94897a', '#b8ae9f', '#9f9484', '#877d70']),
              c,
              d,
              0.56,
              0.25 + z * 0.56,
              0.25 + z * 0.56 + R.de(0.32, 0.48),
            );
          }
      } else if (tipo === 'muro') {
        P.barra('#cdc5b4', p, q, 0.22, PISO, 2.3, '#b5ad9c');
        for (let i = s + 3; i < e; i += 3.4) {
          const c = k(i);
          P.caixa('#bfb7a6', c[0] - 0.17, c[1] - 0.17, c[0] + 0.17, c[1] + 0.17, PISO, 2.36);
        }
      } else P.barra('#e3dccd', p, q, 0.18, PISO, 2.1, '#cbc4b4');
    }
  }
  for (const [x, y, w, d] of Q.guaritas) {
    addObstacle('caixa', [x - w / 2, y - d / 2, x + w / 2, y + d / 2], 'guarita');
    P.caixa('#eee9dd', x - w / 2, y - d / 2, x + w / 2, y + d / 2, PISO, 2.7);
    P.caixa(
      '#506674',
      x - w / 2 - 0.02,
      y - d / 2 - 0.02,
      x + w / 2 + 0.02,
      y + d / 2 + 0.02,
      1.15,
      2.15,
    );
    P.caixa(
      '#d8d2c4',
      x - w / 2 - 0.4,
      y - d / 2 - 0.4,
      x + w / 2 + 0.4,
      y + d / 2 + 0.4,
      2.7,
      2.9,
    );
  }
  const muros = P.grupo('muros');
  for (const g of portas) muros.add(g);
  return muros;
}
function buildLandscaping(Q, codigo) {
  const P = new Peca(),
    R = sorteio(codigo + 'verde');
  for (const l of [Q.arvores, Q.ruaArvores])
    for (const [x, y, t] of l) {
      arvore(
        P,
        R,
        x + R.de(-0.5, 0.5) * (l === Q.arvores),
        y + R.de(-0.5, 0.5) * (l === Q.arvores),
        t,
      );
      if (l === Q.ruaArvores)
        P.caixa('#7d6a55', x - 0.5, y - 0.5, x + 0.5, y + 0.5, PISO, PISO + 0.05);
    }
  for (const [x, y, t] of Q.palmeiras) palmeira(P, R, x, y, t);
  for (const [a, b, c, d] of Q.gramados) {
    const v = d - b > c - a,
      L = v ? d - b : c - a;
    for (let i = 1; i < L - 1; i += R.de(1.6, 3.4)) {
      const s = R.de(0.45, 0.85),
        x = v ? (R.chance(0.5) ? a + 0.9 : c - 0.9) : a + i,
        y = v ? b + i : R.chance(0.5) ? b + 0.9 : d - 0.9;
      addObstacle('circulo', [x, y, s * 0.75], 'arbusto');
      copa(P, R, R.chance(0.1) ? '#c9607a' : R.um(R.um(VERDES)), x, y, PISO + s * 0.6, s, 0.85);
    }
  }
  return P.grupo('plantas');
}
function buildStreet(Q, codigo) {
  const P = new Peca(),
    R = sorteio(codigo + 'rua');
  for (const linha of Q.postes) {
    linha.forEach(([x, y], i) => {
      const [q] = [linha[i + 1] || linha[i - 1]],
        g = Math.atan2(q[1] - y, q[0] - x),
        n = [-Math.sin(g), Math.cos(g)],
        lado = Math.hypot(x + n[0], y + n[1]) > Math.hypot(x, y) ? 1 : -1;
      if (i || linha === Q.postes[0] || linha === Q.postes[3]) {
        addObstacle('circulo', [x, y, 0.2], 'poste');
        P.cilindro('#a9a69d', x, y, 0.19, 0.12, PISO, 9.4, 7);
      }
      P.barra(
        '#7b6a58',
        [x - n[0] * 1.1, y - n[1] * 1.1],
        [x + n[0] * 1.1, y + n[1] * 1.1],
        0.13,
        8.7,
        8.85,
      );
      const f = [x + n[0] * lado * 2.4, y + n[1] * lado * 2.4];
      P.fio('#8d9296', [x, y, 7.4], [...f, 8.1], 0.09);
      P.barra('#d9dcdc', f, [f[0] + n[0] * lado * 0.7, f[1] + n[1] * lado * 0.7], 0.26, 8.05, 8.2);
      if (i % 2)
        P.cilindro(
          '#8fa39a',
          x + Math.cos(g) * 0.5,
          y + Math.sin(g) * 0.5,
          0.32,
          0.32,
          6.5,
          7.6,
          9,
        );
    });
    for (let i = 0; i + 1 < linha.length; i++) {
      const a = linha[i],
        b = linha[i + 1],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
      for (const [o, z, q] of [
        [-0.9, 8.9, 0.5],
        [0, 8.9, 0.5],
        [0.9, 8.9, 0.5],
        [0.15, 6.6, 0.7],
        [0.15, 6.2, 0.8],
      ]) {
        const p = (t) => [
          a[0] + (b[0] - a[0]) * t + n[0] * o,
          a[1] + (b[1] - a[1]) * t + n[1] * o,
          z - 4 * q * t * (1 - t),
        ];
        for (let k = 0; k < 6; k++) P.fio('#33373a', p(k / 6), p((k + 1) / 6), 0.045);
      }
    }
  }
  const livre = (x, y) =>
    !Q.pedestres.some(([a, b, c, d]) => x > a - 3 && x < c + 3 && y > b - 3 && y < d + 3);
  for (const [a, b, chance] of Q.estaciona) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      g = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let u = 3; u < L - 3; u += 5.6) {
      const x = a[0] + ((b[0] - a[0]) * u) / L,
        y = a[1] + ((b[1] - a[1]) * u) / L;
      if (R.chance(chance) && livre(x, y)) carro(P, R, x, y, g + R.de(-0.03, 0.03));
    }
  }
  for (const [x, y, g] of [
    [-67.6, R.de(-10, 40), Math.PI / 2],
    [-72.2, R.de(-20, 30), -Math.PI / 2],
    [R.de(-30, 0), -57.9, Math.PI],
    [R.de(20, 55), -54.9, 0],
    [76.4, R.de(-20, 40), Math.PI / 2],
  ])
    carro(P, R, x, y, g);
  for (const [a, b, c, d, n] of Q.vagas) {
    P.caixa('#8f9191', a, b, c, d, PISO, PISO + 0.08);
    const V = 2.6,
      k = Math.floor((c - a) / V);
    for (let i = 0; i <= k; i++)
      P.caixa('#ecebe6', a + i * V - 0.05, d - 5, a + i * V + 0.05, d, PISO, PISO + 0.095);
    const lugar = Array.from({ length: k }, (_, i) => i)
      .sort(() => R.n() - 0.5)
      .slice(0, n);
    for (const i of lugar)
      carro(P, R, a + (i + 0.5) * V, d - 2.6, (Math.PI / 2) * R.um([1, -1]), PISO + 0.08);
  }
  return P.grupo('rua');
}

export { materials, buildLowRise, balconyArc, buildCurvedBalcony, floorOpenings };

export function buildStaticBlock(Q, seed) {
  obstacles = [];
  const meshes = [
    buildGround(Q, seed),
    buildFences(Q, seed),
    buildLandscaping(Q, seed),
    buildStreet(Q, seed),
    ...Q.baixos
      .map((building, index) => (building.id ? null : buildLowRise(building, seed, index)))
      .filter(Boolean),
  ];
  return { meshes, obstacles };
}

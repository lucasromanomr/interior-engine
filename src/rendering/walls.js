import * as T from 'three';
import { getStyle, material } from './materials/style-materials.js';
import { addMesh, toMeters } from './mesh-primitives.js';

// Build the floor and four walls. Each wall stores its inward direction for cutaway rendering.
export function buildRoom(c, vaos = [], e = 10) {
  const g = new T.Group();
  g.name = 'comodo';
  const { largura: W, profundidade: D, altura: H } = c;
  const F = c.furo,
    partes = F
      ? [
          [0, W, 0, F[2]],
          [0, W, F[3], D],
          [0, F[0], F[2], F[3]],
          [F[1], W, F[2], F[3]],
        ].filter((q) => q[1] - q[0] > 0.5 && q[3] - q[2] > 0.5)
      : [[0, W, 0, D]]; // Floor opening for the stairs.
  for (const [x0, x1, y0, y1] of partes) {
    const w = x1 - x0,
      d = y1 - y0,
      p = new T.BoxGeometry(toMeters(w), toMeters(8), toMeters(d)),
      uv = p.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 90, (uv.getY(i) * d) / 90);
    addMesh(g, p, c.piso, x0 + w / 2, -4, y0 + d / 2).name = 'piso';
    if (c.laje)
      addMesh(
        g,
        new T.BoxGeometry(
          toMeters(w + (F ? 0 : 2 * e)),
          toMeters(12),
          toMeters(d + (F ? 0 : 2 * e)),
        ),
        'claro',
        x0 + w / 2,
        -14,
        y0 + d / 2,
      ).name = 'laje';
  }
  const tabuas = Math.floor(W / 18);
  if (!F && getStyle().materiais[c.piso]?.veio)
    for (let i = 1; i <= tabuas; i++) {
      const j = addMesh(
        g,
        new T.BoxGeometry(0.004, 0.001, toMeters(D)),
        'nogueira',
        i * 18,
        0.03,
        D / 2,
      );
      j.castShadow = false;
      j.name = 'junta';
    }
  // An opening is [wall angle, start, end, bottom, top]. Start and end run along the wall.
  for (const [nome, giro, x, z, nx, nz] of [
    ['fundo', 0, 0, -e, 0, 1],
    ['frente', 180, 0, D, 0, -1],
    ['esquerda', 90, -e, 0, 1, 0],
    ['direita', 270, W, 0, -1, 0],
  ]) {
    const o = new T.Group(),
      comp = nx ? D : W,
      ini = nx && e > 5 ? 0 : -e,
      fim = nx ? (e > 5 ? D : D + e) : W + e,
      s = new T.Shape();
    o.name = 'parede_' + nome;
    const ret = (p, a, b, c, d) => {
      p.moveTo(toMeters(a), toMeters(c));
      p.lineTo(toMeters(b), toMeters(c));
      p.lineTo(toMeters(b), toMeters(d));
      p.lineTo(toMeters(a), toMeters(d));
      p.closePath();
      return p;
    };
    const m = new T.Shape(),
      MEIA = 70;
    ret(s, ini, fim, -8, H);
    for (const [g2, a, b, c0, c1] of vaos)
      if (g2 === giro)
        s.holes.push(
          ret(
            new T.Path(),
            Math.max(a, ini + 1),
            Math.min(b, fim - 1),
            Math.max(c0, 0),
            Math.min(c1, H - 1),
          ),
        );
    // The cut wall profile steps down at doorways.
    const portas = vaos
      .filter((v) => v[0] === giro && v[3] < MEIA)
      .map((v) => [Math.max(v[1], ini + 1), Math.min(v[2], fim - 1)])
      .sort((a, b) => a[0] - b[0]);
    m.moveTo(toMeters(ini), toMeters(-8));
    m.lineTo(toMeters(fim), toMeters(-8));
    m.lineTo(toMeters(fim), toMeters(MEIA));
    for (const [a, b] of [...portas].reverse()) {
      m.lineTo(toMeters(b), toMeters(MEIA));
      m.lineTo(toMeters(b), 0);
      m.lineTo(toMeters(a), 0);
      m.lineTo(toMeters(a), toMeters(MEIA));
    }
    m.lineTo(toMeters(ini), toMeters(MEIA));
    m.closePath();
    const faz = (geo, n) => {
      const q = new T.Mesh(geo, material(c.parede));
      q.name = n;
      q.receiveShadow = true;
      if (nx) {
        q.rotation.y = -Math.PI / 2;
        q.position.set(toMeters(x + e), 0, 0);
      } else q.position.set(0, 0, toMeters(z));
      o.add(q);
    };
    const b0 = new T.Shape();
    ret(b0, ini, fim, -8, 8);
    faz(new T.ExtrudeGeometry(s, { depth: toMeters(e), bevelEnabled: false }), 'cheia');
    if (!c.soInteiras) {
      faz(new T.ExtrudeGeometry(b0, { depth: toMeters(e), bevelEnabled: false }), 'baixa');
      faz(new T.ExtrudeGeometry(m, { depth: toMeters(e), bevelEnabled: false }), 'meia');
    }
    // Wall metadata uses meters and stays outside userData to keep it out of GLB exports.
    o.muro = {
      nx,
      nz,
      giro,
      H: toMeters(H),
      cor: c.parede,
      r: nx ? [x, ini, x + e, fim].map(toMeters) : [ini, z, fim, z + e].map(toMeters),
      dentro: [0, toMeters(nx ? D : W)],
      vaos: vaos
        .filter((v) => v[0] === giro)
        .map((v) =>
          [
            Math.max(v[1], ini + 1),
            Math.min(v[2], fim - 1),
            Math.max(v[3], 0),
            Math.min(v[4], H - 1),
          ].map(toMeters),
        )
        .filter((v) => v[1] > v[0] && v[3] > v[2]),
    };
    o.userData = {
      nx,
      nz,
      giro,
      comp: fim - ini,
      pe: nx
        ? [toMeters(x + e / 2), -0.035, toMeters((ini + fim) / 2)]
        : [toMeters((ini + fim) / 2), -0.035, toMeters(z + e / 2)],
    };
    g.add(o);
    setWallHeight(o, 0);
  }
  return g;
}
// 0 is full height, 1 is low, and 2 is cut.
export function setWallHeight(o, qual) {
  o.children.forEach((q, i) => {
    q.visible = i === qual;
  });
}

// Length of segment a–b inside convex polygon p.
export function clippedSegmentLength(a, b, p) {
  let u = 0,
    v = 1;
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    s = Math.sign(
      p.reduce((m, q, i) => {
        const e = p[(i + 1) % p.length];
        return m + q[0] * e[1] - e[0] * q[1];
      }, 0),
    );
  for (let i = 0; i < p.length; i++) {
    const q = p[i],
      e = p[(i + 1) % p.length],
      nx = -(e[1] - q[1]) * s,
      nz = (e[0] - q[0]) * s,
      k = (a[0] - q[0]) * nx + (a[1] - q[1]) * nz,
      m = dx * nx + dz * nz;
    if (Math.abs(m) < 1e-9) {
      if (k < 0) return 0;
    } else if (m > 0) u = Math.max(u, -k / m);
    else v = Math.min(v, -k / m);
    if (u >= v) return 0;
  }
  return (v - u) * Math.hypot(dx, dz);
}
// Floor area occluded up to height d / 1.42, computed by sweeping the rectangle d meters toward the camera.
export function occludedFloorArea([x0, z0, x1, z1], f, d) {
  const X = f[0] * d,
    Z = f[1] * d,
    sx = X > 0,
    sz = Z > 0,
    a = sx ? x0 : x1,
    b = sx ? x1 : x0,
    e = sz ? z0 : z1,
    g = sz ? z1 : z0;
  return [
    [a, e],
    [b, e],
    [b + X, e + Z],
    [b + X, g + Z],
    [a + X, g + Z],
    [a, g],
  ];
}
export const WALL_EDGES = {
  0: ([a, b, e]) => [
    [a, b],
    [e, b],
  ],
  180: ([a, , e, g]) => [
    [a, g],
    [e, g],
  ],
  90: ([a, b, , g]) => [
    [a, b],
    [a, g],
  ],
  270: ([, b, e, g]) => [
    [e, b],
    [e, g],
  ],
};
// Find walls between the camera direction f and the target rooms. Room bounds are in meters.
export function findOccludingWalls(salas, alvos, f) {
  const areas = alvos.map(({ r: [a, b, c, d] }) =>
      occludedFloorArea([a + 0.2, b + 0.2, c - 0.2, d - 0.2], f, 3.4),
    ),
    perto = alvos.map(({ r: [a, b, c, d] }) => [
      Math.min(a, a + f[0] * 3.4),
      Math.min(b, b + f[1] * 3.4),
      Math.max(c, c + f[0] * 3.4),
      Math.max(d, d + f[1] * 3.4),
    ]),
    baixas = new Set(),
    linhas = [];
  for (const s of salas)
    for (const k of [0, 90, 180, 270]) {
      const l = WALL_EDGES[k](s.r),
        [[a, b], [c, d]] = l;
      if (
        areas.some((p, i) => {
          const q = perto[i];
          return (
            a < q[2] &&
            c > q[0] &&
            b < q[3] &&
            d > q[1] &&
            clippedSegmentLength(a === c ? [a, b] : l[0], l[1], p) > 0.3
          );
        })
      ) {
        baixas.add(`${s.id}:${k}`);
        linhas.push(l);
      }
    }
  return { baixas, linhas, areas };
}
// A facade segment follows the inner wall and also lowers if it blocks the view.
export function isFacadeOccluding(a, b, { linhas, areas }) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
    t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return (
    linhas.some((l) => {
      const [u, v] = l.map((q) => (q[0] - a[0]) * t[0] + (q[1] - a[1]) * t[1]),
        [d, e] = l.map((q) => Math.abs((q[0] - a[0]) * t[1] - (q[1] - a[1]) * t[0]));
      return (
        d < 0.4 &&
        e < 0.4 &&
        Math.min(L, Math.max(u, v)) - Math.max(0, Math.min(u, v)) > Math.min(0.3, L * 0.4)
      );
    }) || areas.some((p) => clippedSegmentLength(a, b, p) > Math.min(0.3, L * 0.4))
  );
}

// Animate wall groups independently by scaling each full wall and its attachments toward floor height b.
// Two instanced meshes cover the remaining low walls, caps, and baseboards for the entire floor.
const LOW_WALL_HEIGHT = 0.11,
  WALL_CAP_HEIGHT = 0.014,
  BASEBOARD_HEIGHT = 0.07,
  TRANSITION_MS = 210,
  reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') || {};
let unitBox, capMaterial, baseMaterial;
export class Muros {
  constructor(lista, mexeu = () => {}) {
    this.g = new T.Group();
    this.g.name = 'rodapes';
    this.mexeu = mexeu;
    this.fixos = lista;
    this.soltos = [];
    this.presos = [];
    this.por = new Map();
    this.vivo = true;
    this.pedido = 0;
    this.antes = 0;
    this.hit = { d: 0, chave: '', x: 0, z: 0 };
    let nc = 0,
      np = 0;
    for (const w of lista) {
      w.v = w.alvo = 1;
      w.presos = [];
      w.paredes ||= [];
      this.por.set(w.chave, w);
      for (const m of w.paredes)
        (this.parte(m),
          (m.ic = nc),
          (m.ip = np),
          (nc += m.cheios.length * 2 + m.portas.length),
          (np += m.cheios.length + m.portas.length));
    }
    unitBox ||= new T.BoxGeometry(1, 1, 1);
    capMaterial ||= Object.assign(
      new T.MeshStandardMaterial({ color: '#f3efe6', roughness: 0.8 }),
      { name: 'Capa da parede' },
    );
    baseMaterial ||= Object.assign(new T.MeshStandardMaterial({ roughness: 0.92 }), {
      name: 'Parede baixa',
    });
    const faz = (m, n) => {
      const geo = unitBox.clone(),
        q = new T.InstancedMesh(geo, m, Math.max(1, n));
      q.count = n;
      q.frustumCulled = false;
      q.receiveShadow = true;
      q.instanceMatrix.array.fill(0);
      q.raycast = () => {};
      geo.addEventListener('dispose', () => {
        this.vivo = false;
        cancelAnimationFrame(this.pedido);
        q.dispose();
      });
      this.g.add(q);
      return q;
    };
    this.capas = faz(capMaterial, nc);
    this.pes = faz(baseMaterial, np);
    const c = new T.Color();
    for (const w of lista)
      for (const m of w.paredes) {
        c.set((getStyle().materiais[m.cor] || getStyle().materiais.grafite).cor);
        for (let i = 0; i < m.cheios.length + m.portas.length; i++)
          this.pes.setColorAt(m.ip + i, c);
      }
    for (const w of lista) this.aplica(w);
  }
  // Split the wall into solid spans and door openings that reach the floor.
  parte(m) {
    m.eixo = m.nx ? 1 : 0;
    const fim = m.r[m.eixo + 2];
    let u = m.r[m.eixo];
    m.cheios = [];
    m.portas = [];
    for (const [a, b] of m.vaos.filter((v) => v[2] < LOW_WALL_HEIGHT).sort((p, q) => p[0] - q[0])) {
      const a0 = m.deslize ? a + m.deslize[m.eixo] : a,
        b0 = m.deslize ? b + m.deslize[m.eixo] : b;
      if (b0 <= u) continue;
      if (a0 > u) m.cheios.push([u, a0]);
      m.portas.push([Math.max(u, a0), b0]);
      u = b0;
    }
    if (u < fim) m.cheios.push([u, fim]);
  }
  caixa(q, i, m, a, b, y0, y1, fora) {
    const t = q.instanceMatrix.array,
      k = i * 16,
      e = m.eixo;
    if (y1 <= y0 || b <= a) {
      t.fill(0, k, k + 16);
      return;
    }
    let c = m.r[1 - e],
      d = m.r[3 - e];
    if (fora) {
      const f = m.nx + m.nz > 0 ? d : c;
      c = Math.min(f, f + fora * (m.nx + m.nz));
      d = c + fora;
    }
    t[k] = e ? d - c : b - a;
    t[k + 5] = y1 - y0;
    t[k + 10] = e ? b - a : d - c;
    t[k + 12] = e ? (c + d) / 2 : (a + b) / 2;
    t[k + 13] = (y0 + y1) / 2;
    t[k + 14] = e ? (a + b) / 2 : (c + d) / 2;
    t[k + 15] = 1;
  }
  aplica(w) {
    const e = w.v * w.v * (3 - 2 * w.v),
      topo = LOW_WALL_HEIGHT + (w.H - LOW_WALL_HEIGHT) * e,
      s = w.paredes.length ? topo / w.H : 0.02 + 0.98 * e;
    for (const l of [w.objs, w.presos])
      for (const q of l) {
        q.o.scale.y = s;
        q.o.position.y = q.b + (q.y - q.b) * s;
        q.o.visible = w.v > 0;
      }
    if (w.decoracao) w.decoracao.visible = w.v === 1;
    // The full mesh starts 8 cm below the floor. During the transition, cover only the exposed strip.
    // Overlapping faces at the same depth caused flickering at the base.
    const pe = w.v > 0 ? -0.08 * s : this.g.visible ? LOW_WALL_HEIGHT : 0.01;
    for (const m of w.paredes) {
      let i = m.ic,
        j = m.ip;
      for (const [a, b] of m.cheios) {
        this.caixa(this.capas, i++, m, a, b, topo, topo + WALL_CAP_HEIGHT);
        this.caixa(
          this.capas,
          i++,
          m,
          Math.max(a, m.ponta0),
          Math.min(b, m.ponta1),
          0,
          BASEBOARD_HEIGHT,
          0.008,
        );
        this.caixa(this.pes, j++, m, a, b, -0.08, pe);
      }
      for (const [a, b] of m.portas) {
        this.caixa(this.capas, i++, m, a, b, topo, w.v > 0 ? topo + WALL_CAP_HEIGHT : topo);
        this.caixa(this.pes, j++, m, a, b, -0.08, Math.min(0, pe));
      }
    }
    this.capas.instanceMatrix.needsUpdate = this.pes.instanceMatrix.needsUpdate = true;
  }
  // Attach independently rebuilt objects such as doors and furniture.
  prende(l) {
    for (const q of this.presos) {
      q.o.scale.y = 1;
      q.o.position.y = q.y;
    }
    for (const w of this.fixos) w.presos.length = 0;
    this.presos = l;
    for (const q of l) {
      const w = this.por.get(q.chave);
      if (w) w.presos.push(q);
    }
    for (const w of this.fixos) if (w.presos.length) this.aplica(w);
  }
  // Add independent sections without a low wall, such as facade panels.
  junta(l) {
    for (const w of this.soltos) this.por.delete(w.chave);
    this.soltos = l;
    for (const w of l) {
      w.v = w.alvo = 1;
      w.presos = [];
      w.paredes = [];
      this.por.set(w.chave, w);
    }
  }
  // baixa(chave) selects walls to lower. ja skips the transition.
  poe(baixa, ja) {
    const mudouCorte = this.corte !== !this.g.visible;
    this.corte = !this.g.visible;
    let anda = false;
    ja ||= reducedMotion.matches;
    for (const w of this.por.values()) {
      const a = baixa(w.chave) ? 0 : 1;
      if (a === w.alvo && (!ja || w.v === a)) {
        if (mudouCorte && !w.v) this.aplica(w);
        continue;
      }
      w.alvo = a;
      if (ja) {
        w.v = a;
        this.aplica(w);
      }
      anda = true;
    }
    if (!anda) return;
    if (ja) this.mexeu(true);
    else if (!this.pedido) {
      this.antes = 0;
      this.pedido = requestAnimationFrame(this.passo);
    }
  }
  passo = (agora) => {
    this.pedido = 0;
    if (!this.vivo) return;
    const d = Math.min(110, agora - (this.antes || agora - 16)) / TRANSITION_MS;
    this.antes = agora;
    let falta = false;
    for (const w of this.por.values())
      if (w.v !== w.alvo) {
        w.v = w.alvo ? Math.min(1, w.v + d) : Math.max(0, w.v - d);
        if (w.v !== w.alvo) falta = true;
        this.aplica(w);
      }
    this.mexeu(!falta);
    if (falta) this.pedido = requestAnimationFrame(this.passo);
  };
  // Carry the previous animation state across a wall rebuild during a drag.
  herda(m) {
    for (const w of this.fixos) {
      const a = m.por.get(w.chave);
      if (a && a.v !== w.v) {
        w.v = a.v;
        w.alvo = a.alvo;
        this.aplica(w);
      }
    }
  }
  altura(chave) {
    return this.por.get(chave)?.v ?? 1;
  }
  // Return the first standing wall under the ray, allowing the ray through doors and windows.
  acerta({ origin: o, direction: d }) {
    const p = this.g.parent?.position,
      ox = o.x - (p?.x || 0),
      oy = o.y - (p?.y || 0),
      oz = o.z - (p?.z || 0);
    let melhor = Infinity;
    const h = this.hit;
    for (const w of this.fixos)
      if (w.alvo && w.v > 0)
        for (const m of w.paredes) {
          const r = m.r,
            ax = (r[0] - ox) / d.x,
            bx = (r[2] - ox) / d.x,
            ay = -oy / d.y,
            by = (m.H - oy) / d.y,
            az = (r[1] - oz) / d.z,
            bz = (r[3] - oz) / d.z,
            t0 = Math.max(Math.min(ax, bx), Math.min(ay, by), Math.min(az, bz)),
            t1 = Math.min(Math.max(ax, bx), Math.max(ay, by), Math.max(az, bz));
          if (!(t1 > Math.max(t0, 0)) || t0 >= melhor || t0 < 0) continue;
          let passa = false;
          const s = m.deslize ? m.deslize[m.eixo] : 0;
          for (const t of [t0, t1]) {
            const u = (m.eixo ? oz + d.z * t : ox + d.x * t) - s,
              y = oy + d.y * t;
            for (const v of m.vaos)
              if (u > v[0] && u < v[1] && y > v[2] && y < v[3]) {
                passa = true;
                break;
              }
            if (passa) break;
          }
          if (!passa) {
            melhor = t0;
            h.chave = w.chave;
          }
        }
    if (melhor === Infinity) return null;
    h.d = melhor;
    h.x = o.x + d.x * melhor;
    h.z = o.z + d.z * melhor;
    return h;
  }
}
// Translate room wall metadata to the room origin (x, z) in meters.
export const wallAt = (o, x = 0, z = 0) => {
  const m = o.muro,
    r = m.r,
    d = [x, z],
    e = m.nx ? 1 : 0;
  return {
    ...m,
    r: [r[0] + x, r[1] + z, r[2] + x, r[3] + z],
    deslize: d,
    ponta0: m.dentro[0] + d[e],
    ponta1: m.dentro[1] + d[e],
  };
};

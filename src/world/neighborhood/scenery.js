import * as T from 'three';
import {
  Peca,
  parede,
  telhado,
  desloca,
  recorta,
  vaosDoLado,
  janela,
  ehRecuada,
  carro,
  arvore,
  palmeira,
  sorteio,
  semSolidos,
  piscina,
  quadra,
  parquinho,
  VIDROS,
  VERDES,
  PISO,
  TERREO,
  ANDAR,
} from '../city-block.js';
import {
  DEGREES_TO_RADIANS,
  counterclockwise,
  centeredRectangle,
  polygonBounds,
  pointInPolygon,
} from './coordinates.js';

const ASPHALT = '#55595d',
  SIDEWALK = '#c6c1b5',
  CURB = '#dedad0',
  GRASS = '#86a76a';
const WALL_COLORS = [
    '#e6e1d6',
    '#efe6d3',
    '#e5d9c2',
    '#dcd5c8',
    '#e9e1d2',
    '#d8c7a4',
    '#cfcac0',
    '#e8cfb4',
    '#d7dcd6',
    '#c9d4d8',
    '#e4c9b8',
    '#f0ece2',
  ],
  ROOF_TILE_COLORS = ['#c0663f', '#b85c3a', '#c97a50', '#a9583b', '#8f6a57'],
  SLAB_COLORS = ['#b3b1ab', '#a9aeb0', '#c2beb4', '#9ea3a3'],
  AWNING_COLORS = ['#b5483f', '#3f6fa3', '#4c8a5f', '#d39a3a', '#7079b4', '#5b6f84'],
  DOOR_COLORS = ['#6d4b35', '#4d5a60', '#8a5a3a', '#e9e6de', '#3f5148'];
function addFacadePanel(P, p, q, L, u, w, s, k, cor) {
  const t = [(q[0] - p[0]) / L, (q[1] - p[1]) / L],
    n = [t[1] * 0.04, -t[0] * 0.04],
    e = (x, h) => [p[0] + t[0] * x + n[0], p[1] + t[1] * x + n[1], h];
  P.quad(cor, e(u - w / 2, s), e(u + w / 2, s), e(u + w / 2, k), e(u - w / 2, k));
}
function buildHouse(P, c, det, seed) {
  const R = sorteio(`${seed}/${c.k}`),
    storyHeight = c.h / c.n,
    cor = R.um(WALL_COLORS),
    smallResidential = c.r && !c.c && c.r[2] < 24 && c.r[3] < 24,
    tipo = !c.r
      ? 'reto'
      : smallResidential
        ? R.um(['quatro', 'quatro', 'duasX', 'duasY', 'reto', 'reto'])
        : c.r[2] * c.r[3] > 500
          ? R.um(['reto', 'duasX', 'duasY'])
          : R.um(['reto', 'reto', 'duasY']),
    slabColor = R.um(SLAB_COLORS),
    tileColor = R.um(ROOF_TILE_COLORS),
    awningColor = R.um(AWNING_COLORS),
    doorColor = R.um(DOOR_COLORS),
    largeFootprint = c.r && c.r[2] * c.r[3] > 450;
  const p = c.r ? centeredRectangle(c.r[2], c.r[3]) : c.pm,
    drawHouse = () => {
      p.forEach((a, k) => {
        const b = p[(k + 1) % p.length],
          L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 0.3) return;
        const storefront = c.c && c.r && k === 0 && L > 4,
          frontFacade = c.r && k === 0 && L > 3.4 && !storefront,
          q = L < 2.6 ? 0 : Math.max(1, Math.floor(L / (largeFootprint ? 5 : 3.5))),
          windowRow = (de = 0) =>
            Array.from({ length: q }, (_, j) =>
              janela((L * (j + 0.5)) / q, Math.min(1.5, L / q - 0.8), 1.1, 1.05),
            ).filter((_, j) => j >= de);
        const groundWindows = storefront
          ? Array.from({ length: Math.max(1, Math.floor(L / 4.4)) }, (_, j, l) => ({
              u: (L * (j + 0.5)) / Math.max(1, Math.floor(L / 4.4)),
              w: Math.min(3.6, L / Math.max(1, Math.floor(L / 4.4)) - 0.8),
              h: 2.2,
              peitoril: 0.2,
              persiana: false,
            }))
          : frontFacade
            ? windowRow(Math.ceil(q / 2))
            : windowRow();
        if (det) {
          parede(P, R, a, b, PISO, 1, storefront ? '#eceae4' : cor, groundWindows, {
            alto: storyHeight,
          });
          if (c.n > 1)
            parede(P, R, a, b, PISO + storyHeight, c.n - 1, cor, windowRow(), {
              alto: storyHeight,
            });
        } else {
          P.quad(
            storefront && c.n < 2 ? '#eceae4' : cor,
            [...a, PISO],
            [...b, PISO],
            [...b, PISO + c.h],
            [...a, PISO + c.h],
          );
          for (const v of groundWindows)
            addFacadePanel(
              P,
              a,
              b,
              L,
              v.u,
              v.w,
              PISO + v.peitoril,
              PISO + v.peitoril + v.h,
              VIDROS[0],
            );
          for (let f = 1; f < c.n; f++)
            for (const v of windowRow())
              addFacadePanel(
                P,
                a,
                b,
                L,
                v.u,
                v.w,
                PISO + f * storyHeight + 1.05,
                PISO + f * storyHeight + 2.15,
                VIDROS[f % 2 ? 3 : 1],
              );
        }
        if (frontFacade) {
          const m = L / 4,
            g = L > 6.5;
          addFacadePanel(
            P,
            a,
            b,
            L,
            g ? L * 0.16 + 0.5 : m,
            0.95,
            PISO + 0.02,
            PISO + 2.15,
            doorColor,
          );
          if (g) {
            addFacadePanel(
              P,
              a,
              b,
              L,
              L * 0.33 + 0.6,
              Math.min(2.7, L * 0.28),
              PISO + 0.02,
              PISO + 2.25,
              '#c9c8c2',
            );
            if (det)
              for (let i = 1; i < 5; i++)
                addFacadePanel(
                  P,
                  a,
                  b,
                  L,
                  L * 0.33 + 0.6,
                  Math.min(2.7, L * 0.28),
                  PISO + 0.45 * i,
                  PISO + 0.45 * i + 0.04,
                  '#9c9b95',
                );
          }
        }
        if (storefront) {
          P.caixa(
            awningColor,
            a[0] + 0.3,
            a[1] - 1.05,
            b[0] - 0.3,
            a[1],
            PISO + storyHeight - 0.55,
            PISO + storyHeight - 0.42,
            awningColor,
          );
          P.caixa(
            awningColor,
            a[0] + 0.5,
            a[1] - 0.12,
            b[0] - 0.5,
            a[1],
            PISO + storyHeight - 0.3,
            PISO + storyHeight + 0.45,
            awningColor,
          );
        }
      });
      const k = PISO + c.h;
      if (tipo !== 'reto') {
        const [x0, y0, x1, y1] = polygonBounds(p);
        return telhado(P, tipo, x0, y0, x1, y1, k, tileColor, !det);
      }
      P.prisma(cor, p, k, k + 0.02, slabColor);
      if (!det)
        return p.forEach((a, j) => {
          const b = p[(j + 1) % p.length];
          P.quad(cor, [...a, k], [...b, k], [...b, k + 0.6], [...a, k + 0.6]);
          P.quad(cor, [...b, k], [...a, k], [...a, k + 0.6], [...b, k + 0.6]);
        });
      const d = desloca(p, -0.2);
      p.forEach((a, j) => {
        const m = (j + 1) % p.length;
        P.quad(cor, [...a, k], [...p[m], k], [...p[m], k + 0.6], [...a, k + 0.6]);
        P.quad(cor, [...d[m], k], [...d[j], k], [...d[j], k + 0.6], [...d[m], k + 0.6]);
        P.quad(
          '#f0ede5',
          [...a, k + 0.6],
          [...p[m], k + 0.6],
          [...d[m], k + 0.6],
          [...d[j], k + 0.6],
        );
      });
      if (c.r && c.r[2] > 5 && c.r[3] > 5) {
        const [w, e] = [c.r[2] / 2, c.r[3] / 2];
        if (R.chance(0.6)) P.cilindro('#4f7fb0', -w + 1.6, e - 1.6, 0.8, 0.7, k, k + 1.3, 12);
        if (R.chance(0.5)) P.caixa('#e4e6e4', w - 2.2, e - 2, w - 1.1, e - 1.2, k, k + 0.8);
        if (R.chance(0.25) && c.r[2] > 8) {
          P.caixa(cor, -1.6, e - 4.2, 1.6, e - 1, k, k + 2.5, slabColor);
        }
      }
    };
  if (c.r) P.em(c.r[0], c.r[1], c.r[4] * DEGREES_TO_RADIANS, drawHouse);
  else drawHouse();
}

/* ---------- Distant towers ---------- */
function buildSimpleTower(B, andares, cores) {
  const P = new Peca(),
    p = B.p,
    n = andares - 1,
    h0 = PISO + TERREO,
    roofHeight = h0 + n * ANDAR,
    core = recorta(p, 0.74);
  P.prisma('#b9b2a4', core, PISO, h0 - 0.4, null);
  P.prisma(cores.parede, p, h0 - 0.45, roofHeight + 1.05, null, true);
  P.prisma('#b4b1a9', p, roofHeight + 0.3, roofHeight + 0.32);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      rec = ehRecuada(p, i);
    if (L < 0.3) return;
    if (rec) addFacadePanel(P, a, b, L, L / 2, L, h0, roofHeight + 1.05, cores.fundo);
    P.quad(
      cores.detalhe,
      [...b, roofHeight + 0.3],
      [...a, roofHeight + 0.3],
      [...a, roofHeight + 1.05],
      [...b, roofHeight + 1.05],
    );
    const n1 = [((b[1] - a[1]) / L) * 0.03, (-(b[0] - a[0]) / L) * 0.03],
      a1 = [a[0] + n1[0], a[1] + n1[1]],
      b1 = [b[0] + n1[0], b[1] + n1[1]];
    for (const v of vaosDoLado(B, i))
      for (let f = 0; f < n; f++)
        addFacadePanel(
          P,
          a1,
          b1,
          L,
          v.u,
          v.w,
          h0 + f * ANDAR + v.peitoril,
          h0 + f * ANDAR + v.peitoril + v.h,
          VIDROS[(f * 7 + i * 3 + Math.round(v.u)) % 4 ? 1 : 3],
        );
  });
  for (const [i, center, width, depth] of B.varandas || []) {
    const a = p[i],
      b = p[(i + 1) % p.length],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]),
      t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      u = L * center,
      e = (x, d) => [a[0] + t[0] * x + t[1] * d, a[1] + t[1] * x - t[0] * d],
      q = [
        e(u - width / 2, depth * 0.8),
        e(u + width / 2, depth * 0.8),
        e(u + width / 2, 0),
        e(u - width / 2, 0),
      ];
    for (let f = 0; f < n; f++)
      P.prisma(cores.detalhe, q, h0 + f * ANDAR - 0.1, h0 + f * ANDAR + 0.8, '#d9d3c6', false);
  }
  P.caixa(cores.parede, -4.2, -3.6, 4.2, 3.6, roofHeight, roofHeight + 3.1, '#c6c3ba');
  P.caixa(cores.fundo, -2.6, -2.2, 2.6, 2.2, roofHeight + 3.1, roofHeight + 5.4, '#c6c3ba');
  return P;
}

/* ---------- Streets and block scenery ---------- */
// Each piece reports its width in meters for screen-size culling.
// Divide distributed scenery into cells so the camera can cull them independently.
const CELL_SIZE = 36,
  cellKey = (x, y) => Math.floor(x / CELL_SIZE) + ',' + Math.floor(y / CELL_SIZE);
function createCells(tam) {
  const m = new Map();
  return {
    de(x, y) {
      const k = cellKey(x, y);
      if (!m.has(k))
        m.set(k, {
          P: new Peca(),
          tam,
          k,
          caixa: [
            Math.floor(x / CELL_SIZE) * CELL_SIZE,
            Math.floor(y / CELL_SIZE) * CELL_SIZE,
            Math.floor(x / CELL_SIZE) * CELL_SIZE + CELL_SIZE,
            Math.floor(y / CELL_SIZE) * CELL_SIZE + CELL_SIZE,
          ],
        });
      return m.get(k).P;
    },
    lista: () => [...m.values()],
  };
}
function buildGround(mapData) {
  const P = new Peca(),
    laneMarks = createCells(0.16),
    faixas = createCells(0.55);
  P.prisma('#6f6357', counterclockwise(mapData.base), -2.2, -0.02, ASPHALT);
  for (const q of mapData.fora) {
    const c = counterclockwise(q);
    P.prisma(CURB, c, -0.02, PISO, SIDEWALK);
    const d = desloca(c, -1.7);
    if (T.ShapeUtils.area(d.map((a) => new T.Vector2(...a))) > 6)
      P.prisma('#88a36d', d, PISO, PISO + 0.04);
  }
  for (const l of mapData.linhas)
    for (let i = 0, remainder = 0; i + 1 < l.length; i++) {
      const a = l[i],
        b = l[i + 1],
        L = Math.hypot(b[0] - a[0], b[1] - a[1]),
        k = (u) => [a[0] + ((b[0] - a[0]) * u) / L, a[1] + ((b[1] - a[1]) * u) / L];
      let u = remainder;
      for (; u + 1 < L; u += 4.4)
        laneMarks.de(...k(u)).barra('#e2b84a', k(u), k(Math.min(L, u + 2)), 0.16, -0.01, 0.015);
      remainder = Math.max(0, u - L);
    }
  for (const [x, y, a, m] of mapData.faixas) {
    const P = faixas.de(x, y);
    P.em(x, y, a * DEGREES_TO_RADIANS, () => {
      for (let v = -m + 0.45; v < m - 0.6; v += 1.05)
        P.caixa('#eceae3', -1.6, v, 1.6, v + 0.55, -0.01, 0.03);
    });
  }
  return [{ P, tam: 99 }, ...laneMarks.lista(), ...faixas.lista()];
}
function buildFixedBlock(q, i, mapData) {
  const P = new Peca(),
    g = counterclockwise(q.p),
    carros = createCells(1),
    postes = createCells(0.25),
    remainder = [];
  P.prisma(CURB, g, 0, PISO, CURB);
  P.prisma(SIDEWALK, desloca(g, -0.3), PISO, PISO + 0.01);
  for (const l of q.i)
    P.prisma(['#cfc8ba', '#d3cdc0', '#c9c3b6'][i % 3], counterclockwise(l), PISO, PISO + 0.05);
  for (const l of q.lotes) P.prisma('#ddd6ca', counterclockwise(l), PISO, PISO + 0.07);
  q.gramados.forEach((l, j) =>
    P.prisma(j % 3 ? GRASS : '#7f9f64', counterclockwise(l), PISO, PISO + 0.1),
  );
  semSolidos(() => {
    for (const B of q.torres) {
      const { x, y, a } = B.mundo;
      for (let j = 0; j + 1 < B.cam.length; j++)
        P.barra('#efe8da', B.cam[j], B.cam[j + 1], 2.6, PISO, PISO + 0.115);
      if (!B.am.length) continue;
      const A = new Peca();
      remainder.push({ P: A, tam: 3 });
      A.em(x, y, a, () => {
        for (const [nome, ...c] of B.am)
          ({ piscina, quadra, parquinho })[nome](
            A,
            nome === 'quadra'
              ? [
                  ...c,
                  ...sorteio(B.id).um([
                    ['#a8434a', '#7d8a55'],
                    ['#3f8a63', '#a8434a'],
                    ['#3f6fa3', '#7d8a55'],
                  ]),
                ]
              : c,
          );
      });
    }
    q.carros.forEach(([x, y, a], j) =>
      carro(carros.de(x, y), sorteio(`carro${i}/${j}`), x, y, a * DEGREES_TO_RADIANS),
    );
  });
  for (const [x, y, r] of mapData.tanques)
    if (pointInPolygon(x, y, q.p)) {
      const P = new Peca();
      remainder.push({ P, tam: 9 });
      P.cilindro('#b7c4ca', x, y, r, r, PISO, 9, 40);
      P.cilindro('#8fa1aa', x, y, r + 0.25, r + 0.25, 8.4, 8.8, 40);
      P.cilindro('#aebcc3', x, y, r - 0.4, 1.2, 9, 10.6, 40);
    }
  for (const [x, y, a] of q.postes) {
    const P = postes.de(x, y),
      n = [Math.cos(a * DEGREES_TO_RADIANS), Math.sin(a * DEGREES_TO_RADIANS)],
      t = [-n[1], n[0]],
      f = [x - n[0] * 2.4, y - n[1] * 2.4];
    P.cilindro('#a9a69d', x, y, 0.19, 0.12, PISO, 9.4, 6);
    P.barra(
      '#7b6a58',
      [x - n[0] * 1.1, y - n[1] * 1.1],
      [x + n[0] * 1.1, y + n[1] * 1.1],
      0.13,
      8.7,
      8.85,
    );
    P.fio('#8d9296', [x, y, 7.4], [...f, 8.1], 0.09);
    P.barra('#d9dcdc', f, [f[0] - n[0] * 0.7, f[1] - n[1] * 0.7], 0.26, 8.05, 8.2);
  }
  return [{ P, tam: 99 }, ...remainder, ...carros.lista(), ...postes.lista()];
}
function buildWalls(q, det, so) {
  const l = createCells(0.8);
  for (const [a, b, c, d, tipo] of q.muros) {
    const x = (a + c) / 2,
      y = (b + d) / 2;
    if (so && cellKey(x, y) !== so) continue;
    const P = l.de(x, y),
      s = [a, b],
      e = [c, d];
    if (tipo === 'muro') {
      P.barra('#cdc5b4', s, e, 0.22, PISO, 2.3, '#b5ad9c');
      continue;
    }
    if (tipo === 'divisa') {
      P.barra('#e3dccd', s, e, 0.18, PISO, 2.1, '#cbc4b4');
      continue;
    }
    P.barra('#e8e1d1', s, e, 0.24, PISO, 0.75);
    P.barra('#f3f2ee', s, e, 0.06, 2.1, 2.18);
    if (!det) {
      P.barra('#e9ece8/vidro', s, e, 0.04, 0.75, 2.1);
      continue;
    }
    const L = Math.hypot(c - a, d - b);
    for (let i = 0.1; i < L; i += 0.3) {
      const x = a + ((c - a) * i) / L,
        y = b + ((d - b) * i) / L;
      P.caixa('#f3f2ee', x - 0.025, y - 0.025, x + 0.025, y + 0.025, 0.75, 2.12);
    }
  }
  return l.lista();
}
const treeCrownVertices = new T.IcosahedronGeometry(1, 0).toNonIndexed().attributes.position;
function buildVegetation(q, i, det, so) {
  const l = createCells(2),
    fios = createCells(0.045);
  semSolidos(() =>
    [...q.arvores, ...q.rua].forEach(([x, y, t], j) => {
      if (so && cellKey(x, y) !== so) return;
      const P = l.de(x, y),
        R = sorteio(`arvore${i}/${j}`);
      if (det) {
        t < 0 ? palmeira(P, R, x, y, -t) : arvore(P, R, x, y, t);
        if (j >= q.arvores.length)
          P.caixa('#7d6a55', x - 0.5, y - 0.5, x + 0.5, y + 0.5, PISO, PISO + 0.05);
        return;
      }
      t = Math.abs(t) * R.de(0.88, 1.12);
      const c = R.um(VERDES),
        h = t * 0.42,
        r = t * 0.3,
        bola = (cor, a, b, z, e) => {
          for (let k = 0; k < treeCrownVertices.count; k += 3)
            P.tri(
              cor,
              ...[0, 1, 2].map((o) => [
                a + treeCrownVertices.getX(k + o) * e,
                b - treeCrownVertices.getZ(k + o) * e,
                z + treeCrownVertices.getY(k + o) * e * 0.85,
              ]),
            );
        };
      P.cilindro('#7a614c', x, y, t * 0.035 + 0.05, 0.06, PISO, h, 4);
      bola(c[0], x, y, h + r * 0.7, r * 1.25);
      bola(c[1], x + r * R.de(-0.5, 0.5), y + r * R.de(-0.5, 0.5), h + r * 1.3, r * 0.95);
    }),
  );
  // Power lines between adjacent poles.
  if (det)
    for (let k = 0; k + 1 < q.postes.length; k++) {
      const [a, b, g] = q.postes[k],
        [c, d] = q.postes[k + 1],
        L = Math.hypot(c - a, d - b);
      if (L > 42 || (so && cellKey((a + c) / 2, (b + d) / 2) !== so)) continue;
      const P = fios.de((a + c) / 2, (b + d) / 2),
        n = [Math.cos(g * DEGREES_TO_RADIANS), Math.sin(g * DEGREES_TO_RADIANS)];
      for (const [o, z, s] of [
        [-0.9, 8.9, 0.5],
        [0, 8.9, 0.5],
        [0.9, 8.9, 0.5],
        [0.15, 6.4, 0.8],
      ]) {
        const p = (t) => [
          a + (c - a) * t + n[0] * o,
          b + (d - b) * t + n[1] * o,
          z - 4 * s * t * (1 - t),
        ];
        for (let m = 0; m < 5; m++) P.fio('#33373a', p(m / 5), p((m + 1) / 5), 0.045);
      }
    }
  return [...l.lista(), ...fios.lista()];
}

export {
  CURB,
  GRASS,
  ROOF_TILE_COLORS,
  SLAB_COLORS,
  buildHouse,
  buildSimpleTower,
  buildGround,
  buildFixedBlock,
  buildWalls,
  buildVegetation,
};

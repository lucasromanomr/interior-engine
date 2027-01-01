import * as T from 'three';
import {
  FABRIC_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  STONE_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';
import { doubleSidedMaterial, toMeters } from './geometry.js';
import { sofaCollisionBoxes } from './shared-shapes.js';

const PI = Math.PI;

export function registerLivingRoom(register, { addMesh, hasSurface, withWidthRange }) {
  const addSofa = (k, L, P, m, lug, alt = 80) => {
    k.cushion(L, 24, P - 4, 0, 10, 0, m.tecido, 4);
    for (const s of [-1, 1]) k.cushion(18, 50, P, s * (L / 2 - 9), 10, 0, m.tecido, 6);
    k.cushion(L - 30, alt - 16, 20, 0, 12, -P / 2 + 11, m.tecido, 6);
    const w = (L - 38) / lug;
    for (let i = 0; i < lug; i++) {
      const x = -L / 2 + 19 + w * (i + 0.5);
      k.cushion(w - 0.8, 15, P - 24, x, 32, 9, m.tecido, 5);
      const e = k.cushion(w - 2, 40, 17, x, 45, -P / 2 + 27, m.tecido, 7);
      e.rotation.x = -0.16;
    }
    k.taperedLegs(L, P, 10, m.pe, 1.8, 9);
  };
  const sofaFinishes = (t = 'linho') => ({
    tecido: ['Tecido', t, FABRIC_FINISHES],
    pe: ['Pés', 'nogueira', WOOD_FINISHES],
  });
  register(
    'sofa',
    'Sofá',
    'piso',
    [210, 92, 88],
    { ...sofaFinishes(), almofada: ['Almofadas', 'petroleo', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      addSofa(k, L, P, m, Math.max(2, Math.round((L - 38) / 68)));
      for (const s of [-1, 1]) {
        const o = k.cushion(38, 38, 13, s * (L / 2 - 38), 46, 0, m.almofada, 6);
        o.rotation.set(-0.3, s * -0.25, s * 0.08);
      }
    },
    withWidthRange(150, 300, { caixas: sofaCollisionBoxes }),
  );
  register(
    'sofa-canto',
    'Sofá de canto',
    'piso',
    [270, 170, 84],
    { ...sofaFinishes('tecido'), almofada: ['Almofadas', 'mostarda', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      const p = 92,
        z = -P / 2 + p / 2,
        cx = L / 2 - 46;
      k.cushion(L, 24, p - 4, 0, 10, z, m.tecido, 4);
      k.cushion(92, 24, P - 4, cx, 10, 0, m.tecido, 4);
      k.cushion(18, 50, p, -L / 2 + 9, 10, z, m.tecido, 6);
      k.cushion(L - 12, 66, 20, 0, 12, -P / 2 + 11, m.tecido, 6);
      k.cushion(18, 50, p, L / 2 - 9, 10, z, m.tecido, 6);
      const w = (L - 19 - 92) / 2;
      for (let i = 0; i < 2; i++) {
        const x = -L / 2 + 19 + w * (i + 0.5);
        k.cushion(w - 0.8, 15, p - 24, x, 32, z + 9, m.tecido, 5);
        k.cushion(w - 2, 40, 17, x, 45, -P / 2 + 27, m.tecido, 7).rotation.x = -0.16;
      }
      k.cushion(72, 15, P - 24, cx - 9, 32, 9, m.tecido, 5);
      k.cushion(70, 40, 17, cx - 9, 45, -P / 2 + 27, m.tecido, 7).rotation.x = -0.16;
      for (const x of [-L / 2 + 40, -L / 2 + 72, cx - 20]) {
        const o = k.cushion(38, 38, 13, x, 46, -P / 2 + 44, m.almofada, 6);
        o.rotation.x = -0.3;
      }
      for (const [x, q] of [
        [-L / 2 + 9, -P / 2 + 9],
        [-L / 2 + 9, -P / 2 + p - 9],
        [L / 2 - 9, -P / 2 + 9],
        [cx - 36, P / 2 - 9],
        [cx + 36, P / 2 - 9],
      ])
        k.rod([x, 0, q], [x, 10, q], 1.3, m.pe, 1.8);
    },
    withWidthRange(230, 340, {
      caixas: ({ largura: L, profundidade: P }) => [
        [-L / 2, L / 2, 0, 47, -P / 2, -P / 2 + 92],
        [L / 2 - 92, L / 2, 0, 47, -P / 2, P / 2],
        [-L / 2, L / 2, 47, 84, -P / 2, -P / 2 + 36],
      ],
    }),
  );
  register(
    'poltrona',
    'Poltrona',
    'piso',
    [82, 82, 84],
    sofaFinishes('mostarda'),
    (k, L, P, A, m) => addSofa(k, L, P, m, 1),
    { caixas: sofaCollisionBoxes },
  );
  register(
    'poltrona-concha',
    'Poltrona concha',
    'piso',
    [76, 76, 78],
    { tecido: ['Tecido', 'verde', FABRIC_FINISHES], pe: ['Pés', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      const o = new T.CylinderGeometry(
        toMeters(37),
        toMeters(31),
        toMeters(40),
        32,
        1,
        true,
        PI * 0.36,
        PI * 1.28,
      );
      for (const e of [0, 1]) {
        const q =
          k.g && addMesh(k.g, o.clone().scale(e ? 0.86 : 1, 1, e ? 0.86 : 1), m.tecido, 0, 55, 0);
        q.material = doubleSidedMaterial(q.material);
      }
      for (let i = 0; i <= 22; i++) {
        const a = PI * 0.36 + (PI * 1.28 * i) / 22,
          x = Math.sin(a),
          z = Math.cos(a);
        k.rod([x * 29, 34, z * 29], [x * 34.5, 76, z * 34.5], 3.4, m.tecido, 3.4, 12);
        k.sphere(3.4, x * 34.5, 74, z * 34.5, m.tecido);
      }
      k.cylinder(31, 28, 16, 0, 18, 0, m.tecido, 32);
      k.lathe(
        [
          [0, 14],
          [24, 14],
          [28, 11],
          [29, 6],
          [28, 0],
          [0, 0],
        ],
        0,
        32,
        2,
        m.tecido,
      );
      k.cylinder(3, 3, 16, 0, 2, 0, m.pe);
      k.cylinder(24, 25, 2, 0, 0, 0, m.pe, 32);
    },
  );
  register(
    'puff',
    'Pufe redondo',
    'piso',
    [50, 50, 40],
    { tecido: ['Tecido', 'terracota', FABRIC_FINISHES], pe: ['Base', 'nogueira', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      k.cylinder(23, 23, 4, 0, 0, 0, m.pe, 32);
      k.lathe(
        [
          [0, 36],
          [18, 36],
          [23, 34],
          [25, 29],
          [25, 7],
          [23, 1],
          [0, 0],
        ],
        0,
        4,
        0,
        m.tecido,
        36,
      );
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * 2 * PI;
        k.rod(
          [Math.sin(a) * 24.6, 9, Math.cos(a) * 24.6],
          [Math.sin(a) * 24.6, 34, Math.cos(a) * 24.6],
          0.5,
          m.tecido,
          0.5,
          6,
        );
      }
    },
    hasSurface,
  );
  register(
    'chaise',
    'Chaise longue',
    'piso',
    [70, 160, 78],
    sofaFinishes('azul'),
    (k, L, P, A, m) => {
      k.cushion(L, 14, P, 0, 18, 0, m.tecido, 5);
      k.cushion(L - 2, 12, P - 34, 0, 30, 16, m.tecido, 5);
      const e = k.cushion(L - 2, 46, 16, 0, 30, -P / 2 + 20, m.tecido, 7);
      e.rotation.x = -0.32;
      k.cylinder(8, 8, L - 14, 0, 0, 0, m.tecido).position.set(
        0,
        toMeters(54),
        toMeters(-P / 2 + 36),
      );
      k.g.children.at(-1).rotation.z = PI / 2;
      k.taperedLegs(L, P, 18, m.pe, 2, 9, 3);
    },
  );
  register(
    'mesa-centro',
    'Mesa de centro',
    'piso',
    [110, 60, 38],
    {
      tampo: ['Tampo', 'nogueira', STONE_FINISHES.concat('mel')],
      pe: ['Estrutura', 'preto', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.box(L, 4, P, 0, A - 4, 0, m.tampo, 1);
      for (const s of [-1, 1]) {
        const x = s * (L / 2 - 8);
        k.box(2.4, A - 4, 2.4, x, 0, -P / 2 + 5, m.pe, 0);
        k.box(2.4, A - 4, 2.4, x, 0, P / 2 - 5, m.pe, 0);
        k.box(2.4, 2.4, P - 10, x, 0, 0, m.pe, 0);
      }
      k.box(L - 20, 1.6, P - 14, 0, 12, 0, m.tampo, 0.4);
    },
    withWidthRange(70, 150, { ...hasSurface }),
  );
  register(
    'mesa-centro-redonda',
    'Mesas de centro redondas',
    'piso',
    [100, 80, 42],
    { tampo: ['Tampo', 'marmore', STONE_FINISHES], pe: ['Estrutura', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (const [x, z, r, h] of [
        [-14, -4, 35, 34],
        [28, 16, 22, 42],
      ]) {
        k.cylinder(r, r, 2.4, x, h - 2.4, z, m.tampo, 40);
        k.torus(r - 1, 0.9, x, 1, z, m.pe);
        for (let i = 0; i < 4; i++) {
          const a = (i * PI) / 2 + 0.6;
          k.rod(
            [x + Math.cos(a) * (r - 1), 1, z + Math.sin(a) * (r - 1)],
            [x + Math.cos(a) * (r - 1), h - 2.4, z + Math.sin(a) * (r - 1)],
            0.8,
            m.pe,
          );
        }
      }
    },
    {
      caixas: () => [
        [-50, 21, 0, 34, -39, 31],
        [6, 50, 0, 42, -6, 38],
      ],
      superficies: [[-39, 6, -29, 21, 34]],
      superficie: true,
    },
  );
  register(
    'mesa-lateral',
    'Mesa lateral',
    'piso',
    [45, 45, 55],
    {
      tampo: ['Tampo', 'carvalho', WOOD_FINISHES.concat('marmore')],
      pe: ['Estrutura', 'preto', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cylinder(22.5, 22.5, 2.6, 0, A - 2.6, 0, m.tampo, 36);
      k.cylinder(1.5, 1.5, A - 4, 0, 1.5, 0, m.pe, 14);
      k.cylinder(14, 15, 1.6, 0, 0, 0, m.pe, 32);
    },
    hasSurface,
  );
  register(
    'rack',
    'Rack para TV',
    'piso',
    [180, 42, 50],
    {
      corpo: ['Corpo', 'nogueira', WOOD_FINISHES],
      frente: ['Frentes', 'claro', LACQUER_FINISHES],
      pe: ['Pés', 'preto', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      const y = 14,
        h = A - y;
      k.box(L, 2.4, P, 0, y, 0, m.corpo);
      k.box(L, 2.4, P, 0, A - 2.4, 0, m.corpo);
      for (const x of [-L / 2 + 1.2, L / 2 - 1.2, -L / 6, L / 6])
        k.box(2.4, h, P, x, y, 0, m.corpo);
      k.box(L, h, 1, 0, y, -P / 2 + 0.5, m.corpo);
      for (const s of [-1, 1])
        for (let j = 0; j < 2; j++)
          k.cabinetFront(
            L / 3 - 3,
            (h - 5) / 2,
            (s * L) / 3,
            y + 2.6 + ((h - 5) / 2) * j,
            P / 2 - 1.6,
            m.frente,
            null,
          );
      k.box(L / 3 - 3, 1.6, P - 4, 0, y + h / 2 - 1, 0, m.corpo);
      k.box(30, 5, 22, 0, y + h / 2 + 0.6, 2, 'preto', 1);
      k.taperedLegs(L, P, y, m.pe, 1.6, 8, 2);
    },
    withWidthRange(120, 260, { ...hasSurface }),
  );
  register('televisao', 'TV com base', 'superficie', [124, 24, 76], {}, (k, L, P, A) => {
    for (const s of [-1, 1]) {
      k.rod([s * 42, 0.8, 11], [s * 38, 7, 0], 0.9, 'preto');
      k.rod([s * 42, 0.8, -11], [s * 38, 7, 0], 0.9, 'preto');
    }
    k.box(L, 70, 4, 0, 6, 0, 'preto', 1);
    k.box(L - 2.4, 67, 0.5, 0, 7.8, 2, 'telaTv', 0);
    k.box(L * 0.4, 26, 0.3, -L * 0.22, 26, 2.3, 'tela', 0);
    k.box(L * 0.3, 2, 0.3, -L * 0.25, 20, 2.4, 'telaClara', 0);
    for (let i = 0; i < 4; i++)
      k.box(12, 16, 0.3, 12 + i * 14, 26, 2.4, ['mostarda', 'marsala', 'petroleo', 'verde'][i], 0);
  });
  register(
    'televisao-parede',
    'TV de parede',
    'parede',
    [145, 6, 84],
    {},
    (k, L, P, A) => {
      k.box(L, A, 4, 0, 0, 0, 'preto', 1);
      k.box(L - 2, A - 2.4, 0.5, 0, 1.4, 2, 'telaTv', 0);
      k.box(L * 0.5, A * 0.4, 0.3, -L * 0.18, A * 0.42, 2.3, 'tela', 0);
      k.box(L * 0.3, 2, 0.3, -L * 0.28, A * 0.32, 2.4, 'telaClara', 0);
      for (let i = 0; i < 5; i++)
        k.box(
          16,
          14,
          0.3,
          -L / 2 + 20 + i * 20,
          8,
          2.4,
          ['mostarda', 'marsala', 'petroleo', 'verde', 'terracota'][i],
          0,
        );
    },
    { elevacao: 100, limites: { largura: [95, 190] } },
  );
  register(
    'painel-ripado',
    'Painel ripado',
    'parede',
    [180, 5, 260],
    { ripa: ['Ripas', 'nogueira', WOOD_FINISHES], fundo: ['Fundo', 'grafite', LACQUER_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, A, 1.6, 0, 0, -1.7, m.fundo, 0);
      k.slats(L, A, 0, 0.8, m.ripa, 5, 3, 3.2);
    },
    withWidthRange(60, 360, { limites: { largura: [60, 360], altura: [100, 300] }, livre: true }),
  );
  register(
    'estante-livros',
    'Estante de livros',
    'piso',
    [90, 32, 200],
    { corpo: ['Corpo', 'carvalho', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) k.box(2.4, A, P, s * (L / 2 - 1.2), 0, 0, m.corpo);
      k.box(L, A, 1, 0, 0, -P / 2 + 0.5, m.corpo, 0);
      const n = 6,
        h = (A - 8) / n;
      for (let i = 0; i <= n; i++)
        k.box(L - 4, 2.2, P - 1, 0, 5 + h * i - (i === n ? 0 : 0), 0, m.corpo);
      const l = L / 2 - 4;
      for (let i = 0; i < n; i++) {
        const y = 7.2 + h * i;
        if (i === 2) {
          k.pot(6, 12, l - 9, 1, 'petroleo', y);
          k.plant(y + 11, 9, 11, 4, 0.4, l - 9, 1);
          k.books(-l, l - 24, y, -1, 20, h - 7, i + 5);
        } else if (i === 4) {
          k.books(-l + 24, l, y, -1, 20, h - 7, i + 5);
          k.lathe(
            [
              [0, 0],
              [6, 0],
              [8, 6],
              [4, 13],
              [3, 17],
              [4, 19],
              [0, 19],
            ],
            -l + 10,
            y,
            1,
            'terracota',
          );
        } else k.books(-l, l * (i % 2 ? 0.5 : 0.98), y, -1, 20, h - 7, i * 3 + 7);
      }
    },
    withWidthRange(60, 160),
  );
  register(
    'estante-aberta',
    'Estante de metal e madeira',
    'piso',
    [120, 35, 185],
    { tampo: ['Prateleiras', 'mel', WOOD_FINISHES], pe: ['Estrutura', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1])
        for (const z of [-1, 1])
          k.box(2.2, A, 2.2, s * (L / 2 - 1.1), 0, z * (P / 2 - 1.1), m.pe, 0);
      for (const s of [-1, 1])
        for (const y of [2, A - 2.4]) k.box(2, 2, P - 4, s * (L / 2 - 1.1), y, 0, m.pe, 0);
      for (const y of [16, 58, 100, 142, 181]) k.box(L - 2, 3, P, 0, y, 0, m.tampo);
      k.rod([-L / 2, 18, -P / 2 + 1], [L / 2, 181, -P / 2 + 1], 0.6, m.pe);
      k.rod([L / 2, 18, -P / 2 + 1], [-L / 2, 181, -P / 2 + 1], 0.6, m.pe);
    },
    withWidthRange(80, 180, {
      superficie: true,
      superficies: (d) =>
        [19, 61, 103, 145, 184].map((z) => [-d.largura / 2 + 2.5, d.largura / 2 - 2.5, -17, 17, z]),
      caixas: ({ largura: L }) =>
        [16, 58, 100, 142, 181].map((y) => [-L / 2, L / 2, y, y + 3, -17.5, 17.5]),
    }),
  );
  register(
    'aparador',
    'Aparador',
    'piso',
    [120, 35, 80],
    { tampo: ['Madeira', 'carvalho', WOOD_FINISHES], pe: ['Estrutura', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 3.4, P, 0, A - 3.4, 0, m.tampo, 0.8);
      k.box(L - 6, 11, P - 4, 0, A - 14.4, 0, m.tampo);
      for (const s of [-1, 1])
        k.cabinetFront(
          L / 2 - 4,
          10.4,
          s * (L / 4 - 1.5),
          A - 14.2,
          P / 2 - 2.4,
          m.tampo,
          'latao',
          'meio',
        );
      k.squareLegs(L - 4, P - 2, A - 14, m.pe, 2.4);
      k.box(L - 6, 2, P - 4, 0, 14, 0, m.tampo);
    },
    withWidthRange(80, 200, hasSurface),
  );
  register(
    'lareira',
    'Lareira',
    'piso',
    [140, 40, 115],
    { corpo: ['Moldura', 'branco', STONE_FINISHES.concat('grafite')] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) {
        k.box(28, 96, P - 6, s * (L / 2 - 18), 4, -1, m.corpo);
        k.box(20, 80, 2, s * (L / 2 - 18), 10, P / 2 - 4, m.corpo);
      }
      k.box(L - 8, 26, P - 6, 0, 78, -1, m.corpo);
      k.box(L, 5, P, 0, A - 11, 0, m.corpo, 1);
      k.box(L - 6, 6, P - 3, 0, A - 6, 0, m.corpo, 1);
      k.box(L, 4, P, 0, 0, 0, 'granito');
      k.box(L - 60, 76, 2, 0, 4, -P / 2 + 6, 'fuligem', 0);
      k.box(L - 62, 3, P - 14, 0, 4, 0, 'fuligem', 0);
      for (const [x, z, r] of [
        [-10, -2, 0.3],
        [8, 3, -0.4],
        [0, -6, 0],
      ]) {
        const o = k.cylinder(4, 4, 44, x * 0.3, 0, 0, 'nogueira', 10);
        o.rotation.set(0, r, PI / 2);
        o.position.set(toMeters(x * 0.3), toMeters(11 + (x ? 0 : 7)), toMeters(z));
      }
      for (let i = 0; i < 7; i++) {
        const x = -18 + i * 6;
        k.lathe(
          [
            [0, 0],
            [3.4, 3],
            [3, 9],
            [1, 18 + ((i * 5) % 11)],
            [0, 22 + ((i * 5) % 11)],
          ],
          x,
          12,
          (i % 3) * 3 - 3,
          i % 2 ? 'fogo' : 'fogo2',
          10,
        );
      }
    },
    hasSurface,
  );
  const addRug = (k, L, P, m) => {
    k.box(L, 1, P, 0, 0, 0, m.cor, 0.3);
    k.box(L - 14, 0.3, P - 14, 0, 0.9, 0, m.faixa, 0);
    k.box(L - 20, 0.3, P - 20, 0, 1.05, 0, m.cor, 0);
  };
  register(
    'tapete',
    'Tapete',
    'piso',
    [200, 140, 2],
    { cor: ['Cor', 'linho', FABRIC_FINISHES], faixa: ['Faixa', 'petroleo', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      addRug(k, L, P, m);
      for (const s of [-1, 1])
        for (let i = 0; i < P / 4; i++)
          k.box(3, 0.5, 0.8, s * (L / 2 + 0.3), 0.2, -P / 2 + 2 + i * 4, m.cor, 0);
    },
    { limites: { largura: [80, 400], profundidade: [60, 300] }, livre: true },
  );
  register(
    'tapete-persa',
    'Tapete estampado',
    'piso',
    [230, 160, 2],
    { cor: ['Cor', 'marsala', FABRIC_FINISHES], faixa: ['Faixa', 'areia', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      addRug(k, L, P, m);
      const w = L - 34,
        h = P - 34;
      k.box(w, 0.3, h, 0, 1.2, 0, 'petroleo', 0);
      k.box(w - 6, 0.3, h - 6, 0, 1.35, 0, m.cor, 0);
      for (const [r, c] of [
        [Math.min(w, h) * 0.36, m.faixa],
        [Math.min(w, h) * 0.29, 'petroleo'],
        [Math.min(w, h) * 0.18, m.faixa],
        [Math.min(w, h) * 0.1, m.cor],
      ]) {
        const o = k.cylinder(r, r, 0.2, 0, 1.5 + (40 - r) * 0.006, 0, c, 8);
        o.scale.x = 1.35;
      }
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const o = k.box(14, 0.3, 14, a * (w / 2 - 14), 1.5, b * (h / 2 - 14), m.faixa, 0);
          o.rotation.y = PI / 4;
        }
    },
    { limites: { largura: [140, 400], profundidade: [100, 300] }, livre: true },
  );
  register(
    'tapete-redondo',
    'Tapete redondo',
    'piso',
    [160, 160, 2],
    { cor: ['Cor', 'mostarda', FABRIC_FINISHES], faixa: ['Faixa', 'linho', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      for (let i = 0; i < 6; i++)
        k.cylinder(
          80 - i * 13,
          80 - i * 13,
          0.3,
          0,
          0.2 + i * 0.25,
          0,
          i % 2 ? m.faixa : m.cor,
          48,
        );
    },
    { livre: true },
  );
  register(
    'cortina',
    'Cortina',
    'parede',
    [200, 26, 240],
    { tecido: ['Tecido', 'linho', FABRIC_FINISHES], varao: ['Varão', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.rod([-L / 2 + 2, A - 4, 0], [L / 2 - 2, A - 4, 0], 1.3, m.varao);
      for (const s of [-1, 1]) {
        k.sphere(2.4, s * (L / 2 - 2), A - 4, 0, m.varao);
        const n = Math.max(5, Math.round(L / 20)),
          w = L * 0.3;
        for (let i = 0; i < n; i++) {
          const o = k.cylinder(
            (w / n) * 0.62,
            (w / n) * 0.74,
            A - 8,
            s * (L / 2 - 5 - (w * (i + 0.5)) / n),
            1,
            i % 2 ? 1.6 : -1,
            m.tecido,
            10,
          );
          o.scale.z = 1;
        }
      }
    },
    { limites: { largura: [100, 400], altura: [120, 300] }, livre: true },
  );
}

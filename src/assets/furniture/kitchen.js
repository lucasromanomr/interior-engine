import {
  COLOR_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  STONE_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';
import { toMeters } from './geometry.js';

const PI = Math.PI;

export function registerKitchen(register, { hasSurface, withWidthRange }) {
  const counterFinishes = () => ({
      frente: ['Frentes', 'petroleo', LACQUER_FINISHES],
      tampo: ['Tampo', 'granito', STONE_FINISHES],
      pux: ['Puxadores', 'latao', METAL_FINISHES],
    }),
    addCounter = (k, L, P, A, m, doorColumns) => {
      k.box(L, 10, P - 10, 0, 0, -3, 'grafite', 0);
      k.cabinet(L, P - 2, A - 14, 10, m.frente, m.frente, m.pux, doorColumns, -1);
      k.box(L, 4, P, 0, A - 4, 0, m.tampo, 0.6);
    };
  const doorColumns = (L) => Array.from({ length: Math.max(1, Math.round(L / 45)) }, () => 'p');
  register(
    'balcao-portas',
    'Balcão com portas',
    'piso',
    [90, 60, 90],
    counterFinishes(),
    (k, L, P, A, m) => addCounter(k, L, P, A, m, doorColumns(L)),
    withWidthRange(40, 240, hasSurface),
  );
  register(
    'balcao-gavetas',
    'Balcão com gavetas',
    'piso',
    [80, 60, 90],
    counterFinishes(),
    (k, L, P, A, m) => addCounter(k, L, P, A, m, L > 110 ? [3, 3] : [3]),
    withWidthRange(40, 180, hasSurface),
  );
  register(
    'balcao-pia',
    'Balcão com pia',
    'piso',
    [120, 60, 90],
    counterFinishes(),
    (k, L, P, A, m) => {
      const x = -L / 2 + 38,
        w = 52,
        d = 36,
        h = 9;
      k.box(L, 10, P - 10, 0, 0, -3, 'grafite', 0);
      k.cabinet(L, P - 2, A - 14 - h, 10, m.frente, m.frente, null, [1], -1);
      k.box(L, h, 3, 0, A - 4 - h, P / 2 - 2.6, m.frente, 0);
      k.box(L, h, 2, 0, A - 4 - h, -P / 2 + 1, m.frente, 0);
      for (const s of [-1, 1]) k.box(2, h, P - 4, s * (L / 2 - 1), A - 4 - h, 0, m.frente, 0);
      const cs = doorColumns(L),
        cw = (L - 1) / cs.length;
      cs.forEach((c, i) =>
        k.cabinetFront(
          cw,
          A - 15,
          -L / 2 + 0.5 + cw * (i + 0.5),
          10.5,
          P / 2 - 2.1,
          m.frente,
          m.pux,
          i % 2 ? 'esq' : 'dir',
        ),
      );
      k.box(38 - w / 2, 4, P, -L / 2 + (38 - w / 2) / 2, A - 4, 0, m.tampo, 0);
      k.box(L - 38 - w / 2, 4, P, x + w / 2 + (L - 38 - w / 2) / 2, A - 4, 0, m.tampo, 0);
      for (const s of [-1, 1]) {
        const q = (P - d) / 2;
        k.box(w, 4, q - s * 2, x, A - 4, s * (P / 2 - (q - s * 2) / 2), m.tampo, 0);
        k.box(w, 13, 1, x, A - 12.6, 2 + s * (d / 2 - 0.4), 'aco', 0);
        k.box(1, 13, d, x + s * (w / 2 - 0.4), A - 12.6, 2, 'aco', 0);
      }
      k.box(w, 1, d, x, A - 13, 2, 'aco', 0);
      k.cylinder(3, 3, 0.4, x, A - 12, 2, 'preto', 18);
      k.faucet(-L / 2 + 38, A, -21, 32, m.pux);
      for (let i = 0; i < 6; i++) k.box(0.8, 0.5, 34, -L / 2 + 72 + i * 4, A, 2, 'aco', 0);
      k.cylinder(3, 3, 13, -L / 2 + 8, A, -20, 'mostarda', 16);
    },
    withWidthRange(100, 240, {
      superficie: true,
      superficies: (d) =>
        d.largura > 110 ? [[-d.largura / 2 + 66, d.largura / 2, -30, 30, d.altura]] : [],
    }),
  );
  register(
    'ilha',
    'Ilha de cozinha',
    'piso',
    [180, 90, 92],
    { ...counterFinishes(), lateral: ['Lateral', 'nogueira', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L - 14, 10, P - 38, 0, 0, 12, 'grafite', 0);
      k.g.position.z = 0;
      const n = Math.round(L / 60);
      k.cabinet(
        L - 12,
        P - 32,
        A - 15,
        10,
        m.frente,
        m.frente,
        m.pux,
        Array.from({ length: n }, (_, i) => (i === 1 ? 3 : 'p')),
        14,
      );
      for (const s of [-1, 1]) k.box(5, A - 5, P - 4, s * (L / 2 - 2.5), 0, 0, m.lateral);
      k.box(L, 5, P, 0, A - 5, 0, m.tampo, 0.8);
      k.slats(L - 12, A - 15, 10, -16, m.lateral, 6, 4, 2);
    },
    withWidthRange(130, 280, hasSurface),
  );
  register(
    'fogao',
    'Fogão com forno',
    'piso',
    [76, 62, 92],
    { corpo: ['Corpo', 'aco', ['aco', 'branco', 'preto', 'marsala', 'petroleo']] },
    (k, L, P, A, m) => {
      k.box(L, A - 10, P - 4, 0, 6, -2, m.corpo, 0.8);
      k.box(L - 6, 6, P - 12, 0, 0, -3, 'preto', 0);
      k.box(L, 3, P, 0, A - 5, 0, 'preto', 0.6);
      k.box(L - 4, 10, 3, 0, A - 16, P / 2 - 3, m.corpo, 0.8);
      for (let i = 0; i < 5; i++) {
        k.disk(2.6, 3, -26 + i * 13, A - 11, P / 2, 'preto', 18);
        k.box(0.6, 4, 0.5, -26 + i * 13, A - 13, P / 2 + 1.5, 'aco', 0);
      }
      k.box(L - 6, 46, 3, 0, 26, P / 2 - 4, m.corpo, 0.8);
      k.box(L - 22, 28, 0.8, 0, 32, P / 2 - 2.4, 'fume', 0.3);
      k.rod([-L / 2 + 9, 67, P / 2 - 0.5], [L / 2 - 9, 67, P / 2 - 0.5], 1.1, 'aco');
      k.box(L - 6, 14, 3, 0, 10, P / 2 - 4, m.corpo, 0.8);
      for (const [x, z, r] of [
        [-20, -13, 8],
        [20, -13, 8],
        [-20, 14, 7],
        [20, 14, 9],
        [0, 0, 10],
      ]) {
        k.cylinder(r * 0.5, r * 0.55, 1.6, x, A - 2, z, 'grafite', 20);
        k.torus(r, 0.5, x, A - 0.4, z, 'preto');
        for (let i = 0; i < 4; i++) {
          const o = k.box(
            r * 0.9,
            0.9,
            0.9,
            x + Math.cos((i * PI) / 2) * r * 0.75,
            A - 0.6,
            z + Math.sin((i * PI) / 2) * r * 0.75,
            'preto',
            0,
          );
          o.rotation.y = (-i * PI) / 2;
        }
      }
    },
    { superficie: true },
  );
  register(
    'cooktop',
    'Balcão com cooktop',
    'piso',
    [90, 60, 90],
    counterFinishes(),
    (k, L, P, A, m) => {
      addCounter(k, L, P, A, m, [2, 2]);
      k.box(60, 0.7, 50, 0, A, 0, 'preto', 0.3);
      for (const [x, z, r] of [
        [-15, -11, 8],
        [15, -11, 10],
        [-15, 11, 10],
        [15, 11, 7],
      ]) {
        k.torus(r, 0.25, x, A + 0.7, z, 'aco');
        k.torus(r * 0.5, 0.2, x, A + 0.7, z, 'marsala');
      }
      k.box(14, 0.1, 1.2, 0, A + 0.7, 22, 'telaClara', 0);
    },
    withWidthRange(70, 180, hasSurface),
  );
  register(
    'coifa',
    'Coifa',
    'parede',
    [80, 46, 90],
    { corpo: ['Metal', 'aco', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 7, P, 0, 0, 0, m.corpo, 0.6);
      const o = k.cylinder(16 * 1.414, (L / 2) * 1.414 - 2, 18, 0, 7, -3, m.corpo, 4);
      o.geometry = o.geometry.toNonIndexed();
      o.geometry.rotateY(PI / 4);
      o.geometry.computeVertexNormals();
      o.scale.z = (P / L) * 0.98;
      k.box(30, A - 24, 26, 0, 24, -P / 2 + 13, m.corpo, 0.4);
      for (let i = 0; i < 4; i++) k.disk(1, 0.8, -9 + i * 6, 3.5, P / 2 + 0.1, 'preto', 14);
      for (const s of [-1, 1]) k.cylinder(3, 3, 0.4, s * 24, -0.3, 6, 'lampada', 16);
    },
    { elevacao: 165 },
  );
  register(
    'aereo-cozinha',
    'Armário aéreo',
    'parede',
    [90, 35, 70],
    {
      frente: ['Frentes', 'petroleo', LACQUER_FINISHES],
      pux: ['Puxadores', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cabinet(L, P, A, 0, m.frente, m.frente, m.pux, doorColumns(L));
      k.box(L - 8, 0.8, 2, 0, -0.6, P / 2 - 8, 'ledQuente', 0);
    },
    { elevacao: 150, limites: { largura: [40, 240], altura: [35, 100] } },
  );
  register(
    'aereo-vidro',
    'Aéreo com vidro',
    'parede',
    [80, 35, 70],
    { corpo: ['Corpo', 'nogueira', WOOD_FINISHES], pux: ['Puxadores', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (const y of [0, A - 2]) k.box(L, 2, P - 2, 0, y, -1, m.corpo);
      for (const s of [-1, 1]) k.box(2, A, P - 2, s * (L / 2 - 1), 0, -1, m.corpo);
      k.box(L, A, 1, 0, 0, -P / 2 + 0.5, m.corpo, 0);
      for (const y of [2, A / 2]) {
        if (y > 2) k.box(L - 4, 1.6, P - 5, 0, y - 1.6, -1, m.corpo);
        for (let i = 0; i < 5; i++)
          k.lathe(
            [
              [0, 0],
              [3, 0],
              [5, 3],
              [5, 4 + (i % 3) * 3],
            ],
            -L / 2 + 12 + (i * (L - 24)) / 4,
            y,
            0,
            ['branco', 'terracota', 'mostarda', 'petroleo'][(i + (y > 2)) % 4],
            18,
          );
      }
      for (const s of [-1, 1]) {
        k.box(L / 2 - 1, A - 1, 0.6, (s * L) / 4, 0.5, P / 2 - 1.6, 'vidro', 0);
        for (const e of [-1, 1])
          k.box(1.8, A - 1, 1.6, (s * L) / 4 + e * (L / 4 - 1.4), 0.5, P / 2 - 1, m.corpo);
        for (const e of [0.5, A - 2.3])
          k.box(L / 2 - 1, 1.8, 1.6, (s * L) / 4, e, P / 2 - 1, m.corpo);
        k.box(1, 12, 1.4, s * 3.4, 10, P / 2, m.pux, 0.3);
      }
    },
    { elevacao: 150, limites: { largura: [60, 120] } },
  );
  register(
    'prateleira-temperos',
    'Prateleira com temperos',
    'parede',
    [70, 16, 14],
    { corpo: ['Madeira', 'carvalho', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 2.4, P, 0, 0, 0, m.corpo);
      k.rod([-L / 2 + 3, 9, P / 2 - 2], [L / 2 - 3, 9, P / 2 - 2], 0.5, 'latao');
      for (const s of [-1, 1])
        k.rod([s * (L / 2 - 3), 2, P / 2 - 2], [s * (L / 2 - 3), 9, P / 2 - 2], 0.5, 'latao');
      for (let i = 0; i < 9; i++) {
        const x = -L / 2 + 8 + (i * (L - 16)) / 8;
        k.cylinder(
          2.8,
          2.8,
          9,
          x,
          2.4,
          -1,
          ['terracota', 'mostarda', 'verde', 'marsala', 'areia'][i % 5],
          16,
        );
        k.cylinder(3, 3, 2, x, 11.4, -1, 'nogueira', 16);
      }
    },
    { elevacao: 125 },
  );
  register(
    'geladeira',
    'Geladeira',
    'piso',
    [70, 70, 180],
    {
      corpo: ['Cor', 'aco', ['aco', 'branco', 'preto', 'marsala', 'petroleo', 'mostarda', 'rosa']],
    },
    (k, L, P, A, m) => {
      k.box(L, A - 4, P - 8, 0, 3, -4, m.corpo, 2);
      k.box(L - 4, 4, P - 14, 0, 0, -4, 'preto', 0);
      k.box(L, 116, 7, 0, 60, P / 2 - 4, m.corpo, 2.4);
      k.box(L, 54, 7, 0, 4.5, P / 2 - 4, m.corpo, 2.4);
      k.rod([-L / 2 + 6, 76, P / 2 + 2], [-L / 2 + 6, 120, P / 2 + 2], 1, 'aco');
      k.rod([-L / 2 + 6, 26, P / 2 + 2], [-L / 2 + 6, 50, P / 2 + 2], 1, 'aco');
      k.box(9, 5, 0.4, 14, 140, P / 2 - 0.4, 'telaClara', 0);
    },
    { superficie: true },
  );
  register(
    'geladeira-duplex',
    'Geladeira duas portas',
    'piso',
    [92, 74, 180],
    { corpo: ['Cor', 'aco', ['aco', 'branco', 'preto', 'petroleo']] },
    (k, L, P, A, m) => {
      k.box(L, A - 4, P - 8, 0, 3, -4, m.corpo, 1.4);
      k.box(L - 4, 4, P - 14, 0, 0, -4, 'preto', 0);
      for (const s of [-1, 1]) {
        k.box(L / 2 - 0.6, 112, 7, (s * L) / 4, 64, P / 2 - 4, m.corpo, 2);
        k.rod([s * 5, 82, P / 2 + 2], [s * 5, 150, P / 2 + 2], 1.1, 'aco');
      }
      for (const y of [4.5, 34]) {
        k.box(L, 28.6, 7, 0, y, P / 2 - 4, m.corpo, 2);
        k.rod([-32, y + 23, P / 2 + 2], [32, y + 23, P / 2 + 2], 1, 'aco');
      }
      k.box(18, 30, 0.6, -L / 4 - 2, 112, P / 2 - 0.4, 'preto', 0.3);
      k.box(12, 4, 0.3, -L / 4 - 2, 135, P / 2, 'telaClara', 0);
    },
    { superficie: true },
  );
  register(
    'torre-forno',
    'Torre com forno',
    'piso',
    [65, 60, 220],
    {
      frente: ['Frentes', 'petroleo', LACQUER_FINISHES],
      pux: ['Puxadores', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.box(L, A - 8, P - 2, 0, 8, -1, m.frente);
      k.box(L - 4, 8, P - 10, 0, 0, -3, 'grafite', 0);
      const z = P / 2 - 1;
      k.cabinetFront(L - 1, 58, 0, 8.5, z, m.frente, m.pux);
      k.cabinetFront(L - 1, A - 170, 0, 169.5, z, m.frente, m.pux, 'esq');
      const f = (y, h) => {
        k.box(L - 4, h, 3, 0, y, z, 'preto', 0.5);
        k.box(L - 16, h - 20, 0.6, 0, y + 5, z + 1.6, 'fume', 0.2);
        k.rod([-L / 2 + 10, y + h - 11, z + 4], [L / 2 - 10, y + h - 11, z + 4], 0.9, 'aco');
        k.box(12, 3, 0.3, 0, y + h - 6, z + 1.6, 'telaClara', 0);
      };
      f(68, 58);
      f(127, 40);
    },
  );
  register(
    'lava-loucas',
    'Lava-louças',
    'piso',
    [60, 60, 86],
    { corpo: ['Cor', 'aco', ['aco', 'branco', 'preto']] },
    (k, L, P, A, m) => {
      k.box(L, A - 6, P - 4, 0, 6, -2, m.corpo, 0.8);
      k.box(L - 4, 6, P - 12, 0, 0, -3, 'preto', 0);
      k.box(L - 0.6, 62, 3, 0, 8, P / 2 - 3, m.corpo, 0.8);
      k.box(L - 0.6, 13, 3, 0, 71, P / 2 - 3, 'preto', 0.8);
      k.box(12, 4, 0.3, 14, 75, P / 2 - 1.4, 'telaClara', 0);
      k.rod([-22, 65, P / 2], [22, 65, P / 2], 1, 'aco');
    },
    hasSurface,
  );
  register(
    'microondas',
    'Micro-ondas',
    'superficie',
    [48, 36, 28],
    { corpo: ['Cor', 'preto', ['preto', 'branco', 'aco', 'marsala']] },
    (k, L, P, A, m) => {
      k.box(L, A - 1, P - 2, 0, 1, -1, m.corpo, 1);
      k.box(33, 21, 1, -5.5, 4, P / 2 - 2, 'fume', 0.5);
      k.box(0.8, 18, 2, 12.4, 5.5, P / 2 - 1, 'aco', 0.3);
      k.box(8, 3.4, 0.3, 18.5, 21, P / 2 - 2, 'telaClara', 0);
      for (let i = 0; i < 9; i++)
        k.box(2, 2, 0.4, 16 + (i % 3) * 2.6, 8 + Math.floor(i / 3) * 3.4, P / 2 - 2, 'aco', 0.1);
    },
  );
  register(
    'cafeteira',
    'Cafeteira',
    'superficie',
    [22, 34, 33],
    { corpo: ['Cor', 'marsala', COLOR_FINISHES.concat('aco')] },
    (k, L, P, A, m) => {
      k.cushion(L, 32, 13, 0, 0, -10, m.corpo, 3);
      k.cushion(L, 11, 30, 0, 22, -1.5, m.corpo, 3);
      k.cushion(L, 4, 30, 0, 0, -1, m.corpo, 1.6);
      k.box(17, 0.6, 15, 0, 4, 5, 'aco', 0);
      k.cylinder(3.4, 2.4, 3, 0, 19, 5, 'preto', 18);
      k.rod([0, 20, 6], [0, 19, 17], 1, 'preto');
      k.lathe(
        [
          [0, 0],
          [2.4, 0],
          [3.4, 6],
          [3, 6],
          [0, 1],
        ],
        0,
        4.6,
        5,
        'branco',
        18,
      );
      k.disk(1.4, 1, 5, 27, 13.6, 'aco', 14);
      k.disk(1.4, 1, -5, 27, 13.6, 'aco', 14);
    },
  );
  register(
    'torradeira',
    'Torradeira',
    'superficie',
    [30, 18, 21],
    { corpo: ['Cor', 'mostarda', COLOR_FINISHES.concat('aco')] },
    (k, L, P, A, m) => {
      k.cushion(L, 17, P, 0, 1.4, 0, m.corpo, 5);
      for (const z of [-3.4, 3.4]) {
        k.box(20, 0.6, 2.6, 0, 18.1, z, 'preto', 0);
        k.box(12, 5, 1.6, 0, 16, z, 'caramelo', 0.7);
      }
      k.box(2, 2, 5, L / 2, 11, 0, 'preto', 0.5);
      k.box(L - 8, 1.6, P - 5, 0, 0, 0, 'preto', 0);
    },
  );
  register(
    'batedeira',
    'Batedeira',
    'superficie',
    [22, 36, 35],
    { corpo: ['Cor', 'verde', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.cushion(L, 4, P, 0, 0, 0, m.corpo, 1.8);
      k.cushion(10, 24, 10, 0, 2, -11, m.corpo, 4);
      k.cushion(12, 12, 32, 0, 22.5, 0, m.corpo, 5.5);
      k.cylinder(4, 4, 1.5, 0, 0, 0, 'aco').position.set(0, toMeters(28.5), toMeters(16));
      k.g.children.at(-1).rotation.x = PI / 2;
      k.lathe(
        [
          [0, 0],
          [5, 0],
          [5, 1],
          [10, 8],
          [10.5, 14],
          [10, 14],
          [9.4, 8],
          [0, 2],
        ],
        0,
        4,
        6,
        'aco',
      );
      k.cylinder(1, 1, 8, 0, 15, 6, 'aco', 10);
    },
  );
  register(
    'panelas',
    'Panelas',
    'superficie',
    [56, 28, 20],
    { cor: ['Cor', 'terracota', COLOR_FINISHES.concat('aco')] },
    (k, L, P, A, m) => {
      const p = (x, r, h) => {
        k.lathe(
          [
            [0, 0],
            [r - 1, 0],
            [r, 1.4],
            [r, h],
            [r - 0.8, h],
            [r - 0.8, 2],
            [0, 2],
          ],
          x,
          0,
          0,
          m.cor,
        );
        k.lathe(
          [
            [r + 0.3, 0],
            [r * 0.6, 2.2],
            [0, 3],
          ],
          x,
          h,
          0,
          m.cor,
        );
        k.cylinder(1.5, 1, 2, x, h + 2.8, 0, 'latao', 14);
        for (const s of [-1, 1]) k.box(4, 1.4, 7, x + s * (r + 1.2), h - 4, 0, m.cor, 0.6);
      };
      p(-14, 11.5, 14);
      p(15, 8.5, 9);
    },
  );
  register(
    'fruteira',
    'Fruteira',
    'superficie',
    [34, 34, 16],
    { cor: ['Cor', 'petroleo', COLOR_FINISHES.concat(['nogueira', 'carvalho'])] },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [7, 0],
          [8, 1],
          [16, 7],
          [17, 9],
          [16.2, 9],
          [8, 2.6],
          [0, 2],
        ],
        0,
        0,
        0,
        m.cor,
        36,
      );
      for (const [x, y, z, r, c] of [
        [-6, 6.5, 2, 4.4, 'marsala'],
        [4, 6.5, 5, 4.6, 'terracota'],
        [2, 6.5, -6, 4.4, 'folha'],
        [-1, 11, 0, 4.5, 'laranja'],
        [8, 8, -2, 4, 'laranja'],
        [-7, 8, -6, 4, 'mostarda'],
      ]) {
        k.sphere(r, x, y, z, c, 1, 0.93, 1);
        k.rod([x, y + r * 0.8, z], [x + 0.5, y + r + 1, z], 0.25, 'nogueira');
      }
    },
  );
  register(
    'tabua',
    'Tábuas e facas',
    'superficie',
    [44, 20, 36],
    { corpo: ['Madeira', 'mel', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      for (const [x, w, h, z] of [
        [-8, 26, 34, -6],
        [-12, 20, 27, -2.6],
      ]) {
        const o = k.box(w, h, 2, x, 0.4, z, x < -10 ? 'nogueira' : m.corpo, 0.8);
        o.rotation.x = -0.14;
      }
      const b = k.box(12, 20, 12, 14, 1, 1, m.corpo, 1);
      b.rotation.x = -0.2;
      for (let i = 0; i < 5; i++)
        k.rod([10 + i * 2, 20, -1 + (i % 2) * 3], [10 + i * 2, 29, -3 + (i % 2) * 3], 0.9, 'preto');
    },
  );
  register(
    'filtro-barro',
    'Filtro de barro',
    'superficie',
    [28, 32, 54],
    { barro: ['Barro', 'terracota', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [11, 0],
          [13, 2],
          [13.4, 24],
          [13, 25],
          [0, 25],
        ],
        0,
        0,
        -1,
        m.barro,
      );
      k.lathe(
        [
          [0, 0],
          [12.4, 0],
          [13.4, 1.4],
          [13.2, 20],
          [12, 22],
          [0, 22],
        ],
        0,
        25.4,
        -1,
        m.barro,
      );
      k.lathe(
        [
          [13.6, 0],
          [13.6, 1.4],
          [8, 4],
          [2, 5],
          [2.4, 7],
          [0, 7.4],
        ],
        0,
        47,
        -1,
        m.barro,
      );
      k.disk(1.6, 5, 0, 5, 14, 'branco', 14);
      k.rod([0, 5, 15], [0, 8, 15], 0.7, 'petroleo');
    },
  );
  register(
    'lixeira',
    'Lixeira de pedal',
    'piso',
    [30, 34, 62],
    { cor: ['Cor', 'aco', COLOR_FINISHES.concat('aco')] },
    (k, L, P, A, m) => {
      k.cylinder(14.5, 14, 52, 0, 3, 0, m.cor, 32);
      k.lathe(
        [
          [15, 0],
          [15, 2],
          [11, 5],
          [0, 6],
        ],
        0,
        55,
        0,
        'preto',
      );
      k.cylinder(14.6, 14.6, 3, 0, 0, 0, 'preto', 32);
      k.box(8, 1.6, 6, 0, 1, 15, 'preto', 0.5);
    },
  );
}

import {
  FABRIC_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  STONE_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';

const PI = Math.PI;

export function registerBathroom(register, { withWidthRange }) {
  register(
    'vaso-sanitario',
    'Vaso sanitário',
    'piso',
    [38, 66, 78],
    { louca: ['Louça', 'branco', ['branco', 'claro', 'preto', 'rosa', 'verde', 'azul']] },
    (k, L, P, A, m) => {
      k.cushion(38, 36, 17, 0, 40, -P / 2 + 8.6, m.louca, 3);
      k.cushion(39, 3.4, 18.4, 0, 74.6, -P / 2 + 9, m.louca, 1.4);
      k.cylinder(2.4, 2.4, 1, 0, 77.4, -P / 2 + 9, 'aco', 18);
      const b = k.lathe(
        [
          [0, 0],
          [13, 0],
          [13.4, 2],
          [12, 12],
          [15, 26],
          [18.4, 34],
          [18.4, 39],
          [13, 39],
          [10, 26],
          [0, 22],
        ],
        0,
        0,
        8,
        m.louca,
        36,
      );
      b.scale.z = 1.3;
      const s = k.lathe(
        [
          [13, 0],
          [18.8, 0],
          [19, 1.4],
          [18, 2.6],
          [0, 3],
        ],
        0,
        39,
        8,
        m.louca,
        36,
      );
      s.scale.z = 1.3;
      k.box(22, 38, 22, 0, 0, -18, m.louca, 3);
    },
  );
  register(
    'gabinete-pia',
    'Gabinete com pia',
    'piso',
    [80, 46, 86],
    {
      corpo: ['Gabinete', 'nogueira', WOOD_FINISHES],
      tampo: ['Tampo', 'marmore', STONE_FINISHES],
      metal: ['Metais', 'preto', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cabinet(L - 2, P - 2, 46, 34, m.corpo, m.corpo, m.metal, L > 100 ? [2, 2] : [2]);
      k.taperedLegs(L - 2, P, 34, m.metal, 1.3, 5);
      k.box(L - 6, 2, P - 8, 0, 14, 0, m.corpo);
      for (const x of [-18, 0]) k.cushion(16, 7, 24, x, 16, 0, x ? 'branco' : 'petroleo', 2.6);
      k.box(L, 4, P, 0, 80, 0, m.tampo, 0.6);
      for (const x of L > 110 ? [-L / 4, L / 4] : [0]) {
        k.lathe(
          [
            [0, 0],
            [13, 0],
            [19, 9],
            [19.4, 11],
            [18.2, 11],
            [12, 2.4],
            [0, 2],
          ],
          x,
          84,
          3,
          'branco',
          40,
        );
        k.faucet(x, 84, -16, 26, m.metal);
      }
    },
    withWidthRange(60, 180, {
      medidas: { largura: 80, profundidade: 46, altura: 96 },
      superficie: true,
      superficies: (d) =>
        d.largura > 75
          ? [
              [
                -d.largura / 2,
                -d.largura / 2 + (d.largura > 110 ? d.largura / 4 : d.largura / 2) - 19.5,
                -22,
                22,
                84,
              ],
            ]
          : [],
    }),
  );
  register(
    'pia-coluna',
    'Lavatório de coluna',
    'piso',
    [56, 46, 93],
    {
      louca: ['Louça', 'branco', ['branco', 'claro', 'rosa', 'verde', 'azul']],
      metal: ['Metais', 'aco', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [12, 0],
          [12, 2],
          [8, 8],
          [7, 50],
          [10, 66],
          [0, 66],
        ],
        0,
        0,
        -6,
        m.louca,
      );
      k.cushion(L, 15, P, 0, 66, 0, m.louca, 6);
      const o = k.lathe(
        [
          [0, 0],
          [14, 0.2],
          [18.4, 1.4],
          [18.8, 1.6],
        ],
        0,
        80,
        3,
        'sombra',
      );
      o.scale.z = 0.75;
      k.faucet(0, 80, -17, 13, m.metal);
    },
  );
  register(
    'banheira',
    'Banheira',
    'piso',
    [170, 78, 60],
    {
      louca: ['Louça', 'branco', ['branco', 'claro', 'preto', 'rosa', 'verde', 'petroleo']],
      metal: ['Metais', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      const o = k.lathe(
        [
          [0, 5],
          [26, 5],
          [31, 9],
          [36, 38],
          [39, 55],
          [39, 57],
          [36, 57],
          [33, 40],
          [27, 13],
          [0, 11],
        ],
        0,
        0,
        0,
        m.louca,
        48,
      );
      o.scale.x = L / P;
      const w = k.cylinder(34.6, 34.6, 0.6, 0, 46, 0, 'agua', 48);
      w.scale.x = L / P;
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          k.sphere(4, a * 48, 4, b * 16, m.metal, 1, 1, 1);
          k.rod([a * 48, 4, b * 16], [a * 44, 12, b * 14], 1.8, m.metal);
        }
      for (const [x, z, r] of [
        [-40, 5, 6],
        [-34, -4, 7],
        [-46, -5, 5],
        [-30, 8, 5],
        [-52, 3, 4],
      ])
        k.sphere(r, x, 47, z, 'branco');
      k.rod([L / 2 - 20, 40, -P / 2 + 8], [L / 2 - 20, 74, -P / 2 + 8], 1.2, m.metal);
      k.rod([L / 2 - 20, 74, -P / 2 + 8], [L / 2 - 20, 70, -P / 2 + 24], 1.2, m.metal);
      for (const s of [-1, 1]) k.sphere(2, L / 2 - 20 + s * 5, 62, -P / 2 + 9, m.metal);
      k.rod([L / 2 - 26, 62, -P / 2 + 9], [L / 2 - 14, 62, -P / 2 + 9], 0.9, m.metal);
    },
    { medidas: { largura: 170, profundidade: 78, altura: 76 } },
  );
  register(
    'box',
    'Box com chuveiro',
    'piso',
    [100, 90, 205],
    { metal: ['Metais', 'preto', METAL_FINISHES], base: ['Base', 'branco', STONE_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 5, P, 0, 0, 0, m.base, 1);
      k.cylinder(4, 4, 0.3, 0, 5, 0, 'aco', 20);
      const z = P / 2 - 2;
      k.box(L - 4, 192, 0.8, 0, 5, z, 'vidro', 0);
      k.box(0.8, 192, P - 4, L / 2 - 2, 5, 0, 'vidro', 0);
      k.box(L, 3, 3, 0, 197, z, m.metal, 0.3);
      k.box(3, 3, P, L / 2 - 1.5, 197, 0, m.metal, 0.3);
      for (const [x, q] of [
        [-L / 2 + 1.5, z],
        [L / 2 - 1.5, z],
        [L / 2 - 1.5, -P / 2 + 1.5],
      ])
        k.box(3, 194, 3, x, 5, q, m.metal, 0.3);
      k.box(1.4, 194, 1.4, 4, 5, z, m.metal, 0);
      k.rod([-2, 90, z + 2], [-2, 116, z + 2], 0.9, m.metal);
      const x = -L / 2 + 5;
      k.rod([x, 90, 0], [x, 200, 0], 1.1, m.metal);
      k.rod([x, 200, 0], [x + 28, 200, 0], 1.1, m.metal);
      k.cylinder(11, 12, 1.6, x + 28, 196, 0, m.metal, 30);
      k.box(3, 6, 24, x, 98, 0, m.metal, 1);
      for (const s of [-1, 1]) k.disk(2.4, 4, x, 101, s * 13, m.metal);
      k.box(12, 1.4, 30, x + 4, 120, -20, m.metal, 0.3);
      k.cylinder(3, 3, 17, x + 5, 121.4, -26, 'verde', 16);
      k.cylinder(3, 3, 14, x + 5, 121.4, -17, 'terracota', 16);
    },
    { limites: { largura: [80, 160], profundidade: [75, 120] } },
  );
  register(
    'espelho-banheiro',
    'Espelho com luz',
    'parede',
    [70, 4, 80],
    { moldura: ['Moldura', 'preto', METAL_FINISHES.concat(WOOD_FINISHES)] },
    (k, L, P, A, m) => {
      k.box(L, A, 2.4, 0, 0, -0.8, m.moldura, 0.8);
      k.box(L - 3, A - 3, 0.6, 0, 1.5, 0.6, 'ledQuente', 0);
      k.box(L - 6, A - 6, 0.8, 0, 3, 0.9, 'espelho', 0);
    },
    { elevacao: 110, limites: { largura: [40, 180], altura: [50, 120] } },
  );
  register(
    'espelho-redondo',
    'Espelho redondo',
    'parede',
    [70, 4, 70],
    { moldura: ['Moldura', 'latao', METAL_FINISHES.concat(WOOD_FINISHES)] },
    (k, L, P, A, m) => {
      k.disk(L / 2, 3, 0, A / 2, -0.5, m.moldura, 56);
      k.disk(L / 2 - 2, 1, 0, A / 2, 1.1, 'espelho', 56);
    },
    { elevacao: 115 },
  );
  register(
    'armario-banheiro',
    'Armário de banheiro',
    'parede',
    [50, 22, 70],
    { corpo: ['Corpo', 'branco', LACQUER_FINISHES], pux: ['Puxador', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.cabinet(L, P, A * 0.62, A * 0.38, m.corpo, m.corpo, m.pux, ['p', 'p']);
      for (const s of [-1, 1]) k.box(1.8, A * 0.4, P - 2, s * (L / 2 - 0.9), 0, -1, m.corpo);
      k.box(L, 1.8, P - 2, 0, 0, -1, m.corpo);
      k.box(L, A * 0.4, 1, 0, 0, -P / 2 + 0.5, m.corpo, 0);
      for (const [x, c] of [
        [-14, 'verde'],
        [-6, 'branco'],
        [3, 'mostarda'],
      ])
        k.cylinder(2.6, 2.6, 12, x, 1.8, 0, c, 14);
      k.cushion(12, 8, 14, 15, 1.8, 0, 'petroleo', 2.6);
    },
    { elevacao: 130 },
  );
  register(
    'toalheiro',
    'Toalheiro com toalhas',
    'parede',
    [64, 12, 60],
    { metal: ['Metal', 'preto', METAL_FINISHES], toalha: ['Toalhas', 'petroleo', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      k.rod([-30, 56, 2], [30, 56, 2], 1, m.metal);
      for (const s of [-1, 1]) {
        k.rod([s * 28, 56, 2], [s * 28, 56, -6], 0.8, m.metal);
        k.disk(2.4, 1, s * 28, 56, -5.5, m.metal);
      }
      for (const [x, c, h] of [
        [-12, m.toalha, 52],
        [13, 'branco', 38],
      ]) {
        k.cushion(22, h, 1.8, x, 57 - h, 3.8, c, 0.8);
        k.cushion(22, h * 0.8, 1.8, x, 57 - h * 0.8, 0.4, c, 0.8);
        k.box(22.2, 2, 0.4, x, 61 - h, 4.8, x < 0 ? 'mostarda' : 'terracota', 0);
      }
    },
    { elevacao: 90 },
  );
  register(
    'cesto-roupa',
    'Cesto de roupa',
    'piso',
    [42, 42, 60],
    {
      corpo: ['Cesto', 'palha', ['palha', 'branco', 'grafite', 'petroleo']],
      tampa: ['Tampa', 'carvalho', WOOD_FINISHES],
    },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [17, 0],
          [18, 1],
          [20, 52],
          [19, 53],
          [0, 53],
        ],
        0,
        0,
        0,
        m.corpo,
        36,
      );
      for (let i = 0; i < 9; i++) k.torus(17.7 + i * 0.27, 0.8, 0, 5 + i * 5.8, 0, m.corpo);
      k.cylinder(20.6, 20.6, 2.6, 0, 53, 0, m.tampa, 36);
      k.cylinder(2, 1.6, 3, 0, 55.6, 0, m.tampa, 16);
    },
  );
  register(
    'papel-higienico',
    'Papeleira',
    'parede',
    [16, 14, 14],
    { metal: ['Metal', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.disk(3, 1.2, -6, 9, -6.4, m.metal);
      k.rod([-6, 9, -6], [-6, 9, 1], 0.7, m.metal);
      k.rod([-6, 9, 1], [7, 9, 1], 0.7, m.metal);
      const o = k.cylinder(5.2, 5.2, 10, 1, 4, 1, 'branco');
      o.rotation.z = PI / 2;
      k.box(10, 6, 0.3, 1, 0.6, 6, 'branco', 0);
    },
    { elevacao: 62 },
  );
  register(
    'tapete-banho',
    'Tapete de banheiro',
    'piso',
    [70, 45, 2],
    { cor: ['Cor', 'petroleo', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      k.cushion(L, 2, P, 0, 0, 0, m.cor, 1);
      for (let i = 1; i < 6; i++)
        k.cushion(L - 5, 1, 3.4, 0, 1.4, -P / 2 + (P / 6) * i, m.cor, 0.5);
    },
    { livre: true },
  );
}

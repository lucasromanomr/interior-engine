import {
  COLOR_FINISHES,
  FABRIC_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  STONE_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';

const PI = Math.PI;

export function registerDiningRoom(register, { hasSurface, withWidthRange }) {
  const tableCollisionBoxes =
    (e = 5) =>
    ({ largura: L, profundidade: P, altura: A }) => [
      [-L / 2, L / 2, A - e, A, -P / 2, P / 2],
      ...[-1, 1].flatMap((a) =>
        [-1, 1].map((b) => [
          a < 0 ? -L / 2 : L / 2 - 6,
          a < 0 ? -L / 2 + 6 : L / 2,
          0,
          A - e,
          b < 0 ? -P / 2 : P / 2 - 6,
          b < 0 ? -P / 2 + 6 : P / 2,
        ]),
      ),
    ];
  const pedestalCollisionBoxes =
    (e, r) =>
    ({ largura: L, profundidade: P, altura: A }) => [
      [-L / 2, L / 2, A - e, A, -P / 2, P / 2],
      [-r, r, 0, A, -r, r],
    ];
  const chairCollisionBoxes = ({ largura: L, profundidade: P, altura: A }) => [
    [-L / 2, L / 2, 0, 47, -P / 2, P / 2],
    [-L / 2, L / 2, 47, A, -P / 2, -P / 2 + 10],
  ];
  register(
    'mesa-jantar',
    'Mesa de jantar',
    'piso',
    [180, 90, 75],
    {
      tampo: ['Tampo', 'carvalho', WOOD_FINISHES.concat('marmore')],
      pe: ['Pés', 'carvalho', WOOD_FINISHES.concat('preto')],
    },
    (k, L, P, A, m) => {
      k.box(L, 4, P, 0, A - 4, 0, m.tampo, 1.2);
      k.box(L - 24, 6, P - 24, 0, A - 10, 0, m.pe);
      k.taperedLegs(L, P, A - 4, m.pe, 3.4, 11, 4);
    },
    {
      limites: { largura: [90, 280], profundidade: [70, 110] },
      ...hasSurface,
      caixas: tableCollisionBoxes(10),
    },
  );
  register(
    'mesa-jantar-redonda',
    'Mesa de jantar redonda',
    'piso',
    [120, 120, 75],
    {
      tampo: ['Tampo', 'marmore', STONE_FINISHES],
      pe: ['Base', 'branco', METAL_FINISHES.concat('nogueira')],
    },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [L / 2 - 3, 0],
          [L / 2, 2],
          [L / 2, 3],
          [0, 3],
        ],
        0,
        A - 3,
        0,
        m.tampo,
        48,
      );
      k.lathe(
        [
          [0, 0],
          [30, 0],
          [30, 1.5],
          [20, 4],
          [7, 14],
          [4.5, 34],
          [6, 56],
          [16, 70],
          [18, 72],
          [0, 72],
        ],
        0,
        0,
        0,
        m.pe,
        36,
      );
    },
    { ...hasSurface, caixas: pedestalCollisionBoxes(4, 20) },
  );
  register(
    'mesa-industrial',
    'Mesa industrial',
    'piso',
    [200, 90, 75],
    { tampo: ['Tampo', 'mel', WOOD_FINISHES], pe: ['Estrutura', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (let i = 0; i < 4; i++)
        k.box(L, 5, P / 4 - 0.4, 0, A - 5, -P / 2 + (P / 4) * (i + 0.5), m.tampo, 0.8);
      for (const s of [-1, 1]) {
        const x = s * (L / 2 - 28);
        for (const z of [-1, 1])
          k.rod([x, 0, z * (P / 2 - 8)], [x, A - 5, z * 14], 2.2, m.pe, 2.2, 4);
        k.box(5, 3, P - 14, x, A - 8, 0, m.pe, 0);
        k.box(5, 3, P - 12, x, 0, 0, m.pe, 0);
      }
      k.box(L - 56, 4, 4, 0, 34, 0, m.pe, 0);
    },
    { limites: { largura: [140, 280] }, ...hasSurface, caixas: tableCollisionBoxes(8) },
  );
  register(
    'cadeira-jantar',
    'Cadeira de madeira',
    'piso',
    [44, 48, 84],
    {
      corpo: ['Madeira', 'carvalho', WOOD_FINISHES],
      assento: ['Assento', 'linho', FABRIC_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cushion(L, 5, P - 6, 0, 42, 2, m.assento, 2.2);
      k.box(L - 2, 3, P - 8, 0, 39.5, 2, m.corpo);
      k.taperedLegs(L, P - 4, 40, m.corpo, 2, 4, 2);
      for (const s of [-1, 1]) k.rod([s * 18, 40, -18], [s * 19, 82, -22], 1.6, m.corpo, 1.3);
      const o = k.cushion(L - 2, 13, 2.6, 0, 70, -21.4, m.corpo, 1.2);
      o.rotation.x = -0.09;
      k.box(L - 8, 3, 1.6, 0, 56, -19.8, m.corpo);
    },
    { caixas: chairCollisionBoxes },
  );
  register(
    'cadeira-estofada',
    'Cadeira estofada',
    'piso',
    [48, 54, 86],
    {
      tecido: ['Tecido', 'petroleo', FABRIC_FINISHES],
      pe: ['Pés', 'preto', METAL_FINISHES.concat('nogueira')],
    },
    (k, L, P, A, m) => {
      k.cushion(L, 11, P - 8, 0, 37, 4, m.tecido, 4.5);
      const o = k.cushion(L, 46, 9, 0, 40, -19, m.tecido, 4.2);
      o.rotation.x = -0.14;
      k.taperedLegs(L, P - 4, 38, m.pe, 1.4, 6, 3);
      for (let i = -1; i < 2; i++) {
        const q = k.rod([i * 13, 48, -13.6], [i * 13, 80, -18.2], 0.4, m.tecido);
      }
    },
    { caixas: chairCollisionBoxes },
  );
  register(
    'banqueta',
    'Banqueta alta',
    'piso',
    [40, 40, 72],
    {
      assento: ['Assento', 'couro', FABRIC_FINISHES.concat('nogueira')],
      pe: ['Estrutura', 'preto', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [16, 0],
          [18, 2],
          [18, 5],
          [15, 7],
          [0, 7],
        ],
        0,
        A - 7,
        0,
        m.assento,
        32,
      );
      for (let i = 0; i < 4; i++) {
        const a = (i * PI) / 2 + PI / 4;
        k.rod(
          [Math.sin(a) * 25, 0, Math.cos(a) * 25],
          [Math.sin(a) * 12, A - 7, Math.cos(a) * 12],
          1.1,
          m.pe,
        );
      }
      k.torus(20.5, 0.8, 0, 24, 0, m.pe);
    },
  );
  register(
    'banco-jantar',
    'Banco de jantar',
    'piso',
    [140, 36, 46],
    { corpo: ['Madeira', 'carvalho', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 4, P, 0, A - 4, 0, m.corpo, 1);
      for (const s of [-1, 1]) k.box(4, A - 4, P - 6, s * (L / 2 - 16), 0, 0, m.corpo);
      k.box(L - 32, 5, 3, 0, A - 12, 0, m.corpo);
    },
    withWidthRange(80, 220, hasSurface),
  );
  register(
    'buffet',
    'Buffet',
    'piso',
    [160, 45, 82],
    {
      corpo: ['Corpo', 'nogueira', WOOD_FINISHES],
      frente: ['Frentes', 'petroleo', LACQUER_FINISHES],
      pe: ['Pés', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      const n = Math.max(2, Math.round(L / 45));
      k.cabinet(
        L - 4,
        P - 3,
        A - 22,
        18,
        m.corpo,
        m.frente,
        m.pe,
        Array.from({ length: n }, (_, i) => (i === n - 1 ? 3 : 'p')),
      );
      k.box(L, 3, P, 0, A - 4, 0, m.corpo, 0.8);
      k.box(L, 3, P, 0, 16, 0, m.corpo, 0.8);
      for (const s of [-1, 1]) k.box(3, A - 18, P, s * (L / 2 - 1.5), 16, 0, m.corpo, 0.8);
      k.taperedLegs(L, P, 16, m.pe, 1.6, 9, 3);
    },
    withWidthRange(100, 240, hasSurface),
  );
  register(
    'cristaleira',
    'Cristaleira',
    'piso',
    [90, 42, 190],
    { corpo: ['Corpo', 'nogueira', WOOD_FINISHES], pux: ['Puxadores', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.cabinet(L, P, 60, 8, m.corpo, m.corpo, m.pux, ['p', 'p']);
      k.box(L - 4, 8, P - 6, 0, 0, -1, m.corpo);
      const y = 68,
        h = A - y;
      for (const s of [-1, 1]) k.box(3, h, P - 4, s * (L / 2 - 1.5), y, -2, m.corpo);
      k.box(L, 4, P, 0, A - 4, 0, m.corpo, 1);
      k.box(L, h, 1.4, 0, y, -P / 2 + 1, m.corpo, 0);
      for (const q of [y, y + 40, y + 78]) {
        k.box(L - 6, 1.4, P - 8, 0, q, -2, m.corpo);
        for (let i = 0; i < 6; i++) {
          const x = -32 + i * 13;
          if (q === y + 40)
            k.lathe(
              [
                [0, 0],
                [3, 0],
                [0.6, 1],
                [0.6, 8],
                [3.4, 12],
                [3, 18],
              ],
              x,
              q + 1.4,
              2,
              'cristal',
              14,
            );
          else
            k.lathe(
              [
                [0, 0],
                [2, 0],
                [5, 2 + (i % 2)],
                [5.4, 3 + (i % 3)],
              ],
              x,
              q + 1.4,
              2,
              ['branco', 'petroleo', 'areia'][i % 3],
              16,
            );
        }
      }
      for (const s of [-1, 1]) {
        const x = (s * L) / 4;
        for (const e of [-1, 1]) k.box(3, h - 6, 2, x + e * (L / 4 - 2), y + 1, P / 2 - 3, m.corpo);
        for (const e of [y + 1, A - 8]) k.box(L / 2 - 2, 3, 2, x, e, P / 2 - 3, m.corpo);
        k.box(L / 2 - 6, h - 10, 0.5, x, y + 3, P / 2 - 3, 'vidro', 0);
        k.box(1, 14, 1.6, -s * -3, y + 45, P / 2 - 1, m.pux, 0.3);
      }
    },
  );
  register(
    'carrinho-bar',
    'Carrinho de bar',
    'piso',
    [70, 42, 94],
    {
      metal: ['Estrutura', 'latao', METAL_FINISHES],
      tampo: ['Bandejas', 'marmore', STONE_FINISHES],
    },
    (k, L, P, A, m) => {
      for (const s of [-1, 1])
        for (const z of [-1, 1]) {
          k.rod([s * 32, 7, z * 18], [s * 32, 80, z * 18], 0.9, m.metal);
          const o = k.cylinder(3.4, 3.4, 2, s * 32, 2.4, z * 18, 'preto', 16);
          o.rotation.x = PI / 2;
        }
      for (const y of [20, 66]) {
        k.box(64, 2, 36, 0, y, 0, m.tampo);
        for (const z of [-1, 1]) k.rod([-32, y + 7, z * 18], [32, y + 7, z * 18], 0.6, m.metal);
      }
      for (const s of [-1, 1]) k.rod([s * 32, 80, -18], [s * 32, 80, 18], 0.9, m.metal);
      addBottle(k, -20, 68, -5, 'verde');
      addBottle(k, -10, 68, 4, 'marsala');
      addBottle(k, 0, 68, -7, 'mostarda');
      addBottle(k, -18, 22, 0, 'petroleo');
      addBottle(k, -6, 22, 4, 'verde');
      for (const x of [12, 20])
        k.lathe(
          [
            [0, 0],
            [3, 0],
            [0.5, 0.8],
            [0.5, 7],
            [3.6, 10],
            [3, 16],
          ],
          x,
          68,
          4,
          'cristal',
          14,
        );
      k.lathe(
        [
          [0, 0],
          [7, 0],
          [8, 14],
          [8.4, 14],
        ],
        14,
        22,
        0,
        'aco',
      );
    },
  );
  const addBottle = (k, x, y, z, c) => {
    k.lathe(
      [
        [0, 0],
        [3.4, 0],
        [3.6, 1],
        [3.6, 15],
        [1.4, 20],
        [1.2, 25],
        [0, 25],
      ],
      x,
      y,
      z,
      c,
      16,
    );
    k.cylinder(1.4, 1.4, 2, x, y + 24, z, 'latao', 12);
  };
  register(
    'mesa-posta',
    'Mesa posta',
    'superficie',
    [130, 78, 18],
    { louca: ['Louça', 'branco', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      for (const x of [-34, 34])
        for (const s of [-1, 1]) {
          k.box(42, 0.4, 28, x, 0, s * 24, 'linho', 0);
          k.lathe(
            [
              [0, 0],
              [8, 0],
              [13, 1.4],
              [13, 1.8],
              [8, 0.7],
              [0, 0.6],
            ],
            x,
            0.5,
            s * 24,
            m.louca,
          );
          k.lathe(
            [
              [0, 0],
              [4, 0],
              [8, 2.6],
              [8, 3],
              [4, 0.8],
              [0, 0.8],
            ],
            x,
            1.2,
            s * 24,
            'petroleo',
          );
          for (const e of [-1, 1]) k.box(1.2, 0.4, 18, x + e * 16, 0.5, s * 24, 'aco', 0.1);
          k.lathe(
            [
              [0, 0],
              [3, 0],
              [0.5, 0.8],
              [0.5, 7],
              [3.6, 10],
              [3, 16],
            ],
            x + 15,
            0.2,
            s * 11,
            'cristal',
            14,
          );
        }
      k.lathe(
        [
          [0, 0],
          [5, 0],
          [7, 6],
          [4, 12],
          [5, 13],
        ],
        0,
        0,
        0,
        'terracota',
      );
      k.plant(11, 9, 9, 4, 0.5);
    },
    { livreTopo: true },
  );
}

import {
  COLOR_FINISHES,
  FABRIC_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';

const PI = Math.PI;

export function registerOffice(register, { hasSurface, withWidthRange }) {
  register(
    'escrivaninha',
    'Escrivaninha',
    'piso',
    [130, 60, 76],
    {
      tampo: ['Tampo', 'carvalho', WOOD_FINISHES],
      corpo: ['Gavetas', 'branco', LACQUER_FINISHES],
      pe: ['Pés', 'preto', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.box(L, 3.4, P, 0, A - 3.4, 0, m.tampo, 0.8);
      k.box(38, 40, P - 8, L / 2 - 23, A - 43.4, -2, m.corpo, 0.6);
      for (let j = 0; j < 3; j++)
        k.cabinetFront(37, 13, L / 2 - 23, A - 43 + j * 13.2, P / 2 - 6.4, m.corpo, m.pe);
      k.taperedLegs(L, P, A - 3.4, m.pe, 1.6, 5, 0);
    },
    withWidthRange(90, 200, {
      ...hasSurface,
      caixas: ({ largura: L, profundidade: P, altura: A }) => [
        [-L / 2, L / 2, A - 4, A, -P / 2, P / 2],
        [L / 2 - 43, L / 2, 0, A, -P / 2, P / 2],
        [-L / 2, -L / 2 + 7, 0, A, -P / 2, P / 2],
      ],
    }),
  );
  register(
    'cadeira-escritorio',
    'Cadeira de escritório',
    'piso',
    [62, 62, 98],
    { tecido: ['Tecido', 'terracota', FABRIC_FINISHES], base: ['Base', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (let i = 0; i < 5; i++) {
        const a = i * PI * 0.4;
        k.rod([0, 10, 0], [Math.sin(a) * 27, 6, Math.cos(a) * 27], 2, m.base, 1.2);
        const o = k.cylinder(3, 3, 4, Math.sin(a) * 27, 1, Math.cos(a) * 27, 'preto', 14);
        o.rotation.set(PI / 2, 0, a);
      }
      k.cylinder(2.4, 3, 32, 0, 9, 0, m.base);
      k.cushion(48, 9, 46, 0, 41, 2, m.tecido, 4);
      const e = k.cushion(44, 42, 7, 0, 55, -22, m.tecido, 3.4);
      e.rotation.x = -0.12;
      k.box(6, 26, 3, 0, 38, -26, m.base, 1);
      for (const s of [-1, 1]) {
        k.tube(
          [
            [s * 22, 42, -4],
            [s * 28, 46, -4],
            [s * 28, 62, -4],
          ],
          1.2,
          m.base,
        );
        k.cushion(6, 3, 24, s * 28, 61, 2, m.base, 1.4);
      }
    },
  );
  register(
    'arquivo-aco',
    'Gaveteiro de arquivo',
    'piso',
    [40, 50, 62],
    { cor: ['Cor', 'mostarda', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, A - 5, P - 2, 0, 5, -1, m.cor, 0.8);
      for (const [y, h] of [
        [5.5, 26],
        [32, 14],
        [46.5, 14],
      ])
        k.cabinetFront(L, h, 0, y, P / 2 - 1.6, m.cor, 'preto');
      for (const a of [-1, 1])
        for (const b of [-1, 1]) k.cylinder(2, 2, 5, a * 15, 0, b * 19, 'preto', 12);
    },
    hasSurface,
  );
  register(
    'notebook',
    'Notebook',
    'superficie',
    [34, 28, 23],
    { corpo: ['Cor', 'aco', ['aco', 'grafite', 'preto', 'rosa']] },
    (k, L, P, A, m) => {
      k.box(33, 1.4, 23, 0, 0, 2, m.corpo, 0.5);
      k.box(28, 0.2, 10, 0, 1.4, -1, 'preto', 0);
      k.box(10, 0.2, 6, 0, 1.4, 9, 'tecido', 0);
      const t = k.box(33, 21.5, 0.9, 0, 1, -11, m.corpo, 0.4),
        s = k.box(31, 19, 0.2, 0, 2.2, -10.4, 'tela', 0),
        q = k.box(14, 1.2, 0.1, -6, 15, -10.2, 'telaClara', 0);
      t.rotation.x = s.rotation.x = q.rotation.x = -0.18;
    },
  );
  register(
    'computador',
    'Computador de mesa',
    'superficie',
    [90, 46, 48],
    { corpo: ['Cor', 'grafite', ['grafite', 'preto', 'branco', 'aco']] },
    (k, L, P, A, m) => {
      k.box(24, 1.4, 18, -8, 0, -10, m.corpo, 0.6);
      k.box(5, 20, 3, -8, 1, -14, m.corpo, 0.6);
      k.box(60, 36, 3, -8, 11, -11, m.corpo, 1);
      k.box(57.6, 32.4, 0.4, -8, 13, -9.4, 'tela', 0);
      for (const [w, x, y] of [
        [24, -22, 38],
        [32, -18, 33],
        [16, -26, 28],
        [26, -21, 23],
      ])
        k.box(w, 1.5, 0.2, x, y, -9.1, 'telaClara', 0);
      k.box(42, 1.8, 14, -12, 0, 13, m.corpo, 0.7);
      for (let i = 0; i < 4; i++) k.box(39, 0.5, 2.6, -12, 1.7, 8.6 + i * 3, 'claro', 0.2);
      k.cushion(6, 3, 10, 16, 0, 14, m.corpo, 1.4);
      k.cushion(17, 40, 38, 34, 0, -2, m.corpo, 1.4);
      k.disk(1.2, 0.6, 34, 34, 17, 'telaClara');
    },
  );
  register(
    'impressora',
    'Impressora',
    'superficie',
    [44, 36, 24],
    { corpo: ['Cor', 'branco', ['branco', 'grafite', 'preto']] },
    (k, L, P, A, m) => {
      k.cushion(L, 16, P - 6, 0, 1, -3, m.corpo, 2.4);
      k.box(L - 8, 1.4, P - 12, 0, 17, -4, 'grafite', 0.4);
      k.box(28, 1, 14, 0, 4, 12, 'grafite', 0.3);
      k.box(22, 0.5, 16, 0, 5, 11, 'branco', 0);
      const f = k.box(22, 16, 0.5, 0, 12, -17, 'branco', 0);
      f.rotation.x = -0.2;
      k.box(10, 3.6, 0.4, 13, 11, 12.2, 'telaClara', 0);
    },
  );
  register(
    'quadro-branco',
    'Quadro branco',
    'parede',
    [120, 6, 80],
    {},
    (k, L, P, A) => {
      k.box(L, A, 2, 0, 0, -2, 'aco', 0.5);
      k.box(L - 4, A - 4, 0.6, 0, 2, -0.8, 'branco', 0);
      k.box(L * 0.6, 1.4, 5, 0, 0, 0.4, 'aco', 0.3);
      for (let i = 0; i < 3; i++)
        k.rod([-20 + i * 14, 2, 1], [-10 + i * 14, 2, 1], 0.7, ['azul', 'marsala', 'verde'][i]);
      for (const [x, y, c] of [
        [-40, 52, 'mostarda'],
        [-28, 52, 'rosa'],
        [-40, 40, 'verde'],
      ])
        k.box(10, 10, 0.3, x, y, -0.3, c, 0);
      for (const [w, x, y, c] of [
        [34, 4, 62, 'azul'],
        [46, 10, 54, 'azul'],
        [26, 0, 46, 'azul'],
        [30, 24, 26, 'marsala'],
      ])
        k.box(w, 1, 0.2, x, y, -0.4, c, 0);
      for (const [a, b, c, d] of [
        [-10, 18, 4, 32],
        [4, 32, 18, 22],
        [18, 22, 40, 40],
      ])
        k.rod([a, b, -0.4], [c, d, -0.4], 0.4, 'marsala');
    },
    { elevacao: 95, limites: { largura: [80, 240] } },
  );
  register(
    'estante-nichos',
    'Estante de nichos',
    'piso',
    [116, 34, 116],
    {
      corpo: ['Corpo', 'branco', LACQUER_FINISHES],
      cestos: ['Caixas', 'petroleo', COLOR_FINISHES],
    },
    (k, L, P, A, m) => {
      const n = 3,
        w = (L - 3) / n;
      for (let i = 0; i <= n; i++) {
        k.box(3, A, P, -L / 2 + 1.5 + i * w, 0, 0, m.corpo);
        k.box(L, 3, P, 0, (i * (A - 3)) / n, 0, m.corpo);
      }
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          const x = (i - 1) * w,
            y = 3 + j * w,
            q = (i * 2 + j) % 4;
          if (q === 0) {
            k.box(w - 5, w - 6, P - 4, x, y, 0, m.cestos, 1);
            k.disk(2, 0.6, x, y + 22, P / 2 - 1.8, 'latao');
          } else if (q === 3) {
            k.pot(6, 11, x, 0, 'terracota', y);
            k.plant(y + 10, 9, 13, 5, 0.4, x);
          } else
            k.books(x - w / 2 + 3, x + w / 2 - (q === 1 ? 12 : 3), y, 0, 22, 27, i * 5 + j + 2);
        }
    },
    hasSurface,
  );
}

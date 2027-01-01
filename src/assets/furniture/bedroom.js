import {
  COLOR_FINISHES,
  FABRIC_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';
import { toMeters } from './geometry.js';
import { addBedding } from './shared-shapes.js';

export function registerBedroom(register, { hasSurface, withWidthRange }) {
  const bedFinishes = (c = 'petroleo', mt = 'mostarda') => ({
    corpo: ['Cama', 'nogueira', WOOD_FINISHES.concat(FABRIC_FINISHES)],
    colcha: ['Colcha', c, FABRIC_FINISHES],
    manta: ['Manta', mt, FABRIC_FINISHES],
  });
  const bedCollisionBoxes = ({ largura: L, profundidade: P, altura: A }) => [
    [-L / 2, L / 2, 0, 58, -P / 2, P / 2],
    [-L / 2, L / 2, 58, A, -P / 2, -P / 2 + 12],
  ];
  register(
    'cama-casal',
    'Cama de casal',
    'piso',
    [168, 212, 108],
    bedFinishes(),
    (k, L, P, A, m) => {
      k.box(L, 14, P - 6, 0, 14, 3, m.corpo, 1);
      k.box(L, A - 10, 6, 0, 10, -P / 2 + 3, m.corpo, 1.4);
      const n = Math.round(L / 28);
      for (let i = 0; i < n; i++)
        k.cushion(
          (L - 6) / n - 1,
          A - 58,
          4,
          -L / 2 + 3 + ((L - 6) / n) * (i + 0.5),
          52,
          -P / 2 + 7,
          m.corpo,
          1.6,
        );
      k.squareLegs(L - 8, P - 12, 14, m.corpo, 6);
      addBedding(k, L - 6, 26, -P / 2 + 9, P / 2 - 1, m, 2);
    },
    withWidthRange(140, 200, { caixas: bedCollisionBoxes }),
  );
  register(
    'cama-estofada',
    'Cama box estofada',
    'piso',
    [170, 214, 122],
    { ...bedFinishes('linho', 'verde'), corpo: ['Estofado', 'tecido', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      k.cushion(L, 28, P - 10, 0, 6, 4, m.corpo, 3);
      k.cushion(L + 0, A - 4, 12, 0, 4, -P / 2 + 6, m.corpo, 5);
      for (let i = -1; i < 2; i++)
        for (let j = 0; j < 3; j++)
          k.sphere(1.3, (i * L) / 4 + (j % 2 ? L / 8 : 0), 72 + j * 17, -P / 2 + 12, m.corpo);
      k.squareLegs(L - 14, P - 24, 6, 'preto', 6);
      addBedding(k, L - 8, 32, -P / 2 + 14, P / 2 - 3, m, 2);
    },
    withWidthRange(148, 205, { caixas: bedCollisionBoxes }),
  );
  register(
    'cama-solteiro',
    'Cama de solteiro',
    'piso',
    [96, 200, 90],
    { ...bedFinishes('azul', 'areia'), corpo: ['Cama', 'carvalho', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 10, P - 8, 0, 20, 0, m.corpo, 1);
      for (const s of [-1, 1]) {
        k.box(5, A, 5, s * (L / 2 - 2.5), 0, -P / 2 + 2.5, m.corpo, 1);
        k.box(5, 48, 5, s * (L / 2 - 2.5), 0, P / 2 - 2.5, m.corpo, 1);
      }
      for (const y of [54, 68, 81]) k.box(L - 8, 8, 2.6, 0, y, -P / 2 + 2.5, m.corpo, 0.8);
      k.box(L - 8, 14, 2.6, 0, 30, P / 2 - 2.5, m.corpo, 0.8);
      addBedding(k, L - 8, 28, -P / 2 + 6, P / 2 - 6, m, 1);
    },
    { caixas: bedCollisionBoxes },
  );
  register(
    'cama-dossel',
    'Cama com dossel',
    'piso',
    [176, 216, 215],
    {
      ...bedFinishes('marsala', 'areia'),
      corpo: ['Estrutura', 'preto', METAL_FINISHES.concat(WOOD_FINISHES)],
      veu: ['Véu', 'linho', FABRIC_FINISHES],
    },
    (k, L, P, A, m) => {
      k.box(L, 10, P, 0, 20, 0, m.corpo, 0.4);
      for (const s of [-1, 1]) {
        for (const z of [-1, 1]) {
          k.box(5, A, 5, s * (L / 2 - 2.5), 0, z * (P / 2 - 2.5), m.corpo, 0.4);
          for (let i = 0; i < 3; i++)
            k.cylinder(2, 2.8, A - 34, s * (L / 2 - 3), 29, z * (P / 2 - 9 - i * 4), m.veu, 10);
        }
        k.box(4, 4, P, s * (L / 2 - 2), A - 4, 0, m.corpo, 0.3);
      }
      for (const z of [-1, 1]) k.box(L, 4, 4, 0, A - 4, z * (P / 2 - 2), m.corpo, 0.3);
      k.cushion(L - 10, 62, 7, 0, 30, -P / 2 + 6, m.colcha, 3);
      addBedding(k, L - 10, 28, -P / 2 + 9, P / 2 - 5, m, 2);
    },
    {
      caixas: ({ largura: L, profundidade: P, altura: A }) => [
        [-L / 2, L / 2, 0, 58, -P / 2, P / 2],
        [-L / 2, L / 2, 58, 95, -P / 2, -P / 2 + 12],
        ...[-1, 1].flatMap((s) =>
          [-1, 1].map((z) => [
            (s * L) / 2 - (s > 0 ? 6 : 0),
            (s * L) / 2 + (s < 0 ? 6 : 0),
            58,
            A,
            (z * P) / 2 - (z > 0 ? 18 : 0),
            (z * P) / 2 + (z < 0 ? 18 : 0),
          ]),
        ),
      ],
    },
  );
  register(
    'criado-mudo',
    'Criado-mudo',
    'piso',
    [48, 40, 52],
    {
      corpo: ['Corpo', 'nogueira', WOOD_FINISHES],
      frente: ['Gavetas', 'claro', LACQUER_FINISHES],
      pux: ['Puxadores', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cabinet(L - 4, P - 2, A - 18, 15, m.corpo, m.frente, null, [2]);
      for (let j = 0; j < 2; j++) k.disk(1.5, 2, 0, 23 + j * 17, P / 2, m.pux, 16);
      k.box(L, 2.4, P, 0, A - 2.6, 0, m.corpo, 0.8);
      for (const s of [-1, 1]) k.box(2.2, A - 15, P, s * (L / 2 - 1.1), 13, 0, m.corpo, 0.6);
      k.box(L, 2.2, P, 0, 13, 0, m.corpo, 0.6);
      k.taperedLegs(L, P, 13, m.corpo, 1.8, 6, 2);
    },
    hasSurface,
  );
  register(
    'comoda',
    'Cômoda',
    'piso',
    [120, 48, 85],
    {
      corpo: ['Corpo', 'carvalho', WOOD_FINISHES],
      frente: ['Gavetas', 'branco', LACQUER_FINISHES],
      pux: ['Puxadores', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cabinet(L - 3, P - 2, A - 18, 14, m.corpo, m.frente, m.pux, L > 90 ? [4, 4] : [4]);
      k.box(L, 3, P, 0, A - 3.4, 0, m.corpo, 0.8);
      for (const s of [-1, 1]) k.box(2.6, A - 14, P, s * (L / 2 - 1.3), 12, 0, m.corpo, 0.6);
      k.box(L, 2.4, P, 0, 12, 0, m.corpo, 0.6);
      k.taperedLegs(L, P, 12, m.corpo, 2.2, 8, 2);
    },
    withWidthRange(70, 180, hasSurface),
  );
  register(
    'guarda-roupa',
    'Guarda-roupa',
    'piso',
    [180, 60, 220],
    {
      corpo: ['Corpo', 'nogueira', WOOD_FINISHES],
      frente: ['Portas', 'claro', LACQUER_FINISHES],
      pux: ['Puxadores', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      const n = Math.max(2, Math.round(L / 45)),
        w = (L - 5) / n;
      k.box(L, A - 8, P - 3, 0, 8, -1.5, m.corpo, 0.8);
      k.box(L - 6, 8, P - 10, 0, 0, -3, 'grafite', 0);
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + 2.5 + w * (i + 0.5);
        k.cabinetFront(w, A - 54, x, 50, P / 2 - 2, m.frente, m.pux, i % 2 ? 'esq' : 'dir');
        k.cabinetFront(w, 38, x, 11, P / 2 - 2, m.frente, m.pux);
        k.box(w - 12, A - 72, 0.5, x, 59, P / 2 - 1, m.frente, 0.2);
      }
      k.box(L + 0, 3, P, 0, A - 3, 0, m.corpo, 0.8);
    },
    withWidthRange(90, 320, { limites: { largura: [90, 320], altura: [180, 270] } }),
  );
  register(
    'guarda-roupa-espelho',
    'Guarda-roupa de correr',
    'piso',
    [200, 62, 230],
    { corpo: ['Corpo', 'carvalho', WOOD_FINISHES], perfil: ['Perfis', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, A - 6, P - 8, 0, 6, -4, m.corpo, 0.8);
      k.box(L - 6, 6, P - 14, 0, 0, -4, 'grafite', 0);
      for (const y of [6, A - 5]) k.box(L, 5, P, 0, y, 0, m.corpo, 0.6);
      for (const s of [-1, 1]) {
        k.box(3, A - 6, P, s * (L / 2 - 1.5), 6, 0, m.corpo, 0.6);
        const w = L / 2 + 1,
          z = P / 2 - (s > 0 ? 2 : 4.6);
        k.box(w - 4, A - 17, 1.8, s * (L / 4 - 2), 11.5, z, s > 0 ? 'espelho' : m.corpo, 0.2);
        for (const e of [-1, 1])
          k.box(2, A - 17, 2.6, s * (L / 4 - 2) + e * (w / 2 - 2.6), 11.5, z, m.perfil, 0.2);
      }
    },
    withWidthRange(140, 320),
  );
  register(
    'arara',
    'Arara de roupas',
    'piso',
    [110, 45, 165],
    {
      metal: ['Estrutura', 'preto', METAL_FINISHES],
      base: ['Prateleira', 'carvalho', WOOD_FINISHES],
    },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) {
        k.rod([s * 50, 8, 0], [s * 50, 162, 0], 1.3, m.metal);
        k.rod([s * 50, 8, -20], [s * 50, 8, 20], 1.3, m.metal);
        for (const z of [-20, 20]) k.rod([s * 50, 0, z], [s * 50, 9, z], 1.3, m.metal);
      }
      k.rod([-50, 161, 0], [50, 161, 0], 1.3, m.metal);
      k.box(102, 2.4, 40, 0, 10, 0, m.base);
      const cs = ['petroleo', 'linho', 'marsala', 'mostarda', 'grafite', 'rosa', 'verde', 'branco'];
      cs.forEach((c, i) => {
        const x = -36 + i * 9.5,
          h = i % 3 ? 62 : 88;
        k.tube(
          [
            [x, 161, 0],
            [x, 156, 0],
          ],
          0.4,
          'aco',
        );
        const o = k.cushion(4.6, h, 36, x, 152 - h, 0, c, 2.2);
        o.scale.z = 1;
        k.cushion(3.6, 9, 24, x, 146, 0, c, 1.8);
      });
      for (const [x, c] of [
        [-34, 'marsala'],
        [-8, 'couro'],
      ])
        for (const q of [-5, 5]) {
          k.cushion(8.6, 5, 24, x + q, 12.4, 0, c, 2);
          k.cushion(8.6, 8, 11, x + q, 12.4, -6, c, 2.4);
        }
      k.box(30, 16, 24, 32, 12.4, 0, 'linho', 1.4);
    },
  );
  register(
    'penteadeira',
    'Penteadeira',
    'piso',
    [110, 45, 140],
    { corpo: ['Corpo', 'branco', LACQUER_FINISHES], metal: ['Detalhes', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 14, P - 2, 0, 60, -1, m.corpo, 0.8);
      k.box(L, 2.4, P, 0, 74, 0, m.corpo, 0.8);
      for (const s of [-1, 0, 1])
        k.cabinetFront(L / 3 - 1, 13, (s * L) / 3, 60.5, P / 2 - 1.6, m.corpo, m.metal, 'meio');
      k.taperedLegs(L, P, 60, m.metal, 1.4, 6, 0);
      k.disk(31, 2, 0, 108, -P / 2 + 5, m.metal, 48);
      k.disk(29, 1.4, 0, 108, -P / 2 + 6, 'espelho', 48);
      for (const s of [-1, 1])
        for (let i = 0; i < 4; i++)
          k.sphere(
            1.8,
            s * Math.cos(-0.7 + i * 0.47) * 30,
            108 + Math.sin(-0.7 + i * 0.47) * 30,
            -P / 2 + 7.4,
            'lampada',
          );
      k.cylinder(2.4, 2.4, 9, -38, 76.4, 4, 'rosa', 16);
      k.cylinder(1.6, 2.6, 7, -31, 76.4, 8, 'cristal', 16);
      k.cylinder(4, 4, 4, 38, 76.4, 6, 'marsala', 20);
    },
    {
      superficie: true,
      superficies: [[-50, 50, -8, 21, 76.4]],
      caixas: () => [
        [-55, 55, 60, 76.4, -22, 22],
        [-55, -46, 0, 60, -22, 22],
        [46, 55, 0, 60, -22, 22],
        [-32, 32, 76.4, 140, -22, -14],
      ],
    },
  );
  register(
    'espelho-chao',
    'Espelho de chão',
    'piso',
    [60, 40, 172],
    { moldura: ['Moldura', 'latao', METAL_FINISHES.concat(WOOD_FINISHES)] },
    (k, L, P, A, m) => {
      const f = [
        k.box(L, A - 4, 3, 0, 2, 0, m.moldura, 1.2),
        k.box(L - 6, A - 10, 0.8, 0, 5, 1.7, 'espelho', 0.2),
      ];
      for (const o of f) {
        o.position.z += toMeters(0);
        o.rotation.x = -0.13;
      }
      f[1].position.y -= 0;
      for (const s of [-1, 1]) k.rod([s * 22, 0, -18], [s * 22, 126, -6], 1.2, m.moldura);
    },
  );
  register(
    'banco-cama',
    'Recamier',
    'piso',
    [130, 42, 46],
    { tecido: ['Tecido', 'rosa', FABRIC_FINISHES], pe: ['Pés', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.cushion(L, 16, P, 0, A - 16, 0, m.tecido, 5);
      k.box(L - 6, 3, P - 6, 0, A - 18, 0, m.pe, 0.3);
      for (const s of [-1, 1])
        k.tube(
          [
            [s * (L / 2 - 12), A - 17, -16],
            [s * (L / 2 - 12), 1, -16],
            [s * (L / 2 - 12), 1, 16],
            [s * (L / 2 - 12), A - 17, 16],
          ],
          1,
          m.pe,
        );
    },
    withWidthRange(90, 180, { limites: { largura: [90, 180] } }),
  );
  register(
    'despertador',
    'Despertador',
    'superficie',
    [13, 7, 17],
    { cor: ['Cor', 'mostarda', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.disk(6, 4.6, 0, 7.5, 0, m.cor);
      k.disk(5, 0.5, 0, 7.5, 2.4, 'branco');
      k.box(0.5, 3.6, 0.3, 0, 7.5, 2.7, 'preto', 0);
      k.box(2.8, 0.5, 0.3, 1.4, 7.3, 2.7, 'preto', 0);
      for (const s of [-1, 1]) {
        k.sphere(2.3, s * 3.6, 13.6, 0, 'latao', 1, 0.8, 1);
        k.rod([s * 4.5, 0, 0], [s * 3, 3, 0], 0.5, 'latao');
      }
      k.torus(1.6, 0.3, 0, 15.6, 0, 'latao', false);
    },
  );
}

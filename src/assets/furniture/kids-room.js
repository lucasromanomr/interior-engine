import * as T from 'three';
import {
  COLOR_FINISHES,
  FABRIC_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';
import { doubleSidedMaterial, toMeters } from './geometry.js';
import { addBedding } from './shared-shapes.js';

const PI = Math.PI;

export function registerKidsRoom(register, { addMesh, hasSurface }) {
  register(
    'berco',
    'Berço',
    'piso',
    [130, 70, 95],
    { corpo: ['Corpo', 'branco', LACQUER_FINISHES], roupa: ['Enxoval', 'rosa', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) {
        k.box(4, A, P, s * (L / 2 - 2), 0, 0, m.corpo, 1.6);
        k.box(L - 4, 4, 3.4, 0, A - 12, s * (P / 2 - 3), m.corpo, 1);
        k.box(L - 4, 4, 3.4, 0, 28, s * (P / 2 - 3), m.corpo, 1);
        for (let i = 0; i < 16; i++)
          k.cylinder(
            0.9,
            0.9,
            A - 42,
            -L / 2 + 8 + (i * (L - 16)) / 15,
            31,
            s * (P / 2 - 3),
            m.corpo,
            8,
          );
      }
      k.box(L - 8, 3, P - 8, 0, 30, 0, m.corpo);
      k.cushion(L - 9, 11, P - 10, 0, 33, 0, 'branco', 4);
      k.cushion(L * 0.55, 5, P - 9, 22, 41, 0, m.roupa, 2.4);
      k.cushion(28, 7, 38, -L / 2 + 24, 43, 0, m.roupa, 3);
      k.sphere(6, -L / 2 + 46, 50, 8, 'caramelo');
      k.sphere(4.4, -L / 2 + 46, 58, 8, 'caramelo');
      for (const s of [-1, 1]) k.sphere(1.6, -L / 2 + 46 + s * 3.4, 61.6, 8, 'caramelo');
    },
  );
  register(
    'beliche',
    'Beliche',
    'piso',
    [106, 206, 175],
    {
      corpo: ['Estrutura', 'carvalho', WOOD_FINISHES],
      colcha: ['Colchas', 'azul', FABRIC_FINISHES],
      manta: ['Mantas', 'mostarda', FABRIC_FINISHES],
    },
    (k, L, P, A, m) => {
      for (const s of [-1, 1])
        for (const z of [-1, 1]) k.box(6, A, 6, s * (L / 2 - 3), 0, z * (P / 2 - 3), m.corpo, 1);
      for (const y of [24, 112]) {
        for (const s of [-1, 1]) k.box(4, 14, P - 8, s * (L / 2 - 3), y, 0, m.corpo, 0.8);
        for (const z of [-1, 1]) k.box(L - 8, 14, 4, 0, y, z * (P / 2 - 3), m.corpo, 0.8);
        addBedding(k, L - 12, y + 4, -P / 2 + 7, P / 2 - 7, m, 1);
      }
      for (const y of [148, 159]) {
        for (const s of [-1, 1])
          k.box(2.6, 7, s < 0 ? P - 8 : P - 60, s * (L / 2 - 3), y, s < 0 ? 0 : -26, m.corpo, 0.6);
        for (const z of [-1, 1]) k.box(L - 8, 7, 2.6, 0, y, z * (P / 2 - 3), m.corpo, 0.6);
      }
      for (const z of [P / 2 - 52, P / 2 - 14]) k.box(3, 150, 3, L / 2 + 0, 0, z, m.corpo, 0.6);
      for (let i = 0; i < 5; i++) k.box(3, 3, 38, L / 2, 20 + i * 24, P / 2 - 33, m.corpo, 0.6);
    },
  );
  register(
    'cama-casinha',
    'Cama casinha',
    'piso',
    [98, 190, 170],
    {
      corpo: ['Estrutura', 'branco', LACQUER_FINISHES],
      colcha: ['Colcha', 'verde', FABRIC_FINISHES],
      manta: ['Manta', 'rosa', FABRIC_FINISHES],
    },
    (k, L, P, A, m) => {
      for (const z of [-1, 1]) {
        const q = z * (P / 2 - 3);
        for (const s of [-1, 1]) {
          k.box(6, 122, 6, s * (L / 2 - 3), 0, q, m.corpo, 0.8);
          k.rod([s * (L / 2 - 3), 120, q], [0, A - 4, q], 3.2, m.corpo, 3.2, 4);
        }
        k.box(L - 8, 5, 4, 0, 118, q, m.corpo, 0.6);
      }
      k.box(5, 5, P, 0, A - 7, 0, m.corpo, 0.6);
      for (const s of [-1, 1]) {
        k.box(5, 5, P - 8, s * (L / 2 - 3), 118, 0, m.corpo, 0.6);
        k.box(4, 14, P - 8, s * (L / 2 - 3), 12, 0, m.corpo, 0.8);
      }
      for (let i = 0; i < 7; i++)
        k.box(3, 30, 3, -L / 2 + 3, 26, -P / 2 + 20 + i * 24, m.corpo, 0.5);
      k.box(3.4, 4, P - 8, -L / 2 + 3, 54, 0, m.corpo, 0.6);
      addBedding(k, L - 12, 14, -P / 2 + 7, P / 2 - 7, m, 1);
      for (let i = 0; i < 9; i++) {
        const t = (i - 4) / 4;
        k.sphere(1.7, L / 2 - 2, 113 - 9 * (1 - t * t), t * (P / 2 - 8), 'lampada');
      }
    },
  );
  register(
    'trocador',
    'Cômoda com trocador',
    'piso',
    [100, 52, 100],
    {
      corpo: ['Corpo', 'branco', LACQUER_FINISHES],
      pux: ['Puxadores', 'mel', WOOD_FINISHES.concat(METAL_FINISHES)],
      roupa: ['Trocador', 'verde', FABRIC_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cabinet(L, P, 78, 8, m.corpo, m.corpo, m.pux, [3, 3]);
      k.squareLegs(L - 4, P - 6, 8, m.pux, 5);
      k.box(L, 2.4, P, 0, 86, 0, m.corpo, 0.8);
      k.cushion(70, 7, 46, -12, 88, 0, m.roupa, 3);
      for (const z of [-1, 1]) k.cushion(70, 11, 9, -12, 88, z * 19, m.roupa, 4);
      k.box(18, 12, 20, 37, 88.4, 0, 'mel', 0.8);
      for (const x of [32, 41]) k.cylinder(2.6, 2.6, 12, x, 92, 0, x > 35 ? 'rosa' : 'branco', 14);
    },
  );
  register(
    'estante-brinquedos',
    'Estante de brinquedos',
    'piso',
    [110, 36, 90],
    {
      corpo: ['Corpo', 'branco', LACQUER_FINISHES],
      cestos: ['Cestos', 'mostarda', COLOR_FINISHES],
    },
    (k, L, P, A, m) => {
      for (let i = 0; i < 4; i++)
        k.box(2.4, A, P, -L / 2 + 1.2 + (i * (L - 2.4)) / 3, 0, 0, m.corpo);
      for (let i = 0; i < 4; i++) k.box(L, 2.4, P, 0, (i * (A - 2.4)) / 3, 0, m.corpo);
      k.box(L, A, 1, 0, 0, -P / 2 + 0.5, m.corpo, 0);
      const w = (L - 2.4) / 3,
        h = (A - 2.4) / 3,
        C = [m.cestos, 'petroleo', 'terracota', 'verde'];
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) {
          const x = (i - 1) * w,
            c = C[(i + j * 2) % 4];
          k.box(w - 6, h - 9, P - 6, x, 2.6 + j * h, 1, c, 2);
          k.box(9, 2.4, 0.6, x, h - 11 + j * h, P / 2 - 1.8, 'sombra', 0.8);
        }
      const y = 2 * h + 2.4;
      k.books(-L / 2 + 5, -L / 2 + w - 4, y, 0, 20, 20, 11);
      k.sphere(7, 0, y + 7, 3, 'marsala');
      k.torus(7, 0.7, 0, y + 7, 3, 'branco');
      for (const [x, q, c] of [
        [w - 8, 0, 'azul'],
        [w + 2, 0, 'mostarda'],
        [w - 3, 8, 'marsala'],
      ])
        k.box(8, 8, 8, x, y + q, 3, c, 0.6);
    },
    hasSurface,
  );
  register(
    'mesinha',
    'Mesinha com cadeiras',
    'piso',
    [70, 110, 56],
    { tampo: ['Tampo', 'mel', WOOD_FINISHES], cor: ['Cadeiras', 'verde', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.box(66, 3, 50, 0, 47, 0, m.tampo, 1.4);
      k.taperedLegs(66, 50, 47, m.tampo, 2, 6, 2);
      for (const s of [-1, 1]) {
        k.box(28, 3, 28, 0, 26, s * 36, m.cor, 1.2);
        for (const a of [-1, 1])
          for (const b of [-1, 1])
            k.rod([a * 13, 0, s * 36 + b * 13], [a * 11, 26, s * 36 + b * 11], 1.2, m.tampo);
        k.cushion(28, 26, 3, 0, 30, s * 51, m.cor, 1.4);
      }
      k.box(22, 0.3, 16, -10, 50, 4, 'branco', 0);
      for (let i = 0; i < 4; i++)
        k.rod(
          [10 + i * 3, 50.6, -8],
          [12 + i * 3, 50.6, 2],
          0.5,
          ['marsala', 'azul', 'mostarda', 'verde'][i],
        );
    },
    {
      caixas: () => [
        [-33, 33, 0, 50, -25, 25],
        [-14, 14, 0, 56, -55, 55],
      ],
    },
  );
  register(
    'cabana',
    'Cabana de tecido',
    'piso',
    [115, 115, 160],
    { tecido: ['Tecido', 'linho', FABRIC_FINISHES], vara: ['Varas', 'mel', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      const q = 52,
        t = 142;
      for (const a of [-1, 1])
        for (const b of [-1, 1]) k.rod([a * q, 0, b * q], [-a * 5, A - 2, -b * 5], 1.4, m.vara);
      const face = (p, abre) => {
        const g = new T.BufferGeometry(),
          v = abre || [p];
        const l = [];
        for (const f of v)
          for (let i = 1; i < f.length - 1; i++) l.push(...f[0], ...f[i], ...f[i + 1]);
        g.setAttribute('position', new T.Float32BufferAttribute(l.map(toMeters), 3));
        g.setAttribute(
          'uv',
          new T.Float32BufferAttribute(new Array((l.length / 3) * 2).fill(0), 2),
        );
        g.computeVertexNormals();
        const o = addMesh(k.g, g, m.tecido, 0, 0, 0);
        o.material = doubleSidedMaterial(o.material);
      };
      const c = 3;
      const B = [
          [-q, 1, q],
          [q, 1, q],
          [q, 1, -q],
          [-q, 1, -q],
        ],
        C = [
          [-c, t, c],
          [c, t, c],
          [c, t, -c],
          [-c, t, -c],
        ];
      for (let i = 1; i < 4; i++) {
        const j = (i + 1) % 4;
        face([B[i], B[j], C[j], C[i]]);
      }
      face(null, [
        [B[0], [-30, 1, q], [-c, t * 0.8, c + 7], C[0]],
        [[30, 1, q], B[1], C[1], [c, t * 0.8, c + 7]],
        [C[0], [-c, t * 0.8, c + 7], [c, t * 0.8, c + 7], C[1]],
      ]);
      k.cushion(90, 6, 90, 0, 0, 0, 'mostarda', 3);
      k.cushion(32, 32, 11, -20, 7, -24, 'petroleo', 5).rotation.x = -0.4;
      k.cushion(32, 32, 11, 16, 7, -24, 'terracota', 5).rotation.x = -0.4;
    },
  );
  register(
    'urso',
    'Urso de pelúcia',
    'piso',
    [54, 46, 62],
    { cor: ['Cor', 'caramelo', FABRIC_FINISHES.concat('caramelo')] },
    (k, L, P, A, m) => {
      k.sphere(16, 0, 18, -2, m.cor, 1, 1.12, 0.9);
      k.sphere(10, 0, 18, 6, 'areia', 1, 1.2, 0.7);
      k.sphere(13, 0, 44, 0, m.cor, 1.05, 0.95, 0.95);
      k.sphere(6, 0, 40, 10, 'areia', 1, 0.8, 0.8);
      k.sphere(1.7, 0, 42.4, 14.4, 'preto');
      for (const s of [-1, 1]) {
        k.sphere(4.6, s * 10, 55, 0, m.cor, 1, 1, 0.6);
        k.sphere(1.3, s * 5, 47, 11.4, 'preto');
        const b = k.sphere(6, s * 17, 24, 4, m.cor, 0.8, 1.6, 0.8);
        b.rotation.z = s * 0.7;
        k.sphere(7, s * 11, 7, 12, m.cor, 0.9, 0.9, 1.5);
        k.sphere(4, s * 11, 8, 21, 'areia', 1, 1, 0.5);
      }
      k.box(8, 5, 2, 0, 30, 11, 'marsala', 1);
    },
  );
  register(
    'cavalinho',
    'Cavalinho de balanço',
    'piso',
    [34, 88, 72],
    { corpo: ['Madeira', 'carvalho', WOOD_FINISHES], sela: ['Sela', 'marsala', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) {
        k.tube(
          [
            [s * 13, 10, -42],
            [s * 13, 3, -22],
            [s * 13, 1.4, 0],
            [s * 13, 3, 22],
            [s * 13, 10, 42],
          ],
          1.7,
          m.corpo,
        );
        for (const z of [-1, 1]) k.rod([s * 13, 4, z * 24], [s * 6, 30, z * 14], 2.2, m.corpo, 2.8);
      }
      k.cushion(20, 18, 46, 0, 28, 0, m.corpo, 8.5);
      k.cushion(21, 7, 22, 0, 40, -2, m.sela, 3);
      const p = k.cushion(11, 32, 14, 0, 38, 24, m.corpo, 5);
      p.rotation.x = 0.4;
      const h = k.cushion(10, 13, 25, 0, 58, 34, m.corpo, 4.8);
      h.rotation.x = 0.35;
      k.rod([-13, 57, 26], [13, 57, 26], 1.2, m.sela);
      for (const s of [-1, 1]) {
        k.sphere(1, s * 5, 67, 34, 'preto');
        k.rod([s * 3, 69, 25], [s * 3.4, 74, 24], 1.6, m.corpo, 0.4);
      }
      for (let i = 0; i < 5; i++) k.sphere(3.4, 0, 45 + i * 6, 13 + i * 2.6, 'nogueira', 0.7, 1, 1);
      k.tube(
        [
          [0, 42, -22],
          [0, 40, -30],
          [0, 26, -33],
        ],
        2,
        'nogueira',
      );
    },
  );
  register('blocos', 'Blocos de montar', 'superficie', [30, 22, 26], {}, (k) => {
    [
      [-9, 0, 2, 'marsala'],
      [0, 0, 0, 'azul'],
      [9, 0, 3, 'mostarda'],
      [-4.5, 8, 1, 'verde'],
      [4.8, 8, 1, 'terracota'],
    ].forEach(([x, y, z, c]) => k.box(8, 8, 8, x, y, z, c, 0.7));
    const o = k.cylinder(0, 6, 8, 0, 16, 1, 'marsala', 4);
    o.rotation.y = PI / 4;
    o.geometry = o.geometry.toNonIndexed();
    o.geometry.computeVertexNormals();
  });
}

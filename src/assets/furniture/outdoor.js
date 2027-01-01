import * as T from 'three';
import {
  COLOR_FINISHES,
  FABRIC_FINISHES,
  LACQUER_FINISHES,
  METAL_FINISHES,
  STONE_FINISHES,
  WOOD_FINISHES,
} from './finishes.js';
import { doubleSidedMaterial, segmentCount, toMeters } from './geometry.js';
import { sofaCollisionBoxes } from './shared-shapes.js';

const PI = Math.PI;

export function registerOutdoor(register, { addLeaf, addMesh, withWidthRange }) {
  register(
    'sofa-externo',
    'Sofá de varanda',
    'piso',
    [150, 78, 74],
    { corpo: ['Madeira', 'mel', WOOD_FINISHES], tecido: ['Almofadas', 'linho', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) {
        for (const z of [-1, 1])
          k.box(6, z < 0 ? A : 58, 6, s * (L / 2 - 3), 0, z * (P / 2 - 3), m.corpo, 0.8);
        k.box(8, 3, P, s * (L / 2 - 4), 56, 0, m.corpo, 0.8);
      }
      k.box(L - 8, 7, P - 4, 0, 22, 0, m.corpo, 0.6);
      for (const y of [44, 55, 66]) k.box(L - 10, 6, 2.4, 0, y, -P / 2 + 3, m.corpo, 0.5);
      const n = Math.round((L - 14) / 66),
        w = (L - 14) / n;
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + 7 + w * (i + 0.5);
        k.cushion(w - 1, 13, P - 10, x, 29, 3, m.tecido, 4.5);
        const o = k.cushion(w - 3, 38, 13, x, 41, -P / 2 + 14, m.tecido, 5.5);
        o.rotation.x = -0.16;
      }
    },
    withWidthRange(84, 230, { caixas: sofaCollisionBoxes }),
  );
  register(
    'cadeira-corda',
    'Cadeira de corda',
    'piso',
    [64, 60, 74],
    {
      corda: ['Corda', 'petroleo', FABRIC_FINISHES],
      metal: ['Estrutura', 'preto', METAL_FINISHES],
      almofada: ['Almofada', 'linho', FABRIC_FINISHES],
    },
    (k, L, P, A, m) => {
      const pt = (t) => [Math.sin(t) * 30, 0, Math.cos(t) * 28];
      const arco = [];
      for (let i = 0; i <= 16; i++) {
        const t = PI * 0.36 + (i / 16) * PI * 1.28,
          [x, , z] = pt(t);
        arco.push([x, 62 + 10 * Math.max(0, -Math.cos(t)), z]);
        k.rod([x * 0.82, 36, z * 0.82], arco.at(-1), 0.9, m.corda);
      }
      k.tube(arco, 1.4, m.metal);
      k.cylinder(25, 25, 2.4, 0, 34, 0, m.metal, 32);
      k.lathe(
        [
          [0, 9],
          [20, 9],
          [24, 6],
          [24, 2],
          [21, 0],
          [0, 0],
        ],
        0,
        36,
        1,
        m.almofada,
        32,
      );
      for (const a of [-1, 1])
        for (const b of [-1, 1]) k.rod([a * 25, 0, b * 25], [a * 18, 35, b * 18], 1.1, m.metal);
    },
  );
  register(
    'espreguicadeira',
    'Espreguiçadeira',
    'piso',
    [68, 190, 82],
    {
      corpo: ['Madeira', 'mel', WOOD_FINISHES],
      tecido: ['Colchonete', 'branco', FABRIC_FINISHES.concat('branco')],
    },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) {
        k.box(5, 6, P - 10, s * 31, 26, 0, m.corpo, 0.8);
        for (const z of [-1, 1]) k.box(5, 28, 5, s * 31, 0, z * 72, m.corpo, 0.8);
      }
      for (let i = 0; i < 11; i++) k.box(58, 2, 7, 0, 30, 86 - i * 10, m.corpo, 0.4);
      k.cushion(58, 9, 116, 0, 32, 32, m.tecido, 4);
      const e = k.cushion(58, 9, 72, 0, 0, 0, m.tecido, 4);
      e.position.set(0, toMeters(55), toMeters(-52));
      e.rotation.x = 0.72;
      const b = k.box(58, 2, 70, 0, 0, 0, m.corpo, 0.4);
      b.position.set(0, toMeters(51), toMeters(-55));
      b.rotation.x = 0.72;
      k.cushion(44, 9, 20, 0, 0, 0, 'petroleo', 4);
      k.g.children.at(-1).position.set(0, toMeters(74), toMeters(-68));
      k.g.children.at(-1).rotation.x = 0.72;
    },
  );
  register(
    'guarda-sol',
    'Mesa com guarda-sol',
    'piso',
    [220, 220, 235],
    {
      tecido: ['Tecido', 'terracota', FABRIC_FINISHES],
      mesa: ['Mesa', 'branco', LACQUER_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cylinder(24, 26, 6, 0, 0, 0, 'cimento', 32);
      k.cylinder(1.9, 1.9, 222, 0, 5, 0, 'mel', 14);
      k.cylinder(45, 45, 2.6, 0, 70, 0, m.mesa, 44);
      k.cylinder(4, 4, 66, 0, 5, 0, m.mesa, 16);
      const n = 8;
      for (let i = 0; i < n; i++) {
        const g = new T.CylinderGeometry(
            toMeters(3),
            toMeters(110),
            toMeters(38),
            1,
            1,
            true,
            (i / n) * 2 * PI,
            (2 * PI) / n,
          ),
          o = addMesh(k.g, g, i % 2 ? 'branco' : m.tecido, 0, 211, 0);
        g.computeVertexNormals();
        o.material = doubleSidedMaterial(o.material);
        const a = (i / n) * 2 * PI;
        k.rod([0, 229, 0], [Math.sin(a) * 108, 192, Math.cos(a) * 108], 0.7, 'mel');
      }
      k.sphere(3, 0, 231, 0, 'mel');
    },
    {
      superficie: true,
      superficies: [[-32, 32, 4, 34, 72.6]],
      caixas: ({ altura: A }) => [
        [-45, 45, 0, 78, -45, 45],
        [-3, 3, 78, 185, -3, 3],
        [-110, 110, 185, A, -110, 110],
      ],
    },
  );
  register(
    'churrasqueira',
    'Churrasqueira',
    'piso',
    [110, 60, 107],
    { cor: ['Cor', 'preto', COLOR_FINISHES.concat('aco')] },
    (k, L, P, A, m) => {
      k.box(60, 58, 48, 0, 14, 0, m.cor, 1.4);
      for (const s of [-1, 1]) {
        k.cabinetFront(29, 54, s * 15, 16, 24, m.cor, 'aco', s < 0 ? 'dir' : 'esq');
        k.box(24, 2.6, 44, s * 43, 78, 0, 'mel', 0.8);
      }
      for (const a of [-1, 1])
        for (const b of [-1, 1]) {
          const o = k.cylinder(5, 5, 4, a * 25, 3, b * 19, 'preto', 18);
          o.rotation.z = PI / 2;
          k.box(4, 8, 4, a * 25, 7, b * 19, 'preto', 0.4);
        }
      k.box(62, 10, 50, 0, 72, 0, m.cor, 1.4);
      for (let i = 0; i < 4; i++) k.disk(2.4, 3, -20 + i * 13, 77, 26, 'aco', 18);
      const t = k.cylinder(24, 24, 62, 0, 0, 0, m.cor, 32);
      t.rotation.z = PI / 2;
      t.position.set(0, toMeters(82), 0);
      t.scale.set(1, 1, 1);
      k.rod([-22, 96, 21], [22, 96, 21], 1.2, 'aco');
      k.disk(3.4, 0.8, 0, 90, 23, 'branco');
    },
  );
  register(
    'rede',
    'Rede com suporte',
    'piso',
    [300, 90, 130],
    {
      tecido: ['Rede', 'mostarda', FABRIC_FINISHES],
      corpo: ['Suporte', 'nogueira', WOOD_FINISHES],
    },
    (k, L, P, A, m) => {
      for (const z of [-1, 1]) k.box(L * 0.62, 6, 6, 0, 0, z * 34, m.corpo, 0.8);
      for (const s of [-1, 1]) {
        k.box(6, 6, 76, s * L * 0.28, 6, 0, m.corpo, 0.8);
        k.rod([s * L * 0.22, 6, 0], [s * (L / 2 - 6), 124, 0], 3.6, m.corpo, 3);
        k.rod([s * L * 0.05, 6, 0], [s * L * 0.36, 62, 0], 2.6, m.corpo);
      }
      const segmentCount = 22,
        W = 7,
        g = new T.PlaneGeometry(1, 1, segmentCount, W),
        p = g.attributes.position,
        l = L / 2 - 34;
      for (let i = 0; i < p.count; i++) {
        const u = p.getX(i) * 2,
          v = p.getY(i) * 2,
          w = 36 * Math.sqrt(1 - u * u * 0.85);
        p.setXYZ(
          i,
          toMeters(u * l),
          toMeters(46 + 52 * u * u + v * v * 12 * (1 - u * u * 0.7)),
          toMeters(v * w),
        );
      }
      g.computeVertexNormals();
      const o = addMesh(k.g, g, m.tecido, 0, 0, 0);
      o.material = doubleSidedMaterial(o.material);
      for (const s of [-1, 1])
        for (let i = -3; i <= 3; i++)
          k.rod([s * l, 98, i * 4.4], [s * (L / 2 - 9), 116, 0], 0.35, 'linho');
      k.cushion(40, 11, 26, -l * 0.66, 66, 0, 'petroleo', 5).rotation.z = -0.45;
    },
    { limites: { largura: [260, 340] } },
  );
  register(
    'banco-jardim',
    'Banco de jardim',
    'piso',
    [140, 60, 84],
    { corpo: ['Madeira', 'mel', WOOD_FINISHES], metal: ['Ferro', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (let i = 0; i < 5; i++) k.box(L, 3, 8, 0, 42, -14 + i * 9.4, m.corpo, 0.8);
      for (let i = 0; i < 4; i++) {
        const o = k.box(L, 7.6, 2.6, 0, 50 + i * 9, -20 - i * 1.8, m.corpo, 0.8);
        o.rotation.x = -0.19;
      }
      for (const s of [-1, 1]) {
        const x = s * (L / 2 - 10);
        k.tube(
          [
            [x, 0, 26],
            [x, 20, 20],
            [x, 41, 24],
            [x, 58, 26],
            [x, 62, 14],
            [x, 60, -14],
          ],
          1.6,
          m.metal,
        );
        k.tube(
          [
            [x, 0, -26],
            [x, 24, -19],
            [x, 48, -21],
            [x, 82, -28],
          ],
          1.6,
          m.metal,
        );
        k.rod([x, 40.6, -20], [x, 40.6, 24], 1.5, m.metal);
      }
    },
    withWidthRange(100, 200, { limites: { largura: [100, 200] } }),
  );
  register(
    'floreira',
    'Floreira',
    'piso',
    [90, 32, 62],
    { corpo: ['Caixa', 'nogueira', WOOD_FINISHES.concat('cimento')] },
    (k, L, P, A, m) => {
      for (let j = 0; j < 3; j++) k.box(L, 11, P, 0, 3 + j * 11.4, 0, m.corpo, 0.8);
      for (const a of [-1, 1])
        for (const b of [-1, 1]) k.box(4, 38, 4, a * (L / 2 - 1), 0, b * (P / 2 - 1), m.corpo, 0.5);
      k.box(L - 5, 1, P - 5, 0, 36.6, 0, 'terra', 0);
      const n = Math.round(L / 13);
      for (let i = 0; i < n; i++) {
        const x = -L / 2 + 8 + (i * (L - 16)) / (n - 1),
          z = i % 2 ? 6 : -6;
        k.plant(37, 6, 13, 5, 0.5, x, z);
        const h = 50 + (i % 3) * 4;
        k.rod([x, 37, z], [x, h, z], 0.4, 'folha');
        const c = ['rosa', 'mostarda', 'marsala', 'branco'][i % 4];
        for (let q = 0; q < 6; q++)
          k.sphere(
            2,
            x + Math.cos((q * PI) / 3) * 2.6,
            h,
            z + Math.sin((q * PI) / 3) * 2.6,
            c,
            1,
            0.6,
            1,
          );
        k.sphere(1.5, x, h + 0.5, z, 'mostarda');
      }
    },
    withWidthRange(50, 180, {}),
  );
  register(
    'jardim-vertical',
    'Jardim vertical',
    'parede',
    [100, 32, 130],
    { corpo: ['Painel', 'nogueira', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      const n = Math.round(A / 13);
      for (let i = 0; i < n; i++) k.box(L, A / n - 1, 2, 0, (i * A) / n, -P / 2 + 1, m.corpo, 0.4);
      const c = Math.max(3, Math.round(L / 26));
      for (let j = 0; j < 4; j++)
        for (let i = 0; i < c; i++) {
          const x = -L / 2 + (L / c) * (i + 0.5) + (j % 2 ? 3 : -3),
            y = 8 + j * 31;
          k.pot(6.4, 11, x, -5, ['terracota', 'branco', 'petroleo'][(i + j) % 3], y);
          k.plant(y + 10, 10, 14 + ((i + j) % 3) * 3, 5 + ((i * j) % 3), 0.5, x, -5);
        }
    },
    { elevacao: 70, limites: { largura: [60, 220] } },
  );
  register(
    'monstera',
    'Costela-de-adão',
    'piso',
    [90, 90, 125],
    { vaso: ['Vaso', 'claro', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.pot(18, 34, 0, 0, m.vaso);
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4,
          h = 62 + i * 5,
          r = 34 - i * 1.6,
          x = Math.sin(a) * r,
          z = Math.cos(a) * r;
        k.tube(
          [
            [0, 30, 0],
            [x * 0.3, h * 0.7, z * 0.3],
            [x * 0.8, h, z * 0.8],
          ],
          0.8,
          'folha',
        );
        for (const s of [-0.75, -0.38, 0, 0.38, 0.75]) {
          const f = addLeaf(k.g, 25 - Math.abs(s) * 9, 8, a + s * 1.1, 1.5);
          f.position.set(toMeters(x * 0.75), toMeters(h), toMeters(z * 0.75));
        }
      }
    },
    {
      caixas: ({ altura: A }) => [
        [-20, 20, 0, 50, -20, 20],
        [-45, 45, 50, A, -45, 45],
      ],
    },
  );
  register(
    'palmeira',
    'Palmeira',
    'piso',
    [116, 112, 158],
    { vaso: ['Vaso', 'terracota', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.pot(22, 36, 0, 0, m.vaso);
      for (const [x, z, h] of [
        [0, 0, 128],
        [6, 4, 104],
        [-7, 3, 88],
      ]) {
        k.rod([x * 0.5, 32, z * 0.5], [x, h, z], 2.6, 'palha', 1.8, 12);
        for (let i = 0; i < 9; i++) {
          const a = (i * 2 * PI) / 9 + h,
            pts = [];
          for (let t = 0; t <= 4; t++) {
            const u = t / 4;
            pts.push([
              x + Math.sin(a) * u * 50,
              h + 42 * u - 50 * u * u * u + 8,
              z + Math.cos(a) * u * 50,
            ]);
          }
          k.tube(pts, 0.5, 'folha');
          for (let t = 1; t <= 9; t++) {
            const u = t / 10,
              px = x + Math.sin(a) * u * 50,
              pz = z + Math.cos(a) * u * 50,
              py = h + 42 * u - 50 * u * u * u + 8;
            for (const s of [-1, 1]) {
              const f = addLeaf(k.g, 17 * (1.1 - u * 0.7), 1.6, a + s * 1.1, 1.7);
              f.position.set(toMeters(px), toMeters(py), toMeters(pz));
            }
          }
        }
      }
    },
    {
      caixas: ({ altura: A }) => [
        [-24, 24, 0, 62, -24, 24],
        [-58, 58, 62, A, -56, 56],
      ],
    },
  );
  register(
    'cacto',
    'Cacto',
    'piso',
    [44, 36, 112],
    { vaso: ['Vaso', 'mostarda', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.pot(16, 28, 0, 0, m.vaso);
      const c = (pts, r) => {
        k.tube(pts, r, 'folha');
        k.sphere(r, ...pts.at(-1), 'folha');
      };
      c(
        [
          [0, 24, 0],
          [0, 60, 0],
          [0, 100, 0],
        ],
        8,
      );
      c(
        [
          [0, 52, 0],
          [15, 54, 0],
          [17, 62, 0],
          [17, 82, 0],
        ],
        4.6,
      );
      c(
        [
          [0, 64, 0],
          [-14, 66, 0],
          [-16, 73, 0],
          [-16, 90, 0],
        ],
        4.2,
      );
      for (let i = 0; i < 10; i++) {
        const a = (i * PI) / 5;
        k.rod(
          [Math.sin(a) * 8, 30, Math.cos(a) * 8],
          [Math.sin(a) * 8, 100, Math.cos(a) * 8],
          0.7,
          'verde',
        );
      }
      k.sphere(3, 0, 109, 0, 'rosa');
      k.sphere(2, 17, 87, 0, 'rosa');
    },
  );
  register(
    'fonte',
    'Fonte de jardim',
    'piso',
    [90, 90, 90],
    { pedra: ['Pedra', 'cimento', STONE_FINISHES] },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [36, 0],
          [38, 4],
          [44, 20],
          [45, 24],
          [41, 24],
          [39, 18],
          [0, 16],
        ],
        0,
        0,
        0,
        m.pedra,
        48,
      );
      k.cylinder(40, 40, 0.6, 0, 20, 0, 'agua', 48);
      k.lathe(
        [
          [0, 0],
          [8, 0],
          [5, 6],
          [4, 26],
          [7, 32],
          [24, 40],
          [25, 43],
          [22, 43],
          [6, 36],
          [0, 36],
        ],
        0,
        18,
        0,
        m.pedra,
        40,
      );
      k.cylinder(21, 21, 0.5, 0, 58, 0, 'agua', 40);
      k.lathe(
        [
          [0, 0],
          [4, 0],
          [2.6, 12],
          [10, 18],
          [10.6, 20],
          [0, 20],
        ],
        0,
        56,
        0,
        m.pedra,
        32,
      );
      k.sphere(5, 0, 80, 0, m.pedra);
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 4;
        k.tube(
          [
            [Math.sin(a) * 22, 60, Math.cos(a) * 22],
            [Math.sin(a) * 27, 57, Math.cos(a) * 27],
            [Math.sin(a) * 29, 21, Math.cos(a) * 29],
          ],
          0.5,
          'agua',
        );
      }
    },
  );
}

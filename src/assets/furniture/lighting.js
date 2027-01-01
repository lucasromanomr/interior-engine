import * as T from 'three';
import { addBox } from '../../rendering/mesh-primitives.js';
import { COLOR_FINISHES, METAL_FINISHES, STONE_FINISHES, WOOD_FINISHES } from './finishes.js';
import { doubleSidedMaterial, toMeters } from './geometry.js';

const PI = Math.PI;

export function registerStandaloneLightSwitch(catalog) {
  catalog['modelo-il-interruptor'] ??= {
    nome: 'Interruptor de luz',
    apoio: 'parede',
    medidas: { largura: 8, profundidade: 2.2, altura: 12 },
    elevacao: 106,
    materiais: {},
    criar(mesh) {
      addBox(mesh, 8, 12, 1.4, 0, 0, -0.4, 'branco', 0.35);
      addBox(mesh, 4.8, 7, 0.8, 0, 2.5, 0.7, 'grafite', 0.25);
    },
  };
}

export function registerLighting(register, { addMesh }) {
  const addShade = (k, r1, r2, h, x, y, z, mat) => {
    const o = addMesh(
      k.g,
      new T.CylinderGeometry(toMeters(r1), toMeters(r2), toMeters(h), 32, 1, true),
      mat,
      x,
      y + h / 2,
      z,
    );
    o.material = doubleSidedMaterial(o.material);
    return o;
  };
  register(
    'luminaria-piso',
    'Luminária de piso',
    'piso',
    [42, 42, 160],
    {
      cupula: ['Cúpula', 'cupula', ['cupula'].concat(COLOR_FINISHES)],
      pe: ['Haste', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cylinder(14, 15, 2.4, 0, 0, 0, m.pe, 36);
      k.cylinder(1, 1, 134, 0, 2, 0, m.pe, 14);
      addShade(k, 14, 20, 28, 0, 131, 0, m.cupula);
      k.sphere(5, 0, 142, 0, 'lampada');
    },
  );
  register(
    'luminaria-tripe',
    'Luminária tripé',
    'piso',
    [58, 58, 152],
    {
      cupula: ['Cúpula', 'cupula', ['cupula'].concat(COLOR_FINISHES)],
      pe: ['Tripé', 'nogueira', WOOD_FINISHES],
    },
    (k, L, P, A, m) => {
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * PI) / 3;
        k.rod(
          [Math.sin(a) * 27, 0, Math.cos(a) * 27],
          [Math.sin(a) * 3, 118, Math.cos(a) * 3],
          1.4,
          m.pe,
          1.8,
        );
      }
      k.cylinder(5, 5, 4, 0, 114, 0, 'latao');
      addShade(k, 20, 25, 30, 0, 121, 0, m.cupula);
      k.sphere(5, 0, 133, 0, 'lampada');
    },
    {
      caixas: ({ largura: L, profundidade: P, altura: A }) => [
        [-L / 2, L / 2, 0, A, -P / 2, P / 2],
      ],
    },
  );
  register(
    'luminaria-arco',
    'Luminária de arco',
    'piso',
    [38, 150, 188],
    { metal: ['Metal', 'latao', METAL_FINISHES], base: ['Base', 'marmore', STONE_FINISHES] },
    (k, L, P, A, m) => {
      k.cylinder(16, 16, 8, 0, 0, -56, m.base, 36);
      k.tube(
        [
          [0, 6, -56],
          [0, 90, -60],
          [0, 150, -46],
          [0, 185, -8],
          [0, 180, 36],
          [0, 158, 54],
        ],
        1.2,
        m.metal,
      );
      const o = addMesh(
        k.g,
        new T.SphereGeometry(toMeters(18), 28, 12, 0, 2 * PI, 0, PI / 2),
        m.metal,
        0,
        141,
        56,
      );
      o.material = doubleSidedMaterial(o.material);
      k.sphere(6, 0, 146, 56, 'lampada');
    },
    {
      caixas: () => [
        [-17, 17, 0, 8, -73, -40],
        [-3, 3, 0, 190, -64, -40],
        [-18, 18, 140, 160, 38, 75],
        [-3, 3, 150, 188, -45, 50],
      ],
    },
  );
  register(
    'abajur',
    'Abajur',
    'superficie',
    [28, 28, 44],
    {
      cupula: ['Cúpula', 'cupula', ['cupula'].concat(COLOR_FINISHES)],
      base: ['Base', 'petroleo', COLOR_FINISHES.concat(METAL_FINISHES)],
    },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [6, 0],
          [8, 3],
          [8.6, 9],
          [6, 16],
          [2, 20],
          [1.6, 24],
          [0, 24],
        ],
        0,
        0,
        0,
        m.base,
      );
      addShade(k, 9, 14, 19, 0, 24, 0, m.cupula);
      k.sphere(3.6, 0, 31, 0, 'lampada');
    },
  );
  register(
    'luminaria-mesa',
    'Luminária articulada',
    'superficie',
    [20, 44, 50],
    { cor: ['Cor', 'mostarda', COLOR_FINISHES.concat(METAL_FINISHES)] },
    (k, L, P, A, m) => {
      k.cylinder(8, 9, 2, 0, 0, -12, m.cor, 32);
      k.rod([0, 2, -12], [0, 24, -20], 0.7, 'aco');
      k.rod([0, 24, -20], [0, 44, 2], 0.7, 'aco');
      k.sphere(1.6, 0, 24, -20, m.cor);
      k.sphere(1.6, 0, 44, 2, m.cor);
      const o = addShade(k, 3, 8, 11, 0, 32, 9, m.cor);
      o.rotation.x = -0.6;
      k.sphere(3, 0, 34, 11, 'lampada');
    },
  );
  register(
    'arandela',
    'Arandela',
    'parede',
    [16, 20, 28],
    { metal: ['Metal', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.disk(5, 1.6, 0, 8, -P / 2 + 1, m.metal);
      k.tube(
        [
          [0, 8, -8],
          [0, 7, 0],
          [0, 12, 2],
        ],
        0.8,
        m.metal,
      );
      k.cylinder(4, 3, 2, 0, 11, 2, m.metal);
      k.sphere(7.4, 0, 20, 2, 'lampada');
    },
    { elevacao: 160 },
  );
  register(
    'pendente',
    'Pendente',
    'teto',
    [40, 40, 90],
    { cor: ['Cúpula', 'petroleo', COLOR_FINISHES.concat(METAL_FINISHES)] },
    (k, L, P, A, m) => {
      k.cylinder(6, 6, 2.4, 0, A - 2.4, 0, m.cor, 28);
      k.cylinder(0.35, 0.35, A - 24, 0, 22, 0, 'preto', 8);
      const o = k.lathe(
        [
          [20, 0],
          [19, 6],
          [14, 14],
          [6, 19],
          [3, 22],
          [2, 26],
        ],
        0,
        0,
        0,
        m.cor,
        40,
      );
      o.material = doubleSidedMaterial(o.material);
      k.sphere(5.4, 0, 6, 0, 'lampada');
    },
    { limites: { altura: [50, 170] } },
  );
  register(
    'pendente-trio',
    'Trio de pendentes',
    'teto',
    [100, 24, 95],
    { metal: ['Metal', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 3, 8, 0, A - 3, 0, m.metal, 0.6);
      for (const [x, y] of [
        [-L / 2 + 14, 14],
        [0, 0],
        [L / 2 - 14, 22],
      ]) {
        k.cylinder(0.35, 0.35, A - 24 - y, x, y + 22, 0, 'preto', 8);
        k.cylinder(2, 3, 5, x, y + 19, 0, m.metal, 18);
        k.sphere(10, x, y + 10, 0, 'lampada');
      }
    },
    { limites: { largura: [80, 200] } },
  );
  register(
    'lustre',
    'Lustre',
    'teto',
    [84, 84, 80],
    { metal: ['Metal', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.cylinder(7, 7, 3, 0, A - 3, 0, m.metal, 28);
      k.cylinder(0.9, 0.9, A - 24, 0, 22, 0, m.metal, 12);
      k.lathe(
        [
          [0, 0],
          [4, 4],
          [6, 10],
          [3, 18],
          [2, 24],
          [0, 24],
        ],
        0,
        6,
        0,
        m.metal,
      );
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 4,
          s = Math.sin(a),
          c = Math.cos(a);
        k.tube(
          [
            [s * 3, 16, c * 3],
            [s * 18, 8, c * 18],
            [s * 33, 14, c * 33],
            [s * 35, 22, c * 35],
          ],
          0.8,
          m.metal,
        );
        k.cylinder(4, 2, 2, s * 35, 22, c * 35, m.metal, 16);
        k.cylinder(1.4, 1.4, 7, s * 35, 24, c * 35, 'branco', 12);
        k.sphere(2.4, s * 35, 34, c * 35, 'lampada', 0.8, 1.4, 0.8);
        k.sphere(1.5, s * 24, 5, c * 24, 'cristal', 0.8, 1.6, 0.8);
      }
    },
  );
  register(
    'plafon',
    'Plafon',
    'teto',
    [50, 50, 10],
    { cor: ['Aro', 'branco', COLOR_FINISHES.concat(METAL_FINISHES)] },
    (k, L, P, A, m) => {
      k.cylinder(25, 25, 6, 0, 4, 0, m.cor, 48);
      k.lathe(
        [
          [0, 0],
          [16, 0.6],
          [22, 3],
          [23, 5],
          [0, 5],
        ],
        0,
        0,
        0,
        'lampada',
        44,
      );
    },
  );
  register(
    'ventilador-teto',
    'Ventilador de teto',
    'teto',
    [130, 130, 42],
    { pas: ['Pás', 'nogueira', WOOD_FINISHES], metal: ['Motor', 'latao', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.cylinder(7, 6, 4, 0, A - 4, 0, m.metal, 28);
      k.cylinder(1.4, 1.4, 14, 0, 24, 0, m.metal, 12);
      k.lathe(
        [
          [0, 0],
          [9, 0],
          [12, 3],
          [12, 9],
          [7, 13],
          [0, 13],
        ],
        0,
        11,
        0,
        m.metal,
        36,
      );
      k.sphere(9, 0, 11, 0, 'lampada', 1, 0.8, 1);
      for (let i = 0; i < 4; i++) {
        const a = (i * PI) / 2 + 0.4,
          o = k.box(50, 1.2, 13, Math.cos(a) * 39, 17, -Math.sin(a) * 39, m.pas, 0.5);
        o.rotation.set(0, a, 0);
        o.rotateX(0.18);
      }
    },
  );
}

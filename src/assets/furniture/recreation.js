import * as T from 'three';
import { COLOR_FINISHES, FABRIC_FINISHES, METAL_FINISHES, WOOD_FINISHES } from './finishes.js';
import { toMeters } from './geometry.js';

const PI = Math.PI;

export function registerRecreation(register, { addLeaf, hasSurface }) {
  register(
    'sinuca',
    'Mesa de sinuca',
    'piso',
    [230, 130, 84],
    { corpo: ['Madeira', 'nogueira', WOOD_FINISHES], pano: ['Pano', 'verde', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L - 16, 16, P - 16, 0, 60, 0, m.corpo, 1);
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          k.lathe(
            [
              [0, 0],
              [7, 0],
              [7, 3],
              [5, 6],
              [8, 34],
              [9, 50],
              [9, 62],
              [0, 62],
            ],
            a * (L / 2 - 24),
            0,
            b * (P / 2 - 24),
            m.corpo,
            20,
          );
      k.box(L - 18, 3, P - 18, 0, 76, 0, m.pano, 0);
      for (const s of [-1, 1]) {
        k.box(L - 4, 7, 11, 0, 77, s * (P / 2 - 5.5), m.corpo, 1.6);
        k.box(11, 7, P - 4, s * (L / 2 - 5.5), 77, 0, m.corpo, 1.6);
        k.box(L - 30, 4, 4, 0, 78.4, s * (P / 2 - 12), m.pano, 1);
        k.box(4, 4, P - 30, s * (L / 2 - 12), 78.4, 0, m.pano, 1);
      }
      for (const x of [-1, 0, 1])
        for (const z of [-1, 1])
          k.cylinder(6, 6, 7.4, x * (L / 2 - 10), 77, z * (P / 2 - 10 + (x ? 0 : 3)), 'preto', 22);
      const C = [
        'mostarda',
        'azul',
        'marsala',
        'terracota',
        'verde',
        'preto',
        'rosa',
        'petroleo',
        'laranja',
        'claro',
      ];
      let i = 0;
      for (let r = 0; r < 4; r++)
        for (let j = 0; j <= r; j++) k.sphere(2.8, 40 + r * 5, 81.8, (j - r / 2) * 5.8, C[i++]);
      k.sphere(2.8, -52, 81.8, 0, 'branco');
      k.rod([-104, 85.6, 26], [-20, 85.6, 6], 1.2, 'mel', 0.6);
    },
  );
  register(
    'piano',
    'Piano de armário',
    'piso',
    [148, 60, 122],
    { corpo: ['Corpo', 'preto', WOOD_FINISHES.concat('preto')] },
    (k, L, P, A, m) => {
      k.box(L, A - 4, 28, 0, 0, -P / 2 + 14, m.corpo, 0.8);
      k.box(L + 0, 3, 32, 0, A - 4, -P / 2 + 16, m.corpo, 0.8);
      k.box(L, 8, 32, 0, 62, 12, m.corpo, 0.8);
      for (const s of [-1, 1]) {
        k.box(6, 16, 32, s * (L / 2 - 3), 62, 12, m.corpo, 1.4);
        k.box(6, 62, 7, s * (L / 2 - 4), 0, 24, m.corpo, 1);
        k.box(8, 5, 56, s * (L / 2 - 4), 0, 0, m.corpo, 1);
      }
      const n = 42,
        w = (L - 14) / n;
      k.box(L - 13, 1, 15, 0, 70, 17, 'branco', 0);
      for (let i = 1; i < n; i++) k.box(0.25, 1.1, 15, -L / 2 + 7 + i * w, 70, 17, 'grafite', 0);
      for (let i = 0; i < n - 1; i++)
        if (![2, 6].includes(i % 7))
          k.box(w * 0.55, 1.6, 9, -L / 2 + 7 + (i + 1) * w, 71, 14, 'preto', 0.2);
      const e = k.box(60, 26, 1.4, 0, 82, -1, m.corpo, 0.4);
      e.rotation.x = -0.18;
      k.box(36, 22, 0.4, 0, 84, 0, 'branco', 0).rotation.x = -0.18;
      for (const x of [-6, 0, 6]) k.box(3, 1.4, 9, x, 5, 2, 'latao', 0.6);
    },
    hasSurface,
  );
  register(
    'banco-piano',
    'Banqueta de piano',
    'piso',
    [58, 34, 50],
    {
      tecido: ['Assento', 'preto', FABRIC_FINISHES.concat('preto')],
      corpo: ['Madeira', 'preto', WOOD_FINISHES.concat('preto')],
    },
    (k, L, P, A, m) => {
      k.cushion(L, 9, P, 0, 41, 0, m.tecido, 3.6);
      k.box(L - 2, 5, P - 2, 0, 37, 0, m.corpo, 0.6);
      k.squareLegs(L - 4, P - 4, 37, m.corpo, 4);
    },
  );
  register(
    'violao',
    'Violão com suporte',
    'piso',
    [42, 36, 108],
    { corpo: ['Madeira', 'mel', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      const i0 = k.g.children.length;
      k.disk(18, 9, 0, 30, 0, m.corpo, 40);
      k.disk(14, 9, 0, 50, 0, m.corpo, 40);
      k.box(23, 14, 8.8, 0, 34, 0, m.corpo, 2);
      k.disk(5, 0.5, 0, 44, 4.7, 'preto');
      k.box(12, 2.4, 1, 0, 26, 4.8, 'nogueira', 0.3);
      k.box(5, 46, 3, 0, 52, 3.4, 'nogueira', 0.6);
      k.box(7, 13, 2, 0, 96, 3, 'nogueira', 0.8);
      for (let i = 0; i < 5; i++)
        k.rod([-1.8 + i * 0.9, 27, 5.8], [-1.6 + i * 0.8, 100, 5.2], 0.08, 'aco', 0.08, 4);
      for (const s of [-1, 1])
        for (let i = 0; i < 3; i++) k.sphere(1, s * 4.2, 99 + i * 3.6, 3, 'latao');
      for (const o of k.g.children.slice(i0)) {
        o.position.applyAxisAngle(new T.Vector3(1, 0, 0), -0.14);
        o.rotateOnWorldAxis(new T.Vector3(1, 0, 0), -0.14);
      }
      for (const s of [-1, 1]) {
        k.rod([s * 10, 10, 9], [s * 12, 0, 15], 0.9, 'preto');
        k.rod([s * 10, 10, 9], [s * 8, 46, -12], 0.9, 'preto');
        k.rod([s * 12, 0, -17], [s * 8, 46, -12], 0.9, 'preto');
        k.rod([s * 10, 10, -6], [s * 10, 10, 10], 0.9, 'preto');
      }
    },
  );
  register(
    'esteira',
    'Esteira',
    'piso',
    [76, 165, 135],
    { cor: ['Detalhe', 'marsala', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.box(66, 12, P - 14, 0, 3, 5, 'grafite', 2);
      k.box(48, 1, P - 26, 0, 14.6, 9, 'preto', 0);
      for (const s of [-1, 1]) {
        k.box(8, 2, P - 22, s * 28.4, 14.6, 9, m.cor, 0.6);
        k.rod([s * 32, 8, -60], [s * 32, 116, -46], 2.8, 'grafite', 2.4);
        k.rod([s * 32, 98, -48], [s * 32, 94, -4], 1.8, 'preto');
      }
      k.cushion(66, 20, 26, 0, 6, -68, 'grafite', 6);
      const t = k.cushion(70, 26, 6, 0, 108, -46, 'grafite', 2.6);
      t.rotation.x = -0.5;
      const s = k.box(36, 16, 0.6, 0, 113, -42.6, 'tela', 0.2);
      s.rotation.x = -0.5;
      k.box(20, 1.6, 0.4, 0, 122, -43, 'telaClara', 0).rotation.x = -0.5;
    },
  );
  register(
    'halteres',
    'Suporte com halteres',
    'piso',
    [110, 46, 72],
    { cor: ['Halteres', 'petroleo', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1]) {
        k.rod([s * 50, 2, 18], [s * 50, 70, -14], 2.2, 'preto', 2.2, 4);
        k.box(5, 4, 44, s * 50, 0, 0, 'preto', 0.5);
      }
      for (const [y, z] of [
        [22, 9],
        [56, -8],
      ]) {
        for (const e of [-5, 6]) k.box(104, 3, 3, 0, y, z + e, 'preto', 0.4);
        for (let i = 0; i < 5; i++) {
          const x = -40 + i * 20,
            r = y > 40 ? 5 : 6.6;
          for (const e of [-1, 1]) {
            const o = k.cylinder(r, r, 6, 0, 0, 0, m.cor, 6);
            o.rotation.set(PI / 2, 0, 0);
            o.position.set(toMeters(x), toMeters(y + r + 1), toMeters(z + e * 8));
          }
          k.rod([x, y + r + 1, z - 6], [x, y + r + 1, z + 6], 1.5, 'aco');
        }
      }
    },
  );
  register(
    'bicicleta',
    'Bicicleta',
    'piso',
    [54, 168, 102],
    { cor: ['Quadro', 'marsala', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      for (const z of [-52, 52]) {
        const o = k.torus(31, 1.8, 0, 33, z, 'preto', false);
        o.rotation.y = PI / 2;
        const q = k.torus(29, 0.6, 0, 33, z, 'aco', false);
        q.rotation.y = PI / 2;
        for (let i = 0; i < 9; i++) {
          const a = (i * PI) / 9;
          k.rod(
            [0, 33 + Math.sin(a) * 29, z + Math.cos(a) * 29],
            [0, 33 - Math.sin(a) * 29, z - Math.cos(a) * 29],
            0.16,
            'aco',
            0.16,
            4,
          );
        }
        const h = k.cylinder(2, 2, 9, 0, 0, 0, 'aco', 12);
        h.rotation.z = PI / 2;
        h.position.set(0, toMeters(33), toMeters(z));
      }
      const S = [0, 72, -20],
        B = [0, 30, -6],
        H = [0, 74, 36];
      k.rod(B, S, 1.7, m.cor);
      k.rod(S, H, 1.7, m.cor);
      k.rod(B, [0, 66, 38], 2, m.cor);
      for (const s of [-1, 1]) {
        k.rod([s * 3, 33, -52], [s * 1, 70, -20], 0.9, m.cor);
        k.rod([s * 3, 33, -52], [s * 1, 30, -6], 0.9, m.cor);
        k.rod([s * 3, 33, 52], [s * 2, 64, 40], 1.1, m.cor);
        k.rod([0, 93, 34], [s * 24, 96, 28], 1.1, 'preto');
        k.rod([s * 16, 95.6, 30], [s * 26, 96, 27.6], 1.7, 'couro');
        k.box(9, 1.8, 6, s * 11, 30 + s * 13, -6 + s * 6, 'preto', 0.4);
        k.rod([s * 5, 30, -6], [s * 6, 31 + s * 13, -6 + s * 6], 0.9, 'aco');
      }
      k.rod([0, 64, 39], [0, 93, 34], 1.4, m.cor);
      k.rod(S, [0, 88, -25], 1.2, 'aco');
      k.cushion(13, 5, 25, 0, 87, -26, 'couro', 2.4);
      const c = k.cylinder(8, 8, 0.8, 0, 0, 0, 'aco', 24);
      c.rotation.z = PI / 2;
      c.position.set(toMeters(4), toMeters(30), toMeters(-6));
      k.rod([1, 33, -52], [9, 1, -44], 0.8, 'preto');
    },
  );
  register(
    'toca-discos',
    'Toca-discos',
    'superficie',
    [44, 36, 14],
    { corpo: ['Corpo', 'nogueira', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 9, P, 0, 2, 0, m.corpo, 1);
      k.squareLegs(L - 6, P - 6, 2, 'preto', 4);
      k.cylinder(15, 15, 1.4, -5, 11, 0, 'aco', 40);
      k.cylinder(14.6, 14.6, 0.5, -5, 12.4, 0, 'preto', 40);
      for (const r of [12, 9.6, 7.4]) k.torus(r, 0.12, -5, 12.9, 0, 'grafite');
      k.cylinder(4.4, 4.4, 0.2, -5, 12.9, 0, 'terracota', 24);
      k.cylinder(2, 2.4, 4, 16, 11, -11, 'aco', 16);
      k.tube(
        [
          [16, 14.6, -11],
          [16, 14.8, 4],
          [8, 14, 9],
        ],
        0.5,
        'aco',
      );
      k.box(2, 1.4, 3.4, 7.4, 13, 9.4, 'preto', 0.3);
      k.cylinder(1.4, 1.4, 1.4, 16, 11, 13, 'latao', 16);
    },
  );
  register(
    'aquario',
    'Aquário',
    'superficie',
    [70, 32, 44],
    { base: ['Base', 'preto', METAL_FINISHES.concat(WOOD_FINISHES)] },
    (k, L, P, A, m) => {
      k.box(L, 3, P, 0, 0, 0, m.base, 0.5);
      k.box(L, 3, P, 0, A - 3, 0, m.base, 0.5);
      k.box(L - 2, 4, P - 2, 0, 3, 0, 'areia', 0);
      k.box(L - 1, A - 8, P - 1, 0, 3, 0, 'vidro', 0);
      k.box(L - 2, 0.3, P - 2, 0, A - 7, 0, 'agua', 0);
      for (const [x, z, h] of [
        [-26, -5, 24],
        [-20, 2, 18],
        [24, -4, 26],
        [18, 3, 15],
        [-4, -7, 20],
      ])
        for (let i = 0; i < 4; i++) {
          const f = addLeaf(k.g, h, 3, i * 1.6, 0.25);
          f.position.set(toMeters(x), toMeters(7), toMeters(z));
        }
      k.sphere(6, 6, 8, -2, 'cimento', 1.4, 0.9, 1);
      k.sphere(4, 13, 7.6, 3, 'cimento', 1.2, 0.8, 1);
      for (const [x, y, z, c, s] of [
        [-10, 24, 3, 'laranja', 1],
        [8, 30, -3, 'mostarda', -1],
        [18, 21, 5, 'laranja', 1],
        [-20, 32, -2, 'azul', -1],
      ]) {
        k.sphere(2.4, x, y, z, c, 1.6, 1, 0.5);
        const t = k.cylinder(0, 2.2, 2.8, x - s * 4.6, y - 1.4, z, c, 3);
        t.rotation.z = (-s * PI) / 2;
        t.scale.z = 0.3;
      }
    },
  );
}

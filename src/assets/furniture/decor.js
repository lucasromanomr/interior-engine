import * as T from 'three';
import { COLOR_FINISHES, FABRIC_FINISHES, METAL_FINISHES, WOOD_FINISHES } from './finishes.js';
import { toMeters } from './geometry.js';

const PI = Math.PI;

export function registerDecor(register, { createKit, addLeaf, hasSurface, withWidthRange }) {
  register(
    'planta-vaso',
    'Planta em vaso',
    'superficie',
    [32, 30, 38],
    { vaso: ['Vaso', 'claro', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.pot(8, 13, 0, 0, m.vaso);
      k.plant(12, 17, 22, 7, 0.22);
    },
  );
  register(
    'suculentas',
    'Suculentas',
    'superficie',
    [34, 13, 15],
    { vaso: ['Vasos', 'cimento', COLOR_FINISHES.concat('cimento')] },
    (k, L, P, A, m) => {
      for (const x of [-11, 0, 11]) {
        k.pot(4.8, 7.4, x, 0, m.vaso);
        if (!x) {
          k.sphere(3.4, 0, 9.4, 0, 'verde', 1, 1.2, 1);
          k.sphere(1, 0, 13.6, 0, 'rosa');
        } else
          for (let r = 0; r < 3; r++)
            for (let i = 0; i < 7; i++) {
              const f = addLeaf(k.g, 5.4 - r * 1.2, 1.7, i * 0.9 + r * 0.4, 1.3 - r * 0.45);
              f.position.set(toMeters(x), toMeters(6.8 + r * 0.5), 0);
            }
      }
    },
  );
  register(
    'flores',
    'Vaso de flores',
    'superficie',
    [30, 30, 46],
    {
      vaso: ['Vaso', 'petroleo', COLOR_FINISHES.concat('cristal')],
      flor: ['Flores', 'rosa', COLOR_FINISHES],
    },
    (k, L, P, A, m) => {
      k.lathe(
        [
          [0, 0],
          [5, 0],
          [7.6, 5],
          [8, 10],
          [5, 17],
          [4, 20],
          [5, 22],
          [4.2, 22],
          [3, 19],
        ],
        0,
        0,
        0,
        m.vaso,
      );
      for (let i = 0; i < 11; i++) {
        const a = i * 2.4,
          r = 3 + (i % 4) * 3,
          h = 41 - r * 0.9,
          x = Math.sin(a) * r,
          z = Math.cos(a) * r;
        k.rod([x * 0.2, 18, z * 0.2], [x, h, z], 0.3, 'folha');
        for (let q = 0; q < 6; q++)
          k.sphere(
            1.7,
            x + Math.cos((q * PI) / 3) * 2.1,
            h,
            z + Math.sin((q * PI) / 3) * 2.1,
            i % 3 ? m.flor : 'branco',
            1,
            0.6,
            1,
          );
        k.sphere(1.2, x, h + 0.5, z, 'mostarda');
        if (i % 2) {
          const f = addLeaf(k.g, 9, 3, a, 0.9);
          f.position.set(toMeters(x * 0.5), toMeters(26), toMeters(z * 0.5));
        }
      }
    },
  );
  register(
    'planta-pendente',
    'Planta pendente',
    'teto',
    [40, 40, 95],
    { vaso: ['Vaso', 'branco', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.sphere(1.4, 0, A - 1.4, 0, 'latao');
      for (let i = 0; i < 3; i++) {
        const a = (i * 2 * PI) / 3;
        k.rod([Math.sin(a) * 10, 50, Math.cos(a) * 10], [0, A - 2, 0], 0.35, 'palha');
      }
      k.pot(10.6, 15, 0, 0, m.vaso, 36);
      k.plant(48, 13, 17, 5, 0.7);
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7,
          h = 8 + ((i * 7) % 26),
          x = Math.sin(a),
          z = Math.cos(a);
        k.tube(
          [
            [x * 8, 50, z * 8],
            [x * 14, 46, z * 14],
            [x * 15, h, z * 15],
          ],
          0.3,
          'folha',
        );
        for (let y = h; y < 44; y += 5) {
          const f = addLeaf(k.g, 6, 3, a + (y % 2 ? 1 : -1), 1.8);
          f.position.set(toMeters(x * 15), toMeters(y), toMeters(z * 15));
        }
      }
    },
  );
  register('livros', 'Pilha de livros', 'superficie', [26, 20, 14], {}, (k) => {
    let y = 0;
    [
      [24, 18, 3.4, 'petroleo', 0],
      [22, 16, 2.6, 'mostarda', 0.2],
      [20, 15, 3.2, 'marsala', -0.12],
    ].forEach(([w, d, h, c, r]) => {
      k.box(w, h, d, 0, y, 0, c, 0.3).rotation.y = r;
      k.box(w - 0.8, h - 0.9, d - 0.2, 0.6, y + 0.45, 0.3, 'branco', 0).rotation.y = r;
      y += h;
    });
    k.lathe(
      [
        [0, 0],
        [2.4, 0],
        [3, 4],
        [2.6, 4],
        [0, 1],
      ],
      3,
      y,
      0,
      'claro',
    );
  });
  register(
    'velas',
    'Velas',
    'superficie',
    [26, 14, 20],
    { cor: ['Velas', 'claro', COLOR_FINISHES] },
    (k, L, P, A, m) => {
      k.box(26, 1.2, 13, 0, 0, 0, 'nogueira', 0.5);
      for (const [x, h, r] of [
        [-8, 14, 3],
        [0, 9, 3.4],
        [8, 6, 3],
      ]) {
        k.cylinder(r, r, h, x, 1.2, 0, m.cor, 24);
        k.cylinder(0.15, 0.15, 1, x, h + 1.2, 0, 'preto', 6);
        k.sphere(0.8, x, h + 3, 0, 'fogo2', 0.8, 1.6, 0.8);
      }
    },
  );
  register(
    'escultura',
    'Escultura',
    'superficie',
    [22, 12, 34],
    { cor: ['Cor', 'latao', COLOR_FINISHES.concat(['latao', 'marmore'])] },
    (k, L, P, A, m) => {
      k.box(16, 4, 11, 0, 0, 0, 'nogueira', 0.5);
      const o = k.torus(9, 2.2, -1, 16, 0, m.cor, false);
      const q = k.torus(6, 1.9, 4, 25, 0, m.cor, false);
      q.rotation.y = 1;
    },
  );
  register('globo', 'Globo terrestre', 'superficie', [28, 28, 38], {}, (k) => {
    k.cylinder(8, 9, 2.4, 0, 0, 0, 'nogueira', 32);
    k.cylinder(1.2, 1.2, 6, 0, 2, 0, 'latao', 12);
    k.sphere(12, 0, 21, 0, 'azul');
    for (const [a, b, w, h] of [
      [0.4, 0.5, 5, 4],
      [1.5, 0.1, 4, 6],
      [2.6, 0.6, 6, 3.4],
      [3.8, -0.2, 4, 5],
      [5, 0.4, 5, 5],
      [5.6, -0.5, 4, 3],
    ]) {
      const o = k.sphere(
        1,
        Math.sin(a) * Math.cos(b) * 11.4,
        21 + Math.sin(b) * 11.4,
        Math.cos(a) * Math.cos(b) * 11.4,
        'folha',
        w,
        h,
        0.9,
      );
      o.rotation.set(-b, a, 0, 'YXZ');
    }
    const r = k.torus(13.2, 0.5, 0, 21, 0, 'latao', false);
    r.rotation.y = 0.5;
  });
  register(
    'relogio',
    'Relógio de parede',
    'parede',
    [36, 4, 36],
    { aro: ['Aro', 'nogueira', WOOD_FINISHES.concat(METAL_FINISHES)] },
    (k, L, P, A, m) => {
      k.disk(18, 3, 0, 18, -0.4, m.aro, 48);
      k.disk(16, 0.5, 0, 18, 1.2, 'branco', 48);
      for (let i = 0; i < 12; i++) {
        const a = (i * PI) / 6;
        k.rod(
          [Math.sin(a) * 13, 18 + Math.cos(a) * 13, 1.5],
          [Math.sin(a) * 15, 18 + Math.cos(a) * 15, 1.5],
          i % 3 ? 0.25 : 0.5,
          'preto',
        );
      }
      k.rod([0, 18, 1.7], [-5, 24, 1.7], 0.5, 'preto');
      k.rod([0, 18, 1.7], [6, 28, 1.7], 0.35, 'preto');
      k.disk(1, 0.6, 0, 18, 1.8, 'marsala');
    },
    { elevacao: 165 },
  );
  const addFramedArt = (k, w, h, x, y, mold, arte) => {
    k.box(w, h, 2.4, x, y, -0.6, mold, 0.4);
    k.box(w - 3, h - 3, 0.5, x, y + 1.5, 0.5, 'branco', 0);
    arte(x, y, w - 12, h - 12);
  };
  register(
    'quadro',
    'Quadro abstrato',
    'parede',
    [80, 4, 100],
    {
      moldura: ['Moldura', 'nogueira', WOOD_FINISHES.concat(METAL_FINISHES)],
      a: ['Cor 1', 'terracota', COLOR_FINISHES],
      b: ['Cor 2', 'petroleo', COLOR_FINISHES],
    },
    (k, L, P, A, m) =>
      addFramedArt(k, L, A, 0, 0, m.moldura, () => {
        k.box(L - 12, A - 12, 0.3, 0, 6, 0.7, 'areia', 0);
        k.disk(L * 0.2, 0.3, L * 0.1, A * 0.68, 1, m.a, 44);
        k.disk(L * 0.15, 0.3, -L * 0.16, A * 0.42, 1.2, m.b, 44);
        k.box(L * 0.46, A * 0.2, 0.3, L * 0.1, A * 0.14, 1.1, m.b, 0);
        k.box(L * 0.2, A * 0.3, 0.3, -L * 0.2, A * 0.1, 1.3, 'mostarda', 0);
        k.rod([-L * 0.34, A * 0.56, 1.4], [L * 0.34, A * 0.5, 1.4], 0.4, 'preto');
      }),
    { elevacao: 110, limites: { largura: [40, 160], altura: [40, 140] } },
  );
  register(
    'quadros-trio',
    'Trio de quadros',
    'parede',
    [140, 4, 60],
    { moldura: ['Molduras', 'preto', WOOD_FINISHES.concat(METAL_FINISHES)] },
    (k, L, P, A, m) => {
      for (let i = 0; i < 3; i++)
        addFramedArt(k, 42, 60, -49 + i * 49, 0, m.moldura, (x) => {
          if (i === 0) {
            k.rod([x, 12, 0.9], [x, 46, 0.9], 0.5, 'folha');
            for (let j = 0; j < 6; j++)
              for (const s of [-1, 1]) {
                const o = k.disk(4, 0.2, x + s * 5, 18 + j * 5, 0.9, 'folha', 20);
                o.scale.set(1, 1, 0.45);
                o.rotation.set(PI / 2, s * 0.6, 0);
              }
          } else if (i === 1) {
            k.disk(11, 0.2, x, 36, 0.9, 'mostarda', 40);
            for (let j = 0; j < 3; j++)
              k.box(30, 3, 0.3, x, 10 + j * 5, 1, ['petroleo', 'azul', 'terracota'][j], 0);
          } else
            for (let j = 0; j < 4; j++)
              k.disk(
                13 - j * 3,
                0.2,
                x,
                30,
                0.9 + j * 0.15,
                ['marsala', 'rosa', 'terracota', 'claro'][j],
                40,
              );
        });
    },
    { elevacao: 125 },
  );
  register(
    'prateleira-decor',
    'Prateleira de parede',
    'parede',
    [90, 22, 4],
    { corpo: ['Madeira', 'carvalho', WOOD_FINISHES] },
    (k, L, P, A, m) => k.box(L, A, P, 0, 0, 0, m.corpo, 0.8),
    withWidthRange(40, 200, { ...hasSurface, elevacao: 140 }),
  );
  register(
    'cabideiro',
    'Cabideiro de parede',
    'parede',
    [80, 32, 34],
    { corpo: ['Madeira', 'nogueira', WOOD_FINISHES] },
    (k, L, P, A, m) => {
      k.box(L, 12, 2, 0, 20, -P / 2 + 1, m.corpo, 0.6);
      for (let i = 0; i < 5; i++) {
        const x = -32 + i * 16;
        k.rod([x, 24, -P / 2 + 2], [x, 27, -P / 2 + 10], 0.9, 'latao');
        k.sphere(1.6, x, 27, -P / 2 + 10, 'latao');
      }
      k.cushion(22, 27, 6, -16, 0, -9, 'marsala', 2.8);
      k.lathe(
        [
          [0, 9],
          [6, 8.6],
          [8, 5],
          [8.4, 1],
          [15, 0],
          [15, 0.8],
          [8, 2],
        ],
        17,
        16,
        0,
        'palha',
      );
    },
    { elevacao: 150 },
  );
  register(
    'biombo',
    'Biombo',
    'piso',
    [150, 36, 170],
    {
      corpo: ['Estrutura', 'nogueira', WOOD_FINISHES],
      tecido: ['Palhinha', 'palha', ['palha'].concat(FABRIC_FINISHES)],
    },
    (k, L, P, A, m) => {
      for (let i = 0; i < 3; i++) {
        const g = new T.Group();
        const q = createKit(g);
        q.box(3, A, 3, -25, 0, 0, m.corpo, 0.5);
        q.box(3, A, 3, 25, 0, 0, m.corpo, 0.5);
        for (const y of [6, 60, 114, A - 5]) q.box(50, 4, 2.6, 0, y, 0, m.corpo, 0.4);
        for (const [y, h] of [
          [10, 50],
          [64, 50],
          [118, A - 123],
        ])
          q.box(48, h, 0.8, 0, y, 0, m.tecido, 0);
        g.rotation.y = i % 2 ? 0.55 : -0.55;
        g.position.x = toMeters(-46 + i * 46);
        k.g.add(g);
      }
    },
  );
}

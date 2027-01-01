import { COLOR_FINISHES, FABRIC_FINISHES, LACQUER_FINISHES, METAL_FINISHES } from './finishes.js';

export function registerLaundryRoom(register, { hasSurface }) {
  const addLaundryMachine = (k, L, P, A, m, seca) => {
    k.box(L, A - 2, P - 3, 0, 2, -1.5, m.corpo, 1.6);
    k.box(L - 2, 14, 1.4, 0, A - 16, P / 2 - 3, seca ? 'grafite' : m.corpo, 0.6);
    k.disk(3.4, 3, 0, A - 9, P / 2 - 1, 'aco', 24);
    k.box(14, 5, 0.4, 17, A - 12, P / 2 - 2, 'telaClara', 0);
    if (!seca) k.box(17, 8, 0.6, -18, A - 13, P / 2 - 2, m.corpo, 0.4);
    k.disk(21, 3, 0, 40, P / 2 - 2.4, 'aco', 44);
    k.disk(18, 3.4, 0, 40, P / 2 - 2, 'preto', 44);
    const o = k.sphere(15, 0, 40, P / 2 - 1.4, 'fume', 1, 1, 0.16);
    k.box(2, 8, 2, seca ? -18 : 18, 36, P / 2 + 0.4, 'aco', 0.6);
    k.squareLegs(L - 6, P - 8, 2, 'preto', 5);
  };
  register(
    'lava-roupas',
    'Lava-roupas',
    'piso',
    [60, 60, 85],
    { corpo: ['Cor', 'branco', ['branco', 'aco', 'grafite']] },
    (k, L, P, A, m) => addLaundryMachine(k, L, P, A, m),
    hasSurface,
  );
  register(
    'secadora',
    'Secadora',
    'piso',
    [60, 60, 85],
    { corpo: ['Cor', 'branco', ['branco', 'aco', 'grafite']] },
    (k, L, P, A, m) => addLaundryMachine(k, L, P, A, m, true),
    hasSurface,
  );
  register(
    'tanque',
    'Tanque',
    'piso',
    [60, 55, 95],
    {
      louca: ['Tanque', 'branco', ['branco', 'aco', 'claro']],
      corpo: ['Armário', 'verde', LACQUER_FINISHES],
    },
    (k, L, P, A, m) => {
      k.cabinet(L - 4, P - 5, 48, 8, m.corpo, m.corpo, 'aco', ['p', 'p'], -1);
      k.box(L - 10, 8, P - 14, 0, 0, -3, 'grafite', 0);
      k.box(L, 6, P, 0, 56, 0, m.louca, 1.6);
      for (const s of [-1, 1]) {
        k.box(3, 26, P, s * (L / 2 - 1.5), 60, 0, m.louca, 1.2);
        k.box(L, 26, 3, 0, 60, s * (P / 2 - 1.5), m.louca, 1.2);
      }
      const o = k.box(L - 8, 30, 2, 0, 58, 8, m.louca, 0.5);
      o.rotation.x = 0.6;
      for (let i = 0; i < 6; i++)
        k.rod([-24, 65 + i * 3.4, 2.4 + i * 2.6], [24, 65 + i * 3.4, 2.4 + i * 2.6], 0.8, m.louca);
      k.faucet(0, 85, -24, 10, 'aco');
    },
  );
  register(
    'varal',
    'Varal de chão',
    'piso',
    [130, 60, 100],
    { metal: ['Estrutura', 'branco', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (const s of [-1, 1])
        for (const z of [-1, 1]) k.rod([s * 55, 0, z * 27], [s * 55, 98, -z * 20], 1, m.metal);
      for (let i = 0; i < 9; i++)
        k.rod([-62, 97, -26 + i * 6.5], [62, 97, -26 + i * 6.5], 0.35, m.metal);
      for (const s of [-1, 1]) k.rod([s * 62, 97, -28], [s * 62, 97, 28], 0.9, m.metal);
      [
        [-38, 0, 34, 'petroleo', 46],
        [-4, 0, 26, 'mostarda', 34],
        [32, 0, 38, 'branco', 58],
        [-30, 13, 30, 'rosa', 40],
        [14, 13, 30, 'azul', 48],
      ].forEach(([x, z, w, c, h]) => {
        k.cushion(w, h, 1.2, x, 98.4 - h, z + 0.9, c, 0.5);
        k.cushion(w, h * 0.7, 1.2, x, 98.4 - h * 0.7, z - 0.9, c, 0.5);
      });
    },
  );
  register(
    'armario-lavanderia',
    'Armário de lavanderia',
    'piso',
    [70, 45, 210],
    { corpo: ['Corpo', 'branco', LACQUER_FINISHES], pux: ['Puxadores', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      k.cabinet(L, P, 120, 8, m.corpo, m.corpo, m.pux, ['p', 'p']);
      k.box(L - 4, 8, P - 8, 0, 0, -2, 'grafite', 0);
      for (const s of [-1, 1]) k.box(2, A - 128, P - 2, s * (L / 2 - 1), 128, -1, m.corpo);
      k.box(L, A - 128, 1, 0, 128, -P / 2 + 0.5, m.corpo, 0);
      for (const y of [168, A - 2]) k.box(L, 2, P - 2, 0, y, -1, m.corpo);
      for (const [x, c, h] of [
        [-24, 'azul', 26],
        [-10, 'verde', 22],
        [4, 'rosa', 28],
      ]) {
        k.box(10, h, 14, x, 128, 0, c, 2);
        k.cylinder(2.6, 2.6, 4, x, 128 + h, 0, 'branco', 14);
      }
      k.cushion(18, 20, 28, 22, 128, 0, 'branco', 4);
      for (let i = 0; i < 4; i++)
        k.cushion(
          26,
          6,
          30,
          -16,
          170 + i * 6,
          0,
          ['petroleo', 'branco', 'mostarda', 'branco'][i],
          2.6,
        );
      k.box(26, 24, 30, 17, 170, 0, 'palha', 2);
    },
    {},
  );
  register(
    'tabua-passar',
    'Tábua de passar',
    'piso',
    [38, 130, 92],
    { tecido: ['Capa', 'azul', FABRIC_FINISHES] },
    (k, L, P, A, m) => {
      const o = k.cylinder(17, 17, 3.4, 0, 87, 0, m.tecido, 36);
      o.scale.z = 1;
      k.cushion(34, 3.4, 78, 0, 87, -22, m.tecido, 1.6);
      const p = k.cylinder(17, 17, 3.4, 0, 87, 15, m.tecido, 36);
      p.scale.z = 2.6;
      k.g.remove(o);
      for (const s of [-1, 1]) {
        k.rod([s * 12, 0, -46], [s * 8, 87, 30], 1.1, 'aco');
        k.rod([s * 12, 0, 46], [s * 8, 87, -40], 1.1, 'aco');
      }
      for (const z of [-46, 46]) k.rod([-15, 1, z], [15, 1, z], 1.1, 'aco');
      k.cushion(11, 7, 24, 0, 91, -30, 'branco', 3);
      k.box(12, 1.2, 25, 0, 90.4, -30, 'aco', 0.3);
      k.tube(
        [
          [0, 97, -39],
          [0, 102, -34],
          [0, 102, -26],
          [0, 97, -22],
        ],
        1.3,
        'petroleo',
      );
    },
    { medidas: { largura: 38, profundidade: 130, altura: 103 } },
  );
  register(
    'cesto-lavanderia',
    'Cesto com roupas',
    'piso',
    [58, 40, 38],
    { cor: ['Cesto', 'branco', COLOR_FINISHES.concat('palha')] },
    (k, L, P, A, m) => {
      k.box(L - 6, 24, P - 6, 0, 0, 0, m.cor, 5);
      for (const s of [-1, 1]) {
        k.box(L, 13, 2.4, 0, 21, s * (P / 2 - 1.2), m.cor, 1);
        k.box(2.4, 13, P, s * (L / 2 - 1.2), 21, 0, m.cor, 1);
      }
      for (const s of [-1, 1])
        for (let i = 0; i < 6; i++)
          k.box(3, 13, 0.6, -20 + i * 8, 6, s * (P / 2 - 2.8), 'sombra', 0.2);
      for (const [x, z, r, c] of [
        [-14, 3, 11, 'petroleo'],
        [4, -4, 12, 'claro'],
        [16, 5, 9, 'mostarda'],
        [-3, 8, 8, 'marsala'],
      ])
        k.sphere(r, x * 0.95, 29, z, c, 1.25, 0.8, 1.05);
    },
  );
}

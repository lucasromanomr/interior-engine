import { LACQUER_FINISHES, METAL_FINISHES, WOOD_FINISHES } from './finishes.js';

export function registerBuilding(register) {
  // Two flights and a landing rise 290 cm to the next floor.
  register(
    'escada-predio',
    'Escada de prédio',
    'piso',
    [220, 350, 258],
    {
      piso: ['Degraus', 'cimento', ['cimento', 'granito', 'marmore', 'carvalho', 'nogueira']],
      metal: ['Corrimão', 'preto', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      const n = 8,
        h = 290 / 16,
        t = 30,
        w = 105,
        b = -P / 2 + 110;
      k.box(L, 14, 110, 0, 145 - 14, -P / 2 + 55, m.piso, 0);
      for (let i = 0; i < n; i++) {
        const y1 = h * (i + 1),
          y2 = 145 + h * (i + 1);
        if (i < n - 1)
          k.box(
            w,
            i ? 26 : h,
            t,
            L / 2 - w / 2,
            Math.max(0, y1 - 26),
            P / 2 - t * (i + 0.5),
            m.piso,
            0,
          );
        k.box(w, 26, t, -L / 2 + w / 2, y2 - 26, b + t * (i + 0.5), m.piso, 0);
      }
      for (const [x, z0, z1, y0, y1] of [
        [6, P / 2 - 6, b + 4, 0, 145],
        [-6, b + 4, P / 2 - 6, 145, 290],
      ]) {
        k.rod([x, y0 + 92, z0], [x, y1 + 92, z1], 2, m.metal);
        for (let i = 0; i <= 5; i++) {
          const u = i / 5,
            y = y0 + (y1 - y0) * u,
            z = z0 + (z1 - z0) * u;
          k.rod([x, y, z], [x, y + 92, z], 0.9, m.metal);
        }
      }
      k.rod([-L / 2 + 5, 145, b - 105], [-L / 2 + 5, 145, b - 104], 0.1, m.metal);
    },
  );
  register(
    'elevador',
    'Elevador',
    'piso',
    [170, 165, 240],
    {
      porta: ['Porta', 'aco', METAL_FINISHES.concat(LACQUER_FINISHES)],
      corpo: ['Moldura', 'grafite', LACQUER_FINISHES.concat('grafite', 'marmore')],
    },
    (k, L, P, A, m) => {
      k.box(L, A, P - 4, 0, 0, -2, m.corpo, 0);
      k.box(100, 210, 2, 0, 0, P / 2 - 3.2, 'preto', 0);
      for (const s of [-1, 1]) k.box(48.6, 206, 2, s * 24.8, 1, P / 2 - 2, m.porta, 0.2);
      for (const s of [-1, 1]) k.box(5, 214, 4, s * 52.5, 0, P / 2 - 2, 'aco', 0.3);
      k.box(110, 5, 4, 0, 211, P / 2 - 2, 'aco', 0.3);
      k.box(26, 9, 2, 0, 222, P / 2 - 3, 'preto', 0.4);
      k.box(8, 5, 0.6, 0, 224, P / 2 - 1.8, 'lampada', 0);
      k.box(8, 20, 1.6, 68, 98, P / 2 - 3, 'aco', 0.4);
      for (const y of [104, 111]) k.disk(1.5, 0.6, 68, y, P / 2 - 2, 'lampada', 14);
    },
  );
  register(
    'caixas-correio',
    'Caixas de correio',
    'parede',
    [120, 26, 80],
    { corpo: ['Metal', 'aco', METAL_FINISHES.concat(LACQUER_FINISHES)] },
    (k, L, P, A, m) => {
      k.box(L, A, P - 2, 0, 0, -1, 'grafite', 0.4);
      const nx = 6,
        ny = 5,
        w = (L - 4) / nx,
        h = (A - 4) / ny;
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < ny; j++) {
          const x = -L / 2 + 2 + w * (i + 0.5),
            y = 2 + h * j;
          k.box(w - 1, h - 1, 1.6, x, y, P / 2 - 1.4, m.corpo, 0.3);
          k.box(w * 0.55, 1, 0.4, x, y + h * 0.66, P / 2 - 0.5, 'preto', 0);
        }
    },
    { elevacao: 80 },
  );
  register(
    'extintor',
    'Extintor',
    'parede',
    [20, 20, 56],
    {},
    (k) => {
      k.cylinder(7, 7, 38, 0, 0, 2, 'marsala', 20);
      k.sphere(7, 0, 38, 2, 'marsala', 1, 0.5, 1);
      k.cylinder(2, 2, 7, 0, 41, 2, 'preto', 12);
      k.rod([-1, 48, 2], [7, 51, 2], 1, 'preto');
      k.tube(
        [
          [0, 46, 2],
          [-8, 40, 4],
          [-8.5, 16, 4],
        ],
        0.9,
        'preto',
      );
      k.box(8, 10, 0.3, 0, 18, 9, 'branco', 0);
    },
    { elevacao: 60 },
  );
  register(
    'balcao-portaria',
    'Balcão de portaria',
    'piso',
    [220, 80, 112],
    {
      corpo: ['Corpo', 'nogueira', WOOD_FINISHES],
      tampo: ['Tampo', 'marmore', ['marmore', 'granito', 'carvalho']],
    },
    (k, L, P, A, m) => {
      k.box(L, A - 4, 22, 0, 0, P / 2 - 11, m.corpo, 0.4);
      k.slats(L - 6, A - 14, P / 2 - 1, 5, m.corpo, 4, 2.4, 3);
      k.box(L + 0, 4, 30, 0, A - 4, P / 2 - 15, m.tampo, 0.6);
      k.box(L - 4, 3, 54, 0, 73, -P / 2 + 29, m.tampo, 0.4);
      for (const s of [-1, 1]) k.box(4, 73, 54, s * (L / 2 - 4), 0, -P / 2 + 29, m.corpo, 0.3);
      k.box(L - 10, 1.4, 1.4, 0, 3, P / 2 - 0.4, 'lampada', 0);
    },
    {
      superficies: ({ largura: L, profundidade: P }) => [
        [-L / 2 + 6, L / 2 - 6, -P / 2 + 2, P / 2 - 24, 76],
      ],
      superficie: true,
    },
  );
}

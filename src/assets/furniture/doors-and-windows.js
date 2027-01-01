import { LACQUER_FINISHES, METAL_FINISHES, WOOD_FINISHES } from './finishes.js';
import { toMeters } from './geometry.js';

export function registerDoorsAndWindows(register) {
  const addDoorFrame = (k, L, A, mat) => {
    for (const s of [-1, 1]) k.box(5, A, 8, s * (L / 2 - 2.5), 0, -2, mat, 0.4);
    k.box(L, 5, 8, 0, A - 5, -2, mat, 0.4);
  };
  register(
    'porta',
    'Porta de madeira',
    'abertura',
    [88, 12, 214],
    {
      folha: ['Porta', 'nogueira', WOOD_FINISHES],
      batente: ['Batente', 'branco', LACQUER_FINISHES],
      metal: ['Maçaneta', 'latao', METAL_FINISHES],
    },
    (k, L, P, A, m) => {
      addDoorFrame(k, L, A, m.batente);
      k.box(L - 10, A - 6, 4, 0, 1, -2, m.folha, 0.4);
      for (const y of [16, 112]) k.box(L - 36, 84, 1.4, 0, y, 0.2, m.folha, 0.6);
      k.disk(2.4, 1.4, L / 2 - 13, 102, 0.6, m.metal);
      k.rod([L / 2 - 13, 102, 3], [L / 2 - 24, 102, 3], 0.9, m.metal);
      k.rod([L / 2 - 13, 102, 0], [L / 2 - 13, 102, 3], 0.9, m.metal);
    },
    { limites: { largura: [70, 110] } },
  );
  register(
    'porta-vidro',
    'Porta-balcão de vidro',
    'abertura',
    [180, 12, 220],
    { perfil: ['Perfis', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      addDoorFrame(k, L, A, m.perfil);
      for (const s of [-1, 1]) {
        const w = L / 2 - 4,
          x = s * (L / 4 - 1),
          z = s > 0 ? 0 : -3.6;
        for (const e of [-1, 1]) k.box(4, A - 7, 3, x + e * (w / 2 - 2), 1, z, m.perfil, 0.3);
        for (const y of [1, A - 10]) k.box(w, 4, 3, x, y, z, m.perfil, 0.3);
        k.box(w - 6, A - 14, 0.6, x, 4, z, 'vidro', 0);
      }
      k.box(2, 24, 2, -3 - 4, 92, 2, 'aco', 0.4);
    },
    { limites: { largura: [140, 320] } },
  );
  register(
    'passagem',
    'Passagem aberta',
    'abertura',
    [160, 12, 220],
    { batente: ['Moldura', 'branco', LACQUER_FINISHES.concat(WOOD_FINISHES)] },
    (k, L, P, A, m) => addDoorFrame(k, L, A, m.batente),
    { limites: { largura: [80, 400] } },
  );
  register(
    'porta-celeiro',
    'Porta de correr celeiro',
    'abertura',
    [100, 14, 224],
    { folha: ['Porta', 'mel', WOOD_FINISHES], metal: ['Trilho', 'preto', METAL_FINISHES] },
    (k, L, P, A, m) => {
      for (let i = 0; i < 5; i++)
        k.box(
          (L - 6) / 5 - 0.5,
          204,
          3,
          -L / 2 + 3 + ((L - 6) / 5) * (i + 0.5),
          2,
          -1,
          m.folha,
          0.4,
        );
      for (const y of [2, 98, 194]) k.box(L - 6, 12, 2, 0, y, 1.4, m.folha, 0.4);
      for (const [y, s] of [
        [14, 1],
        [110, -1],
      ]) {
        const o = k.box(11, Math.hypot(L - 14, 84) - 6, 1.8, 0, 0, 1.3, m.folha, 0.4);
        o.position.y = toMeters(y + 42);
        o.rotation.z = s * Math.atan2(L - 16, 84);
      }
      k.box(L, 4, 1.4, 0, 214, 1, m.metal, 0.2);
      for (const s of [-1, 1]) {
        k.box(4, 28, 1, s * (L / 2 - 20), 194, 3, m.metal, 0.2);
        k.disk(5, 2, s * (L / 2 - 20), 219, 2, m.metal, 24);
      }
      k.box(2.4, 30, 3, L / 2 - 14, 90, 4, m.metal, 0.5);
    },
    { limites: { largura: [80, 130] } },
  );
  const addWindow = (k, L, A, m, n, div) => {
    for (const s of [-1, 1]) k.box(5, A, 8, s * (L / 2 - 2.5), 0, -2, m.moldura, 0.4);
    for (const y of [0, A - 5]) k.box(L, 5, 8, 0, y, -2, m.moldura, 0.4);
    k.box(L + 0, 2.6, 13, 0, 0, 0, m.moldura, 0.6);
    const w = (L - 10) / n;
    for (let i = 0; i < n; i++) {
      const x = -L / 2 + 5 + w * (i + 0.5);
      for (const e of [-1, 1]) k.box(2.4, A - 10, 3, x + e * (w / 2 - 1.2), 5, -2, m.moldura, 0.3);
      for (const y of [5, A - 7.4]) k.box(w, 2.4, 3, x, y, -2, m.moldura, 0.3);
      k.box(w - 3, A - 14, 0.5, x, 7, -2, 'vidro', 0);
      if (div) {
        k.box(1.4, A - 14, 1.6, x, 7, -1.6, m.moldura, 0);
        k.box(w - 4, 1.4, 1.6, x, A / 2, -1.6, m.moldura, 0);
      }
    }
  };
  register(
    'janela',
    'Janela',
    'abertura',
    [120, 13, 110],
    { moldura: ['Moldura', 'branco', LACQUER_FINISHES.concat('preto')] },
    (k, L, P, A, m) => addWindow(k, L, A, m, 2, false),
    { elevacao: 95, limites: { largura: [60, 260], altura: [50, 160] } },
  );
  register(
    'janela-classica',
    'Janela quadriculada',
    'abertura',
    [110, 13, 130],
    { moldura: ['Moldura', 'preto', LACQUER_FINISHES.concat('preto')] },
    (k, L, P, A, m) => addWindow(k, L, A, m, 2, true),
    { elevacao: 85, limites: { largura: [80, 220], altura: [70, 180] } },
  );
  register(
    'janela-alta',
    'Janela alta',
    'abertura',
    [80, 13, 45],
    { moldura: ['Moldura', 'branco', LACQUER_FINISHES.concat('preto')] },
    (k, L, P, A, m) => addWindow(k, L, A, m, 1, false),
    { elevacao: 165, limites: { largura: [50, 160] } },
  );
}

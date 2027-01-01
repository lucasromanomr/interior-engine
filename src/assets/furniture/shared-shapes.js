export const sofaCollisionBoxes = ({ largura: L, profundidade: P, altura: A }) => [
  [-L / 2, L / 2, 0, 47, -P / 2, P / 2],
  [-L / 2, L / 2, 47, A, -P / 2, -P / 2 + 36],
  [-L / 2, -L / 2 + 18, 47, 60, -P / 2, P / 2],
  [L / 2 - 18, L / 2, 47, 60, -P / 2, P / 2],
];

export const addBedding = (k, L, y, z0, z1, m, pillowCount) => {
  const P = z1 - z0,
    c = (z0 + z1) / 2;
  k.cushion(L, 22, P, 0, y, c, 'branco', 5);
  k.cushion(L + 3, 15, P * 0.66, 0, y + 9, z1 - P * 0.33 + 1, m.colcha, 5);
  k.cushion(L + 3.6, 5, 24, 0, y + 20.4, z1 - P * 0.66 + 8, 'branco', 2.4);
  k.cushion(L + 4.2, 3, 40, 0, y + 22.4, z1 - 34, m.manta, 1.4);
  for (const s of pillowCount > 1 ? [-1, 1] : [0]) {
    const w = L / pillowCount - 8;
    const o = k.cushion(w, 15, 40, (s * L) / 4, y + 20, z0 + 23, 'branco', 7);
    o.rotation.x = 0.3;
    const q = k.cushion(w * 0.72, 34, 12, (s * L) / 4, y + 24, z0 + 42, m.manta, 5.5);
    q.rotation.x = -0.42;
  }
};

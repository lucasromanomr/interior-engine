// Compute the position, matrix, color, and GPU attributes for each leaf, grass tuft, flower, and stone.
// Runs in a worker (operario.js) or in slices on the main thread. The generator receives Three.js in T and scene data in D.
// The two independent calculations share { v: 0..2, codigo, troncos, plantas: [{ nome, pos }] } and take either
// { parte: 'folhas', cercas } or { parte: 'chao', base, solidos, construcoes, terreno: [{ verde, pos, idx }] }. The pos and idx fields are typed arrays.
// Identical inputs produce identical vegetation. Source changes invalidate the browser cache automatically (see cache.js).
export const COPAS = [
    '#4f7f45',
    '#5f9150',
    '#40703c',
    '#5a8a4a',
    '#6d9c55',
    '#497a42',
    '#47764a',
    '#568758',
    '#3a6640',
    '#c9607a',
  ],
  FRONDES = ['#5c9150/folha', '#4c8047/folha'];
const FLOWER_COLOR = '#c9607a';
const GRASS_HEIGHTS = { '#86a76a': 0.25, '#88a36d': 0.19, '#86a06c': 0.2 }; // Grassy terrain color mapped to ground height.
const GRASS_TILE_SIZE = 7,
  FOLIAGE_TILE_SIZE = 18,
  GROUND_GRID_STEP = 0.125; // Grass and leaf tile sizes and ground grid spacing in meters.
export function sorteio(txt) {
  let h = 2166136261;
  for (const c of txt) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const n = () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { n, de: (a, b) => a + n() * (b - a), um: (l) => l[Math.floor(n() * l.length)] };
}
function noise(x, y, s = 0) {
  const g = (i, j) => {
      let h = (Math.imul(i, 374761393) + Math.imul(j, 668265263) + Math.imul(s, 144665)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    },
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    u = a * a * (3 - 2 * a),
    v = b * b * (3 - 2 * b);
  return (
    (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) +
    (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v
  );
}
export const suave = (a, b, v) => {
  v = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return v * v * (3 - 2 * v);
};

/* ---------- Reusable geometry ---------- */
export function formas(T) {
  const leafGeometry = new T.PlaneGeometry(1, 1, 2, 1),
    pf = leafGeometry.attributes.position;
  for (let i = 0; i < pf.count; i++) pf.setZ(i, pf.getX(i) ? -0.16 : 0.06);
  // Distant and shadow passes use a simpler shape at the end of the index, selected by [start, count].
  const addCoarseIndices = (g, l) => {
    const n = g.index.count;
    g.setIndex([...g.index.array, ...l]);
    g.userData.faixas = [
      [0, n],
      [n, l.length],
    ];
    return g;
  };
  addCoarseIndices(leafGeometry, [0, 3, 2, 3, 5, 2]);
  const geo = (pos, ind, extraAttributes = {}) => {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new T.BufferAttribute(new Float32Array(pos.length), 3));
    /* Without a normal attribute, Three.js switches to flat shading and drops vNormal. The actual normal comes from aNormal. */ for (const k in extraAttributes)
      g.setAttribute(k, new T.Float32BufferAttribute(...extraAttributes[k]));
    g.setIndex(ind);
    return g;
  };
  const frondGeometry = geo(
    [-0.5, 0, 0, 0.5, 0, 0, -0.42, 0.55, -0.05, 0.42, 0.55, -0.05, 0, 1, -0.3],
    [0, 1, 2, 1, 3, 2, 2, 3, 4],
  );
  const grassGeometry = (() => {
    const R = sorteio('tufo'),
      p = [],
      ind = [],
      fio = [],
      n = 8;
    for (let i = 0; i < n; i++) {
      const g = R.n() * 6.283,
        d = Math.sqrt(R.n()) * 0.17,
        x = Math.cos(g) * d,
        z = Math.sin(g) * d,
        a = R.n() * 6.283,
        L = R.de(0.6, 1),
        w = R.de(0.011, 0.018),
        cai = R.de(0.03, 0.14),
        vx = Math.cos(a),
        vz = Math.sin(a),
        b = i * 5;
      for (const [h, l, c] of [
        [0, w, 0],
        [0, -w, 0],
        [0.55, w * 0.8, 0.3],
        [0.55, -w * 0.8, 0.3],
        [1, 0, 1],
      ]) {
        p.push(x - vz * l + vx * cai * c, h * L, z + vx * l + vz * cai * c);
        fio.push(vx, vz);
      }
      ind.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
    }
    return addCoarseIndices(
      geo(p, ind, { aFio: [fio, 2] }),
      Array.from({ length: n }, (_, i) => [i * 5, i * 5 + 1, i * 5 + 4]).flat(),
    );
  })();
  const groundGeometry = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    stoneGeometry = new T.IcosahedronGeometry(1, 0);
  return {
    folha: leafGeometry,
    fronde: frondGeometry,
    grama: grassGeometry,
    chao: groundGeometry,
    pedra: stoneGeometry,
  };
}

/* ---------- Vegetation placement ---------- */
// Each yield lets the main thread return control to the browser.
export function* calcula(T, D) {
  const G = formas(T),
    output = {},
    colorCache = new Map(),
    base = (hex) => {
      let c = colorCache.get(hex);
      if (!c) colorCache.set(hex, (c = new T.Color(hex)));
      return c;
    };
  const M = new T.Matrix4(),
    qt = new T.Quaternion(),
    qg = new T.Quaternion(),
    P = new T.Vector3(),
    E = new T.Vector3(),
    N = new T.Vector3(),
    Z = new T.Vector3(0, 0, 1),
    Y = new T.Vector3(0, 1, 0),
    cor = new T.Color();
  // Tile instances go straight into growable arrays. drawOrder stores their distance-based visibility thresholds.
  const bloco = (attributes) => ({
    n: 0,
    capacity: 0,
    m: new Float32Array(0),
    c: new Float32Array(0),
    a: attributes.map(([, t]) => new Float32Array(0)),
    attributes,
    drawOrder: [],
    caixa: new T.Box3(),
  });
  const resizeTile = (b, n) => {
    const resizeArray = (v, t) => {
      const w = new Float32Array(n * t);
      w.set(v.length > w.length ? v.subarray(0, w.length) : v);
      return w;
    };
    b.capacity = n;
    b.m = resizeArray(b.m, 16);
    b.c = resizeArray(b.c, 3);
    b.attributes.forEach(([, t], i) => {
      b.a[i] = resizeArray(b.a[i], t);
    });
  };
  // Add the matrix, color, and attributes to the tile of size L that contains (x, z).
  const addInstance = (map, L, x, z, e, c, drawOrder, ...v) => {
    const k = (Math.floor(x / L) + 4096) * 8192 + Math.floor(z / L) + 4096;
    let b = map.get(k);
    if (!b) map.set(k, (b = bloco(map.attributes)));
    const n = b.n++;
    if (n === b.capacity) resizeTile(b, n * 2 || 256);
    b.m.set(e, n * 16);
    b.c[n * 3] = c[0];
    b.c[n * 3 + 1] = c[1];
    b.c[n * 3 + 2] = c[2];
    b.drawOrder.push(drawOrder);
    b.caixa.expandByPoint(P.set(e[12], e[13], e[14]));
    let i = 0;
    b.attributes.forEach(([, t], j) => {
      for (let q = 0; q < t; q++) b.a[j][n * t + q] = v[i++];
    });
  };
  const newTileMap = (...attributes) => Object.assign(new Map(), { attributes }); // Each attribute has a name and item size.
  // Finalize the tiles. An optional index list determines instance order.
  function* finishTiles(forma, tiles, indexOrder, includeDrawOrder) {
    const r = [];
    for (const b of tiles.values()) {
      const n = b.n,
        a = {},
        im = new T.InstancedMesh(forma, null, 0);
      let { m, c } = b,
        atr = b.a;
      resizeTile(b, n);
      m = b.m;
      c = b.c;
      atr = b.a;
      const l = indexOrder?.(b);
      if (l) {
        const M = new Float32Array(n * 16),
          C = new Float32Array(n * 3),
          A = atr.map((v) => new Float32Array(v.length));
        for (let i = 0; i < n; i++) {
          const j = l[i];
          for (let q = 0; q < 16; q++) M[i * 16 + q] = m[j * 16 + q];
          for (let q = 0; q < 3; q++) C[i * 3 + q] = c[j * 3 + q];
          b.attributes.forEach(([, t], k) => {
            for (let q = 0; q < t; q++) A[k][i * t + q] = atr[k][j * t + q];
          });
        }
        m = M;
        c = C;
        atr = A;
      }
      b.attributes.forEach(([k], i) => {
        a[k] = atr[i];
      });
      if (includeDrawOrder) a.aOrdem = Float32Array.from(l, (j, i) => b.drawOrder[j] ?? i / n);
      im.instanceMatrix = new T.InstancedBufferAttribute(m, 16);
      im.count = n;
      im.computeBoundingSphere();
      const e = im.boundingSphere;
      r.push({
        n,
        m,
        c,
        a,
        esfera: [...e.center, e.radius],
        caixa: [...b.caixa.min, ...b.caixa.max],
      });
      yield;
    }
    return r;
  }
  const instanceMatrix = (x, y, z, q, a, b, c) =>
    M.compose(P.set(x, y, z), q, E.set(a, b, c)).elements;
  const tint = (hex, dh, ds, dl) => {
    cor.copy(base(hex)).offsetHSL(dh, ds, dl);
    return [cor.r, cor.g, cor.b];
  };
  // Shuffle deterministically so the start of the list samples the whole tile.
  const shuffle = (R) => (b) => {
    const l = new Int32Array(b.n).map((_, i) => i);
    for (let i = b.n - 1; i > 0; i--) {
      const j = Math.floor(R.n() * (i + 1)),
        a = l[i];
      l[i] = l[j];
      l[j] = a;
    }
    return l;
  };
  const byDrawOrder = (b) =>
    b.drawOrder.map((_, i) => i).sort((i, j) => b.drawOrder[i] - b.drawOrder[j]);

  /* ---------- Canopies, shrubs, hedges, and palms ---------- */
  // Each canopy is a 240-vertex icosahedron. Extract its center and radius, then group it with canopies from the same tree.
  const canopies = [],
    trees = new Map(),
    troncos = D.troncos;
  for (const { nome, pos } of D.plantas) {
    const p = new T.BufferAttribute(pos, 3);
    if (COPAS.includes(nome))
      for (let i = 0; i + 240 <= p.count; i += 240) {
        let x = 0,
          y = 0,
          z = 0,
          r = 0;
        for (let j = i; j < i + 240; j++) {
          x += p.getX(j) / 240;
          y += p.getY(j) / 240;
          z += p.getZ(j) / 240;
        }
        for (let j = i; j < i + 240; j++) r += Math.hypot(p.getX(j) - x, p.getZ(j) - z) / 240;
        const c = { x, y, z, r: r * 1.24, nome, baixo: y < 1.3 };
        canopies.push(c);
        c.i = i;
        c.p = p;
        if (c.baixo) continue;
        let t = 0,
          d = 1e9;
        troncos.forEach(([a, b], k) => {
          const e = Math.hypot(a - x, b + z);
          if (e < d) {
            d = e;
            t = k;
          }
        });
        c.t = t;
        if (!trees.has(t)) trees.set(t, []);
        trees.get(t).push(c);
      }
  }
  function* generateFoliage(R, v) {
    const dens = [0.27, 0.55, 1][v];
    const tiles = newTileMap(['aNormal', 4], ['aLado', 1]),
      miolos = new Map(),
      frondes = newTileMap(['aNormal', 4]);
    const addLeafCard = (x, y, z, n, dir, ao, size, c) => {
      qt.setFromUnitVectors(Z, dir).multiply(qg.setFromAxisAngle(Z, R.n() * 6.283));
      addInstance(
        tiles,
        FOLIAGE_TILE_SIZE,
        x,
        z,
        instanceMatrix(x, y, z, qt, size, size, size),
        c,
        undefined,
        n.x,
        n.y,
        n.z,
        ao,
        R.n() < 0.5 ? 0 : 1,
      );
    };
    for (const { nome, pos } of D.plantas) {
      const p = new T.BufferAttribute(pos, 3);
      yield;
      if (FRONDES.includes(nome))
        for (let i = 0; i + 48 <= p.count; i += 48) {
          // Each frond has four sections, two sides, and six vertices per side. The spine uses the first two vertices of each section.
          const spine = [0, 1, 2, 3].map((j) => new T.Vector3().fromBufferAttribute(p, i + j * 12));
          spine.push(new T.Vector3().fromBufferAttribute(p, i + 37));
          const n = [11, 17, 24][v],
            hueOffset = R.de(-0.02, 0.03);
          for (let j = 0; j < n; j++)
            for (const l of [1, -1]) {
              const u = ((j + 0.6) / n) * 3.98,
                k = Math.floor(u),
                a = spine[k],
                b = spine[k + 1],
                c = a.clone().lerp(b, u - k),
                tg = b.clone().sub(a).normalize(),
                lat = new T.Vector3().crossVectors(tg, Y).normalize().multiplyScalar(l),
                dir = lat
                  .clone()
                  .multiplyScalar(0.9)
                  .addScaledVector(tg, 0.55 + u * 0.12)
                  .addScaledVector(Y, -0.42 - R.n() * 0.2)
                  .normalize(),
                L = (0.35 + 0.75 * Math.sin(Math.min(1, u / 4 + 0.16) * 2.75)) * R.de(0.85, 1.1),
                nz = new T.Vector3().crossVectors(dir, tg).normalize();
              if (nz.y < 0) nz.negate();
              const sideAxis = new T.Vector3().crossVectors(dir, nz);
              M.makeBasis(sideAxis, dir, nz);
              const e = M.elements,
                w = [0.2, 0.14, 0.1][v];
              for (let q = 0; q < 3; q++) {
                e[q] *= w;
                e[4 + q] *= L;
                e[8 + q] *= L;
              }
              e[12] = c.x;
              e[13] = c.y;
              e[14] = c.z;
              addInstance(
                frondes,
                FOLIAGE_TILE_SIZE,
                c.x,
                c.z,
                M.elements,
                tint(nome.split('/')[0], hueOffset + R.de(-0.012, 0.012), 0.06, R.de(-0.03, 0.06)),
                undefined,
                nz.x * 0.6,
                nz.y * 0.6 + 0.4,
                nz.z * 0.6,
                R.n(),
              );
            }
        }
    }
    // Group nearby canopies in the worker so that a single visible tree does not send the entire block's vertices to the GPU.
    for (const { x, y, z, nome, i, p } of canopies) {
      const id = Math.floor(x / 32) * 8192 + Math.floor(z / 32);
      if (!miolos.has(id)) miolos.set(id, { mp: [], mn: [], mc: [] });
      const { mp, mn, mc } = miolos.get(id),
        k = tint(nome === FLOWER_COLOR ? '#4f7f45' : nome, 0, 0.04, 0).map((v) => v * 0.36);
      for (let j = i; j < i + 240; j++) {
        const a = p.getX(j) - x,
          b = p.getY(j) - y,
          d = p.getZ(j) - z,
          l = Math.hypot(a, b, d) || 1;
        mp.push(x + a * 0.84, y + b * 0.84, z + d * 0.84);
        mn.push(a / l, b / l, d / l);
        mc.push(...k);
      }
    }
    for (const c of canopies) {
      yield;
      const siblings = trees.get(c.t) || [c],
        g = c.baixo ? [c] : siblings,
        cx = g.reduce((s, a) => s + a.x, 0) / g.length,
        cz = g.reduce((s, a) => s + a.z, 0) / g.length,
        y0 = Math.min(...g.map((a) => a.y - a.r * 0.8)),
        y1 = Math.max(...g.map((a) => a.y + a.r * 0.8)),
        cy = y0 + (y1 - y0) * 0.35,
        size = c.baixo ? 0.46 : 0.58 + c.r * 0.15,
        n =
          Math.round((4 * Math.PI * c.r * c.r * (c.baixo ? 17 : 14) * dens) / (size * size * 2.2)) +
          6,
        hueOffset = R.de(-0.015, 0.015);
      for (let i = 0; i < n; i++) {
        const v = R.de(c.baixo ? -0.45 : -0.82, 1),
          a = R.n() * 6.283,
          h = Math.sqrt(1 - v * v);
        N.set(Math.cos(a) * h, v, Math.sin(a) * h);
        const f = R.de(0.82, 1.12),
          x = c.x + N.x * c.r * f,
          y = c.y + N.y * c.r * f * 0.82,
          z = c.z + N.z * c.r * f;
        if (y < 0.3) continue;
        if (g.some((b) => b !== c && Math.hypot(x - b.x, (y - b.y) / 0.82, z - b.z) < b.r * 0.78))
          continue; // Skip leaves hidden inside another canopy.
        const dir = N.clone()
            .add(new T.Vector3(R.de(-1, 1), R.de(-0.8, 1), R.de(-1, 1)).multiplyScalar(0.75))
            .normalize(),
          n2 = new T.Vector3(x - cx, (y - cy) * 1.15, z - cz)
            .normalize()
            .multiplyScalar(0.55)
            .addScaledVector(N, 0.65)
            .normalize();
        const alto = (y - y0) / (y1 - y0),
          ao = Math.min(
            1,
            Math.max(
              0,
              0.12 + suave(-0.05, 0.95, alto) * 0.55 + (N.y * 0.5 + 0.5) * 0.3 + (f - 0.95) * 1.1,
            ),
          ),
          isFlower = c.nome === FLOWER_COLOR && R.n() < 0.62;
        addLeafCard(
          x,
          y,
          z,
          n2,
          dir,
          ao,
          size * R.de(0.8, 1.25),
          isFlower
            ? tint(
                R.um(['#d8597f', '#c9487a', '#e07a98']),
                R.de(-0.02, 0.02),
                0.05,
                R.de(-0.03, 0.06),
              )
            : tint(
                c.nome === FLOWER_COLOR ? '#4f7f45' : c.nome,
                hueOffset + R.de(-0.025, 0.012) - alto * 0.012,
                0.07 + R.de(-0.05, 0.06),
                R.de(-0.045, 0.03) + alto * 0.035,
              ),
        );
      }
    }
    for (const [a, b, tipo] of D.cercas)
      if (tipo === 'sebe') {
        yield;
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]),
          ux = (b[0] - a[0]) / L,
          uy = (b[1] - a[1]) / L;
        for (let i = 0, n = L * [20, 42, 75][v]; i < n; i++) {
          const u = R.n() * L,
            topo = R.n() < 0.3,
            l = R.n() < 0.5 ? 1 : -1,
            w = topo ? R.de(-0.45, 0.45) : l * R.de(0.42, 0.52),
            y = topo ? R.de(2.24, 2.36) : R.de(0.35, 2.3),
            x = a[0] + ux * u - uy * w,
            z = -(a[1] + uy * u + ux * w);
          N.set(topo ? 0 : -uy * l, topo ? 1 : 0.25, topo ? 0 : -ux * l).normalize();
          const dir = N.clone()
            .add(new T.Vector3(R.de(-0.6, 0.6), R.de(-0.5, 0.6), R.de(-0.6, 0.6)))
            .normalize();
          addLeafCard(
            x,
            y,
            z,
            N,
            dir,
            0.25 + y / 3.2,
            R.de(0.36, 0.5),
            tint('#4f7d47', R.de(-0.02, 0.015), 0.06, R.de(-0.03, 0.04)),
          );
        }
      }
    // The dark core is a smaller copy of the canopy. Hide the original with layers so GLB export still includes it.
    output.miolos = [];
    for (const { mp, mn, mc } of miolos.values()) {
      output.miolos.push({
        position: new Float32Array(mp),
        normal: new Float32Array(mn),
        color: new Float32Array(mc),
      });
      yield;
    }
    output.folhas = yield* finishTiles(
      G.folha,
      tiles,
      shuffle(sorteio(D.codigo + 'folhasordem')),
      true,
    );
    output.frondes = yield* finishTiles(G.fronde, frondes);
  }

  /* ---------- Ground cover ---------- */
  function* buildGroundMap() {
    // The topmost terrain surface determines grass coverage. Obstacles and buildings clear it.
    const [x0, y0, x1, y1] = D.base,
      W = Math.ceil((x1 - x0) / GROUND_GRID_STEP),
      H = Math.ceil((y1 - y0) / GROUND_GRID_STEP),
      alt = new Float32Array(W * H).fill(-9),
      tipo = new Uint8Array(W * H),
      nomes = Object.keys(GRASS_HEIGHTS),
      ix = (x) => Math.floor((x - x0) / GROUND_GRID_STEP),
      iy = (y) => Math.floor((y - y0) / GROUND_GRID_STEP);
    const tri = (a, b, c, h, t) => {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-6) return;
      const i1 = Math.min(W - 1, ix(Math.max(a[0], b[0], c[0]))),
        j1 = Math.min(H - 1, iy(Math.max(a[1], b[1], c[1]))),
        i0 = Math.max(0, ix(Math.min(a[0], b[0], c[0])));
      for (let j = Math.max(0, iy(Math.min(a[1], b[1], c[1]))); j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = x0 + (i + 0.5) * GROUND_GRID_STEP,
            y = y0 + (j + 0.5) * GROUND_GRID_STEP,
            u = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area,
            v = ((c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0])) / area;
          if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
          const k = j * W + i;
          if (h >= alt[k]) {
            alt[k] = h;
            tipo[k] = t;
          }
        }
    };
    for (const { verde, pos, idx } of D.terreno) {
      const t = nomes.indexOf(verde) + 1,
        n = idx ? idx.length : pos.length / 3,
        v = (i) => {
          i = (idx ? idx[i] : i) * 3;
          return [pos[i], -pos[i + 2], pos[i + 1]];
        };
      yield;
      for (let i = 0; i < n; i += 3) {
        const a = v(i),
          b = v(i + 1),
          c = v(i + 2),
          h = Math.max(a[2], b[2], c[2]);
        if (h < 0.5 && h - Math.min(a[2], b[2], c[2]) < 0.02) tri(a, b, c, h, t);
      }
    }
    const apaga = (a, b, c, d, f) => {
        for (let j = Math.max(0, iy(b)); j <= Math.min(H - 1, iy(d)); j++)
          for (let i = Math.max(0, ix(a)); i <= Math.min(W - 1, ix(c)); i++)
            if (!f || f(x0 + (i + 0.5) * GROUND_GRID_STEP, y0 + (j + 0.5) * GROUND_GRID_STEP))
              tipo[j * W + i] = 0;
      },
      e = 0.12;
    for (const { t, d } of D.solidos)
      if (t === 'caixa') apaga(d[0] - e, d[1] - e, d[2] + e, d[3] + e);
      else if (t === 'circulo')
        apaga(
          d[0] - d[2],
          d[1] - d[2],
          d[0] + d[2],
          d[1] + d[2],
          (x, y) => Math.hypot(x - d[0], y - d[1]) < d[2],
        );
      else {
        const [a, b, c, f, w] = d,
          r = w / 2 + e,
          L = (c - a) ** 2 + (f - b) ** 2 || 1;
        apaga(
          Math.min(a, c) - r,
          Math.min(b, f) - r,
          Math.max(a, c) + r,
          Math.max(b, f) + r,
          (x, y) => {
            const u = Math.min(1, Math.max(0, ((x - a) * (c - a) + (y - b) * (f - b)) / L));
            return Math.hypot(x - a - u * (c - a), y - b - u * (f - b)) < r;
          },
        );
      }
    for (const B of D.construcoes) {
      if (B.c) {
        apaga(B.c[0] - 0.25, B.c[1] - 0.25, B.c[2] + 0.25, B.c[3] + 0.25);
        continue;
      }
      const p = B.p,
        xs = p.map((q) => q[0]),
        ys = p.map((q) => q[1]);
      apaga(
        Math.min(...xs) - 0.3,
        Math.min(...ys) - 0.3,
        Math.max(...xs) + 0.3,
        Math.max(...ys) + 0.3,
        (x, y) => {
          let d = false;
          for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
            const [a, b] = p[i],
              [c, f] = p[j];
            if (b > y !== f > y && x < ((c - a) * (y - b)) / (f - b) + a) d = !d;
          }
          return d;
        },
      );
    }
    const em = (x, y) => {
      const i = ix(x),
        j = iy(y);
      return i < 0 || j < 0 || i >= W || j >= H ? 0 : tipo[j * W + i];
    };
    return {
      x0,
      y0,
      x1,
      y1,
      nomes,
      altura: (x, y) => {
        const i = ix(x),
          j = iy(y);
        return i < 0 || j < 0 || i >= W || j >= H ? -9 : alt[j * W + i];
      },
      em,
      folga: (x, y, r) => em(x, y) && em(x - r, y) && em(x + r, y) && em(x, y - r) && em(x, y + r),
    };
  }
  function* generateGroundCover(R, v) {
    const lowQuality = !v;
    const map = yield* buildGroundMap(),
      tiles = newTileMap(),
      chao = newTileMap(['aLado', 1]),
      stoneTiles = newTileMap(),
      d = [0.4, 0.27, 0.2][v],
      grassColors = ['#7fa556', '#6f9a4c', '#8fae5f', '#a3b066'];
    const addGroundCard = (x, y, h, i, size, c, incl = 0.5) => {
      N.set(R.de(-incl, incl), 1, R.de(-incl, incl)).normalize();
      qt.setFromUnitVectors(Y, N).multiply(qg.setFromAxisAngle(Y, R.n() * 6.283));
      addInstance(
        chao,
        FOLIAGE_TILE_SIZE,
        x,
        -y,
        instanceMatrix(x, h, -y, qt, size, size, size),
        c,
        R.n() * 0.8,
        i,
      );
    };
    const addStone = (x, y, h, s) => {
      qt.setFromAxisAngle(Y, R.n() * 6.283);
      addInstance(
        stoneTiles,
        FOLIAGE_TILE_SIZE,
        x,
        -y,
        instanceMatrix(x, h + s * 0.2, -y, qt, s * R.de(0.8, 1.4), s * 0.6, s),
        tint(R.um(['#a29c90', '#8b8579', '#b9b2a4', '#7d776d']), 0, 0, R.de(-0.05, 0.05)),
        R.n() * 0.8,
      );
    };
    for (let y = map.y0; y < map.y1; y += d) {
      yield;
      for (let x = map.x0; x < map.x1; x += d) {
        if (!map.em(x, y)) continue;
        const X = x + R.n() * d,
          Yy = y + R.n() * d,
          sample = R.n();
        if (!map.folga(X, Yy, 0.13)) continue;
        const h = map.altura(X, Yy),
          m1 = noise(X * 0.22, Yy * 0.22, 1),
          m2 = noise(X * 0.9, Yy * 0.9, 2),
          m3 = noise(X * 0.5, Yy * 0.5, 3),
          grassDensity = suave(0.18, 0.42, m2 * 0.6 + m1 * 0.4);
        if (sample < 0.35 + 0.65 * grassDensity) {
          qt.setFromAxisAngle(Y, R.n() * 6.283);
          const alto = (0.13 + 0.13 * m1 + 0.1 * m2 * m2) * R.de(0.75, 1.2),
            l = [1.7, 1.3, 1.05][v] * R.de(0.85, 1.2),
            i = Math.min(2.999, Math.max(0, m1 * 2.4 + m3 * 1.2 - 0.3)),
            a = grassColors[Math.floor(i)],
            b = grassColors[Math.floor(i) + 1];
          cor
            .copy(base(a))
            .lerp(base(b), i % 1)
            .offsetHSL(R.de(-0.012, 0.012), 0, R.de(-0.035, 0.025));
          addInstance(
            tiles,
            GRASS_TILE_SIZE,
            X,
            -Yy,
            instanceMatrix(X, h - 0.01, -Yy, qt, l, alto, l),
            [cor.r, cor.g, cor.b],
          );
        }
        const k = [2, 1.4, 1][v],
          f = noise(X * 0.35, Yy * 0.35, 7),
          g = noise(X * 0.28, Yy * 0.28, 9),
          s = R.n();
        if (f > 0.66 && s < (f - 0.6) * 0.9 * k) {
          const t = Math.floor(noise(X * 0.12, Yy * 0.12, 11) * 3.99);
          addGroundCard(
            X,
            Yy,
            h + R.de(0.17, 0.3),
            t === 1 || t === 3 ? 1 : 0,
            R.de(0.09, 0.15),
            tint(['#ffffff', '#f2c43c', '#fff4d8', '#c98be0'][t], 0, 0, R.de(-0.04, 0)),
          );
        } else if (g > 0.62 && s < (g - 0.56) * 1.6 * k)
          addGroundCard(
            X,
            Yy,
            h + R.de(0.08, 0.17),
            2,
            R.de(0.09, 0.15),
            tint('#5f9a4a', R.de(-0.02, 0.02), 0, R.de(-0.03, 0.07)),
            0.35,
          );
        else if (s > 1 - 0.006 * k - (1 - grassDensity) * 0.03)
          addStone(X, Yy, h, R.de(0.02, 0.06));
      }
    }
    // Fallen leaves cluster near the trunk, including on sidewalks.
    for (const c of canopies)
      if (!c.baixo)
        for (let i = 0, n = c.r * (lowQuality ? 3 : 9); i < n; i++) {
          const a = R.n() * 6.283,
            r = c.r * 1.5 * Math.sqrt(R.n()),
            x = c.x + Math.cos(a) * r,
            y = -c.z + Math.sin(a) * r,
            h = map.altura(x, y);
          if (h < 0.14 || h > 0.3) continue;
          const v = map.em(x, y);
          addGroundCard(
            x,
            y,
            h + (v ? R.de(0.05, 0.16) : 0.015),
            3,
            R.de(0.1, 0.19),
            tint(
              R.um(['#b98544', '#a4692f', '#c9a14e', '#8c6a3c', '#93984c']),
              0,
              0,
              R.de(-0.05, 0.05),
            ),
            v ? 0.5 : 0.12,
          );
        }
    output.grama = yield* finishTiles(G.grama, tiles, shuffle(R), true);
    output.chao = yield* finishTiles(G.chao, chao, byDrawOrder, true);
    output.pedras = yield* finishTiles(G.pedra, stoneTiles, byDrawOrder, true);
  }

  if (D.parte === 'folhas') yield* generateFoliage(sorteio(D.codigo + 'folhas'), D.v);
  else yield* generateGroundCover(sorteio(D.codigo + 'grama'), D.v);
  return output;
}
export const FONTES = [
  sorteio,
  noise,
  suave,
  formas,
  calcula,
  COPAS,
  FRONDES,
  FLOWER_COLOR,
  GRASS_HEIGHTS,
  GRASS_TILE_SIZE,
  FOLIAGE_TILE_SIZE,
  GROUND_GRID_STEP,
];

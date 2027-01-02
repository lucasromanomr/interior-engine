// Block activity includes moving cars, birds, pigeons, butterflies, and two cats.
// Everything lives in F.grupo and stays out of collision data and the GLB. Ground decals stand in for per-frame shadow updates.
// Simulation coordinates (x, y) become (x, height, -y) in the scene. Animals and vehicles are modeled facing +x.
import { SHADOWS } from '../feature-flags.js';

const ROUTE_STEP = 0.5,
  CAR_COUNT = 5,
  WHEEL_RADIUS = 0.33,
  PIGEON_COUNT = 18,
  FLOCK_SIZE = 40,
  BUTTERFLY_COUNT = 16,
  TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)),
  randomBetween = (a = 0, b = 1) => a + Math.random() * (b - a),
  wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/* Geometry */
// Combine vertex-colored shapes into a single mesh.
class GeometryBuilder {
  constructor(T) {
    this.T = T;
    this.p = [];
    this.n = [];
    this.c = [];
    this.a = [];
  }
  addGeometry(g, color = '#fff', m, asa = 0) {
    const T = this.T;
    if (m) g.applyMatrix4(m);
    const q = g.index ? g.toNonIndexed() : g,
      P = q.attributes.position,
      N = q.attributes.normal,
      c = new T.Color(),
      f = typeof color === 'function' ? color : (c.set(color), () => c);
    for (let i = 0; i < P.count; i++) {
      this.p.push(P.getX(i), P.getY(i), P.getZ(i));
      this.n.push(N.getX(i), N.getY(i), N.getZ(i));
      const k = f(P.getX(i), P.getY(i), P.getZ(i));
      this.c.push(k.r, k.g, k.b);
      this.a.push(asa ? Math.abs(P.getZ(i)) : 0);
    }
    return this;
  }
  addSphere(x, y, z, a, b, c, color, n = 12) {
    return this.addGeometry(
      new this.T.SphereGeometry(1, n, Math.ceil(n * 0.7)),
      color,
      new this.T.Matrix4().makeTranslation(x, y, z).scale(new this.T.Vector3(a, b, c)),
    );
  }
  caixa(x, y, z, a, b, c, color) {
    return this.addGeometry(
      new this.T.BoxGeometry(a, b, c),
      color,
      new this.T.Matrix4().makeTranslation(x, y, z),
    );
  }
  // Smooth the normals within each strip between point rings.
  addRings(l, color, quais, fecha = false) {
    const T = this.T,
      g = new T.BufferGeometry(),
      p = l.flat(2),
      n = l[0].length,
      ix = [];
    for (let i = 0; i + 1 < l.length; i++)
      for (let j = 0; j < n; j++) {
        if (quais && !quais(j)) continue;
        const a = i * n + j,
          b = i * n + ((j + 1) % n);
        ix.push(a, b, b + n, a, b + n, a + n);
      }
    if (fecha)
      for (const i of fecha === 'topo' ? [l.length - 1] : [0, l.length - 1]) {
        const o = p.length / 3;
        p.push(...l[i].flat());
        for (let j = 1; j + 1 < n; j++) ix.push(o, o + (i ? j : j + 1), o + (i ? j + 1 : j));
      }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    return this.addGeometry(g, color);
  }
  tri(l, color, asa) {
    const g = new this.T.BufferGeometry();
    g.setAttribute('position', new this.T.Float32BufferAttribute(l.flat(), 3));
    g.computeVertexNormals();
    return this.addGeometry(g, color, null, asa);
  }
  finish() {
    const T = this.T,
      g = new T.BufferGeometry(),
      f = (n, a, k) => g.setAttribute(n, new T.Float32BufferAttribute(a, k));
    f('position', this.p, 3);
    f('normal', this.n, 3);
    f('color', this.c, 3);
    f('asa', this.a, 1);
    return g;
  }
}
function buildCarGeometry(T) {
  const bodywork = new GeometryBuilder(T),
    glass = new GeometryBuilder(T),
    trim = new GeometryBuilder(T),
    frontLights = new GeometryBuilder(T),
    rearLights = new GeometryBuilder(T),
    wheels = new GeometryBuilder(T);
  // Build the car body in lengthwise sections with rounded bumpers and beveled shoulders.
  const bodySection = ([x, w, b, t]) => {
    const m = [
      [0.8, b],
      [0.95, b + 0.07],
      [0.985, b + (t - b) * 0.36],
      [1, t - 0.16],
      [0.93, t - 0.045],
      [0.8, t - 0.008],
      [0.35, t + 0.012],
    ].map(([k, y]) => [k * w, y]);
    return [
      ...m.map(([z, y]) => [x, y, z]),
      ...m
        .slice()
        .reverse()
        .map(([z, y]) => [x, y, -z]),
    ].reverse();
  };
  bodywork.addRings(
    [
      [-2.13, 0.6, 0.44, 0.8],
      [-2.09, 0.72, 0.34, 0.88],
      [-1.97, 0.81, 0.28, 0.94],
      [-1.6, 0.87, 0.25, 0.965],
      [-1, 0.865, 0.26, 0.955],
      [0.65, 0.865, 0.26, 0.94],
      [1.3, 0.88, 0.25, 0.9],
      [1.72, 0.84, 0.27, 0.825],
      [1.97, 0.77, 0.3, 0.75],
      [2.08, 0.68, 0.35, 0.67],
      [2.12, 0.56, 0.42, 0.6],
    ].map(bodySection),
    '#fff',
    null,
    true,
  );
  // Build the cabin from rings in plan view, with painted pillars at the corners and glass on the sides.
  const cabinRing = (y, x0, x1, w, r) => {
    const s = [],
      k = 0.7071,
      m0 = x0 + (x1 - x0) * 0.47,
      m1 = m0 + 0.085;
    for (const [x, z] of [
      [x1 - r, w],
      [m1, w],
      [m0, w],
      [x0 + r, w],
      [x0 + r * (1 - k), w - r * (1 - k)],
      [x0, w - r],
      [x0, r - w],
      [x0 + r * (1 - k), -w + r * (1 - k)],
      [x0 + r, -w],
      [m0, -w],
      [m1, -w],
      [x1 - r, -w],
      [x1 - r * (1 - k), -w + r * (1 - k)],
      [x1, r - w],
      [x1, w - r],
      [x1 - r * (1 - k), w - r * (1 - k)],
    ])
      s.push([x, y, z]);
    return s.reverse();
  };
  const beltline = cabinRing(0.9, -1.74, 1.07, 0.775, 0.14),
    glassBase = cabinRing(0.985, -1.65, 0.94, 0.751, 0.135),
    roofline = cabinRing(1.36, -1.19, 0.23, 0.625, 0.12),
    glassBottom = new T.Color('#2c363e'),
    glassTop = new T.Color('#4c606d'),
    paneColor = new T.Color();
  const isPane = (j) => {
    const a = glassBase[j],
      b = glassBase[(j + 1) % glassBase.length];
    return Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.3;
  };
  glass.addRings(
    [glassBase, roofline],
    (x, y) => paneColor.copy(glassBottom).lerp(glassTop, clamp((y - 0.985) / 0.375, 0, 1)),
    isPane,
  );
  bodywork.addRings([beltline, glassBase], '#fff');
  bodywork.addRings([glassBase, roofline], '#fff', (j) => !isPane(j));
  bodywork.addRings([roofline, cabinRing(1.435, -1.09, 0.15, 0.55, 0.12)], '#fff', null, 'topo');
  const lensBright = new T.Color('#ffffff'),
    lensShade = new T.Color('#8e8984'),
    lensColor = new T.Color();
  for (const s of [-1, 1]) {
    bodywork.addSphere(0.72, 0.99, s * 0.88, 0.105, 0.048, 0.115, '#fff', 6);
    trim.caixa(0.72, 0.955, s * 0.852, 0.075, 0.055, 0.12, '#1d1f21');
    trim.caixa(0, 0.305, s * 0.843, 1.87, 0.11, 0.06, '#1d1f21');
    for (const x of [-1.3, 1.3]) {
      // A recessed dark backing and a slim upper lip suggest a wheel opening without cutting the shell.
      trim.addGeometry(
        new T.CircleGeometry(0.368, 16).rotateY(s < 0 ? Math.PI : 0),
        '#17191b',
        new T.Matrix4().makeTranslation(x, WHEEL_RADIUS, s * 0.887),
      );
      trim.addGeometry(
        new T.RingGeometry(0.355, 0.39, 10, 1, 0, Math.PI).rotateY(s < 0 ? Math.PI : 0),
        '#262a2e',
        new T.Matrix4().makeTranslation(x, WHEEL_RADIUS, s * 0.89),
      );
    }
    trim.addSphere(2.045, 0.642, s * 0.545, 0.105, 0.069, 0.219, '#262a2e', 6);
    frontLights.addSphere(2.065, 0.646, s * 0.545, 0.1, 0.051, 0.195, '#fff', 8);
    trim.addSphere(-2.064, 0.765, s * 0.55, 0.093, 0.073, 0.219, '#262a2e', 6);
    rearLights.addSphere(
      -2.083,
      0.769,
      s * 0.55,
      0.089,
      0.053,
      0.194,
      (x, y) => lensColor.copy(lensShade).lerp(lensBright, clamp((y - 0.73) / 0.065, 0, 1)),
      8,
    );
    for (const x of [-0.4, 0.45]) trim.caixa(x, 0.782, s * 0.866, 0.15, 0.023, 0.022, '#b9bdc0');
  }
  trim
    .caixa(2.105, 0.522, 0, 0.08, 0.106, 0.95, '#1d1f21')
    .caixa(2.149, 0.55, 0, 0.012, 0.017, 0.86, '#787e81')
    .caixa(-2.11, 0.473, 0, 0.065, 0.105, 0.93, '#1d1f21')
    .caixa(2.151, 0.481, 0, 0.012, 0.091, 0.33, '#e8e8e2')
    .caixa(-2.14, 0.606, 0, 0.012, 0.087, 0.36, '#e8e8e2');
  wheels.addGeometry(
    new T.LatheGeometry(
      [
        [0.218, -0.108],
        [0.28, -0.108],
        [WHEEL_RADIUS, -0.075],
        [WHEEL_RADIUS, 0.075],
        [0.28, 0.108],
        [0.218, 0.108],
      ].map(([r, z]) => new T.Vector2(r, z)),
      12,
    ).rotateX(Math.PI / 2),
    '#1d1f21',
  );
  for (const s of [-1, 1]) {
    const face = (g, z, color) =>
      wheels.addGeometry(
        g.rotateY(s < 0 ? Math.PI : 0),
        color,
        new T.Matrix4().makeTranslation(0, 0, s * z),
      );
    face(new T.CircleGeometry(0.219, 12), 0.109, '#393d41');
    face(new T.RingGeometry(0.18, 0.22, 12), 0.114, '#b9bdc0');
    face(new T.CircleGeometry(0.063, 8), 0.116, '#b9bdc0');
    for (let i = 0; i < 5; i++) {
      const spoke = new T.PlaneGeometry(0.049, 0.132).translate(0, 0.117, 0).rotateZ((i * TAU) / 5);
      face(spoke, 0.114, '#b9bdc0');
    }
  }
  return {
    bodywork: bodywork.finish(),
    glass: glass.finish(),
    trim: trim.finish(),
    frontLights: frontLights.finish(),
    rearLights: rearLights.finish(),
    wheels: wheels.finish(),
  };
}
// The bird has a one-meter wingspan before instance scaling.
function createBird(T) {
  const f = new GeometryBuilder(T),
    P = '#e8e8ea';
  f.addSphere(0, 0, 0, 0.2, 0.075, 0.075, P, 8)
    .addSphere(0.19, 0.06, 0, 0.06, 0.055, 0.05, '#b9bcc6', 8)
    .tri(
      [
        [0.24, 0.07, 0],
        [0.31, 0.045, 0.012],
        [0.24, 0.04, 0],
        [0.24, 0.07, 0],
        [0.24, 0.04, 0],
        [0.31, 0.045, -0.012],
      ],
      '#c98f4a',
    )
    .tri(
      [
        [-0.14, 0.03, 0],
        [-0.36, 0.02, -0.075],
        [-0.36, 0.02, 0.075],
      ],
      '#9a9da8',
    );
  for (const s of [-1, 1])
    f.tri(
      [
        [0.1, 0.03, 0.04 * s],
        [-0.1, 0.03, 0.04 * s],
        [0.09, 0.03, 0.26 * s],
        [-0.1, 0.03, 0.04 * s],
        [-0.09, 0.03, 0.26 * s],
        [0.09, 0.03, 0.26 * s],
      ],
      P,
      1,
    ).tri(
      [
        [0.09, 0.03, 0.26 * s],
        [-0.09, 0.03, 0.26 * s],
        [-0.07, 0.03, 0.5 * s],
      ],
      '#8f929c',
      1,
    );
  return f.finish();
}
function createButterfly(T) {
  const f = new GeometryBuilder(T);
  f.addSphere(0, 0, 0, 0.3, 0.04, 0.04, '#2c2622', 6);
  for (const s of [-1, 1])
    f.tri(
      [
        [0.12, 0, 0.02 * s],
        [0.38, 0, 0.42 * s],
        [0.02, 0, 0.5 * s],
        [0.12, 0, 0.02 * s],
        [0.02, 0, 0.5 * s],
        [-0.02, 0, 0.02 * s],
      ],
      '#fff',
      1,
    ).tri(
      [
        [0, 0, 0.02 * s],
        [-0.05, 0, 0.42 * s],
        [-0.36, 0, 0.3 * s],
        [0, 0, 0.02 * s],
        [-0.36, 0, 0.3 * s],
        [-0.16, 0, 0.02 * s],
      ],
      '#d8d0c4',
      1,
    );
  return f.finish();
}
function createCat(T, [fur, lightFur, stripe], mat, eyeColor) {
  const c = [fur, lightFur, stripe].map((x) => new T.Color(x)),
    g = new T.Group(),
    tronco = new T.Group(),
    listra = (x, y) => (y < 0.145 ? c[1] : Math.sin(x * 62) > 0.55 && y > 0.19 ? c[2] : c[0]),
    malha = (f) => new T.Mesh(f.finish(), mat);
  const corpo = malha(
    new GeometryBuilder(T)
      .addSphere(0.13, 0, 0, 0.2, 0.088, 0.08, (x, y) => listra(x, y + 0.195), 16)
      .addSphere(
        0.24,
        0.012,
        0,
        0.095,
        0.095,
        0.076,
        (x, y) => (x > 0.28 && y < 0.03 ? c[1] : c[0]),
        14,
      )
      .addSphere(0, 0, 0, 0.115, 0.1, 0.09, (x, y) => listra(x, y + 0.195), 14),
  );
  const cab = new GeometryBuilder(T)
    .addSphere(
      0,
      0,
      0,
      0.088,
      0.08,
      0.092,
      (x, y) => (y > 0.035 && Math.abs(Math.sin(x * 70)) > 0.75 ? c[2] : c[0]),
      16,
    )
    .addSphere(0.066, -0.026, 0, 0.04, 0.03, 0.045, c1(c[1]), 10)
    .addSphere(0.103, -0.012, 0, 0.01, 0.008, 0.013, '#d98a86', 6);
  for (const s of [-1, 1])
    cab
      .addGeometry(
        new T.ConeGeometry(0.036, 0.078, 8),
        fur,
        new T.Matrix4()
          .makeTranslation(-0.005, 0.085, s * 0.055)
          .multiply(new T.Matrix4().makeRotationX(s * 0.28)),
      )
      .addGeometry(
        new T.ConeGeometry(0.02, 0.05, 6),
        '#e0a59c',
        new T.Matrix4()
          .makeTranslation(0.013, 0.083, s * 0.055)
          .multiply(new T.Matrix4().makeRotationX(s * 0.28)),
      )
      .addSphere(0.074, 0.014, s * 0.04, 0.017, 0.021, 0.019, eyeColor, 8)
      .addSphere(0.087, 0.014, s * 0.042, 0.007, 0.015, 0.008, '#101214', 6);
  const cabeca = malha(cab),
    curva = new T.CatmullRomCurve3(
      [
        [0, 0, 0],
        [-0.09, 0.02, 0],
        [-0.16, 0.1, 0],
        [-0.18, 0.2, 0],
        [-0.15, 0.27, 0],
      ].map((p) => new T.Vector3(...p)),
    ),
    rabo = malha(
      new GeometryBuilder(T)
        .addGeometry(new T.TubeGeometry(curva, 14, 0.02, 7), (x, y) =>
          y > 0.22 ? c[1] : Math.sin(y * 90) > 0.5 ? c[2] : c[0],
        )
        .addSphere(-0.15, 0.27, 0, 0.02, 0.022, 0.02, lightFur, 6),
    );
  const gp = new GeometryBuilder(T)
      .addGeometry(
        new T.CylinderGeometry(0.03, 0.022, 0.17, 8),
        fur,
        new T.Matrix4().makeTranslation(0, -0.085, 0),
      )
      .addSphere(0.012, -0.172, 0, 0.034, 0.02, 0.026, lightFur, 8)
      .finish(),
    pernas = [
      [0.25, 0.045],
      [0.25, -0.045],
      [-0.01, 0.052],
      [-0.01, -0.052],
    ].map(([x, z]) => {
      const m = new T.Mesh(gp, mat);
      m.userData = { x, z };
      g.add(m);
      return m;
    });
  cabeca.position.set(0.335, 0.11, 0);
  rabo.position.set(-0.1, 0.03, 0);
  tronco.add(corpo, cabeca, rabo);
  g.add(tronco);
  return { g, tronco, cabeca, rabo, pernas, senta: 0, olha: 0, fase: 0 };
  function c1(k) {
    return () => k;
  }
}

export function cria(F) {
  const { T, S, Q, PISO, u } = F,
    activityGroup = new T.Group(),
    carGroup = new T.Group(),
    animalGroup = new T.Group();
  activityGroup.name = 'vida';
  activityGroup.add(carGroup, animalGroup);
  F.grupo.add(activityGroup);
  const aux = new T.Object3D(),
    scratchColor = new T.Color();
  aux.rotation.order = 'YZX';
  const inst = (g, m, n, pai) => {
    const o = new T.InstancedMesh(g, m, n);
    o.frustumCulled = false;
    o.instanceMatrix.setUsage(T.DynamicDrawUsage);
    pai.add(o);
    return o;
  };
  const onde = new T.Vector3(),
    emitEvent = (name, x, y, z, d) => {
      onde2.set(x, y, z);
      F.visivel?.cena(onde2, onde2);
      d.x = onde2.x;
      d.y = onde2.y;
      d.z = onde2.z;
      F.emite(name, d);
    },
    onde2 = new T.Vector3();
  let miudo = 99; // Events use scene coordinates. Convert them from city-block coordinates here.
  let activeCars = CAR_COUNT,
    activePigeons = PIGEON_COUNT,
    activeFlockSize = FLOCK_SIZE,
    activeButterflies = BUTTERFLY_COUNT,
    activeCats = 2,
    solidos = null,
    par = 0;

  /* Ground heights and free space */
  const insideRectangle = (x, y, [a, b, c, d], f = 0) =>
      x > a - f && x < c + f && y > b - f && y < d + f,
    insidePolygon = (x, y, p) => {
      let d = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++)
        if (
          p[i][1] > y !== p[j][1] > y &&
          x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]
        )
          d = !d;
      return d;
    };
  const groundHeightAt = (x, y) =>
    Q.gramados.some((r) => insideRectangle(x, y, r)) ||
    Q.quadras.some((r) => insideRectangle(x, y, r))
      ? PISO + 0.1
      : Q.lotes.some((l) => insidePolygon(x, y, l.p))
        ? PISO + 0.05
        : insidePolygon(x, y, Q.guia) || Q.calcadas.some((r) => insideRectangle(x, y, r))
          ? PISO + 0.012
          : 0;
  const buildingBounds = [
    ...Q.predios.map((b) => [
      Math.min(...b.p.map((p) => p[0])),
      Math.min(...b.p.map((p) => p[1])),
      Math.max(...b.p.map((p) => p[0])),
      Math.max(...b.p.map((p) => p[1])),
    ]),
    ...Q.baixos.map((b) => b.c),
  ];
  const isClear = (x, y, r = 0.3) => {
    if (
      buildingBounds.some((b) => insideRectangle(x, y, b, r + 1.2)) ||
      Q.piscinas.some((b) => insideRectangle(x, y, b, r + 0.4))
    )
      return false;
    for (const s of S.solidos || []) {
      const d = s.d;
      if (
        s.t === 'circulo'
          ? Math.hypot(x - d[0], y - d[1]) < d[2] + r
          : s.t === 'caixa'
            ? insideRectangle(x, y, d, r)
            : (() => {
                const X = d[2] - d[0],
                  Y = d[3] - d[1],
                  k = clamp(((x - d[0]) * X + (y - d[1]) * Y) / (X * X + Y * Y || 1), 0, 1);
                return Math.hypot(x - d[0] - X * k, y - d[1] - Y * k) < d[4] / 2 + r;
              })()
      )
        return false;
    }
    return true;
  };

  /* The one-way driving route loops around the block and avoids parked cars */
  let route = null;
  const ROUTE_CORNERS = [
    [-68.3, -56.3],
    [78.9, -56.3],
    [78.9, 71.5],
    [-69.9, 71.5],
    [-69.9, -31],
  ];
  function buildRoute() {
    const cru = [],
      N = ROUTE_CORNERS.length;
    for (let i = 0; i < N; i++) {
      const a = ROUTE_CORNERS[(i + N - 1) % N],
        b = ROUTE_CORNERS[i],
        c = ROUTE_CORNERS[(i + 1) % N],
        la = Math.hypot(a[0] - b[0], a[1] - b[1]),
        lc = Math.hypot(c[0] - b[0], c[1] - b[1]),
        r = i === 4 ? 5 : 7.5,
        p = [b[0] + ((a[0] - b[0]) / la) * r, b[1] + ((a[1] - b[1]) / la) * r],
        q = [b[0] + ((c[0] - b[0]) / lc) * r, b[1] + ((c[1] - b[1]) / lc) * r];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12,
          m = 1 - t,
          f = 0.28;
        const e = [b[0] + (p[0] - b[0]) * f, b[1] + (p[1] - b[1]) * f],
          g = [b[0] + (q[0] - b[0]) * f, b[1] + (q[1] - b[1]) * f];
        cru.push(
          [0, 1].map(
            (j) =>
              m * m * m * p[j] + 3 * m * m * t * e[j] + 3 * m * t * t * g[j] + t * t * t * q[j],
          ),
        );
      }
    }
    const resampleRoute = (l) => {
      const s = [0];
      for (let i = 0; i < l.length; i++) {
        const b = l[(i + 1) % l.length];
        s.push(s[i] + Math.hypot(b[0] - l[i][0], b[1] - l[i][1]));
      }
      const L = s[l.length],
        n = Math.round(L / ROUTE_STEP),
        o = [];
      for (let i = 0, k = 0; i < n; i++) {
        const d = (i * L) / n;
        while (s[k + 1] < d) k++;
        const t = (d - s[k]) / (s[k + 1] - s[k] || 1),
          a = l[k],
          b = l[(k + 1) % l.length];
        o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      return { p: o, L, n, ds: L / n };
    };
    const b = resampleRoute(cru),
      n = b.n,
      nor = b.p.map((_, i) => {
        const a = b.p[(i + n - 1) % n],
          c = b.p[(i + 1) % n],
          l = Math.hypot(c[0] - a[0], c[1] - a[1]);
        return [-(c[1] - a[1]) / l, (c[0] - a[0]) / l];
      }),
      lim = b.p.map(() => [-9, 9]);
    for (const s of S.solidos || [])
      if (s.que === 'carro')
        b.p.forEach((p, i) => {
          const dx = s.x - p[0],
            dy = s.y - p[1],
            [nx, ny] = nor[i],
            lat = dx * nx + dy * ny,
            lon = dx * ny - dy * nx;
          if (Math.abs(lon) < s.L + 2.9 && Math.abs(lat) < 6) {
            if (lat > 0) lim[i][1] = Math.min(lim[i][1], lat - 2.08);
            else lim[i][0] = Math.max(lim[i][0], lat + 2.08);
          }
        });
    let o = new Float32Array(n);
    for (let k = 0; k < 260; k++) {
      const q = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const v =
            ((o[(i + n - 1) % n] + o[(i + 1) % n] + o[(i + n - 4) % n] + o[(i + 4) % n]) / 4) *
            0.997,
          [a, c] = lim[i];
        q[i] = a > c ? (a + c) / 2 : clamp(v, a, c);
      }
      o = q;
    }
    const R = resampleRoute(b.p.map((p, i) => [p[0] + nor[i][0] * o[i], p[1] + nor[i][1] * o[i]])),
      m = R.n,
      em = (i) => R.p[((i % m) + m) % m];
    R.v = R.p.map((_, i) => {
      const a = em(i - 4),
        c = em(i),
        d = em(i + 4),
        k =
          Math.abs(
            wrapAngle(Math.atan2(d[1] - c[1], d[0] - c[0]) - Math.atan2(c[1] - a[1], c[0] - a[0])),
          ) /
          (4 * R.ds);
      return Math.min(8, Math.sqrt(2.6 / (k + 1e-4)));
    });
    for (let i = 2 * m; i--;) {
      const k = i % m;
      R.v[k] = Math.min(R.v[k], Math.sqrt(R.v[(k + 1) % m] ** 2 + 2 * 1.8 * R.ds));
    }
    R.faixas = Q.pedestres
      .map((r) => {
        const i = R.p.findIndex(
          (p, i) => insideRectangle(...p, r) && !insideRectangle(...em(i - 1), r),
        );
        return { r, s: i * R.ds };
      })
      .filter((f) => f.s >= 0);
    return R;
  }
  const positionAt = (s, o) => {
    const R = route,
      f = (((s % R.L) + R.L) % R.L) / R.ds,
      i = Math.floor(f) % R.n,
      t = f - Math.floor(f),
      a = R.p[i],
      b = R.p[(i + 1) % R.n];
    o[0] = a[0] + (b[0] - a[0]) * t;
    o[1] = a[1] + (b[1] - a[1]) * t;
    return o;
  };

  const G = buildCarGeometry(T),
    paintMaterial = new T.MeshStandardMaterial({
      roughness: 0.27,
      metalness: 0.18,
    }),
    trimMaterial = new T.MeshStandardMaterial({ roughness: 0.7, vertexColors: true }),
    glass = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.15 }),
    lampMaterial = new T.MeshBasicMaterial({ vertexColors: true });
  const bodywork = inst(G.bodywork, paintMaterial, CAR_COUNT, carGroup),
    vid = inst(G.glass, glass, CAR_COUNT, carGroup),
    esc = inst(G.trim, trimMaterial, CAR_COUNT, carGroup),
    farol = inst(G.frontLights, lampMaterial, CAR_COUNT, carGroup),
    lanterna = inst(G.rearLights, lampMaterial, CAR_COUNT, carGroup),
    rodas = inst(G.wheels, trimMaterial, CAR_COUNT * 4, carGroup),
    carBodyMeshes = [bodywork, vid, esc, farol, lanterna],
    headlightOff = new T.Color('#f3efdc'),
    headlightOn = new T.Color(5, 4.5, 3.6),
    taillightOff = new T.Color('#a32b28'),
    brakeLightOn = new T.Color(3.6, 0.2, 0.13);
  ['#b8402f', '#e9e6dd', '#3d6a86', '#d2a03c', '#5b6a5a', '#8c9196']
    .slice(0, CAR_COUNT)
    .forEach((c, i) => {
      bodywork.setColorAt(i, scratchColor.set(c));
      farol.setColorAt(i, headlightOff);
      lanterna.setColorAt(i, taillightOff);
    });
  farol.instanceColor.setUsage(T.DynamicDrawUsage);
  lanterna.instanceColor.setUsage(T.DynamicDrawUsage);
  // Draw shadow decals and headlight beams on canvas.
  const drawTexture = (l, a, f) => {
    const c = document.createElement('canvas');
    c.width = l;
    c.height = a;
    f(c.getContext('2d'));
    return new T.CanvasTexture(c);
  };
  const shadowTexture = drawTexture(64, 64, (g) => {
    const d = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    d.addColorStop(0, '#fff');
    d.addColorStop(0.55, '#bbb');
    d.addColorStop(0.8, '#444');
    d.addColorStop(1, '#000');
    g.fillStyle = d;
    g.fillRect(0, 0, 64, 64);
  });
  const headlightTexture = drawTexture(128, 64, (g) => {
    const I = g.createImageData(128, 64);
    for (let y = 0; y < 64; y++)
      for (let x = 0; x < 128; x++) {
        const k = x / 127,
          w = (y - 31.5) / 32,
          L = 0.28 + k * 0.62;
        let v = 0;
        for (const s of [-1, 1]) {
          const q = (w - s * 0.2 * (1 - k * 0.4)) / (L * 0.75);
          v += Math.exp(-q * q * 5);
        }
        v *= Math.min(1, k * 7) * (1 - k) ** 1.6 * clamp((1 - Math.abs(w)) * 4, 0, 1);
        I.data.set([v * 210, v * 210, v * 210, 255], (y * 128 + x) * 4);
      }
    g.putImageData(I, 0, 0);
  });
  const groundQuad = new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    shadowDecals = inst(
      groundQuad,
      new T.MeshBasicMaterial({
        color: '#0b0d12',
        alphaMap: shadowTexture,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      CAR_COUNT + PIGEON_COUNT + 2,
      activityGroup,
    );
  shadowDecals.renderOrder = 2;
  shadowDecals.visible = SHADOWS;
  const headlightBeams = inst(
    groundQuad,
    new T.MeshBasicMaterial({
      color: '#ffe2b0',
      map: headlightTexture,
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    }),
    CAR_COUNT,
    carGroup,
  );
  headlightBeams.renderOrder = 3;
  const cars = Array.from({ length: CAR_COUNT }, (_, i) => ({
      s: 0,
      v: 5,
      a: 0,
      pitch: 0,
      vp: 0,
      rola: 0,
      roda: 0,
      wheelOriginValid: false,
      brakeGlow: 0,
      alto: [1, 1.09, 0.98, 1.02, 1.12][i % 5],
      x: 0,
      y: 0,
      g: 0,
      aviso: Math.random() * 0.25,
      fumo: 0,
      parado: 0,
      freio: false,
    })),
    pa = [0, 0],
    pb = [0, 0];
  const initializeCars = () => {
    const n = activeCars;
    cars.forEach((c, i) => {
      c.s = 20 + (i * route.L) / n;
      c.v = 5;
      c.wheelOriginValid = false;
    });
  };
  let shadowCount = 0;
  const addShadow = (x, h, y, g, a, b) => {
    aux.position.set(x, h, -y);
    aux.rotation.set(0, g, 0);
    aux.scale.set(a, 1, b);
    aux.updateMatrix();
    shadowDecals.setMatrixAt(shadowCount++, aux.matrix);
  };
  function updateCars(dt, E) {
    const R = route,
      L = R.L,
      noite = u.uNoite.value,
      aceso = Math.max(clamp(noite * 1.6 - 0.3, 0, 1), u.uChuva.value * 0.6),
      jx = E ? E.x : 0,
      jy = E ? -E.z : 0,
      naRua = E && !S.dentro && E.y < 1.6;
    for (let i = 0; i < activeCars; i++) {
      const c = cars[i];
      let folga = 1e3;
      for (let j = 0; j < activeCars; j++)
        if (j !== i) {
          const d = (((cars[j].s - c.s) % L) + L) % L;
          folga = Math.min(folga, d - 6);
        }
      if (naRua) {
        for (let d = 0; d < 19; d += 1) {
          positionAt(c.s + d, pa);
          if (Math.hypot(pa[0] - jx, pa[1] - jy) < 1.75) {
            folga = Math.min(folga, d - 4.2);
            break;
          }
        }
        for (const f of R.faixas)
          if (insideRectangle(jx, jy, f.r, 0.9)) {
            const d = (((f.s - c.s) % L) + L) % L;
            if (d > 2 && d < 40) folga = Math.min(folga, d - 3.3);
          }
      }
      const k = Math.floor(((c.s + 1) % L) / R.ds) % R.n,
        quer = Math.min(R.v[k], folga <= 0.05 ? 0 : Math.sqrt(2 * 2.6 * folga)),
        arranca = c.v < 0.3 && quer > 1,
        alvo = clamp((quer - c.v) / Math.max(dt, 0.12), folga < 1 ? -9 : -5.5, 1.9);
      c.a += (alvo - c.a) * Math.min(1, dt * 9);
      c.v = Math.max(0, c.v + c.a * dt);
      if (quer === 0 && c.v < 0.12) {
        c.v = 0;
        c.a = Math.max(c.a, 0) * 0.5;
      }
      if (folga < -0.4) c.v = 0;
      const routeTravel = c.v * dt;
      c.s = (c.s + routeTravel) % L;
      positionAt(c.s + 1.3, pa);
      positionAt(c.s - 1.3, pb);
      const g = Math.atan2(pa[1] - pb[1], pa[0] - pb[0]),
        curva = wrapAngle(g - c.g) / Math.max(dt, 0.001),
        x = (pa[0] + pb[0]) / 2,
        y = (pa[1] + pb[1]) / 2;
      // Follow the rendered center through bends and across the loop seam. A route rebuild or
      // quality change can relocate a car, so use only this frame's route step after a reset.
      if (routeTravel > 0) {
        const travel = c.wheelOriginValid ? Math.hypot(x - c.x, y - c.y) : routeTravel;
        c.roda = (c.roda - travel / WHEEL_RADIUS) % TAU;
      }
      c.wheelOriginValid = true;
      c.g = g;
      c.x = x;
      c.y = y;
      // Acceleration drives a damped suspension spring.
      const pux = clamp(c.a, -6, 3) * 0.0105;
      c.vp += ((pux - c.pitch) * 95 - c.vp * 9) * dt;
      c.pitch += c.vp * dt;
      c.rola += (clamp(curva * c.v * 0.008, -0.05, 0.05) - c.rola) * Math.min(1, dt * 5);
      c.freio = c.a < -0.7 || c.v < 0.05;
      c.brakeGlow += ((c.freio ? 1 : 0) - c.brakeGlow) * Math.min(1, dt * (c.freio ? 22 : 9));
      const cs = Math.cos(g),
        sn = Math.sin(g);
      if ((c.fumo -= dt) < 0 && ((c.a < -3.4 && c.v > 1.5) || (arranca && c.parado > 1))) {
        c.fumo = 0.28;
        const t = arranca ? -1.3 : 1.3;
        emitEvent('pneu', c.x + cs * t, 0.02, -(c.y + sn * t), { forca: arranca ? 0.5 : 0.8 });
      }
      c.parado = c.v < 0.1 ? c.parado + dt : 0;
      if ((c.aviso -= dt) < 0) {
        c.aviso = 0.27;
        emitEvent('carro', c.x, 0.5, -c.y, { vel: c.v, id: i });
      }
      aux.position.set(c.x, 0, -c.y);
      aux.rotation.set(c.rola, g, c.pitch);
      aux.scale.set(1, c.alto, 1);
      aux.updateMatrix();
      for (const m of carBodyMeshes) m.setMatrixAt(i, aux.matrix);
      const vira = clamp((curva * 2.6) / Math.max(2, c.v), -0.5, 0.5);
      aux.scale.set(1, 1, 1);
      for (let w = 0; w < 4; w++) {
        const X = w < 2 ? 1.3 : -1.3,
          Z = w % 2 ? 0.79 : -0.79;
        aux.position.set(c.x + cs * X + sn * Z, WHEEL_RADIUS, -(c.y + sn * X - cs * Z));
        aux.rotation.set(0, g + (w < 2 ? vira : 0), c.roda);
        aux.updateMatrix();
        rodas.setMatrixAt(i * 4 + w, aux.matrix);
      }
      farol.setColorAt(i, scratchColor.copy(headlightOff).lerp(headlightOn, aceso));
      lanterna.setColorAt(
        i,
        scratchColor
          .copy(taillightOff)
          .multiplyScalar(1 + 3 * aceso)
          .lerp(brakeLightOn, c.brakeGlow),
      );
      addShadow(c.x, 0.02, c.y, g, 5.5, 2.75);
      aux.position.set(c.x + cs * 6.4, 0.035, -(c.y + sn * 6.4));
      aux.rotation.set(0, g, 0);
      aux.scale.set(9, 1, 5.4);
      aux.updateMatrix();
      headlightBeams.setMatrixAt(i, aux.matrix);
    }
    headlightBeams.visible = aceso > 0.02;
    headlightBeams.material.opacity = aceso * 0.55;
    for (const m of carBodyMeshes) m.instanceMatrix.needsUpdate = true;
    rodas.instanceMatrix.needsUpdate = headlightBeams.instanceMatrix.needsUpdate = true;
    farol.instanceColor.needsUpdate = lanterna.instanceColor.needsUpdate = true;
  }

  /* Animate wings in the vertex shader. aVida holds phase, frequency, amplitude, and wing closure */
  const attachWingAnimation = (o, insect) => {
    const m = new T.MeshStandardMaterial({
      roughness: 0.85,
      vertexColors: true,
      side: T.DoubleSide,
    });
    m.onBeforeCompile = (s) => {
      F.injeta(s);
      s.uniforms.vTempo = u.uTempo;
      s.vertexShader =
        'uniform float vTempo; attribute float asa; attribute vec4 aVida;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
      if (asa > 0.) { float f = vTempo * aVida.y + aVida.x, L = sign(transformed.z); ${insect ? 'float q = .35 + aVida.z * (.5 + .5 * sin(f)); transformed.y = asa * sin(q); transformed.z = L * asa * cos(q);' : 'transformed.y += asa * aVida.z * (sin(f) + .45 * sin(f - 1.1) * asa) + asa * .12; transformed.z *= mix(1. - .15 * aVida.z * abs(sin(f)), .2, aVida.w); transformed.x -= asa * .55 * aVida.w; transformed.y += (.035 - asa * .1) * aVida.w; '} }`,
        );
    };
    m.customProgramCacheKey = () => 'asas' + !!insect;
    o.material = m;
    const a = new T.InstancedBufferAttribute(new Float32Array(o.count * 4), 4).setUsage(
      T.DynamicDrawUsage,
    );
    o.geometry.setAttribute('aVida', a);
    return a;
  };
  const birdGeometry = createBird(T),
    flock = inst(birdGeometry.clone(), null, FLOCK_SIZE, animalGroup),
    flockWingData = attachWingAnimation(flock),
    pigeonMesh = inst(birdGeometry, null, PIGEON_COUNT, animalGroup),
    pigeonWingData = attachWingAnimation(pigeonMesh),
    butterflyMesh = inst(createButterfly(T), null, BUTTERFLY_COUNT, animalGroup),
    butterflyWingData = attachWingAnimation(butterflyMesh, true);

  /* Bird flock */
  const B = Array.from({ length: FLOCK_SIZE }, (_, i) => {
    flock.setColorAt(i, scratchColor.setHSL(0.6, 0.06, randomBetween(0.16, 0.34)));
    flockWingData.setXYZW(i, randomBetween(0, 6.28), randomBetween(9, 12), 0.8, 0);
    return {
      x: -60 + randomBetween(-9, 9),
      y: 52 + randomBetween(-3, 3),
      z: randomBetween(-9, 9),
      vx: 7,
      vy: 0,
      vz: 2,
      plana: randomBetween(0, 6),
    };
  });
  let quanto = 0;
  function updateFlock(dt, t) {
    const alvo = u.uNoite.value < 0.45 && u.uChuva.value < 0.5 ? 1 : 0;
    quanto += (alvo - quanto) * Math.min(1, dt * 0.8);
    flock.visible = quanto > 0.02 && !S.dentro && miudo > 1.5;
    if (!flock.visible) return;
    par ^= 1;
    const n = activeFlockSize,
      gx = Math.sin(t * 0.061) * 74,
      gz = Math.sin(t * 0.083 + 1) * 62,
      gy = 50 + Math.sin(t * 0.11) * 7;
    for (let i = 0; i < n; i++) {
      const b = B[i];
      let fx = b.fx,
        fy = b.fy,
        fz = b.fz;
      if ((i & 1) === par || fx === undefined) {
        // Update steering for half the flock each frame.
        let sx = 0,
          sy = 0,
          sz = 0,
          cx = 0,
          cy = 0,
          cz = 0,
          ax = 0,
          ay = 0,
          az = 0,
          q = 0;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const o = B[j],
            dx = o.x - b.x,
            dy = o.y - b.y,
            dz = o.z - b.z,
            d = dx * dx + dy * dy + dz * dz;
          if (d > 150) continue;
          q++;
          cx += dx;
          cy += dy;
          cz += dz;
          ax += o.vx - b.vx;
          ay += o.vy - b.vy;
          az += o.vz - b.vz;
          if (d < 7) {
            const w = 1 / (d + 0.25);
            sx -= dx * w;
            sy -= dy * w;
            sz -= dz * w;
          }
        }
        fx = sx * 7;
        fy = sy * 6;
        fz = sz * 7;
        if (q) {
          fx += (cx / q) * 0.45 + (ax / q) * 0.9;
          fy += (cy / q) * 0.5 + (ay / q) * 0.8;
          fz += (cz / q) * 0.45 + (az / q) * 0.9;
        }
        const tx = gx - b.x,
          ty = gy - b.y,
          tz = gz - b.z,
          l = Math.hypot(tx, tz) + 1;
        fx += (tx / l) * 3.4;
        fz += (tz / l) * 3.4;
        fy += clamp(ty * 0.3, -2, 2);
        for (let k = 0; k < Q.predios.length; k++) {
          const p = Q.predios[k],
            a = S.e.mudou?.[p.id]?.andares || p.andares,
            topo = a * 3 + 9;
          if (b.y > topo + 3) continue;
          const r = buildingBounds[k],
            mx = (r[0] + r[2]) / 2,
            mz = -(r[1] + r[3]) / 2,
            dx = b.x - mx,
            dz = b.z - mz,
            d = Math.hypot(dx, dz),
            R = 22;
          if (d < R) {
            const f = ((R - d) * 2.2) / (d + 0.1);
            fx += dx * f + -dz * f * 0.5;
            fz += dz * f + dx * f * 0.5;
            fy += 3;
          }
        }
        b.fx = fx;
        b.fy = fy;
        b.fz = fz;
      }
      b.vx += clamp(fx, -14, 14) * dt;
      b.vy += clamp(fy, -8, 8) * dt;
      b.vz += clamp(fz, -14, 14) * dt;
      const v = Math.hypot(b.vx, b.vy, b.vz) || 1,
        w = clamp(v, 6, 10.5) / v;
      b.vx *= w;
      b.vy = clamp(b.vy * w, -3, 3);
      b.vz *= w;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.z += b.vz * dt;
      const g = Math.atan2(-b.vz, b.vx),
        plana = Math.sin(t * 0.5 + b.plana) > 0.55 && b.vy < 0.6 ? 0.06 : 0.85,
        i4 = i * 4 + 2;
      flockWingData.array[i4] += (plana - flockWingData.array[i4]) * Math.min(1, dt * 4);
      const lado = (b.vx * fz - b.vz * fx) / v;
      aux.position.set(b.x, b.y, b.z);
      aux.rotation.set(clamp(lado * 0.07, -0.7, 0.7), g, Math.atan2(b.vy, 8));
      aux.scale.setScalar(0.8 * quanto);
      aux.updateMatrix();
      flock.setMatrixAt(i, aux.matrix);
    }
    flock.instanceMatrix.needsUpdate = flockWingData.needsUpdate = true;
  }

  /* Three pigeon groups take off when someone approaches and land elsewhere */
  const LANDING_SPOTS = [
    [-5, -50.4],
    [9, -50.4],
    [33, -50.4],
    [48.5, -50.4],
    [-25, -50.4],
    [-40, -50.4],
    [0, -45.5],
    [71.4, 24],
    [71.4, -12],
    [71.5, 44],
    [5, 65.8],
    [-30, 65.8],
    [48, 65.8],
    [-63.8, 8],
    [-63.7, 36],
    [-1, 9],
    [24, -20],
    [-16, 20],
    [0, 36],
    [25, 60],
  ];
  const pigeonGroups = [0, 1, 2].map((i) => ({ onde: i, espera: 0 })),
    M = Array.from({ length: PIGEON_COUNT }, (_, i) => {
      pigeonMesh.setColorAt(
        i,
        scratchColor.set(['#7e8796', '#8f98a6', '#6b7280', '#a8a29a', '#5c636f'][i % 5]),
      );
      pigeonWingData.setXYZW(i, randomBetween(0, 6.28), 23, 0, 1);
      return {
        b: i % 3,
        x: 0,
        y: 0,
        h: 0,
        g: randomBetween(0, 6.28),
        t: randomBetween(0, 2),
        de: [0, 0, 0],
        para: [0, 0, 0],
        u: 1,
        dura: 1,
        anda: 0,
        bica: 0,
        espera: 0,
        arco: 3,
      };
    });
  const pickLandingSpot = (c, m) => {
    const [a, b] = LANDING_SPOTS[c];
    for (let k = 0; k < 14; k++) {
      const g = randomBetween(0, TAU),
        r = randomBetween(0.3, 2.4),
        x = a + Math.cos(g) * r,
        y = b + Math.sin(g) * r * 0.7;
      if (
        isClear(x, y, 0.22) &&
        groundHeightAt(x, y) > 0 &&
        !M.some((o) => o !== m && Math.hypot(o.para[0] - x, o.para[1] - y) < 0.38)
      ) {
        m.para = [x, y, groundHeightAt(x, y)];
        return;
      }
    }
    m.para = [a + randomBetween(-1, 1), b + randomBetween(-0.4, 0.4), PISO + 0.012];
  };
  function startlePigeons(k, E) {
    const g = pigeonGroups[k];
    let n = 0;
    do g.onde = Math.floor(randomBetween(0, LANDING_SPOTS.length));
    while (
      n++ < 30 &&
      (pigeonGroups.some((o, j) => j !== k && o.onde === g.onde) ||
        (E && Math.hypot(LANDING_SPOTS[g.onde][0] - E.x, LANDING_SPOTS[g.onde][1] + E.z) < 14))
    );
    g.espera = 1.5;
    let x = 0,
      y = 0,
      c = 0;
    for (let i = 0; i < activePigeons; i++) {
      const m = M[i];
      if (m.b !== k) continue;
      x += m.x;
      y += m.y;
      c++;
      m.de = [m.x, m.y, m.h];
      pickLandingSpot(g.onde, m);
      m.u = 0;
      m.espera = randomBetween(0, 0.45);
      m.dura = Math.hypot(m.para[0] - m.x, m.para[1] - m.y) / randomBetween(7.5, 9.5) + 1.6;
      m.arco = clamp(m.dura * 1.3, 3, 9) + randomBetween(0, 1.6);
    }
    if (c) emitEvent('passaros', x / c, 0.5, -y / c, {});
  }
  function updatePigeons(dt, t, E) {
    const dia = u.uNoite.value < 0.7;
    pigeonMesh.visible = dia && miudo > 3;
    if (!pigeonMesh.visible) return;
    for (let k = 0; k < 3; k++) {
      const g = pigeonGroups[k];
      if ((g.espera -= dt) > 0) continue;
      let medo = false;
      for (let i = 0; i < activePigeons && !medo; i++) {
        const m = M[i];
        if (m.b !== k || m.u < 1) continue;
        medo = !!E && !S.dentro && Math.hypot(m.x - E.x, m.y + E.z) < 3.4;
      }
      if (medo) startlePigeons(k, E);
    }
    const A = pigeonWingData.array;
    for (let i = 0; i < activePigeons; i++) {
      const m = M[i];
      let pitch = 0,
        bate = 0,
        fecha = 1;
      if (m.u < 1) {
        if ((m.espera -= dt) < 0) {
          m.u = Math.min(1, m.u + dt / m.dura);
          const s = m.u * m.u * (3 - 2 * m.u),
            nx = m.de[0] + (m.para[0] - m.de[0]) * s,
            ny = m.de[1] + (m.para[1] - m.de[1]) * s,
            w = Math.sin(s * Math.PI) * 1.8,
            h0 = m.h;
          if (Math.hypot(nx - m.x, ny - m.y) > 1e-3)
            m.g += wrapAngle(Math.atan2(ny - m.y, nx - m.x) - m.g) * Math.min(1, dt * 9);
          m.x = nx;
          m.y = ny;
          m.h =
            m.de[2] +
            (m.para[2] - m.de[2]) * s +
            m.arco * Math.pow(Math.sin(Math.PI * Math.pow(m.u, 0.75)), 0.9) +
            w * 0.1;
          pitch = clamp(((m.h - h0) / Math.max(dt, 0.001)) * 0.1, -0.35, 0.7);
          bate = m.u > 0.9 || m.u < 0.5 ? 1.15 : 0.75;
          fecha = 0;
          if (m.u >= 1) m.h = m.para[2];
        }
      } else {
        if ((m.t -= dt) < 0) {
          m.t = randomBetween(0.5, 2.6);
          m.anda = Math.random() < 0.5 ? randomBetween(0.2, 0.4) : 0;
          m.bica = !m.anda && Math.random() < 0.7 ? 1 : 0;
          if (m.anda) {
            const [a, b] = LANDING_SPOTS[pigeonGroups[m.b].onde];
            m.quer =
              Math.hypot(a - m.x, b - m.y) > 2.2
                ? Math.atan2(b - m.y, a - m.x)
                : m.g + randomBetween(-1.4, 1.4);
          }
        }
        if (m.anda) {
          m.g += wrapAngle(m.quer - m.g) * Math.min(1, dt * 5);
          const x = m.x + Math.cos(m.g) * m.anda * dt,
            y = m.y + Math.sin(m.g) * m.anda * dt;
          if (isClear(x, y, 0.15) && Math.abs(groundHeightAt(x, y) - m.h) < 0.02) {
            m.x = x;
            m.y = y;
          } else m.anda = 0;
          pitch = 0.16 + Math.sin(t * 16 + i) * 0.05;
        } else pitch = m.bica ? 0.1 - 0.75 * Math.pow(Math.max(0, Math.sin(t * 6 + i)), 3) : 0.2;
      }
      const j = i * 4,
        k = Math.min(1, dt * 12);
      A[j + 2] += (bate - A[j + 2]) * k;
      A[j + 3] += (fecha - A[j + 3]) * k;
      const e = 0.5;
      aux.position.set(m.x, m.h + 0.055 * (1 + A[j + 3] * 0.3), -m.y);
      aux.rotation.set(0, m.g, pitch);
      aux.scale.setScalar(e);
      aux.updateMatrix();
      pigeonMesh.setMatrixAt(i, aux.matrix);
      if (m.u === 1) addShadow(m.x, m.h + 0.012, m.y, m.g, 0.3, 0.17);
    }
    pigeonMesh.instanceMatrix.needsUpdate = pigeonWingData.needsUpdate = true;
  }

  /* Butterflies */
  const gardens = Q.gramados,
    BO = Array.from({ length: BUTTERFLY_COUNT }, (_, i) => {
      const [a, b, c, d] = gardens[i % gardens.length];
      butterflyMesh.setColorAt(
        i,
        scratchColor.set(['#f2a63b', '#f4efe2', '#e8d14f', '#7fb0e0', '#e58a6a'][i % 5]),
      );
      butterflyWingData.setXYZW(i, randomBetween(0, 6.28), randomBetween(17, 24), 1.15, 0);
      return {
        x: randomBetween(a + 1, c - 1),
        y: randomBetween(b + 1, d - 1),
        s: randomBetween(0, 90),
        px: 0,
        py: 0,
        g: 0,
      };
    });
  function updateButterflies(dt, t) {
    butterflyMesh.visible = u.uNoite.value < 0.5 && u.uChuva.value < 0.3 && miudo > 4;
    if (!butterflyMesh.visible) return;
    for (let i = 0; i < activeButterflies; i++) {
      const b = BO[i],
        q = t * 0.42 + b.s,
        x = b.x + Math.sin(q) * 1.3 + Math.sin(q * 2.7) * 0.55,
        y = b.y + Math.cos(q * 0.8) * 1.3 + Math.sin(q * 3.1) * 0.5;
      b.g += wrapAngle(Math.atan2(y - b.py, x - b.px) - b.g) * Math.min(1, dt * 6);
      b.px = x;
      b.py = y;
      aux.position.set(x, PISO + 1 + Math.sin(q * 1.9) * 0.45 + Math.sin(t * 7 + b.s) * 0.05, -y);
      aux.rotation.set(0, b.g, 0.25);
      aux.scale.setScalar(0.17);
      aux.updateMatrix();
      butterflyMesh.setMatrixAt(i, aux.matrix);
    }
    butterflyMesh.instanceMatrix.needsUpdate = true;
  }

  /* Cats wander, sit, and watch people pass */
  const catMaterial = new T.MeshStandardMaterial({ roughness: 0.95, vertexColors: true }),
    cats = [
      [['#d98d48', '#f6eadb', '#b5692c'], '#8fbf5a', [-3, -45.4]],
      [['#3a3b41', '#f1efeb', '#2b2c31'], '#e2b93f', [-17.5, 14]],
    ].map(([c, o, casa]) => {
      const k = createCat(T, c, catMaterial, new T.Color(o));
      Object.assign(k, {
        casa,
        x: casa[0],
        y: casa[1],
        r: randomBetween(0, 6),
        v: 0,
        faz: 'senta',
        t: randomBetween(3, 7),
        alvo: null,
      });
      k.g.scale.setScalar(1.25);
      animalGroup.add(k.g);
      return k;
    });
  const chooseCatDestination = (k) => {
    for (let i = 0; i < 24; i++) {
      const a = randomBetween(0, TAU),
        d = randomBetween(1.5, 6),
        x = k.x + Math.cos(a) * d,
        y = k.y + Math.sin(a) * d;
      if (Math.hypot(x - k.casa[0], y - k.casa[1]) > 9 || groundHeightAt(x, y) < 0.1) continue;
      let ok = true;
      for (let s = 0.3; s <= d + 0.2 && ok; s += 0.3)
        ok = isClear(k.x + Math.cos(a) * s, k.y + Math.sin(a) * s, 0.22);
      if (ok) return [x, y];
    }
    return null;
  };
  function updateCats(dt, t, E) {
    for (let i = 0; i < cats.length; i++) {
      const k = cats[i];
      k.g.visible = i < activeCats && miudo > 2;
      if (!k.g.visible) continue;
      const dj = E && !S.dentro ? Math.hypot(E.x - k.x, -E.z - k.y) : 99;
      k.t -= dt;
      if (k.faz === 'anda') {
        const [x, y] = k.alvo,
          d = Math.hypot(x - k.x, y - k.y),
          g = wrapAngle(Math.atan2(y - k.y, x - k.x) - k.r);
        k.r += clamp(g, -3 * dt, 3 * dt);
        k.v += ((Math.abs(g) < 0.6 ? Math.min(0.62, d * 2) : 0.08) - k.v) * Math.min(1, dt * 4);
        k.x += Math.cos(k.r) * k.v * dt;
        k.y += Math.sin(k.r) * k.v * dt;
        if (d < 0.12 || k.t < 0 || dj < 1.3) {
          k.faz = Math.random() < 0.7 || dj < 4 ? 'senta' : 'para';
          k.t = k.faz === 'senta' ? randomBetween(5, 12) : randomBetween(1, 3);
        }
      } else {
        k.v += -k.v * Math.min(1, dt * 6);
        if (k.t < 0) {
          if (!F.calmo && dj > 2.2 && (k.alvo = chooseCatDestination(k))) {
            k.faz = 'anda';
            k.t = 14;
          } else k.t = randomBetween(1, 3);
        }
      }
      const quer = k.faz === 'senta' ? 1 : 0;
      k.senta += (quer - k.senta) * Math.min(1, dt * 4.5);
      k.fase += k.v * dt * 15;
      const s = k.senta,
        h = groundHeightAt(k.x, k.y),
        y0 = 0.195 - s * 0.075,
        inc = s * 0.55,
        mov = clamp(k.v * 2, 0, 1),
        T0 = k.tronco;
      k.g.position.set(k.x, h, -k.y);
      k.g.rotation.y = k.r;
      T0.position.set(-0.13, y0 + Math.abs(Math.sin(k.fase)) * 0.008 * mov, 0);
      T0.rotation.z = inc;
      k.pernas.forEach((p, j) => {
        const X = p.userData.x,
          c = Math.cos(inc),
          n = Math.sin(inc),
          H = y0 + X * n - 0.02 * c;
        p.position.set(
          -0.13 + X * c + (j > 1 ? s * 0.06 : s * 0.03),
          Math.max(0.05, H),
          p.userData.z,
        );
        p.scale.set(1, Math.max(0.05, H) / 0.19, 1);
        p.rotation.z = Math.sin(k.fase + (j === 0 || j === 3 ? 0 : Math.PI)) * 0.5 * mov;
      });
      let olha = Math.sin(t * 0.37 + i * 3) * 0.6 * (1 - mov),
        cima = 0;
      if (dj < 7) {
        olha = clamp(wrapAngle(Math.atan2(-E.z - k.y, E.x - k.x) - k.r), -1.35, 1.35);
        cima = clamp(Math.atan2(1.3, dj), 0, 0.7);
      }
      k.olha += (olha - k.olha) * Math.min(1, dt * 4);
      k.cima = (k.cima || 0) + (cima - (k.cima || 0)) * Math.min(1, dt * 4);
      k.cabeca.rotation.set(0, k.olha, k.cima - inc, 'ZYX');
      k.rabo.rotation.set(
        Math.sin(t * 1.3 + i) * 0.35,
        s * 0.7,
        -inc + s * 0.9 + Math.sin(t * 1.9 + i) * 0.08,
      );
      addShadow(k.x, h + 0.012, k.y, k.r, 0.72, 0.34);
    }
  }

  return {
    // Rebuild the route only when scene generation changes the parked cars.
    refez() {
      if (solidos === S.solidos) return;
      const L = route?.L;
      solidos = S.solidos;
      route = buildRoute();
      if (!L) initializeCars();
      else for (const c of cars) c.wheelOriginValid = false;
      M.forEach((m) => {
        pickLandingSpot(pigeonGroups[m.b].onde, m);
        [m.x, m.y, m.h] = m.para;
        m.u = 1;
      });
      for (const k of cats) {
        for (let i = 0; i < 60 && !isClear(k.x, k.y, 0.3); i++) {
          k.x = k.casa[0] + randomBetween(-4, 4);
          k.y = k.casa[1] + randomBetween(-3, 3);
        }
        k.faz = 'senta';
        k.t = randomBetween(3, 7);
      }
    },
    nivel(n) {
      activityGroup.visible = n > 0;
      const q = n < 2 ? 0 : (F.q?.vida ?? 2),
        k = [1 / 3, 0.6, 1][q],
        antes = activeCars;
      activeCars = [2, 4, CAR_COUNT][q];
      activeCats = q ? 2 : 1;
      activePigeons = Math.round(PIGEON_COUNT * k);
      activeFlockSize = Math.round(FLOCK_SIZE * k);
      activeButterflies = Math.round(BUTTERFLY_COUNT * k);
      if (F.calmo) activePigeons = activeFlockSize = activeButterflies = 0;
      for (const [m, q] of [
        [bodywork, activeCars],
        [vid, activeCars],
        [esc, activeCars],
        [farol, activeCars],
        [lanterna, activeCars],
        [headlightBeams, activeCars],
        [rodas, activeCars * 4],
        [pigeonMesh, activePigeons],
        [flock, activeFlockSize],
        [butterflyMesh, activeButterflies],
      ])
        m.count = q;
      if (route && antes !== activeCars) initializeCars();
    },
    passo(dt, t) {
      const D = S.dentro,
        J = F.jogo(),
        V = F.visivel,
        alto = !!D && (D.k > 0 || !J),
        longe = !!V && !V.ativo && V.longe > 40;
      activityGroup.visible = !alto && !longe;
      if (!activityGroup.visible || !route) return;
      const E = J && !J.sumido ? (V ? V.local(J.pos, onde) : J.pos) : null,
        px = V && !J ? V.ponto(0, 0, 0) : 99; // px is screen pixels per meter. Small objects fade with distance outside gameplay.
      miudo = px;
      shadowCount = 0;
      carGroup.visible = !F.calmo;
      if (!F.calmo) {
        updateCars(dt, E);
        updateFlock(dt, t);
        updatePigeons(dt, t, E);
        updateButterflies(dt, t);
      }
      updateCats(dt, t, E);
      shadowDecals.count = shadowCount;
      shadowDecals.instanceMatrix.needsUpdate = true;
      shadowDecals.material.opacity = 0.5 - 0.2 * u.uNoite.value;
    },
    carros: cars,
    gatos: cats,
    pombos: M,
    rota: () => route, // Exposed for tests.
  };
}

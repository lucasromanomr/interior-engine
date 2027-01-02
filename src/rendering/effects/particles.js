// Particles include lit dust, leaves, fireflies, smoke, steam, and dust spawned by other modules.
// Instanced quads are sized in meters for both orthographic and perspective cameras.
// The vertex shader animates ambient particles. Short-lived particles use a fixed CPU pool with no per-frame allocations.
import { PARTICLES } from '../feature-flags.js';

const MAX = 420,
  COLS = 4,
  ROWS = 3; // Atlas with eight smoke frames, a soft dot, and a droplet.
const WIND_HISTORY_LENGTH = 24,
  PARTICLE_DENSITY = [1 / 3, 0.6, 1],
  EMITTER_DELAY = [2.4, 1.5, 1];

// The cloud grows, spreads, and dissipates over eight frames.
function atlas(T) {
  const L = 128,
    c = document.createElement('canvas'),
    g = c.getContext('2d');
  c.width = L * COLS;
  c.height = L * ROWS;
  let h = 91;
  const n = () => (
    (h = (Math.imul(h ^ (h >>> 15), 2246822519) + 0x6d2b79f5) | 0),
    ((h ^ (h >>> 13)) >>> 0) / 4294967296
  );
  const puffs = Array.from({ length: 26 }, () => [
      n() * 6.28,
      Math.sqrt(n()),
      0.5 + n() * 0.5,
      n(),
    ]),
    holes = Array.from({ length: 20 }, () => [n() * 6.28, Math.sqrt(n()), 0.4 + n() * 0.6]);
  const drawSpot = (x, y, r, color, a) => {
    const d = g.createRadialGradient(x, y, 0, x, y, r);
    d.addColorStop(0, `rgba(${color},${a})`);
    d.addColorStop(0.45, `rgba(${color},${a * 0.55})`);
    d.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = d;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  };
  const drawTile = (i, f) => {
    const x = (i % COLS) * L,
      y = Math.floor(i / COLS) * L;
    g.save();
    g.beginPath();
    g.rect(x + 2, y + 2, L - 4, L - 4);
    g.clip();
    g.translate(x + L / 2, y + L / 2);
    f();
    g.restore();
  };
  for (let q = 0; q < 8; q++)
    drawTile(q, () => {
      const k = q / 7,
        R = 26 + k * 18;
      for (const [a, d, r, v] of puffs) {
        const s = Math.round(200 + 55 * v),
          A = a + k * 0.7;
        drawSpot(
          Math.cos(A) * d * R,
          Math.sin(A) * d * R - 2,
          (22 + 10 * k) * r + 5,
          `${s},${s},${s}`,
          0.62 - k * 0.16,
        );
      }
      g.globalCompositeOperation = 'destination-out';
      for (const [a, d, r] of holes)
        drawSpot(
          Math.cos(a + k) * d * 46,
          Math.sin(a + k) * d * 46,
          4 + k * 20 * r,
          '0,0,0',
          k * 0.3,
        );
      g.globalCompositeOperation = 'destination-in';
      const d = g.createRadialGradient(0, 0, 0, 0, 0, 61);
      d.addColorStop(0.5, '#000');
      d.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = d;
      g.fillRect(-L, -L, 2 * L, 2 * L);
    });
  drawTile(8, () => drawSpot(0, 0, 60, '255,255,255', 1));
  drawTile(9, () => {
    drawSpot(0, 0, 34, '255,255,255', 1);
    drawSpot(0, 0, 22, '255,255,255', 1);
  });
  const t = new T.CanvasTexture(c);
  t.generateMipmaps = false;
  t.minFilter = T.LinearFilter;
  return t;
}

export function cria(F) {
  const { T, S, Q, PISO, u } = F;
  if (!PARTICLES || F.calmo) return {};
  const particleGroup = new T.Group(),
    outdoorGroup = new T.Group();
  particleGroup.name = 'particulas';
  particleGroup.add(outdoorGroup);
  F.grupo.add(particleGroup);
  const tex = atlas(T),
    pLuz = { value: new T.Color() },
    pCentro = { value: new T.Vector3(0, -99, 0) },
    pOuro = { value: 0 },
    pLume = { value: 0 },
    pDustDrift = { value: new T.Vector2() },
    pWindTravel = { value: new T.Vector2() },
    pWindHistory = { value: new Float32Array(WIND_HISTORY_LENGTH * 2) },
    randomBetween = (a = 0, b = 1) => a + Math.random() * (b - a);
  const quad = () => {
    const g = new T.InstancedBufferGeometry();
    g.setAttribute(
      'position',
      new T.BufferAttribute(
        new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]),
        3,
      ),
    );
    g.setIndex([0, 1, 2, 0, 2, 3]);
    return g;
  };
  // Use p-prefixed names to avoid redeclaring fog uniforms. Output is premultiplied. vAditivo = 1 makes it additive.
  const VERT = `uniform float pTempo, pNoite, pChuva, pOuro, pLume; uniform vec3 pCentro, pLuz; varying vec2 vUvP; varying vec4 vCorP; varying float vAditivo; varying float vAlto; varying float vFaixa;
    #include <common>
    #include <fog_pars_vertex>
    vec3 direita() { return vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); } vec3 acima() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }`;
  // Particle positions are block-local. In the neighborhood, modelMatrix transforms their centers as S.mundo moves and rotates. Lit dust starts in scene coordinates.
  const VERTEX_OUTPUT = `vec4 worldPosition = vec4(transformed, 1.); vec4 mvPosition = viewMatrix * worldPosition; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
`;
  const fragmentShader = (
    body,
  ) => `uniform sampler2D pMapa; varying vec2 vUvP; varying vec4 vCorP; varying float vAditivo; varying float vAlto; varying float vFaixa;
    #include <common>
    #include <fog_pars_fragment>
    void main() { vec4 c = vCorP; ${body} if (c.a < .003) discard; gl_FragColor = c;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    gl_FragColor.rgb *= c.a; gl_FragColor.a = c.a * (1. - vAditivo); }`;
  const createMesh = (g, vert, frag, extraUniforms = {}) => {
    const m = new T.ShaderMaterial({
      uniforms: {
        ...T.UniformsUtils.clone(T.UniformsLib.fog),
        ...u,
        pTempo: u.uTempo,
        pNoite: u.uNoite,
        pChuva: u.uChuva,
        pDustDrift,
        pWindTravel,
        pWindHistory,
        pMapa: { value: tex },
        pLuz,
        pCentro,
        pOuro,
        pLume,
      },
      vertexShader: VERT + vert,
      fragmentShader: fragmentShader(frag),
      fog: true,
      transparent: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      ...extraUniforms,
    });
    m.onBeforeCompile = (s) => F.injeta(s);
    const o = new T.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = 6;
    return o;
  };
  const seedInstances = (g, name, n, k, f) => {
    const a = new Float32Array(n * k);
    for (let i = 0; i < n; i++)
      f(i).forEach((v, j) => {
        a[i * k + j] = v;
      });
    g.setAttribute(name, new T.InstancedBufferAttribute(a, k));
  };

  /* Lit dust follows the player in a box */
  const DUST_COUNT = 240,
    dustGeometry = quad();
  seedInstances(dustGeometry, 'aS', DUST_COUNT, 4, () => [
    randomBetween(),
    randomBetween(),
    randomBetween(),
    randomBetween(),
  ]);
  const dust = createMesh(
    dustGeometry,
    `attribute vec4 aS; uniform vec2 pDustDrift; void main() { vec3 cx = vec3(13., 3.6, 13.), d = vec3(pDustDrift.x, .012 * pTempo, pDustDrift.y); vec3 q = aS.xyz * cx + d + vec3(sin(pTempo * .23 + aS.w * 40.), sin(pTempo * .31 + aS.x * 40.) * .5, cos(pTempo * .19 + aS.y * 40.)) * .3;
    vec3 r = mod(q - pCentro, cx); vec3 p = pCentro + vec3(r.x - cx.x * .5, r.y + .1, r.z - cx.z * .5); float borda = smoothstep(.5, .3, length(r.xz / cx.xz - .5)) * smoothstep(0., .2, r.y / cx.y) * smoothstep(1., .7, r.y / cx.y);
    float pisca = .35 + .65 * pow(.5 + .5 * sin(pTempo * (.5 + aS.w) + aS.z * 60.), 3.); vCorP = vec4(mix(vec3(1.5, 1.25, .9), vec3(1.6, 1.15, .6), pOuro), borda * pisca * pLume * .6); vAditivo = 1.; vUvP = position.xy * 2.;
    vec3 transformed = p + (direita() * position.x + acima() * position.y) * mix(.022, .05, aS.w * aS.w); ${VERTEX_OUTPUT} }`,
    'c.a *= pow(max(0., 1. - dot(vUvP, vUvP)), 1.5);',
  );
  particleGroup.add(dust);

  /* Leaves fall from trees, settle on the ground, and disappear */
  const LEAF_COLORS = ['#7f9a45', '#a3a548', '#c79a3c', '#b9772f', '#5f8a45', '#c9b35a'].map(
      (c) => new T.Color(c),
    ),
    trees = [...Q.arvores, ...Q.ruaArvores],
    LEAF_COUNT = 210,
    leafGeometry = quad(),
    treeAt = (i) => trees[i % trees.length];
  seedInstances(leafGeometry, 'aA', LEAF_COUNT, 4, (i) => {
    const [x, y, t] = treeAt(i),
      a = randomBetween(0, 6.28),
      r = t * randomBetween(0.12, 0.36);
    return [
      x + Math.cos(a) * r,
      t * randomBetween(0.45, 0.72),
      -y + Math.sin(a) * r,
      randomBetween(),
    ];
  });
  seedInstances(leafGeometry, 'aT', LEAF_COUNT, 4, () => {
    const c = LEAF_COLORS[Math.floor(randomBetween(0, 6))];
    return [c.r, c.g, c.b, randomBetween()];
  });
  const leaves = createMesh(
    leafGeometry,
    `attribute vec4 aA, aT;
    uniform vec2 pWindTravel, pWindHistory[${WIND_HISTORY_LENGTH}];
    vec2 windTravelAt(float time) {
      int second = int(floor(time)), current = int(floor(pTempo));
      int slot = (second + ${WIND_HISTORY_LENGTH}) % ${WIND_HISTORY_LENGTH};
      vec2 start = pWindHistory[slot];
      if (second == current) return mix(start, pWindTravel, fract(time) / max(fract(pTempo), .00001));
      return mix(start, pWindHistory[(slot + 1) % ${WIND_HISTORY_LENGTH}], fract(time));
    }
    void main() { float vida = 13. + aT.w * 9., c = pTempo / vida + aA.w * 7., n = floor(c), f = fract(c); float s = fract(sin(n * 12.98 + aA.w * 78.2) * 4375.5); float cai = clamp(f / .62, 0., 1.), solta = 1. - step(1., cai), h = mix(aA.y, ${(PISO + 0.1).toFixed(2)}, cai); float t = cai * vida * .62;
    float start = pTempo - f * vida;
    vec2 drift = windTravelAt(min(pTempo, start + t)) - windTravelAt(start);
    vec2 v = drift * (.35 + .4 * s) + vec2(sin(t * 1.7 + s * 6.), cos(t * 1.4 + s * 9.)) * .45 * smoothstep(0., .15, cai); vec3 p = vec3(aA.x + v.x, h + sin(t * 3.4) * .1 * solta + .01, aA.z + v.y);
    float g = t * (1.6 + s * 2.) + s * 6., b = (sin(t * 2.6 + s * 5.) * 1.1 + .3) * smoothstep(1., .93, cai); vec3 e1 = vec3(cos(g), 0., sin(g)), e2 = vec3(-sin(g) * cos(b), sin(b), cos(g) * cos(b)); float tam = .13 * (.7 + .5 * aT.w) * smoothstep(0., .04, f) * smoothstep(1., .9, f);
    vUvP = position.xy * 2.; vAditivo = 0.; vCorP = vec4(aT.rgb * pLuz * (.75 + .35 * abs(cos(b))), 1.); vec3 transformed = (modelMatrix * vec4(p + (e1 * position.x + e2 * position.y) * tam, 1.)).xyz; ${VERTEX_OUTPUT} }`,
    'float w = (1. - vUvP.y * vUvP.y) * (.62 - .16 * vUvP.y); c.a = smoothstep(0., .1, w - abs(vUvP.x)); c.rgb *= .82 + .3 * smoothstep(.02, .12, abs(vUvP.x));',
    { side: T.DoubleSide },
  );
  outdoorGroup.add(leaves);

  /* Garden fireflies */
  const FIREFLY_COUNT = 150,
    fireflyGeometry = quad(),
    area = Q.gramados.map(([a, b, c, d]) => (c - a) * (d - b)),
    totalArea = area.reduce((a, b) => a + b);
  seedInstances(fireflyGeometry, 'aA', FIREFLY_COUNT, 4, () => {
    let k = randomBetween(0, totalArea),
      i = 0;
    while (i < area.length - 1 && (k -= area[i]) > 0) i++;
    const [a, b, c, d] = Q.gramados[i];
    return [
      randomBetween(a, c),
      PISO + randomBetween(0.35, 1.9),
      -randomBetween(b, d),
      randomBetween(),
    ];
  });
  const fireflies = createMesh(
    fireflyGeometry,
    `attribute vec4 aA; void main() { float s = aA.w * 90., t = pTempo * (.35 + .3 * aA.w); vec3 p = aA.xyz + vec3(sin(t + s) + .5 * sin(t * 2.3 + s * 3.), .35 * sin(t * 1.4 + s * 2.), cos(t * .9 + s * 1.7) + .5 * cos(t * 1.9 + s)) * .8; float b = smoothstep(.25, .95, sin(pTempo * (.8 + aA.w * .9) + s * 5.));
    vUvP = position.xy * 2.; vAditivo = 1.; vCorP = vec4(vec3(1.5, 2.1, .42) * 2., b * smoothstep(.55, .95, pNoite) * (1. - pChuva)); vec3 transformed = (modelMatrix * vec4(p, 1.)).xyz + (direita() * position.x + acima() * position.y) * .3; ${VERTEX_OUTPUT} }`,
    'float r = length(vUvP), m = smoothstep(.2, .06, r); c.a *= max(m, .16 * pow(max(0., 1. - r), 2.)); c.rgb *= 1. + m;',
  );
  outdoorGroup.add(fireflies);

  /* Fixed pool for smoke, steam, dust, splashes, and sparks */
  const D = {
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      lifetime: 0,
      timeLeft: 0,
      t0: 0,
      t1: 0,
      r: 0,
      g: 0,
      b: 0,
      a: 0,
      kind: 0,
      rotation: 0,
      vg: 0,
      floorHeight: 0,
      gravity: 0,
      drag: 0,
    },
    P = Array.from({ length: MAX }, () => ({ ...D })),
    poolGeometry = quad(),
    din = (n) => {
      const a = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(
        T.DynamicDrawUsage,
      );
      poolGeometry.setAttribute(n, a);
      return a;
    },
    positionAttribute = din('aP'),
    colorAttribute = din('aC'),
    extraAttribute = din('aE');
  const poolMesh = createMesh(
    poolGeometry,
    `attribute vec4 aP, aC, aE; void main() { float c = cos(aE.y), s = sin(aE.y); vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * aP.w; vec3 transformed = (modelMatrix * vec4(aP.xyz, 1.)).xyz + direita() * q.x + acima() * q.y;
    vUvP = position.xy + .5; vFaixa = aE.x; vAditivo = aE.w > 1.5 ? 1. : 0.; vCorP = vec4(aC.rgb * (aE.w > 1.5 ? vec3(1.) : pLuz), aC.a); vAlto = aE.w > .5 ? 1. : (transformed.y - aE.z) / max(.05, aP.w * .35); ${VERTEX_OUTPUT} }`,
    `float q = floor(vFaixa), m = fract(vFaixa); vec2 e = vec2(${1 / COLS}, ${1 / ROWS}); vec4 a = texture2D(pMapa, vec2((mod(q, 4.) + vUvP.x) * e.x, 1. - (floor(q / 4.) + 1. - vUvP.y) * e.y)); if (q < 7.) { float w = q + 1.; a = mix(a, texture2D(pMapa, vec2((mod(w, 4.) + vUvP.x) * e.x, 1. - (floor(w / 4.) + 1. - vUvP.y) * e.y)), m); } c.rgb *= mix(.8, 1., a.r) * (.88 + .2 * vUvP.y); c.a *= a.a * smoothstep(0., 1., vAlto);`,
  );
  particleGroup.add(poolMesh);
  let cursor = 0,
    limit = MAX,
    nearby = true;
  const eventPosition = new T.Vector3(),
    wind = new T.Vector2(),
    poolAttributes = [positionAttribute, colorAttribute, extraAttribute];
  let lastWindTime;
  // Sample cumulative wind once a second, covering the entire lifetime of each leaf.
  // A grounded leaf keeps the displacement it reached at the end of its fall.
  const writeWindSample = (second, x, z) => {
    const i = ((second + WIND_HISTORY_LENGTH) % WIND_HISTORY_LENGTH) * 2;
    pWindHistory.value[i] = x;
    pWindHistory.value[i + 1] = z;
  };
  function advectParticles(time, vx, vz) {
    const travel = pWindTravel.value,
      drift = pDustDrift.value,
      second = Math.floor(time);
    if (lastWindTime === undefined) {
      for (let i = second - WIND_HISTORY_LENGTH + 1; i <= second; i++) {
        writeWindSample(i, wind.x * (i - time), wind.y * (i - time));
      }
      lastWindTime = time;
      return;
    }
    const dt = time - lastWindTime;
    if (second > Math.floor(lastWindTime)) {
      // The frame step is capped below a second, so only one sample can cross.
      const crossing = second - lastWindTime;
      writeWindSample(second, travel.x + wind.x * crossing, travel.y + wind.y * crossing);
    }
    travel.x += wind.x * dt;
    travel.y += wind.y * dt;
    drift.x = (drift.x + vx * dt * 0.05) % 13;
    drift.y = (drift.y + vz * dt * 0.05) % 13;
    lastWindTime = time;
  }
  /* In city-block axes. */ const spawn = (o, x, y, z) => {
    const p = P[(cursor = (cursor + 1) % limit)];
    Object.assign(p, D, o);
    p.x = x;
    p.y = y;
    p.z = z;
    p.timeLeft = p.lifetime;
    p.rotation = p.kind ? 0 : randomBetween(0, 6.28);
    return p;
  };
  const spawnDust = (x, y, z, n, strength, color, size) => {
    for (let i = 0; i < n; i++) {
      const a = randomBetween(0, 6.28),
        v = randomBetween(0.15, 0.55) * strength;
      const p = spawn(
        DUST_SETTINGS,
        x + Math.cos(a) * 0.08,
        y + size * 0.25,
        z + Math.sin(a) * 0.08,
      );
      p.vx = Math.cos(a) * v;
      p.vz = Math.sin(a) * v;
      p.vy = randomBetween(0.12, 0.38) * strength;
      p.lifetime = p.timeLeft = randomBetween(0.55, 1.05) * (0.7 + 0.3 * strength);
      p.t0 = size * 0.5;
      p.t1 = size * randomBetween(1.4, 2.1);
      p.r = color[0];
      p.g = color[1];
      p.b = color[2];
      p.a = Math.min(0.7, 0.34 + 0.16 * strength);
      p.floorHeight = y;
      p.vg = randomBetween(-0.7, 0.7);
    }
  };
  const DUST_SETTINGS = { drag: 2.4 },
    SMOKE_SETTINGS = { drag: 0.1 },
    DROPLET_SETTINGS = {
      kind: 1,
      gravity: 7,
      t0: 0.035,
      t1: 0.025,
      r: 0.8,
      g: 0.88,
      b: 0.95,
      a: 0.7,
    },
    SPARK_SETTINGS = { kind: 2, gravity: 8, t0: 0.09, t1: 0.04, r: 6, g: 3, b: 0.8, a: 1 },
    DIRT_COLOR = [0.4, 0.31, 0.21],
    RUBBER_COLOR = [0.55, 0.54, 0.53];
  // Rooftop vents use the boxes drawn by baixo(). Manhole covers sit on the road, clear of parked cars.
  const emitters = [];
  Q.baixos
    .filter((b) => b.telhado === 'reto' && b.h > 4)
    .forEach((b) =>
      emitters.push({
        x: b.c[2] - 2,
        y: PISO + b.h + 0.85,
        z: -(b.c[1] + 1.8),
        isManhole: 0,
        delay: 0,
      }),
    );
  const MANHOLES = [
    [-42, -56.6],
    [44, 71.4],
    [79.6, 26],
  ];
  for (const [x, y] of MANHOLES) emitters.push({ x, y: 0.03, z: -y, isManhole: 1, delay: 0 });
  const manholeCovers = new T.InstancedMesh(
    new T.CylinderGeometry(0.36, 0.36, 0.012, 20),
    new T.MeshStandardMaterial({ color: '#3b3d3f', roughness: 0.6, metalness: 0.4 }),
    MANHOLES.length,
  );
  MANHOLES.forEach(([x, y], i) =>
    manholeCovers.setMatrixAt(i, new T.Matrix4().makeTranslation(x, 0.014, -y)),
  );
  outdoorGroup.add(manholeCovers);
  const emit = (b) => {
    const v = wind;
    if (b.isManhole) {
      const p = spawn(
        SMOKE_SETTINGS,
        b.x + randomBetween(-0.15, 0.15),
        b.y + 0.1,
        b.z + randomBetween(-0.15, 0.15),
      );
      p.vx = v.x * 0.22;
      p.vz = v.y * 0.22;
      p.vy = randomBetween(0.45, 0.75);
      p.lifetime = p.timeLeft = randomBetween(1.8, 2.9);
      p.t0 = 0.35;
      p.t1 = randomBetween(1.1, 1.6);
      p.r = p.g = p.b = 0.95;
      p.a = 0.38;
      p.floorHeight = 0.02;
      p.vg = randomBetween(-0.4, 0.4);
    } else {
      const p = spawn(SMOKE_SETTINGS, b.x, b.y, b.z);
      p.vx = v.x * 0.5 + randomBetween(-0.1, 0.1);
      p.vz = v.y * 0.5 + randomBetween(-0.1, 0.1);
      p.vy = randomBetween(1.3, 1.75);
      p.lifetime = p.timeLeft = randomBetween(4, 5.6);
      p.t0 = 0.45;
      p.t1 = randomBetween(2, 2.9);
      p.r = p.g = 0.82;
      p.b = 0.84;
      p.a = 0.5;
      p.floorHeight = b.y - 0.4;
      p.vg = randomBetween(-0.3, 0.3);
    }
  };

  let q = -1;
  const updateCounts = (quality) => {
    if (q === quality) return;
    q = quality;
    const k = PARTICLE_DENSITY[q];
    dustGeometry.instanceCount = DUST_COUNT * k;
    leafGeometry.instanceCount = LEAF_COUNT * k;
    fireflyGeometry.instanceCount = FIREFLY_COUNT * k;
    limit = Math.floor(MAX * k);
    for (const p of P) p.timeLeft = 0;
  };
  const bellCurve = (h, c, l) => Math.exp(-(((h - c) / l) ** 2));
  return {
    nivel(n) {
      particleGroup.visible = n > 0;
      updateCounts(n < 2 ? 0 : (F.q?.vida ?? 2));
    },
    passo(dt) {
      const J = F.jogo(),
        V = F.visivel,
        highView = !!S.dentro && S.dentro.k > 0,
        indoors = !!(J && S.dentro && J.sala),
        night = u.uNoite.value;
      nearby = !V || V.ativo;
      outdoorGroup.visible = !highView && nearby;
      const M = S.mundo.matrixWorld.elements,
        { x: vx, y: vy } = u.uVento.value;
      wind.set(vx * M[0] + vy * M[2], vx * M[8] + vy * M[10]);
      advectParticles(u.uTempo.value, vx, vy);
      fireflies.visible = night > 0.5;
      leaves.visible = !S.dentro || !!J;
      const light = pLuz.value.setRGB(0, 0, 0);
      light.r = S.sol.color.r * S.sol.intensity * 0.2 + S.ceu.color.r * S.ceu.intensity * 0.16;
      light.g = S.sol.color.g * S.sol.intensity * 0.2 + S.ceu.color.g * S.ceu.intensity * 0.16;
      light.b = S.sol.color.b * S.sol.intensity * 0.2 + S.ceu.color.b * S.ceu.intensity * 0.16;
      const m = Math.max(light.r, light.g, light.b);
      if (m > 1.1) light.multiplyScalar(1.1 / m);
      pOuro.value = Math.min(1, bellCurve(F.hora, 17.4, 1.5) + bellCurve(F.hora, 6.6, 1.2));
      pLume.value = (indoors ? 0.5 : 0.3 * (1 - night)) + 0.6 * pOuro.value * (1 - night);
      pLume.value *= 1 - (indoors ? 0 : u.uChuva.value);
      dust.visible = !!J && pLume.value > 0.01;
      if (J) pCentro.value.copy(J.pos);
      if (!highView && nearby)
        for (const b of emitters)
          if ((b.delay -= dt) < 0) {
            b.delay = (b.isManhole ? 0.5 : 0.36) * randomBetween(0.7, 1.3) * EMITTER_DELAY[q];
            emit(b);
          }
      let n = 0;
      const A = positionAttribute.array,
        C = colorAttribute.array,
        E = extraAttribute.array,
        v = wind;
      for (let i = 0; i < limit; i++) {
        const p = P[i];
        if (p.timeLeft <= 0) continue;
        p.timeLeft -= dt;
        if (p.timeLeft <= 0) continue;
        const k = 1 - p.timeLeft / p.lifetime,
          r = Math.exp(-p.drag * dt);
        p.vx *= r;
        p.vz *= r;
        p.vy = p.vy * r - p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (!p.kind) {
          p.x += v.x * 0.12 * k * dt;
          p.z += v.y * 0.12 * k * dt;
        } else if (p.y < p.floorHeight) {
          p.y = p.floorHeight;
          p.vy *= -0.3;
        }
        p.rotation += p.vg * dt;
        const j = n++ * 4,
          e = Math.sqrt(k);
        A[j] = p.x;
        A[j + 1] = p.y;
        A[j + 2] = p.z;
        A[j + 3] = p.t0 + (p.t1 - p.t0) * e;
        C[j] = p.r;
        C[j + 1] = p.g;
        C[j + 2] = p.b;
        C[j + 3] = p.a * Math.min(1, k * 9) * (1 - k) ** (p.kind ? 0.5 : 0.75);
        E[j] = p.kind === 0 ? k * 6.99 : p.kind === 1 ? 9 : 8;
        E[j + 1] = p.rotation;
        E[j + 2] = p.floorHeight;
        E[j + 3] = p.kind;
      }
      poolGeometry.instanceCount = n;
      poolMesh.visible = n > 0;
      if (n)
        for (const a of poolAttributes) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, n * 4);
          a.needsUpdate = true;
        }
    },
    evento(name, d) {
      if (!F.nivel || !Number.isFinite(d.x)) return;
      eventPosition.set(d.x, d.y ?? 0, d.z);
      F.visivel?.local(eventPosition, eventPosition);
      const { x, y, z } = eventPosition,
        f = d.forca ?? 1;
      if (name === 'passo') {
        if (d.casa) return;
        if (u.uMolhado.value > 0.4) {
          for (let i = 0; i < (d.corre ? 6 : 3); i++) {
            const p = spawn(
                DROPLET_SETTINGS,
                x + randomBetween(-0.06, 0.06),
                y + 0.03,
                z + randomBetween(-0.06, 0.06),
              ),
              a = randomBetween(0, 6.28),
              v = randomBetween(0.3, 0.9);
            p.vx = Math.cos(a) * v;
            p.vz = Math.sin(a) * v;
            p.vy = randomBetween(0.7, 1.6);
            p.lifetime = p.timeLeft = randomBetween(0.25, 0.42);
            p.floorHeight = y;
          }
        } else
          spawnDust(
            x,
            y,
            z,
            d.corre ? 3 : 1,
            d.corre ? 0.9 : 0.45,
            DIRT_COLOR,
            d.corre ? 0.26 : 0.16,
          );
      } else if (name === 'poeira')
        spawnDust(x, y, z, Math.min(10, Math.round(3 + 4 * f)), f, DIRT_COLOR, 0.32);
      else if (name === 'pneu') {
        if (u.uMolhado.value < 0.4)
          spawnDust(x, y, z, Math.min(5, Math.round(1 + 2 * f)), 0.9 * f, RUBBER_COLOR, 0.4);
      } else if (name === 'faisca')
        for (let i = 0; i < 9; i++) {
          const p = spawn(SPARK_SETTINGS, x, y, z),
            a = randomBetween(0, 6.28),
            v = randomBetween(0.4, 1.8);
          p.vx = Math.cos(a) * v;
          p.vz = Math.sin(a) * v;
          p.vy = randomBetween(0.6, 2.2);
          p.lifetime = p.timeLeft = randomBetween(0.25, 0.6);
          p.floorHeight = y - 1.5;
        }
    },
  };
}

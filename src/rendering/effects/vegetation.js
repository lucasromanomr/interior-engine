// Vegetation uses canopy leaf cards, palm leaflets, grass, and ground cover animated by wind.
// Read the finished scene (S.fixos and S.solidos) and add meshes to F.grupo. S.e.codigo seeds the garden for repeatable results.
// vegetacao-calculo.js computes leaf placement in a Worker. This module handles shaders, meshes, and per-frame updates.
import {
  COPAS as CANOPIES,
  FRONDES as PALM_FRONDS,
  formas as createBaseGeometry,
  sorteio as seededRandom,
  suave as smoothStep,
} from './vegetation-math.js';
import { trabalha as dispatchTask } from '../../workers/pool.js';
const materialName = (o) => (o.userData.inteiro || o.material).name;

/* Shaders */
const WIND = `
uniform float uTempo; uniform vec2 uVento; uniform float uNivel; uniform vec3 uEu; uniform bool uVegMotion;
vec3 ventoVeg(vec3 p) { if (!uVegMotion) return vec3(0.); float f = length(uVento) + .001; vec2 n = uVento / f; float a = dot(p.xz, n);
  float raj = .5 + .5 * sin(a * .13 - uTempo * .8 + sin(p.z * .07 + p.x * .03 + uTempo * .23) * 1.7);
  float k = f * (raj * .8 + (.25 + raj * .6) * (sin(a * .6 - uTempo * 1.9) * .5 + sin(p.x * .9 + p.z * 1.3 + uTempo * 2.7) * .25));
  return vec3(n.x * k, -abs(k) * .12, n.y * k); }
float pesoVeg(float y) { return .02 + .024 * clamp(y - .8, 0., 12.); }
`;
// Pixel size in meters at the sample point for either camera projection. K controls the visible grass fraction.
const LOD = `
uniform float uAltura; uniform vec4 uVeg;      // uVeg holds the grass fade start and end, leaf scale, and leaf fade start.
float metroPixel(vec3 w) { vec4 c = projectionMatrix * viewMatrix * vec4(w, 1.); return 2. * c.w / (projectionMatrix[1][1] * uAltura); }
float fatorLod(float m) { return 1. - smoothstep(uVeg.x, uVeg.y, m); }
float folhasLod(float m) { return 1. - .5 * smoothstep(uVeg.w, uVeg.w * 3., m); }
`;
const SUN_LIGHT = `
#if NUM_DIR_LIGHTS > 0
  { vec3 luzV = directLight.direction; float contra = pow(max(dot(-geometryViewDir, luzV), 0.), 2.) * .9 + max(dot(-normal, luzV), 0.) * .32 + .1;
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.15, 1.2, .45) * contra * TRANS * RECIPROCAL_PI; }
#endif
`;
// Vertices are now in world space. Later chunks must avoid applying the instance matrix again.
const WORLD_VERTEX = (
  body,
) => `vec3 transformed; { vec3 w = (instanceMatrix * vec4(position, 1.)).xyz; ${body} transformed = w; }
#undef USE_INSTANCING
#undef USE_BATCHING`;
const LEAF_VERTEX = `vec3 c = instanceMatrix[3].xyz; w = c + (w - c) * uVeg.z * ESCALA; vec3 v = ventoVeg(c); float fase = aNormal.w * 40. + c.x * 3.;
  if (uVegMotion) { w += v * pesoVeg(c.y); vec3 q = w - c; w += vec3(sin(uTempo * 4.1 + fase), sin(uTempo * 5.3 + fase * 1.7), cos(uTempo * 4.7 + fase)) * dot(q, q) * (.1 + .16 * length(v)); } vUvF = vec2((uv.x + aLado) * .5, uv.y);`;
const LEAF_FRAGMENT = `vec4 tx = texture2D(uFolhas, vUvF); float pxF = max(fwidth(vUvF.x) * 1024., fwidth(vUvF.y) * 512.); diffuseColor.a = clamp(tx.g * (1. + max(0., log2(pxF)) * .22), 0., 1.);`;
const CANOPY_SWAY = 'transformed += ventoVeg(transformed) * pesoVeg(transformed.y)';
const PALM_SWAY = `if (uNivel > .5) ${CANOPY_SWAY} * .8;`;
// Allow for strong wind in camera and shadow culling.
const WIND_MARGIN = 1;

function createLeafTexture(T) {
  // Red stores tone and green stores coverage. An opaque canvas prevents mipmapping from brightening the edges.
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d'),
    R = seededRandom('folhas');
  g.fillStyle = 'rgb(105,0,0)';
  g.fillRect(0, 0, 1024, 512);
  const drawLeaf = (x, y, a, L, tom, larg) => {
    g.save();
    g.translate(x, y);
    g.rotate(a);
    for (const [s, k] of [
      [1, 1],
      [-1, 0.8],
    ]) {
      g.fillStyle = `rgb(${(tom * k) | 0},255,0)`;
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(L * 0.25, s * L * larg, L * 0.7, s * L * larg * 0.85, L, 0);
      g.lineTo(0, 0);
      g.fill();
    }
    g.strokeStyle = `rgb(${Math.min(255, tom * 1.18) | 0},255,0)`;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(L * 0.92, 0);
    g.stroke();
    g.restore();
  };
  for (const v of [0, 1]) {
    const X = 256 + v * 512,
      n = v ? 120 : 96;
    for (let i = 0; i < n; i++) {
      const u = i / n,
        a = R.n() * 6.283,
        d = (1 - u) * 178 * Math.sqrt(R.de(0.35, 1)),
        L = R.de(44, 66) * (v ? 0.9 : 1);
      drawLeaf(
        X + Math.cos(a) * d,
        256 + Math.sin(a) * d,
        a + R.de(-0.7, 0.7),
        L,
        100 + u * 80 + R.de(-22, 40),
        v ? 0.27 : 0.36,
      );
    }
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.NoColorSpace;
  t.anisotropy = 4;
  return t;
}
function createGroundTexture(T) {
  // Four patterns: daisy, five-petal flower, clover, and dry leaf. The texture supplies the base color and instances tint it.
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d'),
    em = (i, f) => {
      g.save();
      g.translate(64 + i * 128, 64);
      f();
      g.restore();
    },
    petala = (n, d, a, b, cor) => {
      for (let i = 0; i < n; i++) {
        g.save();
        g.rotate((i / n) * 6.283);
        g.fillStyle = cor(i);
        g.beginPath();
        g.ellipse(d, 0, a, b, 0, 0, 7);
        g.fill();
        g.restore();
      }
    },
    canopy = (r, cor) => {
      g.fillStyle = cor;
      g.beginPath();
      g.arc(0, 0, r, 0, 7);
      g.fill();
    };
  em(0, () => {
    petala(11, 34, 24, 8, (i) => (i % 2 ? '#fff' : '#e6e6ea'));
    canopy(15, '#e8b32c');
  });
  em(1, () => {
    petala(5, 30, 27, 21, (i) => (i % 2 ? '#fff' : '#e2e2e2'));
    canopy(11, '#f4d968');
  });
  em(2, () => {
    petala(3, 28, 25, 23, () => '#fff');
    petala(3, 24, 14, 5, () => '#d5e8c8');
  });
  em(3, () => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(-54, 4);
    g.bezierCurveTo(-24, -40, 26, -34, 54, 0);
    g.bezierCurveTo(26, 30, -20, 34, -54, 4);
    g.fill();
    g.strokeStyle = '#a9a196';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-52, 4);
    g.lineTo(48, 0);
    g.stroke();
  });
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  return t;
}

export function cria(F) {
  const { T, S, Q } = F;
  const motionEnabled = () => !F.calmo && (F.q?.wind ?? 1) > 0;
  const uAltura = { value: 760 },
    uFolhas = { value: createLeafTexture(T) },
    uVeg = { value: new T.Vector4() },
    uVegMotion = { value: motionEnabled() },
    vegetationGroup = new T.Group();
  vegetationGroup.name = 'vegetacao';
  F.grupo.add(vegetationGroup);
  let sceneKey = null,
    builtQuality = -1,
    meshes = [],
    grassMeshes = [],
    leafMeshes = [],
    clippingPlanes = null,
    plantsGroup = null,
    pendingRequest = null;

  /* Materials */
  const patchMaterial = (m, id, patch) => {
    m.name = 'fx-' + id;
    m.onBeforeCompile = (s) => {
      F.injeta(s);
      s.uniforms.uAltura = uAltura;
      s.uniforms.uFolhas = uFolhas;
      s.uniforms.uVeg = uVeg;
      s.uniforms.uVegMotion = uVegMotion;
      patch(s);
    };
    m.customProgramCacheKey = () => 'veg-' + id;
    return m;
  };
  const replaceChunks = (s, shaderPart, l) => {
    for (const [a, b] of l) s[shaderPart] = s[shaderPart].replace(`#include <${a}>`, b);
  };
  const normal = (n) => [
    ['beginnormal_vertex', 'vec3 objectNormal = vec3(0., 1., 0.);'],
    [
      'defaultnormal_vertex',
      `vec3 transformedNormal = normalize((viewMatrix * vec4(${n}, 0.)).xyz);`,
    ],
  ];
  const normalizeFragmentNormal = [
    'normal_fragment_begin',
    '#include <normal_fragment_begin>\n normal = normalize(vNormal);',
  ];
  const leafMaterial = patchMaterial(
    new T.MeshLambertMaterial({ side: T.DoubleSide, alphaTest: 0.5 }),
    'folha',
    (s) => {
      replaceChunks(s, 'vertexShader', [
        [
          'common',
          '#include <common>\nattribute vec4 aNormal; attribute float aLado, aOrdem; varying vec2 vUvF; varying float vAo;' +
            WIND +
            LOD,
        ],
        ...normal('aNormal.xyz'),
        [
          'begin_vertex',
          WORLD_VERTEX(
            'float fl = folhasLod(metroPixel(instanceMatrix[3].xyz)); ' +
              LEAF_VERTEX.replace(
                'ESCALA',
                'inversesqrt(fl) * (1. - smoothstep(fl - .06, fl, aOrdem * .94))',
              ) +
              ' vAo = aNormal.w;',
          ),
        ],
      ]);
      replaceChunks(s, 'fragmentShader', [
        [
          'common',
          '#include <common>\nuniform sampler2D uFolhas; varying vec2 vUvF; varying float vAo;',
        ],
        [
          'alphamap_fragment',
          LEAF_FRAGMENT + ' diffuseColor.rgb *= mix(.5, 1.45, tx.r) * mix(.4, 1.1, vAo);',
        ],
        normalizeFragmentNormal,
        [
          'lights_fragment_end',
          '#include <lights_fragment_end>\n' + SUN_LIGHT.replace('TRANS', '(.35 + .65 * vAo)'),
        ],
      ]);
    },
  );
  const depthMaterial = patchMaterial(
    new T.MeshDepthMaterial({
      depthPacking: T.RGBADepthPacking,
      side: T.DoubleSide,
      alphaTest: 0.5,
    }),
    'sombra',
    (s) => {
      replaceChunks(s, 'vertexShader', [
        [
          'common',
          '#include <common>\nattribute vec4 aNormal; attribute float aLado; varying vec2 vUvF;' +
            WIND +
            LOD,
        ],
        ['begin_vertex', WORLD_VERTEX(LEAF_VERTEX.replace('ESCALA', '1.32'))],
      ]);
      replaceChunks(s, 'fragmentShader', [
        ['common', '#include <common>\nuniform sampler2D uFolhas; varying vec2 vUvF;'],
        ['alphamap_fragment', LEAF_FRAGMENT],
      ]);
    },
  );
  const frondMaterial = patchMaterial(
    new T.MeshLambertMaterial({ side: T.DoubleSide }),
    'fronde',
    (s) => {
      replaceChunks(s, 'vertexShader', [
        ['common', '#include <common>\nattribute vec4 aNormal; varying float vAo;' + WIND],
        ...normal('aNormal.xyz'),
        [
          'begin_vertex',
          WORLD_VERTEX(
            'if (uVegMotion) { w += ventoVeg(w) * pesoVeg(w.y) * .8; w.y += sin(uTempo * 3.3 + aNormal.w * 30.) * .06 * position.y; } vAo = .55 + position.y * .6;',
          ),
        ],
      ]);
      replaceChunks(s, 'fragmentShader', [
        ['common', '#include <common>\nvarying float vAo;'],
        ['color_fragment', '#include <color_fragment>\n diffuseColor.rgb *= vAo;'],
        normalizeFragmentNormal,
        [
          'lights_fragment_end',
          '#include <lights_fragment_end>\n' + SUN_LIGHT.replace('TRANS', '.8'),
        ],
      ]);
    },
  );
  const grassMaterial = patchMaterial(
    new T.MeshLambertMaterial({ side: T.DoubleSide }),
    'grama',
    (s) => {
      replaceChunks(s, 'vertexShader', [
        [
          'common',
          '#include <common>\nattribute float aOrdem; attribute vec2 aFio; varying float vH;' +
            WIND +
            LOD,
        ],
        ...normal('normalize(vec3(aFio.x * .5, 1.6, aFio.y * .5))'),
        [
          'begin_vertex',
          WORLD_VERTEX(`vec3 c = instanceMatrix[3].xyz; float mp = metroPixel(c), k = fatorLod(mp), some = smoothstep(aOrdem - .12, aOrdem + .02, k * 1.12 - .12), h = position.y; vH = h;
        float larg = max(1. + smoothstep(.03, .1, mp), inversesqrt(max(k, .35))); w = c + (w - c) * vec3(larg, some, larg); float alto = length(instanceMatrix[1].xyz) * some;
        if (uVegMotion) { w += ventoVeg(c) * h * h * alto * .75; vec2 q = w.xz - uEu.xz; float d = length(q), pisa = (1. - smoothstep(.15, .75, d)) * step(abs(uEu.y - c.y), 1.2); w.xz += q / max(d, .05) * pisa * h * .2; w.y -= pisa * h * alto * .72; } if (some < .02) w = c - vec3(0., .5, 0.);`),
        ],
      ]);
      replaceChunks(s, 'fragmentShader', [
        ['common', '#include <common>\nvarying float vH;'],
        ['color_fragment', '#include <color_fragment>\n diffuseColor.rgb *= mix(.52, 1.28, vH);'],
        normalizeFragmentNormal,
        [
          'lights_fragment_end',
          '#include <lights_fragment_end>\n' + SUN_LIGHT.replace('TRANS', '(.6 * vH)'),
        ],
      ]);
    },
  );
  const groundVertex = `vec3 c = instanceMatrix[3].xyz; float some = smoothstep(aOrdem - .15, aOrdem + .02, (1. - smoothstep(uVeg.x * 1.67, uVeg.y, metroPixel(c))) * 1.17 - .15); w = c + (w - c) * some;`;
  const groundMaterial = patchMaterial(
    new T.MeshLambertMaterial({ side: T.DoubleSide, alphaTest: 0.5, map: createGroundTexture(T) }),
    'chao',
    (s) => {
      replaceChunks(s, 'vertexShader', [
        [
          'common',
          '#include <common>\nattribute float aOrdem; attribute float aLado;' + WIND + LOD,
        ],
        ...normal('vec3(0., 1., 0.)'),
        ['uv_vertex', '#include <uv_vertex>\n vMapUv = vec2((uv.x + aLado) * .25, uv.y);'],
        [
          'begin_vertex',
          WORLD_VERTEX(
            groundVertex +
              ' if (uVegMotion && aLado < 1.5) { w += ventoVeg(c) * .1; vec2 q = w.xz - uEu.xz; w.y -= (1. - smoothstep(.15, .7, length(q))) * step(abs(uEu.y - c.y), 1.2) * .12; }',
          ),
        ],
      ]);
      replaceChunks(s, 'fragmentShader', [normalizeFragmentNormal]);
    },
  );
  const rockMaterial = patchMaterial(
    new T.MeshLambertMaterial({ flatShading: true }),
    'pedra',
    (s) => {
      replaceChunks(s, 'vertexShader', [
        ['common', '#include <common>\nattribute float aOrdem;' + WIND + LOD],
        ['begin_vertex', WORLD_VERTEX(groundVertex)],
      ]);
    },
  );
  const patchSway = (s, sway) => {
    const wind = WIND.replace(/uniform \w+ (\w+);/g, (declaration, name) =>
      new RegExp(`uniform\\s+\\w+\\s+${name}\\s*;`).test(s.vertexShader) ? '' : declaration,
    );
    replaceChunks(s, 'vertexShader', [
      ['common', '#include <common>\n' + wind],
      ['begin_vertex', '#include <begin_vertex>\n' + sway],
    ]);
  };
  const swayDepth = (id, sway) =>
    patchMaterial(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), id, (s) =>
      patchSway(s, sway),
    );
  const canopyDepthMaterial = swayDepth('miolo-sombra', CANOPY_SWAY + ';');
  const palmDepthMaterial = swayDepth('palmeira-sombra', PALM_SWAY);
  const canopyMaterial = patchMaterial(
    new T.MeshLambertMaterial({ vertexColors: true }),
    'miolo',
    (s) => patchSway(s, CANOPY_SWAY + ';'),
  );
  // Darken the original palm leaves and animate them with the leaflets. Quality level 0 retains their original appearance.
  function patchPalmCanopies() {
    for (const c of PALM_FRONDS) {
      const m = F.materiais.get(c);
      if (!m || m.onBeforeCompile.veg) continue;
      const previousCompile = m.onBeforeCompile,
        id = m.customProgramCacheKey();
      const f = function (s, r) {
        previousCompile.call(this, s, r);
        F.injeta(s);
        if (s.vertexShader.includes('ventoVeg(')) return;
        s.uniforms.uVegMotion = uVegMotion;
        patchSway(s, PALM_SWAY);
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <common>',
            '#include <common>\n' +
              (/uniform\s+float\s+uNivel\s*;/.test(s.fragmentShader)
                ? ''
                : 'uniform float uNivel;'),
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>\n diffuseColor.rgb *= uNivel > 1.5 ? .6 : uNivel > .5 ? .7 : 1.;`,
          );
      };
      f.veg = true;
      m.onBeforeCompile = f;
      m.customProgramCacheKey = () => id + '|veg';
      m.needsUpdate = true;
    }
  }

  /* Meshes */
  const G = createBaseGeometry(T),
    setDetailRange = (m, i) => {
      const f = m.geometry.userData.faixas[i];
      m.geometry.setDrawRange(f[0], f[1]);
    };
  const addMesh = (m) => {
    m.receiveShadow = true;
    m.raycast = () => {};
    vegetationGroup.add(m);
    meshes.push(m);
    return m;
  };
  const padSwayBounds = (g) => {
    g.computeBoundingBox();
    g.boundingBox.expandByScalar(WIND_MARGIN);
    g.computeBoundingSphere();
    g.boundingSphere.radius += WIND_MARGIN;
  };
  // The Worker supplies the arrays. Start with an empty InstancedMesh to skip initializing matrices that will be replaced.
  const createMeshes = (base, mat, batches, configure) =>
    batches.map(({ n, m, c, a, esfera: e, caixa }) => {
      const g = new T.BufferGeometry();
      for (const k in base.attributes) g.setAttribute(k, base.attributes[k]);
      g.setIndex(base.index);
      g.userData.faixas = base.userData.faixas;
      if (g.userData.faixas) g.setDrawRange(...g.userData.faixas[0]);
      for (const k in a) g.setAttribute(k, new T.InstancedBufferAttribute(a[k], a[k].length / n));
      const im = new T.InstancedMesh(g, mat, 0);
      im.instanceMatrix = new T.InstancedBufferAttribute(m, 16);
      im.instanceColor = new T.InstancedBufferAttribute(c, 3);
      im.count = im.userData.total = n;
      im.boundingSphere = new T.Sphere(new T.Vector3(e[0], e[1], e[2]), e[3] + WIND_MARGIN);
      im.userData.caixa = new T.Box3(
        new T.Vector3(caixa[0], caixa[1], caixa[2]),
        new T.Vector3(caixa[3], caixa[4], caixa[5]),
      ).expandByScalar(0.4);
      im.matrixAutoUpdate = false;
      configure?.(im);
      return addMesh(im);
    });
  function buildMeshes(r) {
    // The canopy core is a smaller, darker version of the original. Hide the original by layer so it remains in the GLB.
    for (const canopy of r.miolos) {
      const g = new T.BufferGeometry();
      for (const k in canopy) g.setAttribute(k, new T.BufferAttribute(canopy[k], 3));
      padSwayBounds(g);
      const m = addMesh(new T.Mesh(g, canopyMaterial));
      m.castShadow = true;
      m.customDepthMaterial = canopyDepthMaterial;
    }
    leafMeshes = createMeshes(G.folha, leafMaterial, r.folhas, (m) => {
      let n = 0,
        d = 0;
      // Leaf LOD can enlarge cards beyond the worker's rest-pose bounds.
      m.boundingSphere.radius += 1.5;
      m.castShadow = true;
      m.customDepthMaterial = depthMaterial;
      m.onBeforeShadow = () => {
        n = m.count;
        d = m.geometry.drawRange.start;
        m.count = Math.ceil(m.userData.total * 0.55);
        setDetailRange(m, 1);
      };
      m.onAfterShadow = () => {
        m.count = n;
        setDetailRange(m, d ? 1 : 0);
      };
    });
    createMeshes(G.fronde, frondMaterial, r.frondes);
    grassMeshes = [
      ...createMeshes(G.grama, grassMaterial, r.grama),
      ...createMeshes(G.chao, groundMaterial, r.chao),
      ...createMeshes(G.pedra, rockMaterial, r.pedras),
    ];
  }
  // Send numeric scene inputs only. Include full plant meshes and the ground, walls, and street.
  const collectInputs = (v) => ({
      v,
      codigo: S.e.codigo,
      troncos: S.solidos
        .filter((s) => s.que === 'arvore')
        .slice(0, Q.arvores.length + Q.ruaArvores.length)
        .map((s) => s.d),
      plantas: plantsGroup.children
        .filter((o) => o.isMesh && [...CANOPIES, ...PALM_FRONDS].includes(materialName(o)))
        .map((o) => ({ nome: materialName(o), pos: o.geometry.attributes.position.array })),
    }),
    collectGroundInputs = () => ({
      base: Q.base,
      construcoes: [...Q.predios, ...Q.baixos].map(({ c, p }) => (c ? { c } : { p })),
      solidos: S.solidos.map(({ t, d }) => ({ t, d })),
      terreno: S.fixos.slice(0, 4).flatMap((g, i) => {
        const l = [];
        if (i !== 2)
          g.traverse((o) => {
            if (o.isMesh)
              l.push({
                verde: i ? '' : materialName(o),
                pos: o.geometry.attributes.position.array,
                idx: o.geometry.index?.array,
              });
          });
        return l;
      }),
    });

  function clearMeshes() {
    for (const m of meshes) {
      vegetationGroup.remove(m);
      for (const k of ['position', 'normal', 'uv', 'aFio']) m.geometry.deleteAttribute(k);
      m.geometry.setIndex(null);
      m.geometry.dispose();
      m.dispose?.();
    }
    meshes = [];
    grassMeshes = [];
    leafMeshes = [];
  }
  const requestGeometry = (D) =>
    Promise.all([
      dispatchTask('vegetacao', { ...D, parte: 'folhas', cercas: Q.cercas }),
      dispatchTask('vegetacao', { ...D, ...collectGroundInputs(), parte: 'chao' }),
    ]).then((l) => Object.assign({}, ...l));
  const getRequest = (v) =>
      pendingRequest?.sceneKey === S.fixos && pendingRequest.v === v
        ? pendingRequest
        : (pendingRequest = { sceneKey: S.fixos, v, r: requestGeometry(collectInputs(v)) }),
    findPlants = () => (plantsGroup = S.fixos.find((g) => g.name === 'plantas'));
  const getQuality = () => {
    const { nivel, vegetacao } = F.predef || !F.comeca ? { nivel: F.nivel, ...F.q } : F.comeca;
    return [nivel, nivel < 2 ? 0 : (vegetacao ?? 2)];
  }; // Use the incoming quality setting before the first nivel() call.
  // At startup, compute high-quality grass before cenario.js adds obstacles. Other qualities wait for the first nivel() call.
  const precompute = (v) => v === 2;
  // Rebuild only when the scene or quality changes. F.segura keeps the last frame visible until the result arrives.
  function refreshVegetation() {
    const [n, v] = getQuality();
    uVegMotion.value = motionEnabled();
    patchPalmCanopies();
    uVeg.value.set(
      ...[
        [0.012, 0.11, 1.55, 0.035],
        [0.014, 0.12, 1.24, 0.03],
        [0.018, 0.15, 1, 0.035],
      ][v],
    );
    for (const o of S.fixos.find((g) => g.name === 'plantas')?.children || []) {
      if (!o.isMesh) continue;
      const name = materialName(o);
      if (CANOPIES.includes(name)) o.layers.mask = n ? 0 : 1;
      if (o.castShadow && !o.customDepthMaterial && PALM_FRONDS.includes(name)) {
        o.customDepthMaterial = palmDepthMaterial;
        padSwayBounds(o.geometry);
      }
    }
    if (!n || (sceneKey === S.fixos && builtQuality === v) || (!F.predef && !precompute(v))) return;
    sceneKey = S.fixos;
    builtQuality = v;
    if (!findPlants()) {
      pendingRequest = null;
      return clearMeshes();
    }
    const request = getRequest(v);
    F.segura?.(
      request.r.then(
        (r) => {
          if (pendingRequest !== request) return;
          pendingRequest = null;
          clearMeshes();
          clippingPlanes = undefined;
          buildMeshes(r);
          updateClipping();
          // The first bounds list may predate the Worker response.
          F.modulos.visibilidade?.atualizaCaixas();
          F.sombra();
          return F.aquece?.();
        },
        (x) => {
          console.error('Vegetation generation failed', x);
          if (pendingRequest === request) pendingRequest = sceneKey = null;
        },
      ),
    );
  }
  // Use the same clipping planes as the existing trees when a building is open.
  function updateClipping() {
    const o = plantsGroup?.children.find((m) => m.isMesh);
    if (!o) return;
    const p = o.material.clippingPlanes || null;
    if (p === clippingPlanes) return;
    clippingPlanes = p;
    for (const m of [
      leafMaterial,
      depthMaterial,
      frondMaterial,
      canopyMaterial,
      canopyDepthMaterial,
    ]) {
      m.clippingPlanes = p;
      m.clipIntersection = o.material.clipIntersection;
      m.clipShadows = o.material.clipShadows;
      m.needsUpdate = true;
    }
  }
  if (F.comeca?.nivel && precompute(getQuality()[1]) && findPlants()) getRequest(2); // Let the Worker start while the other modules initialize.
  return {
    refez: refreshVegetation,
    nivel: refreshVegetation,
    cortes: updateClipping,
    passo() {
      updateClipping();
      const c = S.cam,
        H = S.canvas.clientHeight || 1;
      uAltura.value = H;
      const base = 2 / (c.projectionMatrix.elements[5] * H),
        perspective = c.isPerspectiveCamera;
      const u = uVeg.value,
        pixelSizeAt = (m) =>
          base * (perspective ? Math.max(0.1, m.userData.caixa.distanceToPoint(c.position)) : 1);
      for (const m of grassMeshes) {
        const mp = pixelSizeAt(m),
          f = m.geometry.userData.faixas,
          k = 1 - smoothStep(f ? u.x : u.x * 1.67, u.y, mp);
        m.count = Math.min(
          m.userData.total,
          Math.ceil(m.userData.total * Math.max(0, k * 1.17 - 0.02)),
        );
        m.visible = k > 0.01;
        if (f) setDetailRange(m, mp > 0.007 || !builtQuality ? 1 : 0);
      }
      for (const m of leafMeshes) {
        const mp = pixelSizeAt(m);
        m.count = Math.min(
          m.userData.total,
          Math.ceil(m.userData.total * 1.07 * (1 - 0.5 * smoothStep(u.w, u.w * 3, mp))),
        );
        setDetailRange(m, mp > 0.02 || !builtQuality ? 1 : 0);
      }
    },
  };
}

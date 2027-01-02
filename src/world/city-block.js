// City block streets, lots, buildings, and landscaping with explorable floors.
import * as T from 'three';
import { QUARTEIRAO } from './city-block-data.js';
import { geraPiso } from '../generation/tower-layouts.js';
import {
  compacta,
  modoParede,
  aoMudarParede,
  menuParedes,
  fachadaNaFrente,
} from '../assets/catalog.js';
import { MODELOS } from './building-models.js';
import { BLOCK_FRAME, toLocalFrame, fromLocalFrame, floorViewBounds } from './coordinates.js';
import { createFloorLoader } from './floor-loader.js';
import { createFloorSession } from './floor-session.js';
import { floorName, renderFloorPanel, renderFloorLabels } from './floor-panel.js';
import { createLiteCity } from './lite-city.js';
import { SHADOWS } from '../rendering/feature-flags.js';
import { createWindowLighting } from '../rendering/lighting/window-lighting.js';
import {
  roofPlane,
  foregroundAboveFloor,
  clippedMaterials,
  clipGroup,
  restoreGroup,
  updateInteriorVisibility,
} from './visibility.js';

import {
  ANDAR,
  TERREO,
  PISO,
  sorteio,
  materials,
  Peca,
  VIDROS,
  parede,
  recorta,
  desloca,
  balconyArc,
  buildCurvedBalcony,
  ehRecuada,
  vaosDoLado,
  floorOpenings,
  torre,
  buildLowRise,
  buildStaticBlock,
} from './block-geometry.js';
export {
  ANDAR,
  TERREO,
  PISO,
  semSolidos,
  sorteio,
  Peca,
  VIDROS,
  ESQUADRIA,
  PERSIANA,
  parede,
  janela,
  vaosPara,
  telhado,
  recorta,
  desloca,
  ehRecuada,
  vaosDoLado,
  torre,
  VERDES,
  copa,
  arvore,
  palmeira,
  carro,
  quadra,
  piscina,
  parquinho,
} from './block-geometry.js';
// The neighborhood supplies its own streets and the sidewalks across from the block.
let Q = QUARTEIRAO;
const BLOCK_IN_NEIGHBORHOOD = {
  ...QUARTEIRAO,
  base: null,
  calcadas: [],
  ruaArvores: QUARTEIRAO.ruaArvores.slice(0, 22),
  estaciona: QUARTEIRAO.estaciona.filter((_, i) => i !== 2 && i !== 3),
};
export const planta = (id, k, codigo) =>
  geraPiso(findBuilding(id), floorOpenings(findBuilding(id)), k, codigo);

/* ---------- Scene setup ---------- */
const $ = (id) => document.getElementById(id),
  el = (t, p = {}, ...f) => {
    const e = Object.assign(document.createElement(t), p);
    e.append(...f);
    return e;
  };
const STORAGE_KEY = 'editor-quarteirao-v1',
  FACADE_COLORS = [
    '#efece6',
    '#efe3c4',
    '#e2cfae',
    '#d9b99a',
    '#c98f74',
    '#b9c3b2',
    '#aebdc9',
    '#8d99a8',
  ];
const BLOCK_BUILDINGS = [...QUARTEIRAO.predios, ...QUARTEIRAO.baixos.filter((b) => b.id)];
let neighborhoodModule = null; // Load the neighborhood module when the neighborhood opens.
let neighborhoodBatches;
const neighborhoodBuildings = () => (S?.bairro ? neighborhoodModule.torres() : []),
  findBuilding = (id) =>
    BLOCK_BUILDINGS.find((b) => b.id === id) ||
    neighborhoodModule?.torres().find((b) => b.id === id) ||
    Object.values(MODELOS).find((m) => m.id === id);
const buildingFootprint = (B) =>
  B.pm ||
  B.p || [
    [B.c[0], B.c[1]],
    [B.c[2], B.c[1]],
    [B.c[2], B.c[3]],
    [B.c[0], B.c[3]],
  ];

/* ---------- Scene coordinates ---------- */
// Neighborhood towers have different headings. Rotate the world to align floors with the scene axes.
// The scene frame stores the neighborhood position and heading of the current origin.
const currentFrame = () => S.quadro || BLOCK_FRAME;
export const noQuadro = (point, frame = currentFrame()) => toLocalFrame(point, frame);
export const doQuadro = (point, frame = currentFrame()) => fromLocalFrame(point, frame);
const placeAt = (g, m) => {
  g.position.set(m.x, 0, -m.y);
  g.rotation.y = m.a;
  return g;
};
function setFrame(q, vira = true) {
  const antes = currentFrame(),
    d = (q || BLOCK_FRAME).a - antes.a;
  if ((q || null) === S.quadro) return;
  S.quadro = q || null;
  const [x, y] = noQuadro([0, 0]);
  S.mundo.position.set(x, 0, -y);
  S.mundo.rotation.y = -(q || BLOCK_FRAME).a;
  S.mundo.updateMatrixWorld(true);
  S.az -= d;
  if (vira) S.quarto = Math.round((S.az - Math.PI / 4) / (Math.PI / 2));
  S.luzEm = null;
  S.sujo = true; // Preserve the updateCamera heading before aligning it with the tower.
}
let S = null,
  api = null; // Scene state and the editor API.
let floorLoader, floorSession;
let liteCity;
let mobileVisuals;

export function enableMobileVisuals() {
  if (!api?.celular || !S?.jogo || !window.jogo)
    return Promise.reject(new Error('The mobile game session is not ready.'));
  mobileVisuals ??= import('../rendering/effects/registry.js')
    .then(async ({ inicia }) => {
      // Effects initialization reads the original terrain for procedural vegetation and water.
      S.liteCity.setActive(false);
      const fx = await inicia({
        S,
        // Effects use the central block's bounds even when the neighborhood supplies the ground.
        Q: QUARTEIRAO,
        materiais: materials,
        anoitece,
        sombra: invalidateShadows,
        PISO,
        mobileUi: api.celular,
      });
      S.liteCity.setActive(!fx.nivel);
      return fx;
    })
    .catch((error) => {
      S.liteCity.setActive(true);
      mobileVisuals = undefined;
      throw error;
    });
  return mobileVisuals;
}
const newSeed = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31],
  ).join('');
function loadSettings() {
  let e = {};
  try {
    e = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {}
  const m = {};
  for (const [id, v] of Object.entries(e.mudou || {})) {
    const b = { id };
    if (v && (/^t\d{1,3}$/.test(id) || QUARTEIRAO.predios.some((x) => x.id === id)))
      m[b.id] = {
        ...(Number.isInteger(v.andares) &&
          v.andares >= 2 &&
          v.andares <= 40 && { andares: v.andares }),
        ...(FACADE_COLORS.includes(v.cor) && { cor: v.cor }),
      };
  }
  return {
    codigo: typeof e.codigo === 'string' && /^\w{1,20}$/.test(e.codigo) ? e.codigo : 'QUADRA',
    mudou: m,
  };
}
const saveSettings = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(S.e));
  } catch {}
};
function mountScene() {
  const mobile = api.celular,
    canvas = $('qcena'),
    render = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }),
    cena = new T.Scene(),
    cam = new T.OrthographicCamera(-1, 1, 1, -1, 1, 2600);
  cena.background = new T.Color('#bcd9e2');
  render.shadowMap.enabled = SHADOWS;
  render.shadowMap.autoUpdate = false;
  render.shadowMap.type = T.PCFShadowMap;
  const ceu = new T.HemisphereLight('#f7fbff', '#d2c8b8', 2.45),
    sol = new T.DirectionalLight('#fff1da', 2.35);
  sol.castShadow = SHADOWS;
  sol.shadow.mapSize.setScalar(mobile ? 2048 : 4096);
  sol.shadow.bias = -0.0006;
  sol.shadow.normalBias = 0.12;
  Object.assign(sol.shadow.camera, {
    left: -128,
    right: 128,
    top: 128,
    bottom: -128,
    near: 1,
    far: 460,
  });
  const mundo = new T.Group();
  cena.add(ceu, sol, sol.target, mundo);
  S = {
    mundo,
    quadro: null,
    bairro: null,
    luzEm: null,
    canvas,
    render,
    cena,
    cam,
    ceu,
    sol,
    e: mobile ? { codigo: 'QUADRA', mudou: {} } : loadSettings(),
    predios: new Map(),
    fixos: [],
    az: Math.PI / 4,
    quarto: 0,
    zoom: 1,
    pan: new T.Vector2(),
    sel: null,
    sujo: true,
    ritmoLimitado: false,
  };
  if (mobile) {
    liteCity = createLiteCity(
      S,
      (active) => neighborhoodBatches?.setNeighborhoodLiteMaterials(S.bairro, active),
      invalidateShadows,
    );
    S.liteCity = { setActive: liteCity.setActive };
  }
  S.windowLighting = createWindowLighting(S);
  const getEditor = () => api;
  floorLoader = createFloorLoader({
    state: S,
    getEditor,
    findBuilding,
    generateFloor: planta,
    quarterTurn,
    dispose: disposeGroup,
  });
  floorSession = createFloorSession({
    state: S,
    getEditor,
    loader: floorLoader,
    findBuilding,
    quarterTurn,
    setFrame,
    selectBuilding,
    dispose: disposeGroup,
    clip: corta,
    createSlab: createFloorSlab,
    attachFacade: attachMovingFacade,
    invalidateShadows,
    updateLight: updateSunlight,
    updatePanel: updateFloorPanel,
    updateLabels,
    showNotice: showFloorNotice,
    floorHeight,
  });
  rebuildWorld();
  if (!mobile) bindControls();
  new ResizeObserver(() => {
    S.sujo = true;
  }).observe(canvas);
  canvas.addEventListener('webglcontextrestored', () => {
    if (render.getContext().isContextLost()) return;
    render.setRenderTarget(null);
    invalidateShadows();
  });
  S.luz = updateSunlight;
  S.luzes = Array.from({ length: mobile ? 3 : 6 }, () => {
    const l = new T.PointLight('#ffd9a0', 0, 7, 1.6);
    cena.add(l);
    return l;
  }); // Keep the lights allocated so starting the game does not recompile every shader.
  if (!mobile)
    S.desktopEffects = import('../rendering/effects/registry.js')
      .then((m) =>
        m.inicia({ S, Q, materiais: materials, anoitece, sombra: invalidateShadows, PISO }),
      )
      .catch((error) => {
        console.error('efeitos', error);
        const fx = S.fx;
        fx?.grupo.removeFromParent();
        if (window.fx === fx) delete window.fx;
        S.fx = null;
        S.render.setRenderTarget(null);
        S.sujo = true;
      });
}
const disposeGroup = (g) => {
  liteCity?.remove(g);
  g.removeFromParent();
  const l = [];
  g.traverse((o) => {
    if (o.geometry) l.push(o.geometry);
  });
  l.forEach((x) => x.dispose());
}; // Collect geometry first because dispose listeners can remove meshes.
function rebuildBuilding(id) {
  if (S.dentro) S.dentro.corteTorres = null;
  const B = findBuilding(id),
    v = S.e.mudou[id] || {},
    a = S.predios.get(id);
  if (a) disposeGroup(a);
  const g = B.mundo
    ? S.bairro.torre(B, v)
    : B.p
      ? torre(B, S.e.codigo, v.andares, { ...B.cores, ...(v.cor && { parede: v.cor }) })
      : buildLowRise(B, S.e.codigo, Q.baixos.indexOf(B));
  S.predios.set(id, g);
  S.mundo.add(g);
  invalidateShadows();
  if (!S.refazendo) {
    liteCity?.refresh();
    S.fx?.refez?.();
  }
}
function rebuildWorld() {
  S.refazendo = true;
  const c = S.e.codigo;
  S.fixos.forEach(disposeGroup);
  const { meshes, obstacles } = buildStaticBlock(Q, c);
  S.fixos = meshes;
  S.solidos = obstacles;
  S.fixos.forEach((g) => S.mundo.add(g));
  for (const b of [...BLOCK_BUILDINGS, ...neighborhoodBuildings()]) rebuildBuilding(b.id);
  S.refazendo = false;
  liteCity?.refresh();
  S.fx?.refez?.();
  updateLabels();
}
const invalidateShadows = () => {
  S.render.shadowMap.needsUpdate = true;
  S.sujo = true;
};
// Show or hide the surrounding neighborhood.
export async function mudaBairro(v) {
  if (v === !!S.bairro || S.mudando) return;
  S.mudando = true;
  const b = $('qbairro');
  if (b) b.disabled = true;
  $('qaviso').textContent = v ? 'Montando o bairro…' : '';
  try {
    if (S.jogo) S.jogo.fim();
    if (S.dentro) leaveBuilding(false);
    selectBuilding(null);
    if (v) {
      neighborhoodModule ||= await import('./neighborhood.js');
      if (liteCity) neighborhoodBatches ||= await import('./neighborhood/geometry-batches.js');
      await neighborhoodModule.carrega();
      await new Promise((f) => setTimeout(f, 30));
    }
    if (S.bairro) {
      S.bairro.limpa();
      for (const B of neighborhoodBuildings()) {
        disposeGroup(S.predios.get(B.id));
        S.predios.delete(B.id);
      }
      S.bairro = null;
    }
    Q = v ? BLOCK_IN_NEIGHBORHOOD : QUARTEIRAO;
    if (v) {
      S.bairro = new neighborhoodModule.Bairro({ poe: placeAt, codigo: () => S.e.codigo });
      S.bairro.monta();
      S.mundo.add(S.bairro.g);
    }
    S.zoom = 1;
    S.pan.set(0, 0);
    S.luzEm = null;
    rebuildWorld();
    updateSunlight();
    $('qaviso').textContent = '';
  } catch (x) {
    console.error(x);
    $('qaviso').textContent = 'Não consegui abrir o bairro. Tente de novo.';
    if (api.celular) throw x;
  } finally {
    if (b) b.disabled = false;
    S.mudando = false;
    S.sujo = true;
  }
  if (!api.celular) {
    $('qfonte2').hidden = !S.bairro;
    $('qtopo').querySelector('h1').textContent = S.bairro ? 'Bairro' : 'Quarteirão';
  }
  if (b) {
    b.textContent = S.bairro ? 'Só o quarteirão' : 'Ver o bairro';
  }
}
// Find the point on the neighborhood ground at the center of the view.
function viewCenter() {
  const c = S.cam,
    d = new T.Vector3(0, 0, -1).applyQuaternion(c.quaternion),
    t = -c.position.y / d.y;
  return doQuadro([c.position.x + d.x * t, -(c.position.z + d.z * t)]);
}
function updateNeighborhoodDetail() {
  if (!S.bairro || S.dentro || S.jogo) return;
  const u = (S.cam.right - S.cam.left) / (S.canvas.clientWidth || 1),
    perto = u < 0.24,
    [x, y] = viewCenter(),
    raio = perto
      ? Math.min(150, (Math.hypot(S.canvas.clientWidth, S.canvas.clientHeight * 1.7) * u) / 2)
      : -100;
  if (S.bairro.foco(x, y, raio, S.predios)) invalidateShadows();
  const alvo = perto ? [x, y, 170] : [...S.bairro.centro, 560],
    l = S.luzEm;
  if (!l || l[2] !== alvo[2] || (Math.hypot(l[0] - x, l[1] - y) > 45 && perto)) {
    S.luzEm = alvo;
    updateSunlight();
  }
}
function updateCamera() {
  if (S.jogo) {
    S.jogo.camera();
    if (S.dentro) updateInteriorVisibility(S, noQuadro);
    return;
  }
  if (api.celular) return; // The loading screen covers the scene until the game camera is ready.
  const { cam, canvas, az, dentro: D } = S,
    w = canvas.clientWidth || 1,
    h = canvas.clientHeight || 1,
    [x0, y0, x1, y1] = D ? floorViewBounds(D) : S.bairro ? S.bairro.caixa : Q.base,
    W = x1 - x0,
    F = y1 - y0,
    el = Math.atan(1 / Math.SQRT2),
    larg = W * Math.abs(Math.cos(az)) + F * Math.abs(Math.sin(az)) + (D ? 1.5 : 6),
    alt =
      (W * Math.abs(Math.sin(az)) + F * Math.abs(Math.cos(az))) * Math.sin(el) +
      (D ? 3.5 : 40 * Math.cos(el) + 8),
    u =
      Math.max(
        larg / (D && w > 640 ? w - 276 : w),
        alt / (D && w <= 640 ? h - $('qficha').offsetHeight - 70 : h - (D ? 40 : 0)),
      ) / S.zoom;
  const alvo = new T.Vector3((x0 + x1) / 2, D ? D.h + 1 : 8, -(y0 + y1) / 2),
    dir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  cam.left = (-w * u) / 2;
  cam.right = (w * u) / 2;
  cam.top = (h * u) / 2;
  cam.bottom = (-h * u) / 2;
  cam.position.copy(alvo).addScaledVector(dir, S.bairro ? 1100 : 420);
  cam.lookAt(alvo);
  cam.updateMatrixWorld();
  const dx = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0),
    dy = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
  cam.position
    .addScaledVector(dx, (-S.pan.x + (S.dentro && w > 640 ? 138 : 0)) * u)
    .addScaledVector(
      dy,
      (S.pan.y - (w <= 640 && !$('qficha').hidden ? $('qficha').offsetHeight / 2 + 20 : 0)) * u,
    );
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
  if (D) updateInteriorVisibility(S, noQuadro);
  const longe = S.bairro && !D && u > 0.16;
  // Only lay out labels when the updateCamera, selection, or label list changes.
  const E = cam.matrixWorld.elements,
    lista = $('qnomes').children,
    agora = [
      E[0],
      E[1],
      E[2],
      E[12],
      E[13],
      E[14],
      u,
      w,
      h,
      lista.length,
      lista[0],
      S.sel,
      S.predios.get(S.sel)?.userData.topo,
      S.quadro,
    ];
  if (S.nomesEm?.every((v, i) => v === agora[i])) return;
  S.nomesEm = agora;
  const postos = []; // Hide overlapping labels until the updateCamera gets closer.
  for (const b of [...$('qnomes').children].sort(
    (a, b) => (b.dataset.id === S.sel) - (a.dataset.id === S.sel),
  )) {
    const g = S.predios.get(b.dataset.id),
      [cx, cy] = b.anchor ? [] : noQuadro(g.userData.centro),
      v = (b.anchor ? b.anchor.clone() : new T.Vector3(cx, g.userData.topo + 3, -cy)).project(cam),
      X = ((v.x + 1) / 2) * w,
      Y = ((1 - v.y) / 2) * h,
      l = (b.larg ||= b.offsetWidth || 120) / 2;
    if ((longe && b.dataset.id !== S.sel) || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) {
      b.style.visibility = 'hidden';
      continue;
    }
    b.style.left = X + 'px';
    b.style.top = Y + 'px';
    const livre = !postos.some(([x, y, m]) => Math.abs(x - X) < l + m && Math.abs(y - Y) < 26);
    b.style.visibility = livre ? '' : 'hidden';
    if (livre) postos.push([X, Y, l]);
  }
}
function updateSunlight() {
  const D = S.dentro,
    a = Math.PI / 4 - 1 + (D ? S.mundo.rotation.y : (S.quarto * Math.PI) / 2),
    L = !D && S.luzEm,
    [lx, ly] = L ? noQuadro(L) : [0, 0],
    c = D ? new T.Vector3(D.centro[0], D.h, -D.centro[1]) : new T.Vector3(lx, 0, -ly),
    R = D ? D.raio + (S.jogo ? (D.k ? 5 : 22) : 3) : L ? L[2] : 128,
    longe = Math.max(1, R / 128),
    sc = S.sol.shadow.camera;
  S.sol.target.position.copy(c);
  S.sol.position.set(
    c.x + Math.sin(a) * 150 * longe,
    c.y + 205 * longe,
    c.z + Math.cos(a) * 150 * longe,
  );
  if (sc.right !== R) {
    Object.assign(sc, { left: -R, right: R, top: R, bottom: -R, far: 460 * longe });
    sc.updateProjectionMatrix();
    S.sol.shadow.normalBias = D ? 0.03 : 0.12 * longe;
  }
  S.windowLighting.update();
  invalidateShadows();
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const gameFrameWaits = new Set();
const logicalRenderSize = new T.Vector2();
const idleFrameInterval = 1000 / 60;
let previousTick = 0;
let fastTicks = 0;
let nextIdleFrame = 0;
let skippedTick = false;

// Only regular frames from this session count. Resolve on the next animation tick
// so the browser has a paint opportunity after the second submission.
export async function waitForGameFrames({ signal } = {}) {
  signal?.throwIfAborted();
  if (!S?.jogo || $('quarteirao').hidden)
    throw new DOMException('The game session is not visible.', 'AbortError');
  const { jogo, canvas, render } = S;
  const context = render.getContext();
  const contextError = () => new Error('The game WebGL context was lost.');
  if (context.isContextLost()) throw contextError();

  return new Promise((resolve, reject) => {
    const waiter = { jogo, remaining: 2, finish };
    const abort = () => finish(signal.reason);
    const onContextLost = () => finish(contextError());
    const timeout = setTimeout(
      () => finish(new Error('Timed out waiting for game frames.')),
      15000,
    );
    function finish(error) {
      gameFrameWaits.delete(waiter);
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abort);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (arguments.length) reject(error);
      else resolve();
    }
    signal?.addEventListener('abort', abort, { once: true });
    canvas.addEventListener('webglcontextlost', onContextLost, { once: true });
    gameFrameWaits.add(waiter);
  });
}

function viewIsMoving() {
  if (S.sujo || S.mudando || startingGame) return true;
  if (!S.jogo) return S.az !== Math.PI / 4 + (S.quarto * Math.PI) / 2;
  const game = window.jogo;
  if (!game) return true;
  const { vista, teclas, mov, alvoCam, pos } = game;
  const turning = vista
    ? Math.abs(vista.az - vista.destino) > 0.004 || Math.abs(vista.el - vista.inclina) > 0.004
    : S.az !== Math.PI / 4 + (S.quarto * Math.PI) / 2;
  const floor = S.dentro;
  return (
    turning ||
    teclas.has('w') ||
    teclas.has('a') ||
    teclas.has('s') ||
    teclas.has('d') ||
    game.guia ||
    game.rota ||
    game.preso ||
    game.viajando ||
    game.tarefa ||
    game.desliza ||
    game.vel > 0.025 ||
    mov.lengthSq() > 0.025 ** 2 ||
    Math.abs(alvoCam.x - pos.x) > 0.005 ||
    Math.abs(alvoCam.z - pos.z) > 0.005 ||
    (floor && (!floor.aberto || floor.aberto !== floor.pisos.get(floor.k)))
  );
}

function renderFrame(agora) {
  if (document.hidden || S.render.getContext().isContextLost()) return;
  const interval = agora - previousTick;
  previousTick = agora;
  // Require several faster animation ticks and leave room for 60 Hz timestamp jitter.
  fastTicks = interval > 0 && interval < idleFrameInterval - 1.5 ? Math.min(4, fastTicks + 1) : 0;
  for (const waiter of gameFrameWaits) {
    if (waiter.jogo !== S.jogo) {
      waiter.finish(new DOMException('The game session ended.', 'AbortError'));
    } else if (waiter.remaining === 0) {
      waiter.finish();
    } else {
      S.sujo = true;
    }
  }
  const limit = fastTicks === 4 && !gameFrameWaits.size && !viewIsMoving();
  S.ritmoLimitado = limit || skippedTick;
  if (limit) {
    if (agora + 0.5 < nextIdleFrame) {
      skippedTick = true;
      api.celular?.sampleResolution?.(agora, S.ritmoLimitado);
      return;
    }
    // Carry fractional refresh intervals, e.g. when the display runs at 90 Hz.
    nextIdleFrame =
      (nextIdleFrame && agora - nextIdleFrame < idleFrameInterval ? nextIdleFrame : agora) +
      idleFrameInterval;
  } else {
    nextIdleFrame = 0;
  }
  // The game and effects keep their previous submitted tick and will consume the full interval.
  skippedTick = false;
  try {
    if (!desktopGameStart?.signal.aborted && (!api.celular || S.jogo)) drawFrame(agora);
  } catch (error) {
    if (!gameFrameWaits.size && !desktopGameStart) throw error;
    desktopGameStart?.abort(error);
    for (const waiter of gameFrameWaits) waiter.finish(error);
  }
  api.celular?.sampleResolution?.(agora, S.ritmoLimitado);
}

function drawFrame(agora) {
  S.fx?.medeInicio?.();
  if (S.jogo && S.jogo.quadro(agora) !== false) S.sujo = true;
  S.fx?.passo?.(agora);
  const alvo = Math.PI / 4 + (S.quarto * Math.PI) / 2,
    d = alvo - S.az;
  if (d) {
    S.az =
      Math.abs(d) < 0.004 || reducedMotion.matches
        ? alvo
        : S.az + d * (S.jogo && S.bairro ? 0.07 : 0.18);
    S.sujo = true;
  }
  const c = S.canvas;
  const nativeDpr = devicePixelRatio || 1;
  const r = S.fx?.mobileUi
    ? S.fx.pixelRatio(nativeDpr)
    : Math.min(api.celular?.resolucao ?? 2, nativeDpr) * (S.fx?.escala || 1);
  const dprChanged = S.render.getPixelRatio() !== r;
  if (S.sujo || dprChanged) {
    const width = c.clientWidth;
    const height = c.clientHeight;
    const bufferWidth = Math.floor(width * r);
    const bufferHeight = Math.floor(height * r);
    if (!bufferWidth || !bufferHeight) return;
    S.sujo = false;
    S.render.getSize(logicalRenderSize);
    if (
      dprChanged ||
      logicalRenderSize.x !== width ||
      logicalRenderSize.y !== height ||
      c.width !== bufferWidth ||
      c.height !== bufferHeight
    ) {
      S.render.setDrawingBufferSize(width, height, r);
    }
    updateCamera();
    updateNeighborhoodDetail();
    S.bairro?.enquadra(S);
    S.windowLighting.update();
    if (S.corteNovo) {
      S.corteNovo = false;
      if (S.jogo) S.fx?.aquece?.();
    }
    const observing = gameFrameWaits.size > 0 && !document.hidden;
    const info = S.render.info.render;
    const before = observing ? info.frame : 0;
    const drawn = S.fx?.desenha ? S.fx.desenha() : S.render.render(S.cena, S.cam);
    // The material merge hook can skip drawing and does not forward the return
    // value from the effects renderer. Use the renderer's own submission counters too.
    if (
      observing &&
      drawn !== false &&
      info.frame !== before &&
      info.calls > 0 &&
      c.width >= 2 &&
      c.height >= 2 &&
      S.render.getRenderTarget() === null &&
      !S.render.getContext().isContextLost()
    ) {
      for (const waiter of gameFrameWaits) if (waiter.jogo === S.jogo) waiter.remaining--;
    }
    S.fx?.medeFim?.();
  }
}
function updateLabels() {
  if (api.celular) return;
  if (S.jogo) return $('qnomes').replaceChildren();
  if (S.dentro) return updateFloorLabels();
  $('qnomes').replaceChildren(
    ...($('qrotulos').ariaPressed === 'true' ? [...Q.predios, ...neighborhoodBuildings()] : []).map(
      (B) => {
        const b = el('button', { type: 'button', textContent: B.nome });
        b.dataset.id = B.id;
        b.onclick = () => selectBuilding(B.id);
        return b;
      },
    ),
  );
  S.sujo = true;
}
function selectBuilding(id) {
  if (S.marca) {
    S.marca.removeFromParent();
    S.marca.geometry.dispose();
    S.marca = null;
  }
  S.sel = id;
  if (api.celular) return;
  const cx = $('qficha');
  cx.hidden = !id;
  S.sujo = true;
  for (const b of $('qnomes').children)
    if (b.dataset.id) b.ariaPressed = String(b.dataset.id === id);
  if (!id) return;
  const B = findBuilding(id),
    p = buildingFootprint(B),
    P = new Peca(),
    f = desloca(p, 0.9),
    d = desloca(p, 0.4);
  f.forEach((a, i) => {
    const j = (i + 1) % f.length;
    P.quad('#8deff0', [...a, 0.5], [...f[j], 0.5], [...d[j], 0.5], [...d[i], 0.5]);
  });
  S.marca = P.grupo('marca').children[0];
  S.marca.castShadow = false;
  S.mundo.add(S.marca);
  const v = S.e.mudou[id] || {},
    n = v.andares || B.andares;
  cx.replaceChildren(el('h2', { textContent: B.nome }));
  const med = el('div', { className: 'med' });
  cx.append(med);
  const diz = (n) => {
    med.textContent = B.p
      ? `${n} pavimentos, ${Math.round(S.predios.get(id).userData.topo - (B.telhado ? 4 : 6))} m de altura`
      : 'Construção baixa';
  };
  diz(n);
  if (B.p) {
    const o = el('output', { textContent: n }),
      i = el('input', { type: 'range', id: 'qandares', min: 2, max: 40, value: n });
    i.oninput = () => {
      o.textContent = i.value;
      S.e.mudou[id] = { ...S.e.mudou[id], andares: +i.value };
      rebuildBuilding(id);
      diz(+i.value);
    };
    i.onchange = saveSettings;
    cx.append(el('label', { htmlFor: 'qandares' }, 'Pavimentos', o), i);
    const c = el('div', { className: 'cores' });
    for (const cor of [B.cores.parede, ...FACADE_COLORS.filter((x) => x !== B.cores.parede)]) {
      const b = el('button', {
        type: 'button',
        ariaLabel: 'Cor da fachada ' + cor,
        ariaPressed: String((v.cor || B.cores.parede) === cor),
      });
      b.style.setProperty('--c', cor);
      b.onclick = () => {
        S.e.mudou[id] = { ...S.e.mudou[id], cor };
        if (cor === B.cores.parede) delete S.e.mudou[id].cor;
        rebuildBuilding(id);
        saveSettings();
        c.querySelectorAll('button').forEach((x) => {
          x.ariaPressed = String(x === b);
        });
      };
      c.append(b);
    }
    cx.append(el('div', { className: 't', textContent: 'Fachada' }), c);
  }
  const ac = el('div', { className: 'acoes' }),
    bt = (t, f, dis) => {
      const b = el('button', { type: 'button', textContent: t, disabled: !!dis });
      b.onclick = f;
      ac.append(b);
      return b;
    };
  if (B.gera) {
    const b = bt('Ver por dentro', () => openGeneratedHouse(id));
    b.className = 'largo forte';
    cx.append(
      ac,
      el('div', {
        className: 'med nota',
        textContent:
          'Abre no editor uma casa gerada e mobiliada. A planta não segue o contorno de fora.',
      }),
    );
  }
  if (B.planta) {
    const b = bt('Ver por dentro', () => enterBuilding(id));
    b.className = 'largo forte';
    cx.append(ac);
  }
  if (B.p)
    bt('Voltar ao original', () => {
      delete S.e.mudou[id];
      rebuildBuilding(id);
      saveSettings();
      selectBuilding(id);
    }).className = 'largo';
  if (!ac.isConnected && ac.children.length) cx.append(ac);
}
async function openGeneratedHouse(id) {
  const B = findBuilding(id);
  mostra(false);
  $('volta').hidden = false;
  await api.gera(
    { ...B.gera, codigo: (S.e.codigo + id).toUpperCase().slice(0, 20), manter: true },
    B.nome,
  );
}

/* ---------- Open floors ---------- */
const floorHeight = (building, floor) =>
  building.baixo ? PISO + floor * ANDAR : floor ? PISO + TERREO + (floor - 1) * ANDAR : PISO;
const quarterTurn = () => ((S.quarto % 4) + 4) % 4;

export function corta(group, planes) {
  if (clipGroup(group, planes)) S.corteNovo = true;
}

const enterBuilding = (id, floor) => floorSession.enterBuilding(id, floor);
const leaveBuilding = (restoreSelection = true) => floorSession.leaveBuilding(restoreSelection);
const goToFloor = (floor) => floorSession.goToFloor(floor);
const showFloorMesh = (mesh) => floorSession.showFloorMesh(mesh);

function showFloorNotice(status, floor) {
  $('qaviso').textContent =
    status === 'loading'
      ? `Abrindo o ${floorName(floor).toLowerCase()}…`
      : status === 'error'
        ? 'Não consegui montar este andar. Tente outro.'
        : '';
}

// Group facade panels that move together using the same keys as the wall meshes.
function attachMovingFacade(D, g) {
  const M = g.userData.muros,
    { frente } = g.userData,
    por = new Map(),
    no = ([x, y]) => [x - D.caixa[0], D.caixa[3] - y];
  M.tampa = D.tampa;
  for (const m of [...D.tampa.children]) {
    const s = m.userData.fachada;
    if (!s) continue;
    const c = 'f:' + frente.map((f) => (fachadaNaFrente(no(s[0]), no(s[1]), f) ? 0 : 1)).join('');
    if (!por.has(c)) por.set(c, new T.Group());
    por.get(c).add(m);
  }
  M.junta(
    [...por].map(([chave, G]) => {
      const o = compacta(G, true);
      D.tampa.add(o);
      return { chave, H: 2.73, objs: [{ o, y: 0, b: D.h }] };
    }),
  );
}
// Build the open floor slab, balconies, and ground-floor columns.
function createFloorSlab(D) {
  const { B, k, h } = D;
  const P = new Peca(),
    v = S.e.mudou[B.id]?.cor,
    cor = v || B.cores.parede;
  P.prisma(
    cor,
    desloca(B.p, 0.03),
    k || B.baixo ? h - 0.22 : 0,
    k || B.baixo ? h - 0.04 : h + 0.1,
    k ? '#cfcabf' : '#b9b2a4',
  );
  if (k)
    for (const [i, centro, larg, prof] of B.varandas || [])
      buildCurvedBalcony(
        P,
        B.p[i],
        B.p[(i + 1) % B.p.length],
        centro,
        larg,
        prof,
        h,
        1,
        B.cores.detalhe,
      );
  if (!k && !B.baixo)
    for (const [x, y] of desloca(B.p, -0.45))
      P.caixa(cor, x - 0.28, y - 0.28, x + 0.28, y + 0.28, PISO - 0.1, PISO + 0.7);
  const g = P.grupo('laje'),
    fora = (g.userData.fachada = !!S.jogo || modoParede() !== 'cortadas');
  if (fora && (k || B.baixo)) g.add(...buildFloorFacade(D, cor));
  return g;
}
// Split the facade at room boundaries so each panel moves with its interior wall.
function buildFloorFacade({ B, h, caixa, aberto }, cor) {
  const l = [],
    R = sorteio('andar' + B.id),
    p = desloca(B.p, 0.02);
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length],
      L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 0.05) return;
    const t = [(b[0] - a[0]) / L, (b[1] - a[1]) / L],
      fundo = ehRecuada(B.p, i),
      vs = vaosDoLado(B, i)
        .slice()
        .sort((x, y) => x.u - y.u),
      canto = B.bordas && !fundo && L > 3 ? 0.75 : 0,
      em = (u) => [a[0] + t[0] * u, a[1] + t[1] * u];
    const faz = (u, v, vaos, c) => {
      if (v - u < 0.02) return;
      const P = new Peca();
      parede(
        P,
        R,
        em(u),
        em(v),
        h - 0.05,
        1,
        c,
        vaos.map((w) => ({ ...w, u: w.u - u, peitoril: w.peitoril + 0.05 })),
        { alto: 2.78 },
      );
      const g = P.grupo('fachada');
      for (const m of g.children) m.castShadow = false;
      g.userData.fachada = [em(u), em(v)];
      l.push(g);
    };
    const divisas = aberto.salas
      .flatMap((s) => [
        [s.x - 5, s.y - 5],
        [s.x + s.largura + 5, s.y - 5],
        [s.x - 5, s.y + s.profundidade + 5],
        [s.x + s.largura + 5, s.y + s.profundidade + 5],
      ])
      .flatMap(([x, y]) => {
        const X = caixa[0] + x / 100 - a[0],
          Y = caixa[3] - y / 100 - a[1];
        return Math.abs(X * t[1] - Y * t[0]) < 0.3 ? [X * t[0] + Y * t[1]] : [];
      })
      .sort((x, y) => x - y);
    const cortes = [canto];
    for (const u of divisas)
      if (
        u > cortes.at(-1) + 0.4 &&
        u < L - canto - 0.4 &&
        !vs.some((w) => Math.abs(u - w.u) < w.w / 2 + 0.02)
      )
        cortes.push(u);
    cortes.push(L - canto);
    if (canto) {
      faz(0, canto, [], B.cores.fundo);
      faz(L - canto, L, [], B.cores.fundo);
    }
    for (let j = 0; j + 1 < cortes.length; j++)
      faz(
        cortes[j],
        cortes[j + 1],
        vs
          .filter((w) => w.u > cortes[j] && w.u < cortes[j + 1])
          .map((w) => ({
            ...w,
            ...(B.faixas && !fundo && L > 6 && w.w > 1 && { cor: B.cores.fundo }),
          })),
        fundo ? B.cores.fundo : cor,
      );
  });
  return l;
}
function updateFloorPanel() {
  if (api.celular || S.jogo) return;
  renderFloorPanel(S.dentro, {
    goToFloor,
    focusApartment,
    editFloor,
    leave: () => leaveBuilding(),
  });
  S.sujo = true;
}

function editFloor(layout, name) {
  mostra(false);
  $('volta').hidden = false;
  api.abrePiso(layout, name);
}

function focusApartment(apartment) {
  S.dentro.foco = apartment;
  S.zoom = 1;
  S.pan.set(0, 0);
  updateFloorPanel();
  updateLabels();
}

function updateFloorLabels() {
  if (renderFloorLabels(S.dentro, focusApartment)) S.sujo = true;
}

function bindControls() {
  const c = S.canvas,
    dedos = new Map();
  let a = null,
    pinca = 0;
  const dist = () => {
      const [p, q] = [...dedos.values()];
      return Math.hypot(p[0] - q[0], p[1] - q[1]);
    },
    zoom = (f) => {
      S.zoom = Math.min(S.bairro && !S.dentro ? 60 : 14, Math.max(0.6, S.zoom * f));
      S.sujo = true;
    };
  c.onpointerdown = (e) => {
    if (S.jogo) return;
    c.focus({ preventScroll: true });
    try {
      c.setPointerCapture(e.pointerId);
    } catch {}
    dedos.set(e.pointerId, [e.clientX, e.clientY]);
    if (dedos.size === 2) {
      a = null;
      pinca = dist();
    } else a = { x: e.clientX, y: e.clientY, p: S.pan.clone(), m: false };
  };
  c.onpointermove = (e) => {
    if (S.jogo) return;
    if (dedos.has(e.pointerId)) dedos.set(e.pointerId, [e.clientX, e.clientY]);
    if (dedos.size === 2) {
      const d = dist();
      zoom(d / pinca);
      pinca = d;
      return;
    }
    if (!a) return;
    if (!a.m && Math.hypot(e.clientX - a.x, e.clientY - a.y) < 5) return;
    a.m = true;
    S.pan.set(a.p.x + e.clientX - a.x, a.p.y + e.clientY - a.y);
    S.sujo = true;
  };
  c.onpointerup = c.onpointercancel = (e) => {
    if (S.jogo) return;
    dedos.delete(e.pointerId);
    if (a && !a.m && e.type === 'pointerup' && !S.dentro) {
      const r = c.getBoundingClientRect(),
        raio = new T.Raycaster();
      raio.setFromCamera(
        new T.Vector2(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          1 - ((e.clientY - r.top) / r.height) * 2,
        ),
        S.cam,
      );
      const h = raio.intersectObjects([...S.predios.values()], true)[0];
      selectBuilding(h ? h.object.parent.userData.id : null);
    }
    a = null;
  };
  c.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (S.jogo) return;
      const r = c.getBoundingClientRect(),
        x = e.clientX - r.left - r.width / 2,
        y = e.clientY - r.top - r.height / 2,
        z = S.zoom;
      zoom(Math.exp(-e.deltaY * 0.0012));
      const f = S.zoom / z;
      S.pan.set(x - (x - S.pan.x) * f, y - (y - S.pan.y) * f);
    },
    { passive: false },
  );
  const passo = (f) => {
      const z = S.zoom;
      zoom(f);
      S.pan.multiplyScalar(S.zoom / z);
    },
    gira = (k) => {
      S.quarto += k;
      showFloorMesh();
      updateSunlight();
    };
  menuParedes($('qparedes'));
  aoMudarParede(() => {
    showFloorMesh();
    S.sujo = true;
  });
  $('qgira1').onclick = () => gira(-1);
  $('qgira2').onclick = () => gira(1);
  $('qmais').onclick = () => passo(1.3);
  $('qmenos').onclick = () => passo(1 / 1.3);
  $('qtudo').onclick = () => {
    S.zoom = 1;
    S.pan.set(0, 0);
    S.sujo = true;
  };
  $('qrotulos').onclick = () => {
    $('qrotulos').ariaPressed = String($('qrotulos').ariaPressed !== 'true');
    updateLabels();
  };
  $('qsorteia').onclick = () => {
    const D = S.dentro;
    if (D) leaveBuilding(false);
    S.e.codigo = newSeed();
    rebuildWorld();
    saveSettings();
    if (D) enterBuilding(D.id, D.k);
    else selectBuilding(S.sel);
  };
  $('qexporta').onclick = async (e) => {
    const b = e.currentTarget;
    b.disabled = true;
    b.textContent = 'Exportando…';
    await new Promise((f) => setTimeout(f, 30));
    try {
      await (async (n) => {
        await api.entrega(n + '.zip', api.zip(n + '.glb', await glb()));
        $('qaviso').textContent = `Arquivo pronto: ${n}.zip`;
      })(S.bairro ? 'bairro' : 'quarteirao');
    } catch (x) {
      console.error(x);
      $('qaviso').textContent = 'A exportação falhou. Tente de novo.';
    }
    setTimeout(() => {
      $('qaviso').textContent = '';
    }, 3500);
    b.disabled = false;
    b.textContent = 'Exportar GLB';
  };
  $('qbairro').onclick = () => mudaBairro(!S.bairro);
  $('qfecha').onclick = () => {
    S.jogo?.fim();
    mostra(false);
  };
  $('qjoga').onclick = startGame;
  updateSunlight();
  addEventListener('keydown', (e) => {
    const block = $('quarteirao');
    if (S.jogo || block.hidden || block.inert || e.target.matches?.('input')) return;
    const k = e.key.toLowerCase();
    if (k === 'q') gira(-1);
    else if (k === 'e') gira(1);
    else if (S.dentro && (k === 'pageup' || k === 'arrowup')) {
      e.preventDefault();
      goToFloor(S.dentro.k + 1);
    } else if (S.dentro && (k === 'pagedown' || k === 'arrowdown')) {
      e.preventDefault();
      goToFloor(S.dentro.k - 1);
    } else if (k === 'escape')
      S.dentro
        ? S.dentro.foco
          ? focusApartment(0)
          : leaveBuilding()
        : S.sel
          ? selectBuilding(null)
          : mostra(false);
  });
}
// Update the night sky, window glow, and streetlights.
export function anoitece(v, doCiclo) {
  if (!doCiclo && !S.fx?.mobileUi) S.fx?.noite?.(v);
  S.cena.background.set(v ? '#101c33' : '#bcd9e2');
  S.ceu.color.set(v ? '#7f97d6' : '#f7fbff');
  S.ceu.groundColor.set(v ? '#3b3f58' : '#d2c8b8');
  S.ceu.intensity = v ? 0.95 : 2.45;
  S.sol.color.set(v ? '#8fa8ea' : '#fff1da');
  S.sol.intensity = v ? 0.5 : 2.35;
  const acende = (c, cor) => {
    for (const m of [
      materials.get(c),
      ...[...clippedMaterials.values()].filter((m) => m.name === c),
    ])
      if (m) {
        m.emissive.set(v ? cor : '#000');
        m.emissiveIntensity = v ? 0.85 : 1;
      }
  };
  acende(VIDROS[0], '#ffc766');
  acende(VIDROS[3], '#ffdf9e');
  acende('#d9dcdc', '#fff0c8');
  S.noite = v;
  S.windowLighting.update();
  if (!doCiclo && S.fx?.mobileUi) S.fx.noite(v);
  S.sujo = true;
}
/* ---------- Game ---------- */
// The game owns the character and uses the block to open buildings and switch floors.
export const giraVista = (k) => {
  S.quarto += k;
  showFloorMesh();
  updateSunlight();
};
export { giraVista as gira };
export const giro = () => S.quarto;
// Compile game shaders, including the clipped materials used inside buildings.
async function prewarmGame() {
  const F = S.fx;
  if (!F?.nivel) return;
  const fora = S.fixos.slice(1),
    torres = [...S.predios.values()].filter((g) => !g.userData.cortado);
  let p;
  try {
    fora.forEach((g) => corta(g, foregroundAboveFloor));
    torres.forEach((g) => corta(g, roofPlane));
    p = F.aqueceFora(S.cena);
  } finally {
    fora.forEach(restoreGroup);
    torres.forEach(restoreGroup);
  }
  S.corteNovo = false;
  await Promise.all([p, F.aquece()]);
}

function allowLoadingPaint(signal) {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => finish());
    });
    const timeout = setTimeout(
      () => finish(new Error('Timed out waiting to paint loading.')),
      15000,
    );
    const abort = () => finish(signal.reason);
    signal.addEventListener('abort', abort, { once: true });
    function finish(error) {
      cancelAnimationFrame(frame);
      clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      if (arguments.length) reject(error);
      else resolve();
    }
  });
}

let startingGame = false;
let desktopGameStart;

async function startGame() {
  if (startingGame || !S || S.mudando || $('quarteirao').hidden) return;
  if (S.jogo) return S.jogo.fim();
  const b = $('qjoga');
  const block = $('quarteirao');
  const loading = $('qloading');
  const stage = $('qstage');
  const notice = $('qaviso');
  const desktop = !api.celular;
  const controller = desktop ? new AbortController() : null;
  const signal = controller?.signal;
  let sceneChildren;
  let started = false;
  const handleLoadingKey = (event) => {
    if (block.hidden || (event.key !== 'Escape' && event.key !== 'Tab')) return;
    event.preventDefault();
    if (event.key === 'Escape') controller.abort();
  };
  const onContextLost = () => controller.abort(new Error('The game WebGL context was lost.'));
  startingGame = true;
  try {
    if (b) b.disabled = true;
    if (desktop) {
      desktopGameStart = controller;
      notice.textContent = '';
      stage.textContent = 'Preparando o jogo…';
      loading.hidden = false;
      block.inert = true;
      block.ariaBusy = 'true';
      loading.tabIndex = -1;
      loading.focus({ preventScroll: true });
      window.addEventListener('keydown', handleLoadingKey);
      S.canvas.addEventListener('webglcontextlost', onContextLost, { once: true });
      if (S.render.getContext().isContextLost()) onContextLost();
      await allowLoadingPaint(signal);
    }
    if (S.dentro) leaveBuilding(false);
    selectBuilding(null);
    if (!desktop) {
      notice.textContent = 'Preparando o jogo…';
      await new Promise((f) => setTimeout(f, 30));
    }
    const m = await import('../game/session.js');
    if (desktop) {
      await S.desktopEffects;
      signal.throwIfAborted();
      sceneChildren = new Set(S.cena.children);
    }
    await m.inicia({
      S,
      Q,
      TODOS: BLOCK_BUILDINGS,
      noQuadro,
      doQuadro,
      poeQuadro: setFrame,
      poe: placeAt,
      formaDe: buildingFootprint,
      limpa: disposeGroup,
      PISO,
      achaB: findBuilding,
      recorta,
      desloca,
      arcoVaranda: balconyArc,
      corta,
      inteira: restoreGroup,
      prepara: floorLoader.prepareFloor,
      antecipa: floorLoader.prewarmFloor,
      adianta: (id, floor) => floorLoader.prewarmFloor(id, floor),
      largaMontados: floorLoader.clearPrewarmedMeshes,
      dadosPiso: floorLoader.loadFloor,
      entraPredio: enterBuilding,
      vaiPiso: goToFloor,
      sai: leaveBuilding,
      giraVista,
      gira: giraVista,
      giro,
      anoitece,
      nomeAndar: floorName,
      nomes: updateLabels,
      sombra: invalidateShadows,
      luz: updateSunlight,
      volta4: quarterTurn,
      api,
      andaresDe: (id) => S.e.mudou[id]?.andares || findBuilding(id).andares,
    });
    if (desktop) {
      signal.throwIfAborted();
      stage.textContent = 'Preparando os gráficos…';
      await allowLoadingPaint(signal);
    }
    await prewarmGame();
    if (desktop) {
      await waitForGameFrames({ signal });
      signal.throwIfAborted();
    }
    started = true;
    notice.textContent = '';
  } catch (x) {
    if (desktop) {
      if (S.jogo) S.jogo.fim();
      else if (sceneChildren) {
        // A failed session can attach its character and props before it has an exit hook.
        for (const child of S.cena.children.slice())
          if (!sceneChildren.has(child)) disposeGroup(child);
        S.sujo = true;
      }
    }
    if (!desktop || x?.name !== 'AbortError') {
      console.error(x);
      notice.textContent = 'Não consegui começar o jogo. Tente de novo.';
    }
    if (!desktop) throw x;
  } finally {
    startingGame = false;
    if (b) b.disabled = false;
    if (desktop) {
      desktopGameStart = null;
      window.removeEventListener('keydown', handleLoadingKey);
      S.canvas.removeEventListener('webglcontextlost', onContextLost);
      if (loading) loading.hidden = true;
      block.inert = false;
      block.removeAttribute('aria-busy');
      S.sujo = true;
      if (!block.hidden) (started ? S.canvas : b)?.focus({ preventScroll: true });
    }
  }
}
export { startGame as joga };
export async function glb() {
  const { GLTFExporter } = await import('../../vendor/GLTFExporter.js');
  S.jogo?.fim();
  const g = new T.Group();
  g.name = S.bairro ? 'bairro' : 'quarteirao';
  for (const x of [...S.fixos, ...(S.bairro ? [S.bairro.g] : []), ...S.predios.values()]) {
    const c = x.clone();
    for (const child of [...c.children]) if (child.userData.liteCity) child.removeFromParent();
    c.visible = true;
    g.add(c);
    if (!S.bairro || S.fixos.includes(x))
      c.traverse((o) => {
        o.visible = true;
      });
    c.traverse((o) => {
      if (o.isMesh) {
        const { position, normal } = o.geometry.attributes;
        o.geometry = new T.BufferGeometry()
          .setAttribute('position', position)
          .setAttribute('normal', normal);
      }
    });
    if (S.bairro)
      c.traverse((o) => {
        if (o.isMesh && !o.visible) o.userData.fora = true;
      });
  }
  return new Uint8Array(await new GLTFExporter().parseAsync(g, { binary: true }));
}
export function mostra(v = true, editor, bairro) {
  if (editor) api = editor;
  const s = $('quarteirao');
  s.hidden = !v;
  document.body.classList.toggle('noquarteirao', v);
  if (!v) {
    S?.render.setAnimationLoop(null);
    if (desktopGameStart) {
      desktopGameStart.abort();
      $('qloading').hidden = true;
    }
    for (const waiter of gameFrameWaits) {
      waiter.finish(new DOMException('The game session ended.', 'AbortError'));
    }
    $('abrequarteirao')?.focus({ preventScroll: true });
    return;
  }
  if (!api.celular) $('volta').hidden = true;
  if (!S) mountScene();
  S.sujo = true;
  S.render.setAnimationLoop(renderFrame);
  S.canvas.focus({ preventScroll: true });
  if (bairro !== undefined) return mudaBairro(bairro);
}
export const estado = () => ({
  ...S.e,
  sel: S.sel,
  triangulos: Math.round(
    [...S.fixos, ...S.predios.values()].reduce((t, g) => {
      g.traverse((o) => {
        if (o.isMesh && !o.userData.liteCity) t += o.geometry.attributes.position.count / 3;
      });
      return t;
    }, 0),
  ),
  bairro: S.bairro ? neighborhoodBuildings().length : 0,
  detalhados: S.bairro
    ? neighborhoodBuildings().filter((b) => S.predios.get(b.id).userData.det).length
    : 0,
  chamadas: S.render.info.render.calls,
  desenhados: S.render.info.render.triangles,
  dentro: S.dentro && {
    id: S.dentro.id,
    k: S.dentro.k,
    n: S.dentro.n,
    foco: S.dentro.foco,
    pronto: S.dentro.aberto === S.dentro.pisos.get(S.dentro.k) && !!S.dentro.aberto,
    piso: S.dentro.aberto,
  },
});
export const lista = () =>
  neighborhoodBuildings().map((B) => ({
    id: B.id,
    nome: B.nome,
    modelo: B.modelo,
    andares: B.andares,
    x: B.mundo.x,
    y: B.mundo.y,
  }));
export const vista = (v) => {
  Object.assign(S, v);
  if (v.pan) S.pan = new T.Vector2(...v.pan);
  showFloorMesh();
  updateSunlight();
};
export const abrePredio = enterBuilding;

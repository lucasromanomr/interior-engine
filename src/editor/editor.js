import * as T from 'three';
import { GLTFExporter } from '../../vendor/GLTFExporter.js';
import { SHADOWS } from '../rendering/feature-flags.js';
import {
  MODULOS,
  medidasDe,
  criarModulo,
  criarComodo,
  alturaParede,
  compacta,
  usarEstilo,
  estiloAtual,
  carregarAtlas,
  CENA_ATLAS,
  PARTES_ATLAS,
  GRUPOS,
  corDe,
  niveis,
  modoParede,
  mudaParede,
  aoMudarParede,
  menuParedes,
  paredesNaFrente,
  Muros,
  muroEm,
} from '../assets/catalog.js';
import { PRONTOS, GRUPOS_PRONTOS } from '../generation/templates/presets.js';
import { CASAS } from '../generation/templates/houses.js';
import { comLeve } from '../assets/furniture.js';
import { atlasModels } from '../assets/atlas.js';
import * as MODELOS from '../assets/model-loader.js';
import { PREDIOS, ANDARES, PE, montaPredio, montaAndar } from '../generation/building-assembly.js';
import { completaIluminacao } from '../generation/index.js';
import { TEMAS, TIPOS, geraComodo, geraCasa, geraPredio } from '../generation/procedural.js';
import { PISOS, PAREDES } from '../assets/styles.js';
import { createFloorMeshes, isCeilingLight } from './floor-mesh.js';
import { zip } from '../persistence/zip.js';
import { createHistory } from './history.js';
import {
  createPlacement,
  COLLISION_TOLERANCE,
  clamp,
  rotate,
  fitInterval,
  isWallMounted,
  isSuspended,
} from './placement.js';
import { sanitizeProject } from '../persistence/project-codec.js';
import {
  readProject,
  saveProject,
  readGeneratorOptions,
  saveGeneratorOptions,
} from '../persistence/project-storage.js';

const $ = (id) => document.getElementById(id);
try {
  await carregarAtlas();
} catch (x) {
  $('aviso').textContent = 'O catálogo do Atlas não carregou. Recarregue a página.';
  throw x;
}
await MODELOS.iniciar();
const atlas = () => ({
  versao: 3,
  estilo: 'atlas',
  comodo: { largura: 378, profundidade: 256, altura: 269, piso: 'carvalho', parede: 'cimento' },
  objetos: cloneJson(CENA_ATLAS),
});
const history = createHistory();
let activeProject,
  selectedId = null,
  gridEnabled = true;
const cloneJson = (o) => JSON.parse(JSON.stringify(o)),
  findObject = (id) => activeProject.objetos.find((o) => o.id === id);
const childrenOf = (o) => activeProject.objetos.filter((p) => p.sobre === o.id);
const nextObjectId = () => {
  let n = 1;
  while (findObject('o' + n)) n++;
  return 'o' + n;
};

// A house has rooms, and each object stores its room and its position within it.
// A building stores its ordered floor types in predio.pilha. The active floor lives at the project root.
let focusedRoomId = null,
  openApartmentId = null,
  singleFloor = false;
const currentBuilding = () => activeProject.predio,
  currentFloorType = () =>
    activeProject.predio.tipos[activeProject.predio.pilha[activeProject.predio.andar]];
const showsBuilding = () => !!activeProject.predio && !focusedRoomId && openApartmentId === null; // Show the building up to the active floor when no room or apartment is open.
const floorLabel = (k, p = activeProject.predio) =>
  p.tipos[p.pilha[k]].terreo ? 'Térreo' : `${k + (p.tipos[p.pilha[0]].terreo ? 0 : 1)}º andar`;
const apartmentLabel = (ap, k = activeProject.predio.andar) =>
  `Apto ${k + (activeProject.predio.tipos[activeProject.predio.pilha[0]].terreo ? 0 : 1)}${String(ap).padStart(2, '0')}`;
function goToFloor(k) {
  const p = activeProject.predio;
  if (!p || k < 0 || k >= p.pilha.length) return;
  cancelPlacement();
  const de = p.pilha[p.andar],
    para = p.pilha[k];
  if (de !== para) {
    Object.assign(p.tipos[de], { salas: activeProject.salas, objetos: activeProject.objetos });
    const t = p.tipos[para];
    activeProject.salas = t.salas;
    activeProject.objetos = t.objetos;
    delete t.salas;
    delete t.objetos;
  }
  p.andar = k;
  focusedRoomId = openApartmentId = selectedId = null;
  syncScene();
  persistProject();
  updateInspector();
  updateButtons();
}
const hasRooms = () => !!activeProject.salas,
  standaloneRoom = () => ({ ...activeProject.comodo, id: '', x: 0, y: 0 }),
  rooms = () => activeProject.salas || [standaloneRoom()];
const roomOf = (o) => {
  while (o.sobre) o = findObject(o.sobre);
  return activeProject.salas ? activeProject.salas.find((s) => s.id === o.sala) : standaloneRoom();
};
const openRooms = () =>
  focusedRoomId
    ? activeProject.salas.filter((s) => s.id === focusedRoomId)
    : openApartmentId !== null
      ? activeProject.salas.filter((s) => s.ap === openApartmentId)
      : rooms();
const roomEnvelope = (l) => {
  const x = Math.min(...l.map((s) => s.x)),
    y = Math.min(...l.map((s) => s.y));
  return {
    x,
    y,
    largura: Math.max(...l.map((s) => s.x + s.largura)) - x,
    profundidade: Math.max(...l.map((s) => s.y + s.profundidade)) - y,
  };
};
let overlapAllowed = false;
const {
  assignRoom,
  supportArea,
  worldTransform,
  halfExtents,
  collisionBoxes,
  bounds,
  openings,
  roomOpenings,
  canPlace,
  snapToAtlas,
  gridStep,
  placeOnFloor,
  placeOnWall,
} = createPlacement({
  getProject: () => activeProject,
  getOpenRooms: openRooms,
  roomOf,
  findObject,
  childrenOf,
  getVisibleRotations: (room) => visibleRotations(room),
  allowsOverlap: () => overlapAllowed,
  isGridEnabled: () => gridEnabled,
});

/* ---------- Scene ---------- */
const canvas = $('cena'),
  neighborhoodView = $('quarteirao'),
  scene = new T.Scene(),
  viewCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
let render;
try {
  render = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
} catch {
  $('aviso').textContent =
    'Este navegador não conseguiu abrir o 3D. Ative a aceleração gráfica e recarregue.';
  throw Error('WebGL unavailable');
}
render.shadowMap.enabled = SHADOWS;
render.shadowMap.autoUpdate = false;
render.shadowMap.type = T.PCFShadowMap;
const skyLight = new T.HemisphereLight('#ffffff', '#b9b2a8', 2.1),
  sunLight = new T.DirectionalLight('#fff4e6', 1.7);
sunLight.castShadow = SHADOWS;
sunLight.shadow.mapSize.set(2048, 2048);
sunLight.shadow.bias = -0.0004;
sunLight.shadow.normalBias = 0.015;
sunLight.shadow.radius = 4;
Object.assign(sunLight.shadow.camera, {
  left: -6,
  right: 6,
  top: 6,
  bottom: -6,
  near: 0.1,
  far: 30,
});
scene.add(skyLight, sunLight, sunLight.target);
let roomGroup,
  chaveComodo = '';
const seenObjects = new Map();
const base = new T.Mesh(
  new T.PlaneGeometry(1, 1),
  new T.MeshBasicMaterial({
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  }),
);
const edges = new T.LineSegments(
  new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)),
  new T.LineBasicMaterial({ color: '#8deff0' }),
);
base.rotation.x = -Math.PI / 2;
base.visible = edges.visible = false;
scene.add(base, edges);
let lines = null,
  quarterTurns = 0,
  az = Math.PI / 4,
  zoom = 1,
  pan = new T.Vector2(),
  frameRequest = 0;
const editorVisible = () => neighborhoodView.hidden && !document.hidden;
const markDirty = () => {
    if (!frameRequest && editorVisible()) frameRequest = requestAnimationFrame(renderFrame);
  },
  invalidateShadows = () => {
    render.shadowMap.needsUpdate = true;
    markDirty();
  };
const disposeGeometry = (g) =>
  g.traverse((o) => {
    if (o.geometry && !o.geometry.userData.fixa) o.geometry.dispose();
  });

// Identical objects share the same mesh.
const modelMeshes = new Map();
function acquireModel(o, leve = false) {
  const k = JSON.stringify([o.modulo, o.medidas, o.materiais, activeProject.estilo, leve]);
  let m = modelMeshes.get(k);
  if (!m) {
    const faz = () => criarModulo({ ...o, id: 'x' }),
      g = leve ? comLeve(faz) : faz();
    g.name = o.modulo;
    modelMeshes.set(k, (m = { g: compacta(g, true), n: 0 }));
  }
  m.n++;
  const c = m.g.clone();
  c.userData.k = k;
  return c;
}
function releaseModel(g) {
  const k = g.userData.k,
    m = modelMeshes.get(k);
  if (m && !--m.n) {
    modelMeshes.delete(k);
    m.g.traverse((o) => o.geometry?.dispose());
  }
}
// Replace the placeholder geometry when its model arrives.
// Batch redraws and wait for all models before redrawing a building.
const loadedModels = new Set();
let esperaLote = 0;
MODELOS.aoCarregar((id, falhou) => {
  if (falhou) {
    showNotice(
      id === atlasModels.id
        ? 'Os móveis do Atlas não carregaram. Verifique a conexão e tente de novo.'
        : `O modelo "${falhou}" não carregou.`,
    );
  } else {
    loadedModels.add(id);
    if (id === atlasModels.id) retryAtlasThumbnails();
  }
  clearTimeout(esperaLote);
  esperaLote = setTimeout(replacePlaceholders, MODELOS.faltam() ? 200 : 0);
});
function replacePlaceholders(ready = false) {
  if (!loadedModels.size || (!ready && activeProject?.predio && MODELOS.faltam())) return;
  const eh = (m) => loadedModels.has(MODELOS.chaveModelo(m));
  for (const [k, m] of modelMeshes)
    if (eh(JSON.parse(k)[0])) {
      modelMeshes.delete(k);
      m.g.traverse((o) => o.geometry?.dispose());
    }
  for (const [o, v] of seenObjects)
    if (eh(JSON.parse(v.k)[0])) {
      scene.remove(v.g);
      seenObjects.delete(o);
    }
  loadedModels.clear();
  for (const g of layers.values()) g.traverse((o) => o.geometry?.dispose());
  layers.clear();
  chavePilha = '';
  if (activeProject) {
    syncScene();
    updateButtons();
  }
}
const furoDe = (S) => {
  if (!activeProject.predio || (activeProject.predio.andar === 0 && !semFuro)) return;
  const o = activeProject.objetos.find((o) => o.modulo === 'escada-predio' && o.sala === S.id);
  if (!o) return;
  const l = bounds(o);
  return [l[0] - S.x, l[1] - S.x, l[4] - S.y, l[5] - S.y];
};
let semFuro = false;
function* createRooms(soInteiras) {
  if (!activeProject.salas)
    return criarComodo(activeProject.comodo, roomOpenings(standaloneRoom()));
  const g = new T.Group(),
    l = openings();
  g.name = 'casa';
  for (const S of activeProject.salas) {
    const c = criarComodo(
      {
        ...S,
        altura: activeProject.comodo.altura,
        furo: furoDe(S),
        laje: !!activeProject.predio,
        soInteiras,
      },
      roomOpenings(S, l),
      5,
    );
    c.name = 'sala_' + S.id;
    c.userData.sala = S.id;
    c.position.set(S.x / 100, 0, S.y / 100);
    g.add(c);
    yield;
  }
  return g;
}
function buildRooms(soInteiras = false) {
  const obra = createRooms(soInteiras);
  for (;;) {
    const r = obra.next();
    if (r.done) return r.value;
  }
}
function syncScene() {
  if (focusedRoomId && !activeProject.salas?.some((s) => s.id === focusedRoomId))
    focusedRoomId = null;
  if (openApartmentId !== null && !activeProject.salas?.some((s) => s.ap === openApartmentId))
    openApartmentId = null;
  const C = activeProject.comodo,
    kc = JSON.stringify([
      C,
      activeProject.salas,
      activeProject.estilo,
      gridEnabled,
      focusedRoomId,
      openApartmentId,
      openings(),
      activeProject.predio && [activeProject.predio.andar > 0, activeProject.predio.pilha],
    ]);
  if (kc !== chaveComodo) {
    if (roomGroup) {
      scene.remove(roomGroup);
      disposeGeometry(roomGroup);
    }
    roomGroup = buildRooms();
    scene.add(roomGroup);
    chaveComodo = kc;
    buildWalls();
    if (lines) {
      scene.remove(lines);
      lines.geometry.dispose();
      lines = null;
    }
    if (gridEnabled && (!hasRooms() || focusedRoomId)) {
      const S = openRooms()[0],
        p = [],
        a = S.x / 100,
        b = S.y / 100,
        w = S.largura,
        d = S.profundidade;
      for (let x = 0; x <= w; x += 10)
        p.push(a + x / 100, 0.004, b, a + x / 100, 0.004, b + d / 100);
      for (let y = 0; y <= d; y += 10)
        p.push(a, 0.004, b + y / 100, a + w / 100, 0.004, b + y / 100);
      lines = new T.LineSegments(
        new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(p, 3)),
        new T.LineBasicMaterial({ color: '#2a1d14', transparent: true, opacity: 0.16 }),
      );
      scene.add(lines);
    }
    updateRoomLabels();
  }
  const vivos = new Set();
  for (const o of activeProject.objetos) {
    vivos.add(o.id);
    const k = JSON.stringify([o.modulo, o.medidas, o.materiais, activeProject.estilo]);
    let v = seenObjects.get(o.id);
    if (!v || v.k !== k) {
      if (v) {
        scene.remove(v.g);
        releaseModel(v.g);
      }
      v = { k, g: acquireModel(o) };
      v.g.userData.id = o.id;
      seenObjects.set(o.id, v);
      scene.add(v.g);
    }
    const m = worldTransform(o);
    v.g.position.set(m.x / 100, m.z / 100, m.y / 100);
    v.g.rotation.y = (m.giro * Math.PI) / 180;
  }
  for (const [id, v] of seenObjects)
    if (!vivos.has(id)) {
      scene.remove(v.g);
      releaseModel(v.g);
      seenObjects.delete(id);
    }
  if (!drag && !pendingPlacement) buildFloorStack();
  pinSelectedWallObjects();
  updateWalls();
  markSelection();
  invalidateShadows();
}
function markSelection() {
  const o = selectedId && findObject(selectedId);
  base.visible = edges.visible = !!o;
  if (!o) return;
  const m = worldTransform(o),
    [hx, hy] = halfExtents(o),
    h = medidasDe(o).altura,
    ok = canPlace(o);
  base.position.set(m.x / 100, m.z / 100 + 0.008, m.y / 100);
  base.scale.set(hx / 50 + 0.06, hy / 50 + 0.06, 1);
  base.material.color.set(ok ? '#4fe08a' : '#ff4d4d');
  base.material.opacity = drag || pendingPlacement ? 0.75 : 0.4;
  edges.position.set(m.x / 100, (m.z + h / 2) / 100, m.y / 100);
  edges.scale.set(hx / 50, h / 100, hy / 50);
  edges.material.color.set(ok ? '#8deff0' : '#ff4d4d');
}
const facesCamera = (giro) => {
  const n = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] }[giro];
  return n[0] * Math.sin(az) + n[1] * Math.cos(az) > 0.02;
};
// In a house view, cut interior walls and leave unobstructed back walls upright.
const REACH = 260;
function hasRoomBehind(S, g, ate) {
  if (!activeProject.salas) return false;
  const v = g % 180,
    n = v ? S.profundidade : S.largura;
  const [a, b, c, d] =
    g === 0
      ? [S.x, S.x + n, S.y - ate, S.y]
      : g === 180
        ? [S.x, S.x + n, S.y + S.profundidade, S.y + S.profundidade + ate]
        : g === 90
          ? [S.x - ate, S.x, S.y, S.y + n]
          : [S.x + S.largura, S.x + S.largura + ate, S.y, S.y + n];
  const tx = ate > 50 ? -Math.sin(az) * ate : 0,
    ty = ate > 50 ? -Math.cos(az) * ate : 0,
    ex = v ? [0, 0] : [Math.min(0, tx), Math.max(0, tx)],
    ey = v ? [Math.min(0, ty), Math.max(0, ty)] : [0, 0]; // A wall also hides geometry on the diagonal.
  return (openApartmentId !== null ? openRooms() : activeProject.salas).some(
    (q) =>
      q !== S &&
      q.x < b + ex[1] - 5 &&
      q.x + q.largura > a + ex[0] + 5 &&
      q.y < d + ey[1] - 5 &&
      q.y + q.profundidade > c + ey[0] + 5,
  );
}
const isTallWall = (S, g) => facesCamera(g) && (focusedRoomId || !hasRoomBehind(S, g, REACH));
const isInOpenRoom = (o) => {
  const S = roomOf(o);
  return focusedRoomId
    ? S.id === focusedRoomId
    : openApartmentId === null || S.ap === openApartmentId;
};
function isObjectVisible(o) {
  if (o.sobre) return isObjectVisible(findObject(o.sobre));
  if (
    focusedRoomId
      ? o.sala !== focusedRoomId
      : openApartmentId !== null && roomOf(o).ap !== openApartmentId
  )
    return false;
  if (o.id === selectedId) return true;
  const M = MODULOS[o.modulo],
    C = roomOf(o);
  if (M.apoio === 'teto') return !hasRooms() || !!focusedRoomId || isCeilingLight(o);
  if (!usesCutaway()) {
    const k = wallOf(o);
    return !k || !loweredWalls.has(k);
  }
  if (isWallMounted(o)) return isTallWall(C, o.giro);
  if (M.apoio !== 'alto') return true;
  const l = bounds(o);
  return !(
    (l[4] < C.y + 3 && !isTallWall(C, 0)) ||
    (l[0] < C.x + 3 && !isTallWall(C, 90)) ||
    (l[5] > C.y + C.profundidade - 3 && !isTallWall(C, 180)) ||
    (l[1] > C.x + C.largura - 3 && !isTallWall(C, 270))
  );
}
/* ---------- Wall height ---------- */
// Cutaway mode uses the legacy visibility rules. Other modes animate walls and their attached objects.
let walls = null,
  loweredWalls = new Set(),
  sobCursor = null,
  querOlhar = null,
  esperaOlhar = 0,
  quartoParedes = 0,
  useLegacyWalls = false;
const usesCutaway = () => useLegacyWalls || modoParede() === 'cortadas',
  isWallUpright = (S, g) =>
    usesCutaway() ? isTallWall(S, g) : facesCamera(g) && !loweredWalls.has(`${S.id}:${g}`);
function wallOf(o) {
  // Return the wall the object is attached to, or null.
  while (o.sobre) o = findObject(o.sobre);
  if (!isSuspended(o)) return null;
  const C = roomOf(o);
  if (isWallMounted(o)) return `${C.id}:${o.giro}`;
  const l = bounds(o),
    perto = {
      0: l[4] < C.y + 3,
      90: l[0] < C.x + 3,
      180: l[5] > C.y + C.profundidade - 3,
      270: l[1] > C.x + C.largura - 3,
    },
    g = [o.giro, 0, 90, 180, 270].find((g) => perto[g]);
  return g === undefined ? null : `${C.id}:${g}`;
}
const listWalls = (w, entra = () => true) =>
  (activeProject.salas ? w.children : [w]).flatMap((c) =>
    entra(c.userData.sala)
      ? c.children
          .filter((o) => o.muro)
          .map((o) => ({
            chave: `${c.userData.sala || ''}:${o.muro.giro}`,
            H: o.muro.H,
            objs: [{ o: o.children[0], y: 0, b: 0 }],
            paredes: [muroEm(o, c.position.x, c.position.z)],
          }))
      : [],
  );
function buildWalls() {
  const antes = walls,
    abertas = new Set(openRooms().map((s) => s.id));
  walls = new Muros(
    listWalls(roomGroup, (id) => !activeProject.salas || abertas.has(id)),
    invalidateShadows,
  );
  scene.add(walls.g);
  if (antes) {
    walls.herda(antes);
    scene.remove(antes.g);
    disposeGeometry(antes.g);
  }
}
// Keep the selected object visible when its wall is lowered.
function pinSelectedWallObjects() {
  const l = [];
  if (!usesCutaway())
    for (const o of activeProject.objetos) {
      const k =
          o.id === selectedId || (o.sobre && findObject(o.sobre).id === selectedId)
            ? null
            : wallOf(o),
        g = k && seenObjects.get(o.id)?.g;
      if (g) l.push({ chave: k, o: g, y: g.position.y, b: 0 });
    }
  walls.prende(l);
}
// Use the open room, the cursor room and the selected object. With none, use the whole house.
function updateWalls(ja) {
  if (!walls) return;
  quartoParedes = quarterTurns;
  const novo = !usesCutaway(),
    visibilityChanged = novo !== walls.g.visible,
    a = Math.PI / 4 + (quarterTurns * Math.PI) / 2,
    abertas = openRooms();
  walls.g.visible = novo;
  loweredWalls = new Set();
  if (modoParede() === 'automatico') {
    const r = (s) => ({
        id: s.id,
        r: [s.x / 100, s.y / 100, (s.x + s.largura) / 100, (s.y + s.profundidade) / 100],
      }),
      o = selectedId && findObject(selectedId),
      watchRoom = new Set(focusedRoomId ? [] : [sobCursor, o && roomOf(o).id]),
      l = abertas.map(r),
      alvos = l.filter((s) => watchRoom.has(s.id));
    loweredWalls = paredesNaFrente(l, alvos.length ? alvos : l, [Math.sin(a), Math.cos(a)]).baixas;
  }
  const todas = modoParede() === 'baixas';
  if (todas) for (const w of walls.fixos) loweredWalls.add(w.chave);
  walls.poe((k) => loweredWalls.has(k), ja || !novo);
  if (visibilityChanged) invalidateShadows();
  else markDirty();
}
// Find the room under the object, visible wall, or floor beneath the cursor.
function roomUnderPointer(a) {
  if (!hasRooms()) return null;
  if (a) return roomOf(findObject(a.id)).id;
  const w = !usesCutaway() && walls.acerta(raycaster.ray);
  if (w) return w.chave.split(':')[0];
  const [x, y] = intersectPlane(0);
  return (
    openRooms().find(
      (s) => x >= s.x && x <= s.x + s.largura && y >= s.y && y <= s.y + s.profundidade,
    )?.id ?? null
  );
}
// Wait briefly before switching rooms to avoid flickering walls as the cursor moves.
function watchRoom(id, ja) {
  if (id === querOlhar && !ja) return;
  querOlhar = id;
  clearTimeout(esperaOlhar);
  esperaOlhar = setTimeout(
    () => {
      if (sobCursor === id) return;
      sobCursor = id;
      if (modoParede() === 'automatico') updateWalls();
    },
    ja ? 0 : 140,
  );
}
aoMudarParede(() => {
  if (!roomGroup) return;
  buildFloorStack();
  pinSelectedWallObjects();
  updateWalls();
});
/* ---------- Lower floors use combined meshes and cutaway front walls ---------- */
let pilhaG = null,
  chavePilha = '',
  quadroPilha = 0;
const labels = new WeakMap(),
  layers = new Map();
function withFloorType(t, k, fn) {
  // Run the callback with the floor and its type temporarily active.
  const e = activeProject,
    f = focusedRoomId,
    a = openApartmentId,
    p = e.predio,
    T0 = p.tipos[t];
  focusedRoomId = openApartmentId = null;
  activeProject = {
    ...e,
    salas: T0.salas || e.salas,
    objetos: T0.objetos || e.objetos,
    predio: { ...p, andar: k },
  };
  try {
    return fn();
  } finally {
    activeProject = e;
    focusedRoomId = f;
    openApartmentId = a;
  }
}
const floorSignature = (t) => {
  const T0 = activeProject.predio.tipos[t];
  if (!T0.salas) return JSON.stringify([activeProject.salas, activeProject.objetos]);
  if (!labels.has(T0)) labels.set(T0, JSON.stringify([T0.salas, T0.objetos]));
  return labels.get(T0);
};
const stackEnvelope = () => {
  const p = activeProject.predio;
  return roomEnvelope(
    p.pilha.slice(0, p.andar + 1).flatMap((t) => p.tipos[t].salas || activeProject.salas),
  );
};
function floorLayer(t, k) {
  const fechado = modoParede() === 'inteiras',
    c =
      JSON.stringify([((quarterTurns % 4) + 4) % 4, k > 0, activeProject.estilo, fechado]) +
      floorSignature(t);
  if (layers.has(c)) {
    const g = layers.get(c);
    layers.delete(c);
    layers.set(c, g);
    return g;
  }
  const azv = az;
  az = Math.PI / 4 + (quarterTurns * Math.PI) / 2;
  const g = withFloorType(t, k, () => {
    const g = new T.Group(),
      w = buildRooms(),
      usados = [],
      vistas = new Set();
    for (const c of w.children) {
      const S = activeProject.salas.find((s) => s.id === c.userData.sala);
      for (const o of c.children)
        if (o.name.startsWith('parede_')) {
          const gi = o.userData.giro,
            q = fechado || facesCamera(gi) ? 'cheia' : 'baixa';
          if (!facesCamera(gi) && !hasRoomBehind(S, gi, 12)) vistas.add(S.id);
          for (const x of [...o.children])
            if (x.name !== q) {
              o.remove(x);
              x.geometry.dispose();
            }
        }
    }
    g.add(w);
    for (const o of activeProject.objetos) {
      const S = roomOf(o);
      if (!vistas.has(S.id)) continue;
      const r = o.sobre ? findObject(o.sobre) : o;
      if (
        fechado
          ? MODULOS[o.modulo].apoio !== 'abertura' || facesCamera(o.giro)
          : isSuspended(r) && !facesCamera(r.giro)
      )
        continue;
      const q = acquireModel(o, true),
        m = worldTransform(o);
      usados.push(q);
      q.position.set(m.x / 100, m.z / 100, m.y / 100);
      q.rotation.y = (m.giro * Math.PI) / 180;
      g.add(q);
    }
    g.traverse((o) => {
      o.castShadow = o.receiveShadow = false;
    });
    const r = compacta(g, true);
    usados.forEach(releaseModel);
    return r;
  });
  az = azv;
  layers.set(c, g);
  return g;
}
// Add a roof slab where a lower floor extends beyond the one above.
function roofSlabs(p, k) {
  const de = p.tipos[p.pilha[k]].salas || activeProject.salas,
    cima = p.tipos[p.pilha[k + 1]].salas || activeProject.salas,
    g = new T.Group(),
    v = new T.MeshLambertMaterial({ color: '#cfc9be' });
  for (const s of de) {
    let a = 0;
    for (const c of cima)
      a +=
        Math.max(0, Math.min(s.x + s.largura, c.x + c.largura) - Math.max(s.x, c.x)) *
        Math.max(0, Math.min(s.y + s.profundidade, c.y + c.profundidade) - Math.max(s.y, c.y));
    if (a > s.largura * s.profundidade * 0.93) continue;
    const m = new T.Mesh(
      new T.BoxGeometry((s.largura + 10) / 100, 0.16, (s.profundidade + 10) / 100),
      v,
    );
    m.position.set((s.x + s.largura / 2) / 100, 2.78, (s.y + s.profundidade / 2) / 100);
    g.add(m);
  }
  return g;
}
// Support parts of an upper floor that overhang the floor below.
function addPillars(p, k, G) {
  if (k) return;
  const L = (i) => p.tipos[p.pilha[i]].salas || activeProject.salas,
    de = L(k),
    ja = [],
    v = new T.MeshLambertMaterial({ color: '#b9b4aa' });
  for (let j = k + 1; j <= Math.min(1, p.andar); j++) {
    const l = L(j);
    for (const s of l)
      for (const [x, y] of [
        [s.x + 12, s.y + 12],
        [s.x + s.largura - 12, s.y + 12],
        [s.x + 12, s.y + s.profundidade - 12],
        [s.x + s.largura - 12, s.y + s.profundidade - 12],
      ]) {
        if (
          de.some(
            (q) =>
              x > q.x - 25 &&
              x < q.x + q.largura + 25 &&
              y > q.y - 25 &&
              y < q.y + q.profundidade + 25,
          ) ||
          ja.some((q) => Math.hypot(q[0] - x, q[1] - y) < 190)
        )
          continue;
        if (
          j > k + 1 &&
          L(k + 1).some(
            (q) => x > q.x && x < q.x + q.largura && y > q.y && y < q.y + q.profundidade,
          )
        )
          continue;
        ja.push([x, y]);
        const m = new T.Mesh(new T.BoxGeometry(0.24, 2.78, 0.24), v);
        m.position.set(x / 100, 1.31, y / 100);
        G.add(m);
      }
  }
}
function buildFloorStack() {
  quadroPilha = quarterTurns;
  const p = activeProject.predio,
    mostra = showsBuilding() && !singleFloor && p.andar > 0;
  if (!mostra) {
    if (pilhaG) {
      scene.remove(pilhaG);
      pilhaG = null;
      invalidateShadows();
    }
    chavePilha = '';
    return;
  }
  const c =
    JSON.stringify([
      quarterTurns,
      p.pilha.slice(0, p.andar + 1),
      activeProject.estilo,
      modoParede() === 'inteiras',
    ]) + [...new Set(p.pilha.slice(0, p.andar + 1))].map(floorSignature).join();
  if (c === chavePilha) return;
  chavePilha = c;
  if (pilhaG) scene.remove(pilhaG);
  pilhaG = new T.Group();
  const usadas = new Set();
  for (let k = 0; k < p.andar; k++) {
    const b = floorLayer(p.pilha[k], k),
      g = b.clone();
    usadas.add(b);
    g.position.y = ((k - p.andar) * PE) / 100;
    const t = roofSlabs(p, k);
    addPillars(p, k, t);
    t.position.y = g.position.y;
    pilhaG.add(g, t);
  }
  const C = stackEnvelope(),
    chao = new T.Mesh(
      new T.BoxGeometry((C.largura + 240) / 100, 0.2, (C.profundidade + 240) / 100),
      new T.MeshLambertMaterial({ color: '#7f9a78' }),
    );
  chao.position.set(
    (C.x + C.largura / 2) / 100,
    (-p.andar * PE) / 100 - 0.3,
    (C.y + C.profundidade / 2) / 100,
  );
  pilhaG.add(chao);
  for (const [c, g] of layers)
    if (layers.size > 12 && !usadas.has(g)) {
      layers.delete(c);
      g.traverse((o) => o.geometry?.dispose());
    }
  scene.add(pilhaG);
  invalidateShadows();
}
const visibleRotations = (C) => {
  let g = [0, 90, 180, 270].filter((k) => isWallUpright(C, k));
  if (!g.length) g = [0, 90, 180, 270].filter(facesCamera);
  return g.length ? g : [0];
};
function camera(w, h) {
  const baixo = showsBuilding() && !singleFloor ? (activeProject.predio.andar * PE) / 100 : 0,
    C = hasRooms() ? (baixo ? stackEnvelope() : roomEnvelope(openRooms())) : standaloneRoom(),
    W = C.largura / 100,
    D = C.profundidade / 100,
    H = activeProject.comodo.altura / 100,
    X = C.x / 100,
    Z = C.y / 100;
  const el = Math.atan(1 / Math.SQRT2),
    larg = (W + D) * Math.SQRT1_2 + 0.5,
    alt = (W + D) * Math.SQRT1_2 * Math.sin(el) + (H + baixo) * Math.cos(el) + 0.5;
  const lateral = w > 640 ? 276 : 0,
    esq = w > 900 && !$('gerar').hidden ? 312 : 0,
    u = Math.max(larg / Math.max(160, w - lateral - esq), alt / h) / zoom,
    dir = new T.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
  const pickObject = new T.Vector3(X + W / 2, (H - baixo) / 2, Z + D / 2);
  viewCamera.left = (-w * u) / 2;
  viewCamera.right = (w * u) / 2;
  viewCamera.top = (h * u) / 2;
  viewCamera.bottom = (-h * u) / 2;
  viewCamera.position.copy(pickObject).addScaledVector(dir, hasRooms() ? 160 : 45);
  viewCamera.lookAt(pickObject);
  viewCamera.updateMatrixWorld();
  const dx = new T.Vector3().setFromMatrixColumn(viewCamera.matrixWorld, 0),
    dy = new T.Vector3().setFromMatrixColumn(viewCamera.matrixWorld, 1);
  viewCamera.position
    .addScaledVector(dx, -pan.x * u + ((lateral - esq) / 2) * u)
    .addScaledVector(dy, pan.y * u);
  viewCamera.updateProjectionMatrix();
  viewCamera.updateMatrixWorld();
  viewCamera.userData.u = u;
  const s = az - 0.75,
    R = Math.max(6, Math.hypot(W, D) / 2 + 1),
    k = R / 6;
  sunLight.target.position.set(X + W / 2, 0, Z + D / 2);
  sunLight.position.set(X + W / 2 + Math.sin(s) * 6 * k, 9 * k, Z + D / 2 + Math.cos(s) * 6 * k);
  const sc = sunLight.shadow.camera;
  if (sc.right !== R) {
    Object.assign(sc, { left: -R, right: R, top: R, bottom: -R, far: 30 * k });
    sc.updateProjectionMatrix();
    const px = R > 7 ? 4096 : 2048;
    if (sunLight.shadow.mapSize.x !== px) {
      sunLight.shadow.mapSize.set(px, px);
      sunLight.shadow.map?.dispose();
      sunLight.shadow.map = null;
    }
    invalidateShadows();
  }
  for (const q of hasRooms() ? roomGroup.children : [roomGroup]) {
    const S = hasRooms()
      ? activeProject.salas.find((s) => s.id === q.userData.sala)
      : standaloneRoom();
    q.visible = focusedRoomId
      ? focusedRoomId === S.id
      : openApartmentId === null || S.ap === openApartmentId;
    for (const o of q.children)
      if (o.name.startsWith('parede_')) {
        const g = o.userData.giro;
        if (!usesCutaway()) o.children[1].visible = o.children[2].visible = false;
        else
          alturaParede(
            o,
            isTallWall(S, g)
              ? 0
              : !focusedRoomId && hasRooms() && (facesCamera(g) || hasRoomBehind(S, g, 12))
                ? 2
                : 1,
          );
      }
  }
  for (const o of activeProject.objetos) {
    const v = seenObjects.get(o.id);
    if (v) {
      const k = !usesCutaway() && o.id !== selectedId && wallOf(o);
      v.g.visible = k ? isInOpenRoom(o) && walls.altura(k) > 0 : isObjectVisible(o);
    }
  }
  for (const b of $('nomes').children) {
    const S = b.dataset.a
        ? roomEnvelope(activeProject.salas.filter((s) => s.ap === +b.dataset.a))
        : activeProject.salas.find((s) => s.id === b.dataset.s),
      v = new T.Vector3((S.x + S.largura / 2) / 100, 0, (S.y + S.profundidade / 2) / 100).project(
        viewCamera,
      );
    b.style.left = ((v.x + 1) / 2) * w + 'px';
    b.style.top = ((1 - v.y) / 2) * h + 'px';
  }
}
let showRoomNames = true;
function updateRoomLabels() {
  $('nomes').replaceChildren(
    ...(showsBuilding() && showRoomNames
      ? apartmentIds().map((a) => {
          const b = el('button', {
            type: 'button',
            textContent: apartmentLabel(a),
            title: 'Abrir só este apartamento',
          });
          b.dataset.a = a;
          b.onclick = () => openApartment(a);
          return b;
        })
      : []),
    ...(hasRooms() && !focusedRoomId && showRoomNames && !(showsBuilding() && apartmentIds().length)
      ? openRooms().map((s) => {
          const b = el('button', {
            type: 'button',
            textContent: s.nome,
            title: 'Abrir só este cômodo',
          });
          b.dataset.s = s.id;
          b.onclick = () => openItem(s.id);
          return b;
        })
      : []),
  );
  $('casa').hidden = !focusedRoomId && openApartmentId === null;
  $('casa').textContent =
    openApartmentId !== null && focusedRoomId
      ? 'Apartamento todo'
      : activeProject.predio
        ? 'Prédio todo'
        : 'Casa toda';
  $('sobe').hidden = $('desce').hidden = !showsBuilding();
  $('sozinho').hidden = !showsBuilding();
  $('sozinho').ariaPressed = String(singleFloor);
  $('rotulos').hidden = !hasRooms() || !!focusedRoomId;
  $('rotulos').ariaPressed = String(showRoomNames);
  $('sala').textContent = showsBuilding()
    ? 'Andares'
    : hasRooms() && !focusedRoomId
      ? 'Casa'
      : 'Cômodo';
}
const apartmentIds = (l = activeProject.salas) =>
  [...new Set(l.map((s) => s.ap || 0))].filter(Boolean).sort((a, b) => a - b);
function openApartment(a) {
  openApartmentId = a;
  openItem(null);
}
const leaveRoomOrApartment = () => {
  if (focusedRoomId) openItem(null);
  else if (openApartmentId !== null) openApartment(null);
};
function openItem(id) {
  cancelPlacement();
  focusedRoomId = id;
  sobCursor = querOlhar = null;
  clearTimeout(esperaOlhar);
  selectedId = null;
  pan.set(0, 0);
  zoom = 1;
  syncScene();
  updateInspector();
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const rendererSize = new T.Vector2();
function renderFrame() {
  const targetAzimuth = Math.PI / 4 + (quarterTurns * Math.PI) / 2;
  // Keep this request pending while preparing the frame so synchronous changes coalesce.
  try {
    if (!roomGroup || !editorVisible()) return;
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (!width || !height) return;
    const pixelRatio = Math.min(2, devicePixelRatio);
    render.getSize(rendererSize);
    if (
      width !== rendererSize.x ||
      height !== rendererSize.y ||
      pixelRatio !== render.getPixelRatio()
    )
      render.setDrawingBufferSize(width, height, pixelRatio);

    const delta = targetAzimuth - az;
    if (delta) {
      if (quadroPilha !== quarterTurns) buildFloorStack();
      if (quartoParedes !== quarterTurns) updateWalls();
      invalidateShadows();
      az = Math.abs(delta) < 0.004 || reducedMotion.matches ? targetAzimuth : az + delta * 0.2;
    }
    camera(width, height);
    render.render(scene, viewCamera);
  } finally {
    frameRequest = 0;
  }
  if (az !== targetAzimuth) markDirty();
}
new ResizeObserver(markDirty).observe(canvas);
function watchPixelRatio() {
  matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener(
    'change',
    () => {
      watchPixelRatio();
      markDirty();
    },
    { once: true },
  );
}
watchPixelRatio();
canvas.addEventListener('webglcontextrestored', invalidateShadows);

/* ---------- History and storage ---------- */
let noticeTimeout;
function showNotice(t) {
  $('aviso').textContent = t;
  clearTimeout(noticeTimeout);
  noticeTimeout = setTimeout(() => ($('aviso').textContent = ''), 3200);
}
const persistProject = () => saveProject(activeProject);
function recordHistory(antes) {
  if (!history.record(antes, activeProject)) return;
  persistProject();
  updateButtons();
}
function updateButtons() {
  $('desfazer').disabled = !history.canUndo;
  $('refazer').disabled = !history.canRedo;
  let t = 0;
  for (const v of [...seenObjects.values(), ...(showsBuilding() && pilhaG ? [{ g: pilhaG }] : [])])
    v.g.traverse((o) => {
      if (o.isMesh) t += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    });
  $('conta').textContent =
    `${activeProject.objetos.length} ${activeProject.objetos.length === 1 ? 'objeto' : 'objetos'}, ${Math.round(t).toLocaleString('pt-BR')} triângulos`;
}
function restoreSnapshot(txt) {
  cancelPlacement();
  activeProject = JSON.parse(txt);
  if (!findObject(selectedId)) selectedId = null;
  usarEstilo(activeProject.estilo);
  if (!atlasModels.ready) {
    const atlasObject = activeProject.objetos.find((o) => MODULOS[o.modulo].atlas);
    if (atlasObject) void MODELOS.tenta([atlasObject.modulo]);
  }
  refreshEditor();
  persistProject();
}
function restoreHistory(step) {
  cancelPlacement();
  const snapshot = step(activeProject);
  if (snapshot !== undefined) restoreSnapshot(snapshot);
}
const undo = () => restoreHistory(history.undo);
const redo = () => restoreHistory(history.redo);
function applyEdit(fn) {
  const a = JSON.stringify(activeProject);
  if (fn() === false) {
    activeProject = JSON.parse(a);
    syncScene();
    return false;
  }
  syncScene();
  recordHistory(a);
  return true;
}
function refreshEditor() {
  scene.background = new T.Color(estiloAtual().fundo);
  syncScene();
  updateInspector();
  updateButtons();
}

/* ---------- Pointer input ---------- */
const raycaster = new T.Raycaster(),
  plane = new T.Plane(new T.Vector3(0, 1, 0), 0),
  P3 = new T.Vector3();
let drag = null,
  pendingPlacement = null;
const touches = new Map();
let pinchDistance = 0;
function aimRay(e) {
  const r = canvas.getBoundingClientRect();
  raycaster.setFromCamera(
    new T.Vector2(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      1 - ((e.clientY - r.top) / r.height) * 2,
    ),
    viewCamera,
  );
}
function intersectPlane(z) {
  plane.constant = -z / 100;
  return raycaster.ray.intersectPlane(plane, P3) ? [P3.x * 100, P3.z * 100] : [0, 0];
}
function pickObject() {
  // Raycast against object bounds to avoid traversing meshes.
  const cx = new T.Box3(),
    p = new T.Vector3();
  const w = !usesCutaway() && walls.acerta(raycaster.ray);
  let r = null,
    melhor = w ? (w.d + 0.06) ** 2 : 1e9;
  const testa = (c) => {
    cx.min.set(c[0] / 100, c[2] / 100, c[4] / 100);
    cx.max.set(c[1] / 100, c[3] / 100, c[5] / 100);
    return raycaster.ray.intersectBox(cx, p);
  };
  for (const o of activeProject.objetos) {
    // Overhead lights can overlap furniture in the overview. Edit them in the open room.
    if (hasRooms() && !focusedRoomId && o.id !== selectedId && isCeilingLight(o)) continue;
    if (seenObjects.get(o.id)?.g.visible && testa(bounds(o)))
      for (const c of collisionBoxes(o))
        if (testa(c)) {
          const d = p.distanceToSquared(raycaster.ray.origin);
          if (d < melhor) {
            melhor = d;
            r = { id: o.id, x: p.x * 100, y: p.z * 100, z: p.y * 100 };
          }
        }
  }
  return r;
}
function moveObject(o, dx, dy, dz, livre) {
  const M = MODULOS[o.modulo];
  if (isWallMounted(o)) {
    const [x, y] = intersectPlane((o.elevacao || 0) + dz);
    placeOnWall(o, x + dx, y + dy, livre);
  } else if (M.apoio !== 'superficie') {
    const [x, y] = intersectPlane(worldTransform(o).z + dz);
    placeOnFloor(o, x + dx, y + dy, livre);
  } else {
    const g = worldTransform(o).giro;
    let pai = null,
      niv,
      px,
      py,
      alt = -1;
    for (const p of activeProject.objetos)
      if (p !== o && MODULOS[p.modulo].superficie && isObjectVisible(p))
        niveis(p).forEach((a, i) => {
          const m = worldTransform(p),
            z = m.z + a[4],
            [x, y] = intersectPlane(z + dz),
            [lx, ly] = rotate(x + dx - m.x, y + dy - m.y, -m.giro);
          if (lx >= a[0] && lx <= a[1] && ly >= a[2] && ly <= a[3] && z > alt) {
            pai = p;
            niv = i;
            alt = z;
            px = lx;
            py = ly;
          }
        });
    if (pai) {
      const m = worldTransform(pai),
        a = niveis(pai)[niv];
      delete o.sala;
      o.sobre = pai.id;
      o.nivel = niv;
      o.giro = (g - m.giro + 360) % 360;
      const [hx, hy] = halfExtents(o, o.giro),
        s = livre || !gridEnabled ? 1 : 5;
      o.x = fitInterval(Math.round(px / s) * s, hx, a[0], a[1]);
      o.y = fitInterval(Math.round(py / s) * s, hy, a[2], a[3]);
    } else {
      delete o.sobre;
      delete o.nivel;
      o.giro = g;
      const [x, y] = intersectPlane(dz);
      placeOnFloor(o, x + dx, y + dy, livre);
    }
  }
  if (!livre) snapToAtlas(o);
}
function selectObject(id) {
  if (selectedId === id) return;
  selectedId = id;
  pinSelectedWallObjects();
  updateWalls();
  updateInspector();
  markSelection();
  markDirty();
}
function beginPlacement(modulo) {
  cancelPlacement();
  if (MODULOS[modulo].atlas && !atlasModels.ready) void MODELOS.tenta([modulo]);
  const antes = JSON.stringify(activeProject),
    o = { id: nextObjectId(), modulo, x: -9999, y: -9999, giro: 0, medidas: {}, materiais: {} };
  if (MODULOS[modulo].elevacao) o.elevacao = MODULOS[modulo].elevacao;
  assignRoom(o, openRooms()[0]);
  pendingPlacement = { o, antes, dentro: false };
  $('lista')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === modulo));
  return o;
}
function followPointer(e) {
  const p = pendingPlacement;
  aimRay(e);
  if (!p.dentro) {
    activeProject.objetos.push(p.o);
    p.dentro = true;
    selectedId = p.o.id;
  }
  moveObject(
    p.o,
    0,
    0,
    isSuspended(p.o) || MODULOS[p.o.modulo].apoio === 'teto' ? medidasDe(p.o).altura / 2 : 0,
    e.altKey,
  );
  syncScene();
}
function finishPlacement() {
  const p = pendingPlacement;
  if (!p?.dentro) return false;
  if (!canPlace(p.o)) {
    showNotice('Não cabe aqui. Escolha um lugar em que a base fique verde.');
    return false;
  }
  pendingPlacement = null;
  clearCatalogSelection();
  recordHistory(p.antes);
  syncScene();
  updateInspector();
  return true;
}
const clearCatalogSelection = () =>
  $('lista')
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', false));
function cancelPlacement() {
  if (pendingPlacement) {
    const a = pendingPlacement;
    pendingPlacement = null;
    if (a.dentro) {
      activeProject = JSON.parse(a.antes);
      selectedId = null;
      syncScene();
      updateInspector();
    }
    clearCatalogSelection();
  }
  if (drag?.o) {
    activeProject = JSON.parse(drag.antes);
    drag = null;
    syncScene();
  }
  drag = null;
}
function findFirstPlacement(o) {
  // Find the first free position for touch or keyboard placement.
  const M = MODULOS[o.modulo];
  if (M.apoio === 'superficie')
    for (const p of activeProject.objetos.filter(
      (p) => MODULOS[p.modulo].superficie && isObjectVisible(p),
    ))
      for (const [i, a] of niveis(p).entries()) {
        const [hx, hy] = halfExtents(o, 0),
          my = fitInterval(0, hy, a[2], a[3]);
        if (
          hx * 2 > a[1] - a[0] + COLLISION_TOLERANCE ||
          hy * 2 > a[3] - a[2] + COLLISION_TOLERANCE
        )
          continue;
        for (let x = a[0] + hx; x <= a[1] - hx + COLLISION_TOLERANCE; x += 5)
          for (const y of [
            my,
            fitInterval(-999, hy, a[2], a[3]),
            fitInterval(999, hy, a[2], a[3]),
          ]) {
            Object.assign(o, { sobre: p.id, nivel: i, x, y, giro: 0 });
            delete o.sala;
            if (canPlace(o)) return true;
          }
      }
  delete o.sobre;
  delete o.nivel;
  for (const C of openRooms()) {
    if (isWallMounted(o)) {
      for (const g of visibleRotations(C))
        for (let t = 0; t <= Math.max(C.largura, C.profundidade); t += 10) {
          placeOnWall(
            o,
            C.x + (g % 180 ? (g === 90 ? 0 : C.largura) : t),
            C.y + (g % 180 ? t : g ? C.profundidade : 0),
            false,
            C,
            [g],
          );
          if (canPlace(o)) return true;
        }
      continue;
    }
    for (const g of [0, 90, 180, 270]) {
      o.giro = g;
      for (let y = 0; y <= C.profundidade; y += 10)
        for (let x = 0; x <= C.largura; x += 10) {
          placeOnFloor(o, C.x + x, C.y + y, false, C);
          if (canPlace(o)) return true;
        }
    }
  }
  return false;
}
function placeAutomatically(modulo) {
  const o = beginPlacement(modulo),
    p = pendingPlacement;
  activeProject.objetos.push(o);
  p.dentro = true;
  if (findFirstPlacement(o)) {
    selectedId = o.id;
    finishPlacement();
  } else {
    cancelPlacement();
    showNotice('Não há espaço livre para este objeto.');
  }
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.focus({ preventScroll: true });
  touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) {
    cancelPlacement();
    pinchDistance = distance();
    return;
  }
  if (pendingPlacement) {
    if (e.button === 0) {
      followPointer(e);
      finishPlacement();
    } else cancelPlacement();
    return;
  }
  try {
    canvas.setPointerCapture(e.pointerId);
  } catch {}
  aimRay(e);
  const a = e.button === 0 && pickObject();
  if (a) {
    const o = findObject(a.id),
      m = worldTransform(o);
    selectObject(a.id);
    drag = {
      o,
      antes: JSON.stringify(activeProject),
      dx: m.x - a.x,
      dy: m.y - a.y,
      dz: a.z - m.z,
      sx: e.clientX,
      sy: e.clientY,
      movido: false,
    };
  } else drag = { pan: pan.clone(), sx: e.clientX, sy: e.clientY, movido: false };
});
const distance = () => {
  const [a, b] = [...touches.values()];
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
};
addEventListener('pointermove', (e) => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, [e.clientX, e.clientY]);
  if (touches.size === 2) {
    const d = distance();
    changeZoom(d / pinchDistance);
    pinchDistance = d;
    return;
  }
  if (pendingPlacement) {
    const sobre = document.elementFromPoint(e.clientX, e.clientY);
    if (sobre === canvas) followPointer(e);
    else if (pendingPlacement.dentro) {
      activeProject.objetos = activeProject.objetos.filter((o) => o !== pendingPlacement.o);
      pendingPlacement.dentro = false;
      selectedId = null;
      syncScene();
    }
    return;
  }
  if (!drag) {
    if (e.target === canvas && e.pointerType === 'mouse') {
      aimRay(e);
      const a = pickObject();
      canvas.style.cursor = a ? 'grab' : '';
      watchRoom(roomUnderPointer(a));
    }
    return;
  }
  if (!drag.movido && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
  drag.movido = true;
  if (drag.pan) {
    pan.set(drag.pan.x + e.clientX - drag.sx, drag.pan.y + e.clientY - drag.sy);
    markDirty();
    return;
  }
  canvas.style.cursor = 'grabbing';
  aimRay(e);
  moveObject(drag.o, drag.dx, drag.dy, drag.dz, e.altKey);
  syncScene();
});
addEventListener('pointerup', (e) => {
  touches.delete(e.pointerId);
  if (doCatalogo) {
    const c = doCatalogo;
    doCatalogo = null;
    const fora = Math.hypot(e.clientX - c.x, e.clientY - c.y) > 12;
    if (fora) {
      if (pendingPlacement?.dentro) {
        if (!finishPlacement()) cancelPlacement();
      } else cancelPlacement();
      c.arrastou = true;
    }
    return;
  }
  const a = drag;
  drag = null;
  if (!a) return;
  canvas.style.cursor = '';
  if (a.pan) {
    if (!a.movido) {
      aimRay(e);
      const id = roomUnderPointer(null);
      selectObject(null);
      watchRoom(id, true);
    }
    return;
  }
  if (a.movido) {
    if (canPlace(a.o)) {
      recordHistory(a.antes);
      updateInspector();
    } else {
      activeProject = JSON.parse(a.antes);
      showNotice('Não cabe ali, então voltou para o lugar anterior.');
    }
  }
  syncScene();
});
addEventListener('pointercancel', (e) => {
  touches.delete(e.pointerId);
  doCatalogo = null;
  cancelPlacement();
});
canvas.addEventListener('pointerleave', () => watchRoom(null));
$('nomes').addEventListener('pointerover', (e) => {
  if (e.pointerType === 'mouse' && !drag) watchRoom(e.target.dataset.s || null);
});
$('nomes').addEventListener('pointerleave', () => watchRoom(null)); // Hovering a label is equivalent to hovering its room.
canvas.addEventListener('dblclick', (e) => {
  if (!hasRooms() || focusedRoomId || pendingPlacement) return;
  aimRay(e);
  const id = roomUnderPointer(null),
    S = openRooms().find((s) => s.id === id);
  if (S) {
    if (S.ap && openApartmentId === null) openApartment(S.ap);
    else openItem(S.id);
  }
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
const changeZoom = (f) => {
  zoom = clamp(zoom * f, 0.5, activeProject.predio ? 20 : hasRooms() ? 9 : 5);
  markDirty();
};
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    changeZoom(Math.exp(-e.deltaY * 0.0012));
  },
  { passive: false },
);

/* ---------- Edit commands ---------- */
function rotateSelection() {
  const o = pendingPlacement?.dentro ? pendingPlacement.o : findObject(selectedId);
  if (!o) return;
  if (isWallMounted(o))
    return showNotice('Objetos de parede giram ao serem arrastados para outra parede.');
  const vira = () => {
    const g = o.giro;
    for (const k of [90, 180, 270]) {
      o.giro = (g + k) % 360;
      if (o.sobre) {
        const a = supportArea(o),
          [hx, hy] = halfExtents(o, o.giro);
        o.x = fitInterval(o.x, hx, a[0], a[1]);
        o.y = fitInterval(o.y, hy, a[2], a[3]);
      } else {
        const [hx, hy] = halfExtents(o),
          C = roomOf(o);
        o.x = clamp(o.x, hx, C.largura - hx);
        o.y = clamp(o.y, hy, C.profundidade - hy);
      }
      if (canPlace(o)) return true;
    }
    return false;
  };
  if (pendingPlacement) {
    o.giro = (o.giro + 90) % 360;
    syncScene();
  } else if (!applyEdit(vira)) showNotice('Não há espaço para girar aqui.');
}
function deleteSelection() {
  const o = findObject(selectedId);
  if (!o || pendingPlacement) return;
  applyEdit(() => {
    activeProject.objetos = activeProject.objetos.filter((p) => p !== o && p.sobre !== o.id);
    selectedId = null;
  });
  updateInspector();
  updateButtons();
}
function duplicateSelection() {
  const o = findObject(selectedId);
  if (!o || pendingPlacement) return;
  let n;
  const ok = applyEdit(() => {
    n = { ...cloneJson(o), id: nextObjectId() };
    activeProject.objetos.push(n);
    const d = medidasDe(o),
      M = MODULOS[o.modulo];
    let achou = false;
    for (const [lx, ly] of [
      [d.largura, 0],
      [-d.largura, 0],
      [0, d.profundidade],
      [0, -d.profundidade],
    ]) {
      const [x, y] = rotate(lx, ly, o.giro);
      n.x = o.x + x;
      n.y = o.y + y;
      if (canPlace(n) && (!isWallMounted(n) || !ly)) {
        achou = true;
        break;
      }
    }
    if (!achou && !findFirstPlacement(n)) return false;
    for (const f of childrenOf(o))
      activeProject.objetos.push({ ...cloneJson(f), id: nextObjectId(), sobre: n.id });
  });
  if (ok) {
    selectedId = n.id;
    syncScene();
    updateInspector();
  } else showNotice('Não há espaço para outra cópia.');
}
function resizeObject(o, k, v) {
  const antes = cloneJson(o),
    d = medidasDe(o),
    dif = v - d[k];
  o.medidas[k] = v;
  const tenta = k === 'largura' ? [0, 0.5, -0.5] : k === 'profundidade' ? [0.5, 0, -0.5] : [0];
  for (const t of tenta) {
    const [x, y] = k === 'largura' ? rotate(dif * t, 0, o.giro) : rotate(0, dif * t, o.giro);
    o.x = antes.x + x;
    o.y = antes.y + y;
    if (isWallMounted(o) && k === 'profundidade' && t !== 0.5) continue;
    if (canPlace(o)) return true;
  }
  Object.assign(o, antes);
  return false;
}
function resizeRoom(k, v) {
  const C = activeProject.comodo,
    a = JSON.stringify(activeProject.objetos),
    velho = C[k];
  C[k] = v;
  for (const o of activeProject.objetos) {
    if (o.sobre) continue;
    const [hx, hy] = halfExtents(o);
    if (k === 'largura' && (o.giro === 270 || o.x + hx > velho - 1)) o.x += v - velho;
    if (k === 'profundidade' && (o.giro === 180 || o.y + hy > velho - 1)) o.y += v - velho;
  }
  if (activeProject.objetos.every((o) => canPlace(o))) return true;
  C[k] = velho;
  activeProject.objetos = JSON.parse(a);
  return false;
}

/* ---------- Sidebar ---------- */
const el = (t, p = {}, ...f) => {
  const e = Object.assign(document.createElement(t), p);
  e.append(...f);
  return e;
};
function rangeControl(cx, id, nome, v, [a, b], aplica, valor) {
  const s = el('output', { textContent: v + ' cm' }),
    i = el('input', { type: 'range', id, min: a, max: b, step: 1, value: v });
  let antes = null;
  i.oninput = () => {
    antes ??= JSON.stringify(activeProject);
    if (!aplica(+i.value)) showNotice('Não cabe com essa medida.');
    s.textContent = valor() + ' cm';
    syncScene();
  };
  i.onchange = () => {
    i.value = valor();
    if (antes) recordHistory(antes);
    antes = null;
  };
  cx.append(el('label', { htmlFor: id }, nome, s), i);
}
function colorPicker(cx, nome, lista, atual, aplica, de = (id) => estiloAtual().materiais[id]) {
  const b = el('div', { className: 'cores' });
  for (const id of lista) {
    const m = de(id),
      x = el('button', {
        type: 'button',
        title: m.nome,
        ariaLabel: `${nome}: ${m.nome}`,
        ariaPressed: String(id === atual),
      });
    x.style.setProperty('--c', m.luz || m.cor);
    x.onclick = () => {
      applyEdit(() => aplica(id));
      b.querySelectorAll('button').forEach((y) => (y.ariaPressed = String(y === x)));
    };
    b.append(x);
  }
  cx.append(el('div', { className: 't', textContent: nome }), b);
}
function editFloorStack(fn) {
  const a = JSON.stringify(activeProject);
  fn(activeProject.predio);
  syncScene();
  recordHistory(a);
  updateInspector();
  updateButtons();
}
function buildingInspector(cx, m2) {
  const p = activeProject.predio,
    k = p.andar,
    tp = currentFloorType(),
    iguais = p.pilha.filter((i) => i === p.pilha[k]).length,
    l = el('div', { className: 'salas andares' }),
    bt = (t, f, off, dica) => {
      const b = el('button', {
        type: 'button',
        textContent: t,
        disabled: !!off,
        title: dica || '',
      });
      b.onclick = f;
      return b;
    };
  const na = (i) => apartmentIds(p.tipos[p.pilha[i]].salas || activeProject.salas).length,
    tot = p.pilha.reduce((t, _, i) => t + na(i), 0);
  cx.append(
    el('h2', { textContent: activeProject.nome || 'Prédio' }),
    el('div', {
      className: 'med',
      textContent: `${p.pilha.length} ${p.pilha.length === 1 ? 'pavimento' : 'pavimentos'}, ${tot} apartamentos`,
    }),
    el('div', { className: 't', textContent: 'Andares' }),
  );
  for (let i = p.pilha.length - 1; i >= 0; i--) {
    const b = el(
      'button',
      { type: 'button', ariaPressed: String(i === k) },
      el('span', { textContent: floorLabel(i) }),
      el('span', {
        className: 'med',
        textContent: na(i) ? `${na(i)} ${na(i) === 1 ? 'apto' : 'aptos'}` : 'áreas comuns',
      }),
    );
    b.onclick = () => goToFloor(i);
    l.append(b);
  }
  cx.append(l);
  cx.append(
    el('h3', { textContent: floorLabel(k) }),
    el('div', {
      className: 'med',
      textContent:
        tp.nome +
        (iguais > 1 ? `. ${iguais} andares iguais: o que você mudar aqui vale para todos.` : ''),
    }),
  );
  const ac = el('div', { className: 'acoes' });
  ac.append(
    bt(
      'Repetir',
      () =>
        editFloorStack((p) => {
          p.pilha.splice(k + 1, 0, p.pilha[k]);
          p.andar = k + 1;
        }),
      p.pilha.length >= 40 || tp.terreo,
      'Põe outro andar igual em cima deste',
    ),
    bt(
      'Remover',
      () =>
        editFloorStack((p) => {
          const pickObject = k ? k - 1 : 1,
            t = p.pilha[pickObject],
            de = p.pilha[k];
          if (t !== de) {
            const q = p.tipos[t];
            Object.assign(p.tipos[de], {
              salas: activeProject.salas,
              objetos: activeProject.objetos,
            });
            activeProject.salas = q.salas;
            activeProject.objetos = q.objetos;
            delete q.salas;
            delete q.objetos;
          }
          p.pilha.splice(k, 1);
          p.andar = k ? k - 1 : 0;
          selectedId = null;
          removeUnusedFloorTypes(p);
        }),
      p.pilha.length < 2,
    ),
    bt(
      'Subir',
      () =>
        editFloorStack((p) => {
          [p.pilha[k], p.pilha[k + 1]] = [p.pilha[k + 1], p.pilha[k]];
          p.andar = k + 1;
        }),
      k === p.pilha.length - 1 || tp.terreo,
    ),
    bt(
      'Descer',
      () =>
        editFloorStack((p) => {
          [p.pilha[k], p.pilha[k - 1]] = [p.pilha[k - 1], p.pilha[k]];
          p.andar = k - 1;
        }),
      !k || p.tipos[p.pilha[k - 1]].terreo,
    ),
  );
  if (iguais > 1) {
    const b = bt(
      'Tornar este andar único',
      () => {
        editFloorStack((p) => {
          p.tipos.push({ nome: tp.nome, terreo: tp.terreo });
          const v = p.tipos[p.pilha[k]];
          v.salas = cloneJson(activeProject.salas);
          v.objetos = cloneJson(activeProject.objetos);
          p.pilha[k] = p.tipos.length - 1;
        });
        showNotice('Agora as mudanças valem só para este andar.');
      },
      p.tipos.length >= 40,
    );
    b.className = 'largo';
    ac.append(b);
  }
  cx.append(ac);
  const s = el(
    'select',
    { id: 'novoandar' },
    el('option', { value: '', textContent: 'Escolher…' }),
  );
  for (const [id, A] of Object.entries(ANDARES))
    if (!A.terreo) s.append(el('option', { value: id, textContent: A.nome }));
  s.onchange = () => {
    const id = s.value;
    if (!id) return;
    if (p.pilha.length >= 40) return showNotice('O prédio já tem o máximo de 40 pavimentos.');
    editFloorStack((p) => {
      const v = p.tipos[p.pilha[k]],
        n = montaAndar(id);
      completaIluminacao({ ...n, comodo: activeProject.comodo });
      v.salas = activeProject.salas;
      v.objetos = activeProject.objetos;
      activeProject.salas = n.salas;
      activeProject.objetos = n.objetos;
      p.tipos.push({ nome: n.nome, terreo: false });
      p.pilha.splice(k + 1, 0, p.tipos.length - 1);
      p.andar = k + 1;
      selectedId = null;
      removeUnusedFloorTypes(p);
    });
  };
  cx.append(
    el('label', { htmlFor: 'novoandar', textContent: 'Pôr um andar novo em cima deste' }),
    s,
  );
  const ls = el('div', { className: 'salas' }),
    ap = apartmentIds();
  for (const a of ap) {
    const q = activeProject.salas.filter((s) => s.ap === a),
      b = el(
        'button',
        { type: 'button' },
        el('span', { textContent: apartmentLabel(a) }),
        el('span', {
          className: 'med',
          textContent: m2({
            largura: q.reduce((t, s) => t + s.largura * s.profundidade, 0),
            profundidade: 1,
          }),
        }),
      );
    b.onclick = () => openApartment(a);
    ls.append(b);
  }
  if (ap.length) cx.append(el('div', { className: 't', textContent: 'Abrir um apartamento' }), ls);
  const lc = el('div', { className: 'salas' });
  for (const q of activeProject.salas.filter((s) => !s.ap)) {
    const b = el(
      'button',
      { type: 'button' },
      el('span', { textContent: q.nome }),
      el('span', { className: 'med', textContent: m2(q) }),
    );
    b.onclick = () => openItem(q.id);
    lc.append(b);
  }
  cx.append(el('div', { className: 't', textContent: 'Áreas comuns' }), lc);
}
// Remove floor types no longer used by the building.
function removeUnusedFloorTypes(p) {
  const usa = [...new Set(p.pilha)].sort((a, b) => a - b);
  p.tipos = usa.map((i) => p.tipos[i]);
  p.pilha = p.pilha.map((i) => usa.indexOf(i));
}
const LABELS = { largura: 'Largura', profundidade: 'Profundidade', altura: 'Altura' };
function updateInspector() {
  const cx = $('ficha'),
    o = findObject(selectedId),
    id = selectedId;
  cx.replaceChildren();
  document.body.classList.toggle('sel', !!o);
  if (!o && hasRooms()) {
    const m2 = (s) =>
        ((s.largura * s.profundidade) / 1e4).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) +
        ' m²',
      S = focusedRoomId && openRooms()[0];
    if (S) {
      const v = el('button', {
        type: 'button',
        className: 'volta',
        textContent:
          openApartmentId !== null
            ? 'Voltar para o apartamento'
            : activeProject.predio
              ? 'Voltar para o prédio'
              : 'Voltar para a casa toda',
      });
      v.onclick = leaveRoomOrApartment;
      cx.append(
        v,
        el('h2', { textContent: S.nome }),
        el('div', {
          className: 'med',
          textContent: `${S.largura} × ${S.profundidade} cm, ${m2(S)}`,
        }),
      );
      const na = () => activeProject.salas.find((s) => s.id === S.id);
      colorPicker(cx, 'Piso', PISOS, S.piso, (v) => {
        na().piso = v;
      });
      colorPicker(cx, 'Paredes', PAREDES, S.parede, (v) => {
        na().parede = v;
      });
      return;
    }
    if (showsBuilding()) return buildingInspector(cx, m2);
    const l0 = openRooms();
    if (activeProject.predio) {
      const v = el('button', {
        type: 'button',
        className: 'volta',
        textContent: 'Voltar para o prédio',
      });
      v.onclick = leaveRoomOrApartment;
      cx.append(v);
    }
    cx.append(
      el('h2', {
        textContent: activeProject.predio
          ? apartmentLabel(openApartmentId)
          : activeProject.nome || 'Casa',
      }),
      el('div', {
        className: 'med',
        textContent: `${l0.length} cômodos, ${m2({ largura: l0.reduce((t, s) => t + s.largura * s.profundidade, 0), profundidade: 1 })}`,
      }),
      el('div', { className: 't', textContent: 'Abrir um cômodo' }),
    );
    const l = el('div', { className: 'salas' });
    for (const s of l0) {
      const b = el(
        'button',
        { type: 'button' },
        el('span', { textContent: s.nome }),
        el('span', { className: 'med', textContent: m2(s) }),
      );
      b.onclick = () => openItem(s.id);
      l.append(b);
    }
    cx.append(l);
    return;
  }
  if (!o) {
    const C = activeProject.comodo;
    cx.append(el('h2', { textContent: 'Cômodo' }));
    for (const [k, l] of [
      ['largura', [200, 800]],
      ['profundidade', [200, 800]],
      ['altura', [220, 350]],
    ])
      rangeControl(
        cx,
        'comodo-' + k,
        LABELS[k],
        C[k],
        l,
        (v) => resizeRoom(k, v),
        () => activeProject.comodo[k],
      );
    colorPicker(cx, 'Piso', PISOS, C.piso, (v) => {
      activeProject.comodo.piso = v;
    });
    colorPicker(cx, 'Paredes', PAREDES, C.parede, (v) => {
      activeProject.comodo.parede = v;
    });
    return;
  }
  const M = MODULOS[o.modulo],
    d = medidasDe(o);
  cx.append(
    el('h2', { textContent: M.nome }),
    el('div', {
      className: 'med',
      textContent:
        [d.largura, d.profundidade, d.altura].map((v) => Math.round(v)).join(' × ') + ' cm',
    }),
  );
  for (const [k, l] of Object.entries(M.limites || {}))
    rangeControl(
      cx,
      'obj-' + k,
      LABELS[k],
      d[k],
      l,
      (v) => resizeObject(findObject(id), k, v),
      () => medidasDe(findObject(id))[k],
    );
  if (M.elevacao)
    rangeControl(
      cx,
      'obj-elevacao',
      'Distância do piso',
      Math.round(o.elevacao),
      [0, Math.max(1, Math.floor(activeProject.comodo.altura - d.altura))],
      (v) => {
        const q = findObject(id),
          a = q.elevacao;
        q.elevacao = v;
        if (canPlace(q)) return true;
        q.elevacao = a;
        return false;
      },
      () => Math.round(findObject(id).elevacao),
    );
  for (const [k, [n, p, l]] of Object.entries(M.materiais))
    colorPicker(
      cx,
      n,
      l,
      o.materiais[k] || p,
      (v) => {
        findObject(id).materiais[k] = v;
      },
      (i) => corDe(o, i),
    );
  const ac = el('div', { className: 'acoes' });
  for (const [t, f] of [
    ['Girar', rotateSelection],
    ['Duplicar', duplicateSelection],
    ['Apagar', deleteSelection],
    ['Exportar', () => exportGlb(findObject(selectedId))],
  ]) {
    const b = el('button', { type: 'button', textContent: t });
    b.onclick = f;
    if (t === 'Girar' && isWallMounted(o)) b.disabled = true;
    ac.append(b);
  }
  cx.append(ac);
}

/* ---------- Catalog ---------- */
let doCatalogo = null,
  thumbnail = null;
// Render thumbnails only as catalog items enter view.
const previewObserver = new IntersectionObserver(
    (l) => {
      for (const entry of l) {
        if (entry.isIntersecting) previewQueue.add(entry.target);
        else previewQueue.delete(entry.target);
      }
      void renderThumbnails();
    },
    { root: $('lista'), rootMargin: '300px' },
  ),
  previewQueue = new Set(),
  failedAtlasThumbnails = new Set();
let takingPreview = false;
function retryAtlasThumbnails() {
  for (const button of failedAtlasThumbnails) {
    previewObserver.unobserve(button);
    previewObserver.observe(button);
  }
  failedAtlasThumbnails.clear();
}
function drawThumbnail(button) {
  if (!thumbnail) {
    const r = new T.WebGLRenderer({ antialias: true, alpha: true }),
      s = new T.Scene(),
      l = new T.DirectionalLight('#fff4e6', 1.7);
    r.setSize(200, 144);
    l.position.set(0.6, 3, 2.2);
    s.add(new T.HemisphereLight('#fff', '#b9b2a8', 2.3), l);
    thumbnail = { r, s, c: new T.OrthographicCamera(-1, 1, 0.72, -0.72, 0.1, 40) };
  }
  const { r, s, c } = thumbnail;
  const g = criarModulo({ id: 'x', modulo: button.dataset.m });
  try {
    const cx = new T.Box3().setFromObject(g),
      m = cx.getCenter(new T.Vector3()),
      t = cx.getSize(new T.Vector3());
    s.add(g);
    c.position.copy(m).add(new T.Vector3(10, 8.2, 10));
    c.lookAt(m);
    c.zoom = Math.min(1.9 / ((t.x + t.z) * 0.72), 1.38 / ((t.x + t.z) * 0.41 + t.y * 0.82));
    c.updateProjectionMatrix();
    r.render(s, c);
    button.firstChild.src = r.domElement.toDataURL();
  } finally {
    s.remove(g);
    disposeGeometry(g);
  }
}
async function renderThumbnails() {
  if (takingPreview || !previewQueue.size || !editorVisible()) return;
  takingPreview = true;
  try {
    while (previewQueue.size && editorVisible()) {
      const button = previewQueue.values().next().value;
      await new Promise((resolve) => setTimeout(resolve, 4));
      if (!editorVisible()) break;
      if (!previewQueue.has(button)) continue;
      if (button.hidden || !button.isConnected) {
        previewQueue.delete(button);
        continue;
      }
      const moduleId = button.dataset.m;
      try {
        if (MODELOS.chaveModelo(moduleId)) await MODELOS.garante([moduleId]);
      } catch {
        if (MODELOS.chaveModelo(moduleId) === atlasModels.id) {
          for (const pending of previewQueue) {
            if (MODELOS.chaveModelo(pending.dataset.m) !== atlasModels.id) continue;
            previewQueue.delete(pending);
            failedAtlasThumbnails.add(pending);
          }
        } else {
          previewQueue.delete(button);
          previewObserver.unobserve(button);
        }
        continue;
      }
      if (!editorVisible()) break;
      if (!previewQueue.delete(button) || button.hidden || !button.isConnected) continue;
      previewObserver.unobserve(button);
      try {
        drawThumbnail(button);
      } catch (error) {
        console.error('Catalog thumbnail:', moduleId, error);
      }
    }
  } finally {
    takingPreview = false;
  }
}
function resumeEditor() {
  if (!editorVisible()) return;
  markDirty();
  void renderThumbnails();
}
new MutationObserver(resumeEditor).observe(neighborhoodView, { attributeFilter: ['hidden'] });
document.addEventListener('visibilitychange', resumeEditor);
const normalizeSearch = (t) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
let category = 'Tudo';
function filterCatalog() {
  const q = normalizeSearch($('busca').value.trim()).split(/\s+/).filter(Boolean);
  let n = 0;
  for (const x of $('lista').children) {
    const M = MODULOS[x.dataset.m],
      t = normalizeSearch(`${M.nome} ${M.grupo} ${M.parte || ''}`);
    x.hidden = q.length
      ? !q.every((p) => t.includes(p))
      : category !== 'Tudo' && M.grupo !== category;
    if (!x.hidden) n++;
  }
  for (const x of $('grupos').children)
    x.ariaPressed = String(!q.length && x.textContent === category);
  $('nada').hidden = n > 0;
  $('lista').scrollTo(0, 0);
}
for (const nome of ['Tudo', ...GRUPOS]) {
  const b = el('button', { type: 'button', textContent: nome });
  $('grupos').append(b);
  b.onclick = () => {
    category = nome;
    $('busca').value = '';
    filterCatalog();
  };
}
$('busca').oninput = filterCatalog;
$('expandir').onclick = () => {
  const a = document.body.classList.toggle('grande');
  $('expandir').ariaPressed = String(a);
  $('expandir').textContent = a ? 'Recolher' : 'Expandir';
};
for (const id of ['lista', 'grupos'])
  $(id).addEventListener(
    'wheel',
    (e) => {
      const x = $(id);
      if (
        e.deltaX ||
        (id === 'lista' && document.body.classList.contains('grande')) ||
        x.scrollWidth <= x.clientWidth
      )
        return;
      e.preventDefault();
      x.scrollLeft += e.deltaY;
    },
    { passive: false },
  );
const catalogOrder = ([, M]) =>
  GRUPOS.indexOf(M.grupo) * 100 + (M.atlas ? PARTES_ATLAS.indexOf(M.parte) : 0);
for (const [m, M] of Object.entries(MODULOS)
  .filter((x) => !x[1].oculto)
  .sort(
    (a, b) =>
      catalogOrder(a) - catalogOrder(b) ||
      (a[1].atlas ? a[1].nome.localeCompare(b[1].nome, 'pt-BR') : 0),
  )) {
  const b = el('button', { type: 'button' }, el('img', { alt: '' }), M.nome);
  b.dataset.m = m;
  b.draggable = false;
  $('lista').append(b);
  previewObserver.observe(b);
  let c = null;
  b.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    c = doCatalogo = {
      x: e.clientX,
      y: e.clientY,
      arrastou: false,
      toque: e.pointerType !== 'mouse',
    };
    beginPlacement(m);
    if (b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
  });
  b.addEventListener('click', (e) => {
    const k = c;
    c = null;
    if (k?.arrastou) return;
    if (!k || k.toque || !e.detail) {
      cancelPlacement();
      placeAutomatically(m);
    } else showNotice('Clique no cômodo para colocar. Esc cancela.');
  });
}

/* ---------- Files ---------- */
let downloads = null;
const hasClaudeDownloads = !!window.claude?.use;
if (hasClaudeDownloads)
  window.claude
    .use('downloads')
    .then((d) => {
      downloads = d;
    })
    .catch(() => {});
async function downloadFile(nome, dados) {
  try {
    if (downloads) await downloads.save({ filename: nome, data: dados });
    else if (!hasClaudeDownloads) {
      const a = el('a', { href: URL.createObjectURL(new Blob([dados])), download: nome });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } else return showNotice('Não é possível baixar arquivos nesta visualização.');
    showNotice('Arquivo pronto: ' + nome);
  } catch (e) {
    showNotice(
      e?.code === 'declined' ? 'Download cancelado.' : 'O download falhou. Tente de novo.',
    );
  }
}
async function serializeGlb(group) {
  group.updateMatrixWorld(true);
  const exporter = new GLTFExporter();
  // Image encoding appends to the same buffer as geometry. Finish each image before
  // traversal continues so the buffer layout follows traversal order.
  exporter.register((writer) => ({
    writeTexture: () => writer.pending.at(-1),
  }));
  return new Uint8Array(await exporter.parseAsync(group, { binary: true }));
}
async function glb(so) {
  const project = activeProject;
  await MODELOS.tenta(
    so
      ? [so.modulo]
      : [...project.objetos, ...(project.predio?.tipos || []).flatMap((t) => t.objetos || [])].map(
          (o) => o.modulo,
        ),
    { requireAtlas: true },
  );
  if (!so && project !== activeProject) throw Error('The project changed during export');
  if (!so && project.predio) {
    replacePlaceholders(true);
    return buildingGlb();
  }
  const fora = [],
    g = new T.Group();
  g.name = so ? 'objeto' : 'cena';
  if (so) g.add(criarModulo(so));
  else {
    g.add(buildRooms());
    g.traverse((o) => {
      if (o.name === 'baixa' || o.name === 'meia') fora.push(o);
    });
    fora.forEach((o) => o.removeFromParent());
    for (const o of activeProject.objetos) {
      const q = criarModulo(o),
        m = worldTransform(o);
      q.position.set(m.x / 100, m.z / 100, m.y / 100);
      q.rotation.y = (m.giro * Math.PI) / 180;
      g.add(q);
    }
  }
  try {
    return await serializeGlb(g);
  } finally {
    disposeGeometry(g);
  }
}
async function buildingGlb() {
  // Identical floors share meshes so export size grows slowly with building height.
  const g = new T.Group(),
    p = activeProject.predio,
    tipos = new Map(),
    usados = [];
  g.name = 'predio';
  p.pilha.forEach((t, k) => {
    const c = t + (k ? 'f' : '');
    if (!tipos.has(c))
      tipos.set(
        c,
        withFloorType(t, k, () => {
          const a = new T.Group(),
            w = buildRooms(),
            fora = [];
          w.traverse((o) => {
            if (o.name === 'baixa' || o.name === 'meia') fora.push(o);
          });
          fora.forEach((o) => o.removeFromParent());
          for (const s of w.children) {
            const q = compacta(s);
            q.name = s.name;
            q.position.copy(s.position);
            a.add(q);
          }
          for (const o of activeProject.objetos) {
            const q = acquireModel(o),
              m = worldTransform(o);
            usados.push(q);
            q.name = `${o.modulo}_${o.id}`;
            q.position.set(m.x / 100, m.z / 100, m.y / 100);
            q.rotation.y = (m.giro * Math.PI) / 180;
            a.add(q);
          }
          return a;
        }),
      );
    const a = tipos.get(c).clone();
    a.name = `andar_${k}`;
    a.position.y = (k * PE) / 100;
    g.add(a);
  });
  try {
    return await serializeGlb(g);
  } finally {
    usados.forEach(releaseModel);
    tipos.forEach(disposeGeometry);
  }
}
async function exportGlb(so) {
  const n = so
    ? `${so.modulo.replace('atlas-', '')}.glb`
    : activeProject.predio
      ? 'predio.glb'
      : hasRooms()
        ? 'casa.glb'
        : 'comodo.glb';
  try {
    await downloadFile(n.replace('glb', 'zip'), zip(n, await glb(so)));
  } catch (e) {
    console.error(e);
    showNotice('A exportação falhou.');
  }
}
$('forte').onclick = () => exportGlb();
$('salvar').onclick = () =>
  downloadFile(
    activeProject.predio ? 'predio.json' : hasRooms() ? 'casa.json' : 'comodo.json',
    JSON.stringify(activeProject, null, 2),
  );
$('abrir').onclick = () => $('arquivo').click();
$('arquivo').onchange = async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try {
    const n = sanitizeProject(JSON.parse(await f.text())),
      a = JSON.stringify(activeProject);
    restoreSnapshot(JSON.stringify(n));
    focusedRoomId = openApartmentId = null;
    syncScene();
    updateInspector();
    recordHistory(a);
    showNotice(
      activeProject.predio ? 'Prédio aberto.' : hasRooms() ? 'Casa aberta.' : 'Cômodo aberto.',
    );
  } catch {
    showNotice('Este arquivo não é um cômodo do editor.');
  }
};
$('novo').onclick = () => {
  cancelPlacement();
  selectedId = null;
  applyEdit(() => {
    const fica = new Set(
      activeProject.objetos
        .filter(
          (o) =>
            hasRooms() &&
            (MODULOS[o.modulo].apoio === 'abertura' ||
              ['escada-predio', 'elevador'].includes(o.modulo) ||
              !openRooms().includes(roomOf(o))),
        )
        .map((o) => o.id),
    );
    activeProject.objetos = activeProject.objetos.filter((o) => fica.has(o.id));
  });
  updateInspector();
  updateButtons();
  showNotice(
    (focusedRoomId || !hasRooms()
      ? 'Cômodo vazio.'
      : openApartmentId !== null
        ? 'Apartamento vazio.'
        : activeProject.predio
          ? 'Andar vazio.'
          : 'Casa vazia.') + ' Desfazer traz tudo de volta.',
  );
};
$('desfazer').onclick = undo;
$('refazer').onclick = redo;
filterCatalog();
function openPreset(n) {
  const a = JSON.stringify(activeProject);
  selectedId = focusedRoomId = openApartmentId = null;
  pan.set(0, 0);
  zoom = 1;
  const project = sanitizeProject(
    n === 'Atlas' ? atlas() : PREDIOS[n] ? montaPredio(n) : CASAS[n] ? CASAS[n]() : PRONTOS[n](),
  );
  if (n !== 'Atlas') {
    completaIluminacao(project);
    for (const type of project.predio?.tipos || []) {
      // The active floor type stores its layout at the project root.
      if (type.salas) completaIluminacao({ ...type, comodo: project.comodo });
    }
  }
  restoreSnapshot(JSON.stringify(project));
  updateInspector();
  recordHistory(a);
  updateButtons();
  showNotice(
    PREDIOS[n]
      ? 'Prédio montado. Use a lista de andares para subir e descer.'
      : CASAS[n]
        ? 'Casa montada. Toque no nome de um cômodo para abrir só ele.'
        : `${n}: cômodo montado. Desfazer traz o seu de volta.`,
  );
  if (n === 'Atlas') {
    const moduleIds = project.objetos.map((o) => o.modulo);
    return MODELOS.garante(moduleIds).then(() => replacePlaceholders(true));
  }
}
const presetPreviewPath = (n) =>
  './data/rooms/' +
  normalizeSearch(n)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/ /g, '-') +
  '.webp';
for (const [g, nomes] of [
  ['Prédios', Object.keys(PREDIOS)],
  ['Casas completas', Object.keys(CASAS)],
  ...Object.entries(GRUPOS_PRONTOS),
  ['Exemplo original', ['Atlas']],
]) {
  const d = el('div', { className: 'fileira' });
  for (const n of nomes) {
    const b = el(
      'button',
      { type: 'button' },
      el('img', { alt: '', loading: 'lazy', width: 360, height: 300, src: presetPreviewPath(n) }),
      el('span', { textContent: n === 'Atlas' ? 'Escritório Atlas' : n }),
      ...(PREDIOS[n]
        ? [
            el('span', {
              className: 'med',
              textContent: ((l) =>
                `${l.length} pavimentos, ${l.reduce((t, a) => t + ANDARES[a].aptos.length, 0)} apartamentos`)(
                PREDIOS[n],
              ),
            }),
          ]
        : []),
      ...(CASAS[n]
        ? [
            el('span', {
              className: 'med',
              textContent: ((l) =>
                `${l.length} cômodos, ${Math.round(l.reduce((t, s) => t + s.largura * s.profundidade, 0) / 1e4)} m²`)(
                CASAS[n]().salas,
              ),
            }),
          ]
        : []),
    );
    b.dataset.c = n;
    b.onclick = () => {
      $('galeria').close();
      void openPreset(n)?.catch(() => {});
    };
    d.append(b);
  }
  $('salas').append(el('h3', { textContent: g }), d);
}
$('prontos').onclick = () => {
  cancelPlacement();
  $('galeria').showModal();
};
$('fechar').onclick = () => $('galeria').close();
$('galeria').onclick = (e) => {
  if (e.target === $('galeria')) $('galeria').close();
};

/* ---------- Generator settings ---------- */
const GENERATOR_DEFAULTS = {
  que: 'casa',
  tema: '',
  mobilia: 'media',
  tamanho: 'media',
  codigo: '',
  manter: false,
  tipo: 'sala',
  largura: 480,
  profundidade: 400,
  quartos: 3,
  suites: 1,
  banheiros: 1,
  cozinha: 'sorteio',
  lavabo: false,
  escritorio: false,
  closet: false,
  despensa: false,
  lavanderia: true,
  varanda: true,
  criancas: true,
  andares: 6,
  aptosDe: 2,
  aptosAte: 6,
  quartosDe: 1,
  quartosAte: 3,
  suitesApto: 1,
  variacao: 'alguns',
  lazer: true,
};
const parameters = readGeneratorOptions(GENERATOR_DEFAULTS);
const randomSeedCode = () =>
  Array.from(
    crypto.getRandomValues(new Uint8Array(6)),
    (b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31],
  ).join('');
// Remove out-of-bounds or overlapping generated objects.
function removeInvalidPlacements(e) {
  const antes = activeProject,
    f = focusedRoomId,
    a = openApartmentId,
    s = overlapAllowed;
  overlapAllowed = false;
  focusedRoomId = openApartmentId = null;
  const filterCatalog = (t) => {
    activeProject = { ...e, predio: undefined, salas: t.salas, objetos: t.objetos };
    const porSala = new Map(),
      fora = new Set(t.objetos.filter((o) => !canPlace(o, porSala)).map((o) => o.id));
    return t.objetos.filter((o) => !fora.has(o.id) && !fora.has(o.sobre));
  };
  try {
    for (const t of e.predio?.tipos || []) if (t.salas) t.objetos = filterCatalog(t);
    e.objetos = filterCatalog(e);
  } finally {
    activeProject = antes;
    focusedRoomId = f;
    openApartmentId = a;
    overlapAllowed = s;
  }
  return e;
}
let generating = false;
async function generateProject() {
  if (generating) return;
  generating = true;
  if (!$('gerar').querySelector('.pe')) renderGeneratorPanel();
  const bt = $('gerar').querySelector('.pe button');
  bt.disabled = true;
  bt.textContent = 'Gerando…';
  if (!parameters.manter || !parameters.codigo.trim()) parameters.codigo = randomSeedCode();
  parameters.codigo = parameters.codigo.trim().toUpperCase().slice(0, 20);
  const p = { ...parameters, suites: Math.min(parameters.suites, parameters.quartos) };
  const aviso = async (t) => {
    clearTimeout(noticeTimeout);
    $('aviso').textContent = t;
    await new Promise((f) => setTimeout(f, 16));
  };
  try {
    await aviso('Desenhando a planta…');
    const r =
        p.que === 'comodo'
          ? geraComodo(p)
          : p.que === 'casa'
            ? geraCasa(p)
            : await geraPredio(p, aviso),
      n = removeInvalidPlacements(sanitizeProject(r.estado)),
      a = JSON.stringify(activeProject);
    selectedId = focusedRoomId = openApartmentId = null;
    pan.set(0, 0);
    zoom = 1;
    restoreSnapshot(JSON.stringify(n));
    recordHistory(a);
    updateButtons();
    showNotice(`Pronto. Código ${p.codigo}.`);
    if (innerWidth <= 640) showGeneratorPanel(false);
  } catch (x) {
    console.error(x);
    showNotice('Não consegui gerar com esses parâmetros. Tente de novo.');
  }
  generating = false;
  saveGeneratorOptions(parameters);
  renderGeneratorPanel();
}
function renderGeneratorPanel() {
  const cx = $('gerar'),
    rola = cx.scrollTop,
    foi = document.activeElement?.id;
  cx.replaceChildren();
  const rot = (t, id) => el('label', { htmlFor: id, textContent: t });
  const seg = (t, k, ops) => {
    const s = el('div', { className: 'seg', role: 'group', ariaLabel: t });
    for (const [v, n] of ops) {
      const b = el('button', {
        type: 'button',
        id: `g-${k}-${v}`,
        textContent: n,
        ariaPressed: String(parameters[k] === v),
      });
      b.onclick = () => {
        parameters[k] = v;
        renderGeneratorPanel();
      };
      s.append(b);
    }
    cx.append(...(t ? [el('div', { className: 'rot', textContent: t })] : []), s);
  };
  const lista = (t, k, ops) => {
    const s = el(
      'select',
      { id: 'g-' + k },
      ...ops.map(([v, n]) => el('option', { value: v, textContent: n })),
    );
    s.value = parameters[k];
    s.onchange = () => {
      parameters[k] = s.value;
      if (k === 'tipo') {
        [, parameters.largura, parameters.profundidade] = TIPOS[s.value];
        renderGeneratorPanel();
      }
    };
    cx.append(rot(t, 'g-' + k), s);
  };
  const reg = (t, k, a, b, un = '', gridStep = 1, zero) => {
    const txt = (v) => (v === 0 && zero ? zero : v + un),
      o = el('output', { textContent: txt(parameters[k]) }),
      i = el('input', {
        type: 'range',
        id: 'g-' + k,
        min: a,
        max: b,
        step: gridStep,
        value: parameters[k],
      });
    i.oninput = () => {
      parameters[k] = +i.value;
      o.textContent = txt(parameters[k]);
    };
    i.onchange = () => {
      for (const [x, y] of [
        ['aptosDe', 'aptosAte'],
        ['quartosDe', 'quartosAte'],
      ])
        if (parameters[x] > parameters[y])
          k === x ? (parameters[y] = parameters[x]) : (parameters[x] = parameters[y]);
      if (k === 'quartos') parameters.suites = Math.min(parameters.suites, parameters.quartos);
      renderGeneratorPanel();
    };
    cx.append(el('label', { htmlFor: 'g-' + k }, t, o), i);
  };
  const marcas = (l) =>
    cx.append(
      el(
        'div',
        { className: 'marcas' },
        ...l.map(([k, t]) => {
          const i = el('input', { type: 'checkbox', id: 'g-' + k, checked: parameters[k] });
          i.onchange = () => {
            parameters[k] = i.checked;
          };
          return el('label', { className: 'marca' }, i, t);
        }),
      ),
    );
  const f = el('button', { type: 'button', textContent: 'Fechar' });
  f.onclick = () => showGeneratorPanel(false);
  cx.append(el('div', { className: 'cab' }, el('h2', { textContent: 'Gerar interior' }), f));
  seg('', 'que', [
    ['comodo', 'Cômodo'],
    ['casa', 'Casa'],
    ['predio', 'Prédio'],
  ]);
  if (parameters.que === 'comodo') {
    lista(
      'Tipo de cômodo',
      'tipo',
      Object.entries(TIPOS).map(([k, v]) => [k, v[0]]),
    );
    reg('Largura', 'largura', 220, 800, ' cm', 10);
    reg('Profundidade', 'profundidade', 220, 800, ' cm', 10);
  }
  if (parameters.que === 'casa') {
    reg('Quartos', 'quartos', 1, 6);
    reg('Desses, suítes', 'suites', 0, parameters.quartos);
    reg('Banheiros sociais', 'banheiros', 1, 3);
    lista('Cozinha', 'cozinha', [
      ['sorteio', 'Sortear'],
      ['aberta', 'Aberta para a sala'],
      ['fechada', 'Fechada, com porta'],
    ]);
    marcas([
      ['varanda', 'Varanda'],
      ['lavanderia', 'Lavanderia'],
      ['escritorio', 'Escritório'],
      ['lavabo', 'Lavabo'],
      ['despensa', 'Despensa'],
      ['closet', 'Closet na suíte'],
      ['criancas', 'Quartos infantis'],
    ]);
  }
  if (parameters.que === 'predio') {
    reg('Andares, sem o térreo', 'andares', 1, 39);
    reg('Apartamentos por andar, de', 'aptosDe', 1, 8);
    reg('até', 'aptosAte', 1, 8);
    reg('Quartos por apartamento, de', 'quartosDe', 0, 4, '', 1, 'estúdio');
    reg('até', 'quartosAte', 0, 4, '', 1, 'estúdio');
    reg('Suítes por apartamento, até', 'suitesApto', 0, 2);
    seg('Andares diferentes', 'variacao', [
      ['iguais', 'Iguais'],
      ['alguns', 'Alguns'],
      ['todos', 'Muitos'],
    ]);
    marcas([
      ['lazer', 'Lazer no térreo'],
      ['criancas', 'Quartos infantis'],
    ]);
  }
  if (parameters.que !== 'comodo')
    seg('Tamanho dos cômodos', 'tamanho', [
      ['compacta', 'Menor'],
      ['media', 'Médio'],
      ['ampla', 'Maior'],
    ]);
  lista('Estilo', 'tema', [['', 'Sortear'], ...Object.entries(TEMAS).map(([k, v]) => [k, v.nome])]);
  seg('Decoração', 'mobilia', [
    ['pouca', 'Pouca'],
    ['media', 'Média'],
    ['cheia', 'Cheia'],
  ]);
  const c = el('input', {
    type: 'text',
    id: 'g-codigo',
    value: parameters.codigo,
    maxLength: 20,
    autocomplete: 'off',
    spellcheck: false,
    placeholder: 'Sorteado ao gerar',
  });
  c.oninput = () => {
    parameters.codigo = c.value;
    parameters.manter = !!c.value.trim();
    const m = $('g-manter');
    if (m) m.checked = parameters.manter;
  };
  cx.append(rot('Código do resultado', 'g-codigo'), c);
  marcas([['manter', 'Repetir este código']]);
  cx.lastChild.style.gridTemplateColumns = '1fr';
  cx.append(el('div', { className: 'pe' }, el('button', { type: 'submit', textContent: 'Gerar' })));
  cx.scrollTop = rola;
  if (foi && foi.startsWith('g-')) $(foi)?.focus({ preventScroll: true });
}
function showGeneratorPanel(v) {
  $('gerar').hidden = !v;
  $('abregerar').ariaExpanded = String(v);
  if (v) renderGeneratorPanel();
  markDirty();
}
$('gerar').onsubmit = (e) => {
  e.preventDefault();
  generateProject();
};
$('abregerar').onclick = () => showGeneratorPanel($('gerar').hidden);
/* ---------- Neighborhood ---------- */
// Validate a generated floor and wait for its models.
async function prepareFloor(input) {
  const project = removeInvalidPlacements(sanitizeProject(input));
  const byResource = new Map();
  for (const object of project.objetos) {
    const key = MODELOS.chaveModelo(object.modulo);
    if (key) byResource.set(key, object.modulo);
  }
  const models = [...byResource.values()];
  // Limit concurrent GLB loading while refilling slots as they complete.
  const loadNext = async () => {
    while (models.length) await MODELOS.tenta([models.pop()], { requireAtlas: true });
  };
  await Promise.all(Array.from({ length: Math.min(models.length, 8) }, loadNext));
  return project;
}
// The editor can render intervening frames with its own project and style.
function withFloorPreview(project, quarter, draw) {
  const previous = [activeProject, focusedRoomId, openApartmentId, az, selectedId];
  const changesStyle = project.estilo !== activeProject.estilo;
  activeProject = project;
  focusedRoomId = openApartmentId = selectedId = null;
  az = Math.PI / 4 + (quarter * Math.PI) / 2;
  if (changesStyle) usarEstilo(project.estilo);
  useLegacyWalls = true;
  try {
    return draw();
  } finally {
    useLegacyWalls = false;
    [activeProject, focusedRoomId, openApartmentId, az, selectedId] = previous;
    if (changesStyle) usarEstilo(activeProject.estilo);
  }
}

const { drawFloor, prepareFloorMesh } = createFloorMeshes({
  withFloorPreview,
  createRooms,
  buildRooms,
  listWalls,
  wallOf,
  findObject,
  worldTransform,
  acquireModel,
  releaseModel,
  tallWall: isTallWall,
  facesCamera,
  hasRoomBehind,
  isVisible: isObjectVisible,
});

// Expose floor object positions and collision bounds to the game in centimeters.
function readFloorObjects(project) {
  const previous = activeProject;
  activeProject = project;
  try {
    return project.objetos.map((object) => ({
      o: object,
      ...worldTransform(object),
      d: medidasDe(object),
      caixas: collisionBoxes(object),
      lim: bounds(object),
    }));
  } finally {
    activeProject = previous;
  }
}
function openFloor(e, nome) {
  const a = JSON.stringify(activeProject);
  focusedRoomId = openApartmentId = selectedId = null;
  pan.set(0, 0);
  zoom = 1;
  restoreSnapshot(JSON.stringify({ ...e, nome }));
  recordHistory(a);
  updateButtons();
  if (innerWidth <= 640) showGeneratorPanel(false);
}
// True opens the neighborhood. False opens the city block. Undefined restores the current view.
async function openNeighborhoodView(bairro) {
  cancelPlacement();
  const b = $(bairro ? 'abrebairro' : 'abrequarteirao');
  b.disabled = true;
  showNotice(bairro ? 'Montando o bairro…' : 'Montando o quarteirão…');
  try {
    const m = await import('../world/city-block.js');
    await new Promise((f) => setTimeout(f, 30));
    await m.mostra(
      true,
      {
        gera: async (p, nome) => {
          Object.assign(parameters, p);
          await generateProject();
          parameters.manter = false;
          renderGeneratorPanel();
          if (activeProject.salas) {
            activeProject.nome = nome;
            persistProject();
            updateInspector();
          }
        },
        entrega: downloadFile,
        zip,
        preparaPiso: prepareFloor,
        adiantaPiso: prepareFloorMesh,
        desenhaPiso: drawFloor,
        lePiso: readFloorObjects,
        abrePiso: openFloor,
      },
      bairro,
    );
    $('aviso').textContent = '';
  } catch (x) {
    console.error(x);
    showNotice('Não consegui abrir o quarteirão. Tente de novo.');
  }
  b.disabled = false;
}
$('abrequarteirao').onclick = () => openNeighborhoodView(false);
$('abrebairro').onclick = () => openNeighborhoodView(true);
$('volta').onclick = () => openNeighborhoodView();
$('casa').onclick = leaveRoomOrApartment;
$('sobe').onclick = () => goToFloor(activeProject.predio.andar + 1);
$('desce').onclick = () => goToFloor(activeProject.predio.andar - 1);
$('sozinho').onclick = () => {
  singleFloor = !singleFloor;
  pan.set(0, 0);
  zoom = 1;
  updateRoomLabels();
  buildFloorStack();
  updateButtons();
  markDirty();
};
$('rotulos').onclick = () => {
  showRoomNames = !showRoomNames;
  updateRoomLabels();
  markDirty();
};
menuParedes($('paredes'));
$('gira1').onclick = () => {
  quarterTurns--;
  markDirty();
};
$('gira2').onclick = () => {
  quarterTurns++;
  markDirty();
};
$('mais').onclick = () => changeZoom(1.25);
$('menos').onclick = () => changeZoom(0.8);
$('sala').onclick = () => {
  selectObject(null);
  $('sala').ariaPressed = String(document.body.classList.toggle('sala'));
};
$('sobrepor').onclick = () => {
  overlapAllowed = !overlapAllowed;
  $('sobrepor').ariaPressed = String(overlapAllowed);
  showNotice(
    overlapAllowed
      ? 'Agora os objetos podem se sobrepor.'
      : 'Os objetos voltaram a exigir espaço livre.',
  );
  syncScene();
};
$('grade').onclick = () => {
  gridEnabled = !gridEnabled;
  $('grade').ariaPressed = String(gridEnabled);
  syncScene();
};
addEventListener('keydown', (e) => {
  if ($('galeria').open || !$('quarteirao').hidden) return;
  if (e.target.closest?.('#gerar')) {
    if (e.key === 'Escape') showGeneratorPanel(false);
    return;
  }
  if (e.target.matches('input:not([type=range]),select')) {
    if (e.key === 'Escape') e.target.blur();
    return;
  }
  const k = e.key.toLowerCase(),
    c = e.ctrlKey || e.metaKey;
  if (c && k === 'z') {
    e.preventDefault();
    e.shiftKey ? redo() : undo();
  } else if (c && k === 'y') {
    e.preventDefault();
    redo();
  } else if (c && k === 'd') {
    e.preventDefault();
    duplicateSelection();
  } else if (c) return;
  else if (k === 'escape') {
    if (pendingPlacement || drag) cancelPlacement();
    else if (selectedId) selectObject(null);
    else leaveRoomOrApartment();
  } else if (k === 'r') rotateSelection();
  else if (k === 'delete' || k === 'backspace') deleteSelection();
  else if (k === 'q') $('gira1').click();
  else if (k === 'e') $('gira2').click();
  else if (e.key === 'Alt') e.preventDefault();
  else if (
    k.startsWith('arrow') &&
    document.activeElement === canvas &&
    findObject(selectedId) &&
    !pendingPlacement
  ) {
    e.preventDefault();
    const o = findObject(selectedId),
      s = gridStep(e.altKey),
      d = { arrowup: 180, arrowright: 90, arrowdown: 0, arrowleft: 270 }[k],
      [x, y] = rotate(
        0,
        s,
        (d +
          (((quarterTurns % 4) + 4) % 4) * 90 -
          (o.sobre ? worldTransform(findObject(o.sobre)).giro : 0) +
          720) %
          360,
      );
    applyEdit(() => {
      if (isWallMounted(o)) {
        if (o.giro % 180) o.y += y;
        else o.x += x;
      } else {
        o.x += x;
        o.y += y;
      }
      return canPlace(o);
    });
  }
});

function initializeEditor(guardado) {
  const e = guardado?.estado || readProject();
  try {
    activeProject = sanitizeProject(e);
  } catch {
    activeProject = null;
  }
  // Start with a generated house if there is no saved project or if Atlas was open.
  let antigo = null;
  if (
    !activeProject ||
    (!activeProject.salas && activeProject.objetos.some((o) => MODULOS[o.modulo].atlas))
  ) {
    if (activeProject && JSON.stringify(activeProject) !== JSON.stringify(sanitizeProject(atlas())))
      antigo = JSON.stringify(activeProject);
    parameters.que = 'casa';
    if (!parameters.manter || !parameters.codigo) parameters.codigo = randomSeedCode();
    try {
      activeProject = removeInvalidPlacements(
        sanitizeProject(
          geraCasa({ ...parameters, suites: Math.min(parameters.suites, parameters.quartos) })
            .estado,
        ),
      );
    } catch (x) {
      console.error(x);
      activeProject ||= sanitizeProject(atlas());
      antigo = null;
    }
  }
  usarEstilo(activeProject.estilo);
  $('aviso').textContent = '';
  refreshEditor();
  if (antigo) {
    recordHistory(antigo);
    showNotice('Casa nova gerada. Desfazer traz o seu Atlas de volta.');
  }
  showGeneratorPanel(true);
  window.claude?.hot?.snapshot?.(() => ({
    estado: pendingPlacement ? JSON.parse(pendingPlacement.antes) : activeProject,
  }));
}
if (window.claude?.hot?.ready) window.claude.hot.ready(initializeEditor);
else initializeEditor(window.claude?.hot?.data);
window.editor = {
  preparaPiso: prepareFloor,
  desenhaPiso: drawFloor,
  lePiso: readFloorObjects,
  gera: async (p) => {
    Object.assign(parameters, p);
    await generateProject();
  },
  estado: () => activeProject,
  monta: openPreset,
  abre: openItem,
  vai: goToFloor,
  apto: openApartment,
  aptoAtual: () => openApartmentId,
  troca: (e) => {
    focusedRoomId = openApartmentId = null;
    restoreSnapshot(JSON.stringify(sanitizeProject(e)));
  },
  foco: () => focusedRoomId,
  nomes: (v) => {
    showRoomNames = v;
    updateRoomLabels();
    markDirty();
  },
  chama: () => render.info.render.calls,
  paredes: (m) => {
    if (m) mudaParede(m);
    return {
      modo: modoParede(),
      baixas: [...loweredWalls],
      altura: Object.fromEntries(walls.fixos.map((w) => [w.chave, w.v])),
    };
  },
  sob: (x, y) => {
    aimRay({ clientX: x, clientY: y });
    const a = pickObject();
    return { objeto: a?.id || null, sala: roomUnderPointer(a) };
  },
  cabe: (id) => canPlace(findObject(id)),
  glb,
  zip,
  limpar: sanitizeProject,
  tela: (id) => {
    const m = worldTransform(findObject(id)),
      v = new T.Vector3(
        m.x / 100,
        (m.z + medidasDe(findObject(id)).altura / 2) / 100,
        m.y / 100,
      ).project(viewCamera),
      r = canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  },
  ponto: (x, y) => {
    const v = new T.Vector3(x / 100, 0, y / 100).project(viewCamera),
      r = canvas.getBoundingClientRect();
    return [r.left + ((v.x + 1) / 2) * r.width, r.top + ((1 - v.y) / 2) * r.height];
  },
};

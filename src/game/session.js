// City block game session. WASD moves the player outdoors and indoors, and clicks interact with objects.
// Distances are in meters. Scene x points right, y points up, and z negates the city block’s y axis.
import * as T from 'three';
import {
  MODULOS,
  criarModulo,
  material,
  modoParede,
  proximaParede,
  trecho,
  sombraDe,
  LADOS,
  fachadaNaFrente,
} from '../assets/catalog.js';
import { iluminaAndar } from '../rendering/lighting/room-light-map.js';
import { isCeilingLight } from '../editor/floor-mesh.js';
import { Personagem } from './character.js';
import { ACOES, EFEITOS, ITENS, acaoDe, som, mudo, nota, chiado } from './interactions.js';

import { bindGameInput } from './input.js';
import { NavigationGrid, CELL_SIZE, findRoute } from './navigation.js';
import { apartmentCircuits, isLightMode } from './lighting-circuits.js';
import {
  createElement as el,
  getElement as $,
  setHudVisible,
  hideHelp,
  showLocation,
  showMessage as diz,
} from '../ui/game/hud.js';
import {
  closePanel as fechaPainel,
  resetLightingControls,
  showElevatorPanel,
  showFloorIndicator,
  showLightingPanel,
  showStairPanel,
} from '../ui/game/panels.js';

const PLAYER_RADIUS = 0.18,
  WALK_SPEED = 2.3,
  RUN_SPEED = 4.8,
  PI = Math.PI;
const pointInPolygon = (x, y, p) => {
    let d = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [a, b] = p[i],
        [c, e] = p[j];
      if (b > y !== e > y && x < ((c - a) * (y - b)) / (e - b) + a) d = !d;
    }
    return d;
  },
  naCaixa = (x, y, [a, b, c, d], m = 0) => x > a - m && x < c + m && y > b - m && y < d + m;
class TaskCancelled extends Error {}

/* ---------- Session lifecycle ---------- */
const LIGHT_MODE_STORAGE_KEY = 'interior-light-mode-v1';

function readLightMode() {
  try {
    const mode = localStorage.getItem(LIGHT_MODE_STORAGE_KEY);
    if (isLightMode(mode)) return mode;
  } catch {
    // Storage may be unavailable in private or embedded sessions.
  }
  return 'manual';
}

let c, S, J, unbindInput; // City block context, scene state, and game state.
export async function inicia(ctx) {
  c = ctx;
  S = c.S;
  const mobile = c.api?.celular;
  const base = c.Q.base || HOME_BOUNDS;
  J = {
    t: 0,
    mobile,
    get volta() {
      return c.volta4();
    },
    teclas: new Set(),
    rua: new NavigationGrid(base[0], -base[3], base[2], -base[1]),
    entradasV: 0,
    signButtons: [],
    visibleSigns: [],
    casa: { terreos: new Map(), entradas: new Map() },
    ru: [],
    memoria: new Map(),
    portas: [],
    camada: new T.Group(),
    efeitos: new Map(),
    infos: [],
    esperas: [],
    entradas: new Map(),
    terreos: new Map(),
    pos: new T.Vector3(3.4, 0.16, 50.4),
    rumo: PI,
    alvoCam: new T.Vector3(3.4, 0.9, 50.4),
    cortados: new Set(),
    zoomFora: 1,
    zoomDentro: 1,
    mapa: null,
    vivo: true,
    circuitos: new Map(),
    lightMode: readLightMode(),
  };
  J.iso = S.cam;
  J.mov = new T.Vector3();
  J.mapa = J.rua;
  J.p = await Personagem.cria();
  try {
    S.fx?.modulos.materiais?.prepareCharacter(J.p);
    S.windowLighting.enableMeshes(J.p.g);
    J.p.altura = (x, z) => (J.tarefa?.ocupa ? null : J.mapa === J.rua ? streetHeight(x, z) : J.y);
    J.p.pisou = (f) => {
      const casa = !!J.sala;
      S.fx?.emite?.('passo', { ...J.pos, corre: !!f, casa });
      chiado(casa ? 0.045 : 0.06, casa ? 520 : 1100, f ? 0.075 : 0.045);
    };
    S.cena.add(J.p.g, J.camada);
    J.luzes = S.luzes;
    J.terreos = J.casa.terreos;
    let t = performance.now();
    for (const _ of paintStreetGrid(J.rua, null, base))
      if (performance.now() - t > 12) {
        await new Promise((f) => setTimeout(f));
        t = performance.now();
      }
    J.ru = interactiveObjects(null);
    balls(null);
    nearbyBuildings();
    await loadGroundFloor('azul');
    if (!J.mapa.livre(J.pos.x, J.pos.z)) releasePlayer();
    J.guarda = {
      quarto: S.quarto,
      zoom: S.zoom,
      pan: S.pan.clone(),
      nomes: $('qrotulos')?.ariaPressed,
    };
    S.zoom = 1;
    S.render.localClippingEnabled = true;
    S.jogo = {
      camera: updateCamera,
      quadro: renderFrame,
      fim: endSession,
      get iluminacao() {
        return J.iluminacao;
      },
    };
  } catch (error) {
    J.vivo = false;
    J.p.dispose();
    throw error;
  }
  showHud(true);
  unbindInput = setupInput();
  c.nomes();
  c.luz();
  (async () => {
    for (const B of c.Q.predios)
      if (B.id !== 'azul' && J.vivo)
        try {
          await loadGroundFloor(B.id);
        } catch (x) {
          console.error(x);
        }
  })();
  if (S.bairro) {
    createMinimap();
    refreshDetails(true);
  }
  updateLocationLabel();
  Object.assign(J, {
    aquece: prewarmMobileEntrance,
    viaja: travelTo,
    quadroAtual: () => S.quadro,
    sob: pickAt,
    usa: useObject,
    usaRua: useStreetObject,
    pelaEscada: takeStairs,
    peloElevador: takeElevator,
    rotaAte: routeTo,
    torreEm: (x, y) => (pickAt(x, y) ? null : pickTower(pickGround(x, y))),
  });
  window.jogo = J; // Exposed for browser tests.
}
function endSession() {
  if (!J?.vivo || J.mobile) return;
  if (J.vista) toggleCamera();
  J.vivo = false;
  interruptTask();
  if (S.dentro) c.sai(false);
  S.bairro?.someCasas(new Map());
  for (const id of [...J.cortados]) restoreBuilding(id);
  clearLayer();
  for (const g of gates()) g.position.set(0, 0, 0);
  J.luzes.forEach((l) => {
    l.intensity = 0;
  });
  J.p.dispose();
  S.cena.remove(J.camada, ...J.bolas.map((b) => b.g));
  som.laco.forEach((f) => f());
  som.laco.clear();
  unbindInput();
  showHud(false);
  if (S.noite) c.anoitece(false);
  S.jogo = null;
  S.render.localClippingEnabled = false;
  S.zoom = J.guarda.zoom;
  S.pan.copy(J.guarda.pan);
  if (S.quadro) {
    c.poeQuadro(null);
    S.quarto = J.guarda.quarto;
  }
  S.luzEm = null;
  c.luz();
  c.nomes();
  delete window.jogo;
}

async function prewarmMobileEntrance() {
  if (!J.mobile || J.preso || S.dentro) return;
  const draw = async (count) => {
    for (let i = 0; i < count; i++) {
      S.sujo = true;
      await new Promise(requestAnimationFrame);
    }
  };
  J.preso = true;
  try {
    await c.antecipa('azul', 0);
    if (await c.entraPredio('azul', 0)) {
      mountFloor();
      await draw(3);
    }
  } finally {
    if (S.dentro) leaveGroundFloor();
    J.preso = false;
    updateLocationLabel();
    await draw(2);
  }
}

/* ---------- Street and ground-floor navigation ---------- */
// The grid covers the city block or a window around the player in the neighborhood. A tower supplies the local axes when present.
const HOME_BOUNDS = [-84, -70, 86, 80],
  VIEW_WINDOW = 75,
  quadroDe1 = (q) => q?.mundo || { x: 0, y: 0, a: 0 };
// Transform the obstacle to the target frame. Rotated boxes become polygons.
function transformObstacle(s, q, dono) {
  if (dono === q) return s;
  const de = quadroDe1(dono),
    para = quadroDe1(q),
    f = (p) => c.noQuadro(c.doQuadro(p, de), para),
    g = de.a - para.a,
    d = s.d;
  if (s.t === 'forma') return { ...s, p: s.p.map(f) };
  if (s.t === 'circulo') return { ...s, d: [...f(d), d[2]] };
  if (s.t === 'barra') {
    const [x, y] = s.x === undefined ? [] : f([s.x, s.y]);
    return {
      ...s,
      d: [...f([d[0], d[1]]), ...f([d[2], d[3]]), d[4]],
      ...(x !== undefined && { x, y, ang: (s.ang || 0) + g }),
    };
  }
  return {
    t: 'forma',
    p: [
      [d[0], d[1]],
      [d[2], d[1]],
      [d[2], d[3]],
      [d[0], d[3]],
    ].map(f),
  };
}
function* paintStreetGrid(M, q, base) {
  const r = PLAYER_RADIUS,
    b = base;
  M.t.fill(0);
  if (!S.bairro)
    for (const l of [
      [b[0], -b[3], b[0] + 0.5, -b[1]],
      [b[2] - 0.5, -b[3], b[2], -b[1]],
      [b[0], -b[3], b[2], 0.5 - b[3]],
      [b[0], -b[1] - 0.5, b[2], -b[1]],
    ])
      M.pinta(
        ...l,
        1,
        (x, z) => x < b[0] + 0.4 || x > b[2] - 0.4 || -z < b[1] + 0.4 || -z > b[3] - 0.4,
      );
  const X0 = M.x0 - 1,
    X1 = M.x0 + M.nx * CELL_SIZE + 1,
    Z0 = M.z0 - 1,
    Z1 = M.z0 + M.nz * CELL_SIZE + 1;
  const poe = (s) => {
    const d = s.d;
    if (s.t === 'forma') {
      const p = s.p;
      if (
        p.every((a) => a[0] < X0) ||
        p.every((a) => a[0] > X1) ||
        p.every((a) => -a[1] < Z0) ||
        p.every((a) => -a[1] > Z1)
      )
        return;
      M.poligono(
        flipPolygon(
          c.desloca(
            T.ShapeUtils.area(p.map((a) => new T.Vector2(...a))) > 0 ? p : p.slice().reverse(),
            r,
          ),
        ),
      );
    } else if (s.t === 'caixa') M.pinta(d[0] - r, -d[3] - r, d[2] + r, -d[1] + r, 1);
    else if (s.t === 'circulo') M.circulo(d[0], -d[1], d[2] + r);
    else M.barra(d[0], -d[1], d[2], -d[3], d[4] / 2 + r);
  };
  M.lista = [];
  let n = 0;
  for (const s of S.solidos) {
    poe(transformObstacle(s, q, null));
    if (++n % 8 === 0) yield;
  }
  for (const x of c.Q.baixos) {
    const [a, e, f, g] = x.c;
    poe(transformObstacle({ t: 'caixa', d: [a, e, f, g] }, q, null));
  }
  for (const B of c.Q.predios) {
    poe(transformObstacle({ t: 'forma', p: B.p }, q, null));
    yield;
  }
  if (S.bairro) {
    const [x, y] = c.doQuadro(
      [M.x0 + (M.nx * CELL_SIZE) / 2, -(M.z0 + (M.nz * CELL_SIZE) / 2)],
      quadroDe1(q),
    );
    for (const s of S.bairro.solidos(x, y, VIEW_WINDOW * 1.42)) {
      const e = transformObstacle(s, q, s.B || null);
      poe(e);
      if (s.que === 'carro' || (s.que && s.B === q && q)) M.lista.push(e);
      if (++n % 8 === 0) yield;
    }
  }
  if (q) {
    const e = yield* yieldUntilReady(c.prepara(q.id, 0));
    if (!e) return;
    const A = readFloor(e, q, 0.28);
    paintFloorGrid(M, A, q, 0);
    M.terreos = new Map([[q.id, A]]);
  } else if (J.casa.pronta) {
    for (const [id, A] of J.casa.terreos) {
      paintFloorGrid(M, A, c.achaB(id), 0);
      yield;
    }
  }
}
function* yieldUntilReady(p) {
  let v,
    foi = false;
  p.then(
    (x) => {
      v = x;
      foi = true;
    },
    () => {
      foi = true;
    },
  );
  while (!foi) yield 'espera';
  return v;
}
// Street props the player can use, including cars and playground equipment.
function interactiveObjects(q) {
  return [...S.solidos.map((s) => transformObstacle(s, q, null)), ...(J.rua.lista || [])]
    .filter((s) => ['carro', 'espreguicadeira', 'escorregador', 'balanco'].includes(s.que) && s.d)
    .map((s, i) => {
      const [a, b2, e, f] = s.d,
        v = Math.abs(a - e) < Math.abs(b2 - f),
        q =
          s.t === 'caixa'
            ? [a, b2, e, f]
            : [
                Math.min(a, e) - (v ? 0.86 : 0),
                Math.min(b2, f) - (v ? 0 : 0.86),
                Math.max(a, e) + (v ? 0.86 : 0),
                Math.max(b2, f) + (v ? 0 : 0.86),
              ],
        h = {
          carro: s.h > 0.1 ? 1.65 : 1.5,
          espreguicadeira: 0.6,
          escorregador: s.d[0] > s.x ? 1.3 : 2.9,
          balanco: 0.9,
        }[s.que];
      return {
        rua: s.que,
        s,
        id: 'rua' + i,
        caixas: [new T.Box3(new T.Vector3(q[0], 0.1, -q[3]), new T.Vector3(q[2], h, -q[1]))],
      };
    });
}
const flipPolygon = (p) => p.map(([x, y]) => [x, -y]).reverse(),
  CENTER = { 0: [0, 1], 90: [1, 0], 180: [0, -1], 270: [-1, 0] };
// Read floor data and add scene coordinates.
function readFloor(e, B, y) {
  const ox = Math.min(...B.p.map((q) => q[0])),
    oz = -Math.max(...B.p.map((q) => q[1]));
  return {
    ox,
    oz,
    y,
    salas: e.salas.map((s) => ({
      ...s,
      r: [
        ox + s.x / 100,
        oz + s.y / 100,
        ox + (s.x + s.largura) / 100,
        oz + (s.y + s.profundidade) / 100,
      ],
    })),
    infos: c.api.lePiso(e).map((i) => ({
      ...i,
      X: ox + i.x / 100,
      Y: y + i.z / 100,
      Z: oz + i.y / 100,
      t: (i.giro * PI) / 180,
      L: i.d.largura / 100,
      P: i.d.profundidade / 100,
      H: i.d.altura / 100,
      caixas: i.caixas.map(
        (q) =>
          new T.Box3(
            new T.Vector3(ox + q[0] / 100, y + q[2] / 100, oz + q[4] / 100),
            new T.Vector3(ox + q[1] / 100, y + q[3] / 100, oz + q[5] / 100),
          ),
      ),
    })),
  };
}
function paintFloorGrid(M, A, B, k) {
  const r = PLAYER_RADIUS,
    sai = [],
    nucleo = flipPolygon(B.baixo ? B.p : c.recorta(B.p, 0.74));
  if (!k) {
    M.poligono(flipPolygon(c.desloca(B.p, r)), 0);
    if (!B.baixo)
      for (const [x, y] of c.desloca(B.p, -0.45))
        M.pinta(x - 0.28 - r, -y - 0.28 - r, x + 0.28 + r, -y + 0.28 + r, 1);
    M.poligono(flipPolygon(c.desloca(flipPolygon(nucleo), r)), 1);
    for (const s of A.salas)
      M.pinta(s.r[0] - 0.1 - r, s.r[1] - 0.1 - r, s.r[2] + 0.1 + r, s.r[3] + 0.1 + r, 1);
  }
  for (const s of A.salas) M.pinta(s.r[0] + r, s.r[1] + r, s.r[2] - r, s.r[3] - r, 0);
  const sacadas = k
    ? (B.varandas || []).map(([i, ...v]) =>
        flipPolygon(c.arcoVaranda(B.p[i], B.p[(i + 1) % B.p.length], ...v, 0.9)),
      )
    : [];
  for (const p of sacadas) M.poligono(p, 0);
  for (const i of A.infos) {
    if (!/^(porta|passagem)/.test(i.o.modulo)) continue;
    const [nx, nz] = CENTER[i.giro],
      f = i.L / 2 - 0.05 - r,
      em = (d) => [i.X - nx * d, i.Z - nz * d];
    let ate = 0.5;
    const [px, pz] = em(0.36),
      sala = A.salas.some((s) => px > s.r[0] && px < s.r[2] && pz > s.r[1] && pz < s.r[3]);
    if (!sala) {
      if (k) {
        const v = [0.9, 1.2].some((d) => sacadas.some((p) => pointInPolygon(...em(d), p)));
        if (!v) continue;
        ate = 0.75;
      } else {
        for (ate = 0.3; ate < 7; ate += 0.1)
          if (
            !pointInPolygon(...em(ate), nucleo) &&
            !A.salas.some((s) => {
              const [x, z] = em(ate);
              return x > s.r[0] - 0.3 && x < s.r[2] + 0.3 && z > s.r[1] - 0.3 && z < s.r[3] + 0.3;
            })
          )
            break;
        ate += 0.3;
        sai.push({ p: em(ate + 0.4), i });
      }
    }
    i.passa = true;
    const [a, b] = em(-0.35),
      [d, e] = em(ate),
      lx = nz ? f : 0,
      lz = nx ? f : 0;
    M.pinta(Math.min(a, d) - lx, Math.min(b, e) - lz, Math.max(a, d) + lx, Math.max(b, e) + lz, 0);
  }
  for (const i of A.infos)
    if (MODULOS[i.o.modulo].apoio === 'piso' && !MODULOS[i.o.modulo].livre)
      if (/^(monstera|palmeira|cacto|planta)/.test(i.o.modulo))
        M.pinta(i.X - 0.2 - r, i.Z - 0.2 - r, i.X + 0.2 + r, i.Z + 0.2 + r, 1);
      else
        for (const q of i.caixas)
          if (q.min.y < A.y + 1.5 && q.max.y > A.y + 0.12) {
            const f = /^(cadeira|banqueta|puff)/.test(MODULOS[i.o.modulo].papel?.[0] || i.o.modulo)
              ? 0.03
              : r;
            M.pinta(q.min.x - f, q.min.z - f, q.max.x + f, q.max.z + f, 1);
          } // Allow the player to pass close to chairs.
  return sai;
}
async function loadGroundFloor(id) {
  if (J.casa.terreos.has(id)) return;
  const B = c.achaB(id),
    e = await c.prepara(id, 0);
  if (!J.vivo || J.casa.terreos.has(id)) return;
  const A = readFloor(e, B, 0.28),
    sai = paintFloorGrid(S.quadro ? new NavigationGrid(-999, -999, -998, -998) : J.rua, A, B, 0);
  J.casa.terreos.set(id, A);
  // The main entrance is the exit closest to the street or the marked facade entrance.
  const [ex, ey] = B.entrada || [(B.p[0][0] + B.p[1][0]) / 2, B.p[0][1]];
  const m = sai
    .map((s) => [Math.hypot(s.p[0] - ex, s.p[1] + ey), s])
    .sort((a, b) => a[0] - b[0])[0];
  if (m) {
    J.casa.entradas.set(id, { id, nome: B.nome, x: m[1].p[0], z: m[1].p[1] });
    nearbyBuildings();
  }
}
// Show entrance markers for the city block and nearby neighborhood towers.
function nearbyBuildings() {
  J.entradas = new Map();
  const [x, y] = c.doQuadro([J.pos.x, -J.pos.z]);
  for (const [id, e] of J.casa.entradas) {
    const [a, b] = c.noQuadro([e.x, -e.z]);
    if (!S.bairro || Math.hypot(a - J.pos.x, b + J.pos.z) < 130)
      J.entradas.set(id, { ...e, x: a, z: -b });
  }
  if (S.bairro)
    for (const B of neighborhoodTowers()) {
      const p = c.doQuadro([B.entrada[0], B.entrada[1] - 1.2], B.mundo);
      if (Math.hypot(p[0] - x, p[1] - y) > 85) continue;
      const [a, b] = c.noQuadro(p);
      J.entradas.set(B.id, { id: B.id, nome: B.nome, x: a, z: -b });
    }
  J.entradasV++;
}
const neighborhoodTowers = () => S.bairro.quadras.flatMap((s) => s.q.torres);
/* ---------- Neighborhood navigation window and coordinate frames ---------- */
const worldPosition = () => c.doQuadro([J.pos.x, -J.pos.z]),
  distF = (x, y, p) => {
    if (pointInPolygon(x, y, p)) return 0;
    let m = 1e9;
    p.forEach((a, i) => {
      const b = p[(i + 1) % p.length],
        l = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2,
        u = Math.min(1, Math.max(0, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / l));
      m = Math.min(m, Math.hypot(x - a[0] - (b[0] - a[0]) * u, y - a[1] - (b[1] - a[1]) * u));
    });
    return m;
  };
const canMoveFreely = () => !J.preso && !J.tarefa?.ocupa && !J.desliza && !S.dentro;
// Build the next frame incrementally and switch once the player is free to move. The optional target is in neighborhood coordinates.
async function loadZone(q, onde, pressa) {
  if (J.fazendo) return false;
  J.fazendo = true;
  try {
    let p = onde || worldPosition();
    const [x, y] = c.noQuadro(p, quadroDe1(q)),
      M = new NavigationGrid(x - VIEW_WINDOW, -y - VIEW_WINDOW, x + VIEW_WINDOW, -y + VIEW_WINDOW);
    let t = performance.now();
    if (!q && !J.casa.pronta)
      for (const B of c.Q.predios) if (Math.hypot(...p) < 260) await loadGroundFloor(B.id);
    J.casa.pronta ||= J.casa.terreos.size === c.Q.predios.length;
    for (const v of paintStreetGrid(M, q))
      if (v === 'espera' || performance.now() - t > (pressa ? 40 : 5)) {
        await new Promise((f) => setTimeout(f, 0));
        if (!pressa) await new Promise(requestAnimationFrame);
        if (!J.vivo) return false;
        t = performance.now();
      }
    if (q && !M.terreos) return false;
    while (J.vivo && !onde && !canMoveFreely()) {
      if (S.dentro) return false;
      await new Promise(requestAnimationFrame);
    }
    if (!J.vivo) return false;
    const muda = (S.quadro?.B || null) !== (q || null);
    if (onde) {
      J.pos.x = x;
      J.pos.z = -y;
      J.pos.y = 0.2;
    }
    switchZone(q, M, !!onde);
    if (muda) balls(q);
    return true;
  } finally {
    J.fazendo = false;
  }
}
function switchZone(q, M, salto) {
  const antes = quadroDe1(S.quadro?.B),
    depois = quadroDe1(q),
    g = depois.a - antes.a,
    f = (x, z) => {
      const [a, b] = c.noQuadro(c.doQuadro([x, -z], antes), depois);
      return [a, -b];
    };
  highlight(null);
  if ((S.quadro?.B || null) !== (q || null)) {
    for (const x of J.terreos.values()) for (const i of x.infos) i.passa = undefined;
    if (!salto) {
      [J.pos.x, J.pos.z] = f(J.pos.x, J.pos.z);
      if (J.rota) J.rota = J.rota.map((p) => f(...p));
    }
    [J.alvoCam.x, J.alvoCam.z] = f(J.alvoCam.x, J.alvoCam.z);
    J.rumo -= g;
    J.p.g.rotation.y -= g;
    if (q) q.mundo.B = q;
    c.poeQuadro(q ? q.mundo : null);
  }
  J.rua = J.mapa = M;
  J.zonaEm = [M.x0 + VIEW_WINDOW, M.z0 + VIEW_WINDOW];
  J.terreos = q ? M.terreos : J.casa.terreos;
  if (!q) for (const [id, A] of J.terreos) for (const i of A.infos) i.passa ??= false;
  J.ru = interactiveObjects(q);
  J.streetLampZone = q;
  J.postes = null;
  nearbyBuildings();
  if (!J.mapa.livre(J.pos.x, J.pos.z)) releasePlayer(salto ? 14 : 4);
  if (salto) J.alvoCam.set(J.pos.x, 0.9, J.pos.z);
  J.luzEm = null;
}
// Follow the nearest tower with a margin to avoid frequent frame changes.
function watchZone() {
  if (J.fazendo || J.viajando || J.n % 10 !== 5 || S.dentro || !canMoveFreely()) return;
  const [x, y] = worldPosition(),
    agora = S.quadro?.B || null,
    noQ = distF(x, y, c.Q.guia) < 5;
  let m = 1e9,
    q = null;
  for (const { q: k } of S.bairro.quadras)
    if (naCaixa(x, y, k.caixa, 20))
      for (const B of k.torres)
        if (naCaixa(x, y, B.caixa, 20)) {
          const d = distF(x, y, B.pm) - (B === agora ? 3 : 0);
          if (d < m) {
            m = d;
            q = B;
          }
        }
  const quer = noQ ? null : m < 16 ? q : agora,
    longe = !J.zonaEm
      ? Math.min(J.pos.x + 84, 86 - J.pos.x, J.pos.z + 80, 70 - J.pos.z) < 20
      : Math.hypot(J.pos.x - J.zonaEm[0], J.pos.z - J.zonaEm[1]) > 32;
  if (quer !== agora || longe) loadZone(quer).catch((e) => console.error(e));
  if (J.n % 60 === 5) nearbyBuildings();
}
function refreshDetails(pressa) {
  if (S.dentro) return;
  const [x, y] = worldPosition();
  const radius = (J.mobile ? 46 : 60) / Math.min(1, J.zoomFora);
  if (S.bairro.foco(x, y, radius, S.predios, pressa)) {
    clipBuildings();
    c.sombra();
  }
  const l = J.luzEm,
    R = 78 / Math.min(1, J.zoomFora);
  if (!l || Math.hypot(l[0] - x, l[1] - y) > 22 || l[2] !== R) {
    J.luzEm = S.luzEm = [x, y, R];
    c.luz();
  }
}
// Travel directly to a point in the neighborhood.
async function travelTo(x, y) {
  if (J.preso || J.viajando) return;
  J.viajando = true;
  J.guia = null;
  interruptTask();
  $('jtela').classList.add('viaja');
  try {
    while (J.fazendo) await new Promise((f) => setTimeout(f, 20));
    if (S.dentro) {
      clearLayer();
      J.andar = null;
      J.infos = [];
      c.sai(false);
      S.render.localClippingEnabled = true;
      updateLocationLabel();
    }
    for (const id of [...J.cortados]) restoreBuilding(id);
    J.preso = true;
    const casa = pointInPolygon(x, y, c.Q.guia);
    let q = null,
      m = 25;
    if (!casa)
      for (const B of neighborhoodTowers()) {
        const d = distF(x, y, B.pm);
        if (d < m) {
          m = d;
          q = B;
        }
      }
    if (q && pointInPolygon(x, y, q.pm))
      [x, y] = c.doQuadro([q.entrada[0], q.entrada[1] - 2.6], q.mundo);
    J.preso = false;
    if (!(await loadZone(q, [x, y], true))) diz('Não consegui ir até lá.');
    clipBuildings();
    refreshDetails(true);
  } catch (e) {
    console.error(e);
    diz('Não consegui ir até lá.');
  }
  J.viajando = false;
  $('jtela')?.classList.remove('viaja');
}
const K = 1.5;
let planta1 = null,
  setaDe = null;
function createMinimap() {
  const Q = c.Q;
  planta1 = S.bairro.mapa(K, {
    guia: Q.guia,
    lotes: Q.lotes.map((l) => l.p),
    gramados: Q.gramados.map(([a, b, d, e]) => [
      [a, b],
      [d, b],
      [d, e],
      [a, e],
    ]),
    predios: Q.predios.map((B) => B.p),
  });
  const lado = Math.round(176 * Math.min(2, devicePixelRatio)),
    m = el('canvas', { width: lado, height: lado }),
    b = el(
      'button',
      {
        type: 'button',
        id: 'jmapa',
        title: 'Abrir o mapa do bairro',
        ariaLabel: 'Abrir o mapa do bairro',
      },
      m,
    );
  b.onclick = () => {
    b.blur();
    const open = $('jmapao').hidden;
    J.mobile?.fecha();
    toggleMap(open);
  };
  J.mini = m;
  const g = el('canvas'),
    cx = el(
      'div',
      { id: 'jmapao', hidden: true },
      el(
        'div',
        {},
        el('h2', { textContent: 'Mapa do bairro' }),
        el('p', {
          textContent: `${J.mobile ? 'Toque' : 'Clique'} num lugar para ir direto até lá. Azul e amarelo: prédios em que dá para entrar.`,
        }),
      ),
      g,
      el('button', { type: 'button', textContent: 'Fechar', onclick: () => toggleMap(false) }),
    );
  $('jtela').append(b, cx);
  J.mapao = g;
  g.onclick = (e) => {
    const r = g.getBoundingClientRect(),
      t = J.mapaT,
      u = ((e.clientX - r.left) / r.width) * g.width - g.width / 2,
      v = ((e.clientY - r.top) / r.height) * g.height - g.height / 2,
      a = -t.a,
      X = (u * Math.cos(a) - v * Math.sin(a)) / t.k,
      Y = (u * Math.sin(a) + v * Math.cos(a)) / t.k;
    toggleMap(false);
    travelTo(t.cx + X, t.cy - Y);
  };
}
function toggleMap(v = $('jmapao')?.hidden) {
  const overlay = $('jmapao');
  if (!overlay) return;
  overlay.hidden = !v;
  if (!v) return S.canvas.focus({ preventScroll: true });
  fechaPainel();
  $('jajuda').hidden = true;
  const g = J.mapao,
    r = Math.min(2, devicePixelRatio),
    w = Math.max(32, Math.min(820, $('qarea').clientWidth - (J.mobile ? 24 : 60))),
    h = Math.max(32, Math.min(700, $('qarea').clientHeight - (J.mobile ? 260 : 170)));
  g.style.width = w + 'px';
  g.style.height = h + 'px';
  g.width = w * r;
  g.height = h * r;
  const [x0, y0, x1, y1] = S.bairro.caixa,
    a = mapRotation(),
    C = Math.abs(Math.cos(a)),
    N = Math.abs(Math.sin(a)),
    W = x1 - x0,
    H = y1 - y0;
  J.mapaT = {
    a,
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    k: Math.min(g.width / (W * C + H * N), g.height / (W * N + H * C)) * 1.04,
  };
  if (J.mobile && S.bairro.base) frameMobileMap(g, h, r, a);
  drawMap(g, J.mapaT, 8 * r);
}
function frameMobileMap(canvas, maxHeight, pixelRatio, angle) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const outline = S.bairro.base.map(([x, y]) => [x * cos + y * sin, x * sin - y * cos]);
  const xs = outline.map(([x]) => x);
  const ys = outline.map(([, y]) => y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const margin = 14 * pixelRatio;
  const scale = Math.min(
    (canvas.width - margin) / (right - left),
    (maxHeight * pixelRatio - margin) / (bottom - top),
  );
  const x = (left + right) / 2;
  const y = (top + bottom) / 2;
  canvas.height = Math.ceil((bottom - top) * scale + margin);
  canvas.style.height = canvas.height / pixelRatio + 'px';
  J.mapaT = { a: angle, k: scale, cx: x * cos + y * sin, cy: x * sin - y * cos };
}
// Rotate the map with the camera so screen up and map up agree.
const mapRotation = () => S.az - (S.quadro?.a || 0) * -1;
function drawMap(m, t, s) {
  const g = m.getContext('2d'),
    [x0, , , y1] = S.bairro.caixa,
    [x, y] = worldPosition();
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = '#17363f';
  g.fillRect(0, 0, m.width, m.height);
  g.translate(m.width / 2, m.height / 2);
  g.rotate(t.a);
  g.scale(t.k, t.k);
  g.drawImage(planta1, x0 - t.cx, t.cy - y1, planta1.width / K, planta1.height / K);
  g.translate(x - t.cx, t.cy - y);
  g.rotate(-(J.rumo + (S.quadro?.a || 0)) + PI);
  g.scale(1 / t.k, 1 / t.k);
  g.beginPath();
  g.moveTo(0, -s);
  g.lineTo(s * 0.75, s * 0.8);
  g.lineTo(0, s * 0.4);
  g.lineTo(-s * 0.75, s * 0.8);
  g.closePath();
  g.fillStyle = '#ffc94d';
  g.strokeStyle = '#2b1d00';
  g.lineWidth = s * 0.22;
  g.fill();
  g.stroke();
}
function drawMinimap() {
  const [x, y] = worldPosition(),
    r = J.mini.width / 176;
  drawMap(J.mini, { a: mapRotation(), cx: x, cy: y, k: 0.72 * r }, 8 * r);
  if (!$('jmapao').hidden) drawMap(J.mapao, J.mapaT, 8 * Math.min(2, devicePixelRatio));
}

// Return the area reachable from the stairs for tests and floor generation.
export async function mapaDe(id, k, e) {
  const B = c.achaB(id),
    A = readFloor(e || (await c.dadosPiso(id, k)), B, 0),
    X = B.p.map((q) => q[0]),
    Z = B.p.map((q) => -q[1]),
    M = new NavigationGrid(
      Math.min(...X) - 3,
      Math.min(...Z) - 3,
      Math.max(...X) + 3,
      Math.max(...Z) + 3,
      k ? 1 : 0,
    );
  paintFloorGrid(M, A, B, k);
  const i = A.infos.find((i) => i.o.modulo === 'escada-predio'),
    r = M.alcance(...local(i, 0, 2.05), 1, 60);
  return { M, A, r };
}
export async function confere(id, k, e) {
  const { M, A, r } = await mapaDe(id, k, e);
  return A.salas
    .map((s) => {
      let n = 0,
        m = 0;
      for (let x = s.r[0] + 0.1; x < s.r[2]; x += 0.1)
        for (let z = s.r[1] + 0.1; z < s.r[3]; z += 0.1)
          if (M.livre(x, z)) {
            m++;
            if (r.D[r.cel(x, z)] >= 0) n++;
          }
      return { sala: s.id, nome: s.nome, parte: m ? n / m : 0 };
    })
    .filter((s) => s.parte < 0.6);
}
// Remove movable furniture that blocks paths within a room.
export async function desobstrui(id, k, e) {
  const fixo =
    /^(balcao|geladeira|fogao|cooktop|gabinete|pia|vaso|box|coluna-banho|banheira|cama|beliche|berco|escada|elevador|lava|tanque|sofa)/;
  let tirados = [];
  for (let n = 0; n < 12; n++) {
    const ruins = await confere(id, k, e);
    if (!ruins.length) break;
    const soma = (l) => l.reduce((a, s) => a + s.parte - 1, 0),
      agora = soma(ruins);
    let m = [agora + 0.05, null];
    for (const o of e.objetos) {
      const M = MODULOS[o.modulo];
      if (
        !ruins.some((s) => s.sala === o.sala) ||
        M.apoio !== 'piso' ||
        M.livre ||
        fixo.test(M.papel?.[0] || o.modulo)
      )
        continue;
      const v = soma(
        await confere(id, k, {
          ...e,
          objetos: e.objetos.filter((q) => q !== o && q.sobre !== o.id),
        }),
      );
      if (v > m[0]) m = [v, o];
    }
    if (!m[1]) break;
    tirados.push(m[1].modulo);
    e = { ...e, objetos: e.objetos.filter((q) => q !== m[1] && q.sobre !== m[1].id) };
  }
  return { e, tirados, ruins: await confere(id, k, e) };
}
function releasePlayer(ate = 4) {
  const r = J.mapa,
    { x, z } = J.pos;
  for (let d = 0.05; d < ate; d += 0.05)
    for (let a = 0; a < 24; a++) {
      const p = [x + Math.cos((a * PI) / 12) * d, z + Math.sin((a * PI) / 12) * d];
      if (r.livre(...p)) {
        J.pos.x = p[0];
        J.pos.z = p[1];
        return;
      }
    }
}
// Ground height outdoors.
function streetHeight(x, z) {
  let y = -z;
  const Q = c.Q,
    D = S.dentro;
  if (S.quadro)
    for (const [n, ...b] of S.quadro.B?.am || []) {
      if (naCaixa(x, y, b)) return n === 'piscina' ? -0.72 : 0.25;
      if (n === 'piscina' && naCaixa(x, y, b, 1.3)) return 0.27;
    }
  else for (const b of Q.piscinas) if (naCaixa(x, y, b)) return -0.72;
  for (const [id, A] of J.terreos)
    if (
      naCaixa(x, z, [
        A.salas[0].r[0] - 30,
        A.salas[0].r[1] - 30,
        A.salas[0].r[2] + 30,
        A.salas[0].r[3] + 30,
      ]) &&
      A.salas.some((s) => naCaixa(x, z, s.r, 0.1))
    )
      return A.y;
  if (D && pointInPolygon(x, y, D.B.p)) return 0.26;
  if (S.bairro) {
    [x, y] = c.doQuadro([x, y]);
    if (!pointInPolygon(x, y, Q.guia)) return S.bairro.altura(x, y);
    if (S.quadro) for (const b of Q.piscinas) if (naCaixa(x, y, b)) return -0.72;
  }
  for (const l of [Q.quadras, Q.parquinhos, Q.gramados])
    for (const b of l) if (naCaixa(x, y, b)) return 0.25;
  for (const b of Q.piscinas) if (naCaixa(x, y, b, 1.3)) return 0.27;
  for (const l of Q.lotes) if (pointInPolygon(x, y, l.p)) return 0.2;
  if (pointInPolygon(x, y, Q.guia)) return 0.16;
  for (const b of Q.calcadas) if (naCaixa(x, y, b)) return 0.17;
  return 0.02;
}

/* ---------- Active floor: objects, doors, and effects ---------- */
function clearLayer() {
  J.sala = null;
  J.iluminacao?.textura.dispose();
  J.iluminacao = null;
  resetLightingControls();
  for (const f of J.efeitos.values()) f.fim();
  J.efeitos.clear();
  removeDoors();
  for (const g of [...J.camada.children]) {
    J.camada.remove(g);
    g.traverse((o) => {
      if (o.isMesh && !o.userData.fixa) o.geometry.dispose();
    });
  }
  highlight(null);
}
const floorKey = () => `${S.dentro.id}/${S.dentro.k}`,
  lembra = () => {
    const k = floorKey();
    if (!J.memoria.has(k)) J.memoria.set(k, new Set());
    return J.memoria.get(k);
  };
// Keep collision boxes and the grid for the lifetime of the floor mesh. Doors and effects remain dynamic.
const collisionCache = new WeakMap();
function mountFloor() {
  const D = S.dentro;
  clearLayer();
  const B = D.B,
    y = D.k ? D.h + 0.02 : 0.28,
    g = floorMesh(),
    pronto = D.k && collisionCache.get(g),
    A = pronto?.andar || (!D.k && J.terreos.get(D.id)) || readFloor(D.aberto, B, y);
  J.andar = A;
  J.infos = A.infos;
  J.y = y;
  for (const i of A.infos) i.acao = acaoDe(i.o);
  if (pronto) J.mapa = pronto.mapa;
  else if (D.k) {
    const [a, b, e, f] = [
      A.ox,
      A.oz,
      Math.max(...B.p.map((q) => q[0])),
      -Math.min(...B.p.map((q) => q[1])),
    ];
    J.mapa = new NavigationGrid(a - 2.5, b - 2.5, e + 2.5, f + 2.5, 1);
    paintFloorGrid(J.mapa, A, B, D.k);
    collisionCache.set(g, { andar: A, mapa: J.mapa });
  } else J.mapa = J.rua;
  J.sala = J.preso ? null : roomAtPlayer();
  J.iluminacao = iluminaAndar(A, floorKey(), J.circuitos, J.lightMode, J.sala?.id);
  J.roomLightsChanged = true;
  installDoors();
  S.windowLighting.enableMeshes(J.camada);
  clipBuildings();
  updateDoors();
  S.fx?.aqueceFora?.(J.camada);
  for (const id of lembra()) {
    const i = J.infos.find((i) => i.o.id === id);
    if (i) attachEffect(i, ACOES[i.acao].liga).ligado = true;
  }
  updateLocationLabel();
  // Stairs and elevators preload their destination before the transition. Preloading both
  // neighboring floors here competed with the first steps on the newly opened floor.
}
const floorMesh = () => S.dentro?.malhas.get(`${S.dentro.k}/jogo`),
  quadroDe = (i) => {
    const g = new T.Group();
    g.position.set(i.X, i.Y, i.Z);
    g.rotation.y = i.t;
    J.camada.add(g);
    return g;
  };
function removeDoors() {
  for (const p of J.portas) {
    p.g.removeFromParent();
    p.g.traverse((o) => o.geometry?.dispose());
  }
  for (const q of J.lotesPortas || []) {
    q.removeFromParent();
    q.dispose();
    q.geometry.dispose();
  }
  J.portas = [];
  J.lotesPortas = [];
}
// Instance boxes by finish, including in shadow passes. Keep glass separate for transparency sorting.
function installDoors() {
  const lotes = new Map();
  J.vistos = new Set(floorMesh()?.userData.vistos || []);
  for (const i of J.infos) {
    const m = i.o.modulo;
    if (!/^porta/.test(m)) continue;
    const alta = J.vistos.has(i.o.id),
      g = quadroDe(i),
      H = alta ? (m === 'porta-vidro' ? 2.12 : 2.08) : 0.68,
      vidro = m === 'porta-vidro',
      w = i.L - 0.1,
      bx = (pai, a, b, d, x, y, z, mt) => {
        const mat = material(mt);
        if (mat.transparent) {
          const o = new T.Mesh(new T.BoxGeometry(a, b, d), mat);
          o.position.set(x, y, z);
          o.receiveShadow = true;
          pai.add(o);
          return;
        }
        if (!lotes.has(mat)) lotes.set(mat, []);
        lotes
          .get(mat)
          .push({ g, pai, local: new T.Matrix4().makeScale(a, b, d).setPosition(x, y, z) });
      };
    if (alta) {
      const b = vidro ? i.o.materiais?.perfil || 'preto' : i.o.materiais?.batente || 'branco';
      for (const s of [-1, 1]) bx(g, 0.05, i.H, 0.12, s * (i.L / 2 - 0.025), i.H / 2, -0.06, b);
      bx(g, i.L, 0.05, 0.12, 0, i.H - 0.025, -0.06, b);
    }
    const folhas = [];
    if (vidro)
      for (const s of [-1, 1]) {
        const f = new T.Group(),
          p = i.o.materiais?.perfil || 'preto';
        f.position.set((s * w) / 4, 0, s > 0 ? -0.045 : -0.085);
        for (const e of [-1, 1]) bx(f, 0.035, H, 0.03, e * (w / 4 - 0.018), H / 2, 0, p);
        for (const y of [0.02, H - 0.02]) bx(f, w / 2, 0.04, 0.03, 0, y, 0, p);
        bx(f, w / 2 - 0.06, H - 0.08, 0.008, 0, H / 2, 0, 'vidro');
        g.add(f);
        folhas.push([f, s]);
      }
    else {
      const f = new T.Group(),
        cor = i.o.materiais?.folha || 'nogueira';
      f.position.set(-w / 2, 0, -0.08);
      bx(f, w, H, 0.04, w / 2, H / 2, 0, cor);
      if (alta)
        for (const s of [-1, 1]) {
          bx(f, 0.11, 0.02, 0.03, w - 0.11, 1.02, s * 0.04, 'latao');
          for (const y of [0.55, 1.5]) bx(f, w - 0.24, 0.74, 0.01, w / 2, y, s * 0.022, cor);
        }
      g.add(f);
      folhas.push([f, 0]);
    }
    J.portas.push({ g, i, folhas, vidro, u: 0, w, lado: 1 });
  }
  for (const [mat, pecas] of lotes) {
    const q = new T.InstancedMesh(new T.BoxGeometry(), mat, pecas.length);
    q.pecas = pecas;
    q.name = 'portas';
    q.receiveShadow = true;
    q.count = 0;
    q.instanceMatrix.setUsage(T.DynamicDrawUsage);
    J.camada.add(q);
    J.lotesPortas.push(q);
  }
}
const doorMatrix = new T.Matrix4(),
  mudaram = new Set();
function updateDoors() {
  mudaram.clear();
  for (const p of J.portas) {
    const h = p.g.visible ? p.g.scale.y : 0;
    if (h === p.altura && p.u === p.abertura) continue;
    mudaram.add(p.g);
    p.altura = h;
    p.abertura = p.u;
    p.g.updateMatrixWorld(true);
  }
  if (!mudaram.size) return;
  for (const q of J.lotesPortas) {
    let n = 0,
      primeiro = Infinity,
      ultimo = -1;
    for (const p of q.pecas)
      if (p.g.visible) {
        // When a wall disappears, subsequent pieces move within the batch.
        if (p.indice !== n || mudaram.has(p.g)) {
          p.indice = n;
          q.setMatrixAt(n, doorMatrix.multiplyMatrices(p.pai.matrixWorld, p.local));
          primeiro = Math.min(primeiro, n);
          ultimo = n;
        }
        n++;
      }
    if (q.count !== n || ultimo >= 0) q.boundingSphere = null;
    q.count = n;
    if (ultimo < 0) continue;
    // While off camera, Three.js has yet to consume the previous update range.
    const a = q.instanceMatrix,
      pendente = a.updateRanges[0];
    if (pendente) {
      primeiro = Math.min(primeiro, pendente.start / 16);
      ultimo = Math.max(ultimo, (pendente.start + pendente.count) / 16 - 1);
      a.clearUpdateRanges();
    }
    a.addUpdateRange(primeiro * 16, (ultimo - primeiro + 1) * 16);
    a.needsUpdate = true;
  }
}
function animateDoors(dt) {
  for (const p of J.portas) {
    if (!p.i.passa) continue;
    const dx = J.pos.x - p.i.X,
      dz = J.pos.z - p.i.Z,
      [nx, nz] = CENTER[p.i.giro],
      perto = !J.sumido && Math.hypot(dx, dz) < p.w / 2 + 0.75;
    if (perto && !p.abre) {
      p.lado = dx * nx + dz * nz > 0 ? 1 : -1;
      S.fx?.emite?.('porta', { x: p.i.X, y: p.i.Y, z: p.i.Z });
      chiado(0.12, 420, 0.07);
    }
    p.abre = perto;
    const alvo = perto ? 1 : 0;
    p.u += (alvo - p.u) * Math.min(1, dt * 7);
    if (Math.abs(alvo - p.u) < 0.00001) p.u = alvo;
    for (const [f, s] of p.folhas)
      if (p.vidro) f.position.x = s > 0 ? p.w / 4 : -p.w / 4 + p.u * p.w * 0.46;
      else f.rotation.y = p.u * 1.65 * p.lado;
  }
}
function attachEffect(i, nome) {
  const g = quadroDe(i),
    e = EFEITOS[nome]({ g, L: i.L, P: i.P, H: i.H, o: i.o }) || {},
    som0 = ACOES[i.acao]?.liga === nome ? ACOES[i.acao].som?.() : null,
    x = {
      ...e,
      i,
      g,
      t: 0,
      fim() {
        J.camada.remove(g);
        g.traverse((o) => {
          if (o.isMesh) {
            o.geometry.dispose();
            o.material.map?.dispose();
            if (!o.userData.fixa) o.material.dispose();
          }
        });
        som0?.();
        J.efeitos.delete(x.k);
      },
    };
  x.k = Symbol(nome);
  J.efeitos.set(x.k, x);
  e.passo?.(0.01, 0.01);
  S.windowLighting.enableMeshes(g);
  return x;
}
function activeEffect(i) {
  for (const e of J.efeitos.values()) if (e.i === i && e.ligado) return e;
}

/* ---------- Player tasks ---------- */
function interruptTask() {
  const t = J.tarefa;
  if (!t) return;
  t.morta = true;
  J.tarefa = null;
  J.rota = null;
  for (const e of J.esperas.filter((e) => e.t === t)) e.nao(new TaskCancelled());
  J.esperas = J.esperas.filter((e) => e.t !== t);
  t.chegou?.nao(new TaskCancelled());
  clearTask(t);
}
function clearTask(t) {
  for (const f of t.sai.splice(0)) f();
  J.p.segura(null);
  J.corre = 0;
  J.balanco = 0;
  J.p.corpo.rotation.z = 0;
  if (t.ocupa) standUp(t);
  else J.p.pose = 'parado';
}
function standUp(t) {
  const o = t.ocupa;
  t.ocupa = null;
  J.p.deita(false);
  J.p.pose = 'parado';
  J.p.corpo.position.set(0, 0, 0);
  if (o.x !== undefined) J.desliza = { de: J.pos.clone(), x: o.x, z: o.z, u: 0 };
}
const wait = (t, seg) =>
  new Promise((ok, nao) =>
    t.morta ? nao(new TaskCancelled()) : J.esperas.push({ t, ate: J.t + seg, ok, nao }),
  );
function walkRoute(t, rota) {
  if (!rota.length) return Promise.resolve();
  return new Promise((ok, nao) => {
    if (t.morta) return nao(new TaskCancelled());
    J.rota = rota;
    t.chegou = { ok, nao };
  });
}
async function runTask(fn) {
  interruptTask();
  const t = (J.tarefa = { sai: [], morta: false });
  try {
    await fn(t);
    if (J.tarefa === t) {
      J.tarefa = null;
      clearTask(t);
    }
  } catch (x) {
    if (!(x instanceof TaskCancelled)) {
      console.error(x);
      if (J.tarefa === t) {
        J.tarefa = null;
        clearTask(t);
      }
    }
  }
}
// Route the player to a point on the ground.
const routeTo = (x, z) => findRoute(J.mapa, J.rua, J.pos, x, z, !!c.api.celular);
// Choose a reachable position close to the object, favoring its front.
function approachPoint(i, ate = 0.8) {
  const b = new T.Box3();
  i.caixas.forEach((q) => b.union(q));
  const M = J.mapa,
    r = M.alcance(J.pos.x, J.pos.z, 1, 17),
    fx = Math.sin(i.t ?? 0),
    fz = Math.cos(i.t ?? 0);
  let m = 1e9,
    k = -1;
  for (let x = b.min.x - ate; x <= b.max.x + ate; x += CELL_SIZE)
    for (let z = b.min.z - ate; z <= b.max.z + ate; z += CELL_SIZE) {
      const q = r.cel(x, z);
      if (q < 0 || r.D[q] < 0) continue;
      const dx = Math.max(b.min.x - x, 0, x - b.max.x),
        dz = Math.max(b.min.z - z, 0, z - b.max.z),
        d = Math.hypot(dx, dz);
      if (d > ate) continue;
      const cx = x - (b.min.x + b.max.x) / 2,
        cz = z - (b.min.z + b.max.z) / 2,
        l = Math.hypot(cx, cz) || 1,
        frente = i.t === undefined ? 1 : (cx * fx + cz * fz) / l,
        v =
          ((r.D[q] * CELL_SIZE) / 10) * 0.5 +
          d * 3 +
          (1 - frente) * 1.5 +
          (wallAt(x, z, b) ? 6 : 0);
      if (v < m) {
        m = v;
        k = q;
      }
    }
  return k < 0 ? null : M.volta(r, k, [J.pos.x, J.pos.z]);
}
const wallAt = (x, z, b) => {
  if (!J.andar || !S.dentro) return false;
  const X = Math.min(b.max.x - 0.02, Math.max(b.min.x + 0.02, x)),
    Z = Math.min(b.max.z - 0.02, Math.max(b.min.z + 0.02, z)),
    s = (x, z) => J.andar.salas.find((s) => naCaixa(x, z, s.r, 0.02));
  return s(x, z) !== s(X, Z);
};
// Find the highest surface between a and b with clearance above local x, z.
const copies = new Map(),
  raio = new T.Raycaster();
function seatPosition(i, x, zs, a, b) {
  const g = copyObject(i);
  for (const z of zs) {
    raio.set(new T.Vector3(x, 4, z), new T.Vector3(0, -1, 0));
    const h = raio
      .intersectObject(g, true)
      .filter(
        (q) => q.face && q.face.normal.clone().transformDirection(q.object.matrixWorld).y > 0.35,
      )
      .map((q) => q.point.y);
    for (let n = 0; n < h.length; n++)
      if (h[n] >= a && h[n] <= b && (n === 0 || h[n - 1] - h[n] > 0.55 || h[n - 1] < h[n] + 0.04))
        return [h[n], z];
  }
  return null;
}
// Keep a copy of the model at the origin for measurements.
function copyObject(i) {
  const k = JSON.stringify([i.o.modulo, i.o.medidas]);
  let g = copies.get(k);
  if (!g) {
    g = criarModulo({ ...i.o, id: 'x' });
    g.updateMatrixWorld(true);
    copies.set(k, g);
  }
  return g;
}
const verticalRay = new T.Raycaster(),
  eixoY = new T.Vector3(0, 1, 0);
function insideShape(i) {
  verticalRay.ray.copy(aimRay.ray);
  verticalRay.ray.origin.sub(new T.Vector3(i.X, i.Y, i.Z)).applyAxisAngle(eixoY, -i.t);
  verticalRay.ray.direction.applyAxisAngle(eixoY, -i.t);
  return verticalRay.intersectObject(copyObject(i), true)[0]?.distance ?? 1e9;
}
const local = (i, x, z) => [
    i.X + x * Math.cos(i.t) + z * Math.sin(i.t),
    i.Z - x * Math.sin(i.t) + z * Math.cos(i.t),
  ],
  paraLocal = (i, X, Z) => {
    const dx = X - i.X,
      dz = Z - i.Z;
    return [dx * Math.cos(i.t) - dz * Math.sin(i.t), dx * Math.sin(i.t) + dz * Math.cos(i.t)];
  };
function occupy(t, X, Z, y, rumo) {
  t.ocupa = { x: J.pos.x, z: J.pos.z };
  J.desliza = null;
  J.pos.x = X;
  J.pos.z = Z;
  J.yFixo = y;
  J.pos.y = y;
  J.rumo = rumo;
}
function sitDown(t, i, px, pz) {
  const canto = /sofa-canto/.test(i.o.modulo),
    m = i.L / 2 - Math.min(0.3, i.L * 0.3),
    lx = px === undefined || i.L < 0.75 ? 0 : Math.max(-m, Math.min(m, paraLocal(i, px, pz)[0])),
    z0 = Math.max(i.P / 2 - 0.38, -i.P / 2 + 0.24),
    zs = [];
  for (let z = z0; z > -i.P / 2 + 0.1; z -= 0.06) zs.push(z);
  const q = seatPosition(i, lx, zs, 0.2, i.H > 1.1 && i.L < 0.6 ? 0.95 : 0.85);
  if (!q) return false;
  const [X, Z] = local(i, lx, canto ? Math.min(q[1], -i.P / 2 + 0.55) : q[1]);
  occupy(t, X, Z, i.Y + q[0] - 0.79, i.t);
  J.p.pose = 'sentado';
  J.p.vel = 0;
  chiado(0.12, 260, 0.1);
  return true;
}
function lieDown(t, i, afunda, px, pz) {
  const lado = i.L > i.P * 1.35,
    C = lado ? i.L : i.P,
    W = lado ? i.P : i.L,
    d =
      W > 1.3
        ? ((px === undefined ? -1 : Math.sign(paraLocal(i, px, pz)[lado ? 1 : 0]) || 1) * W) / 4
        : 0,
    [lx, lz] = lado ? [0, d] : [d, 0.1],
    q = seatPosition(i, lx, [lz, lz + 0.2, lz - 0.2], 0.12, 2.1);
  if (!q) return false;
  const pes = Math.min(C / 2 - 0.05, -C / 2 + 0.24 + 1.68),
    [X, Z] = lado ? local(i, pes, d) : local(i, d, pes);
  occupy(t, X, Z, i.Y + q[0] + 0.12 - (afunda > 0.1 ? afunda : 0), i.t + (lado ? PI / 2 : 0));
  J.p.deita(true);
  J.p.pose = 'deitado';
  J.p.vel = 0;
  chiado(0.2, 240, 0.1);
  return true;
}
// Capabilities available to furniture actions.
function updateHands(t) {
  return {
    pose: (p) => {
      if (!(
        t.ocupa &&
        ['parado', 'alcanca', 'digita'].includes(p) &&
        J.p.pose.startsWith('sentado')
      ))
        J.p.pose = p;
    },
    segura: (n) => J.p.segura(n && ITENS[n]()),
    diz,
    espera: (s) => wait(t, s),
    fica: () => wait(t, 1e9),
    aoSair: (f) => t.sai.push(f),
    get sentado() {
      return !!t.ocupa;
    },
    troca: () => J.p.veste(J.p.roupa + 1),
    corre: (v) => {
      J.corre = v;
    },
    balanca: (v) => {
      J.balanco = v;
    },
    efeito: (a, n) => {
      const i = a.eu ? { ...a.i, X: J.pos.x, Y: J.pos.y, Z: J.pos.z } : a.i,
        e = attachEffect(i, n);
      return () => J.efeitos.has(e.k) && e.fim();
    },
    alterna: (a) => toggleObject(a.i),
    perto: (a, re) => {
      const l = J.infos
        .filter((i) => re.test(i.o.modulo))
        .map((i) => [Math.hypot(i.X - a.i.X, i.Z - a.i.Z), i])
        .filter((x) => x[0] < 1.4)
        .sort((p, q) => p[0] - q[0])[0];
      return l && targetPosition(l[1]);
    },
  };
}
const targetPosition = (i) => ({
  i,
  o: i.o,
  get ligado() {
    return !!activeEffect(i);
  },
});
function toggleObject(i) {
  const e = activeEffect(i),
    m = lembra();
  if (e) {
    e.fim();
    m.delete(i.o.id);
    return false;
  }
  attachEffect(i, ACOES[i.acao].liga).ligado = true;
  m.add(i.o.id);
  return true;
}
function useObject(i, px, pz) {
  if (i.acao === 'interruptor' || (i.acao === 'luz' && isCeilingLight(i.o)))
    return toggleCeilingLight(i.o.sala);
  if (i.acao === 'quadroLuz') return openLightingPanel(i.o.sala);
  if (i.acao === 'elevador') return openElevatorPanel(i);
  if (i.acao === 'escada') return openStairsPanel(i);
  return runTask(async (t) => {
    const A = ACOES[i.acao];
    let onde = i,
      cadeira = null;
    if (A.senta && A.cadeira) {
      const b = new T.Box3();
      i.caixas.forEach((q) => b.union(q));
      const re = A.cadeira === true ? /^(cadeira|banqueta|banco|poltrona|puff)/ : A.cadeira,
        l = J.infos
          .filter(
            (q) => q.acao === 'senta' && re.test(MODULOS[q.o.modulo].papel?.[0] || q.o.modulo),
          )
          .map((q) => [
            Math.hypot(
              Math.max(b.min.x - q.X, 0, q.X - b.max.x),
              Math.max(b.min.z - q.Z, 0, q.Z - b.max.z),
            ),
            q,
          ])
          .filter((x) => x[0] < 0.75)
          .sort(
            (p, q) =>
              p[0] +
              Math.hypot(p[1].X - J.pos.x, p[1].Z - J.pos.z) * 0.2 -
              q[0] -
              Math.hypot(q[1].X - J.pos.x, q[1].Z - J.pos.z) * 0.2,
          );
      cadeira = l[0]?.[1];
      if (cadeira) onde = cadeira;
      else if (i.acao === 'mesa') return diz('Não tem cadeira por perto.');
    }
    const base = i.o.sobre && onde === i ? parentOf(i) : onde,
      r =
        approachPoint({ ...base, t: i.o.sobre && onde === i ? undefined : base.t }) ||
        approachPoint(base, 1.5);
    if (!r) return diz('Não dá para chegar aí.');
    await walkRoute(t, r);
    const [cx, cz] = px !== undefined && onde === i ? [px, pz] : [i.X, i.Z];
    J.rumo = Math.atan2(cx - J.pos.x, cz - J.pos.z);
    await wait(t, 0.12);
    const a = targetPosition(i),
      j = updateHands(t);
    if (A.senta && (onde !== i || !A.cadeira)) {
      if (!sitDown(t, onde, px, pz) && i.acao === 'senta') {
        diz('Não dá para sentar aqui.');
        return;
      }
    } else if (A.deita) {
      if (!lieDown(t, i, A.deita, px, pz)) return diz('Não dá para deitar aqui.');
    } else if (A.dentro) occupy(t, i.X, i.Z, i.Y + 0.05, i.t);
    else if (A.sobe)
      occupy(
        t,
        ...(i.acao === 'bicicleta' ? local(i, 0, -0.24) : [i.X, i.Z]),
        i.Y + A.sobe,
        i.t + (A.costas ? PI : 0),
      );
    if (cadeira && i !== cadeira && t.ocupa) J.rumo = cadeira.t;
    S.fx?.emite?.('uso', { x: i.X, y: i.Y, z: i.Z, acao: i.acao });
    await A.faz(j, a);
  });
}
const parentOf = (i) => {
  let p = i;
  while (p.o.sobre) {
    const q = J.infos.find((x) => x.o.id === p.o.sobre);
    if (!q) break;
    p = q;
  }
  return p;
};

/* ---------- Street interactions ---------- */
const STREET_LABELS = {
  carro: ['Carro', 'Buzinar'],
  espreguicadeira: ['Espreguiçadeira', 'Deitar'],
  escorregador: ['Escorregador', 'Escorregar'],
  balanco: ['Balanço', 'Balançar'],
  bola: ['Bola', 'Chutar'],
};
const move = async (t, pts, vel, pose) => {
  for (const [x, y, z] of pts) {
    const a = J.pos.clone(),
      d = Math.hypot(x - a.x, y - a.y, z - a.z),
      n = d / vel;
    if (Math.hypot(x - a.x, z - a.z) > 0.05) J.rumo = Math.atan2(x - a.x, z - a.z);
    const t0 = J.t;
    if (pose) J.p.pose = pose;
    else J.corre = vel;
    while (J.t - t0 < n) {
      const u = (J.t - t0) / n;
      J.pos.set(a.x + (x - a.x) * u, a.y + (y - a.y) * u, a.z + (z - a.z) * u);
      await wait(t, 0);
    }
    J.pos.set(x, y, z);
  }
  J.corre = 0;
};
function useStreetObject(i) {
  return runTask(async (t) => {
    if (i.rua === 'bola') {
      const r = routeTo(i.b.x, i.b.z);
      if (!r) return diz('Não dá para chegar aí.');
      return walkRoute(t, r);
    }
    const r = approachPoint(i, 1);
    if (!r) return diz('Não dá para chegar aí.');
    await walkRoute(t, r);
    const s = i.s,
      b = i.caixas[0],
      cx = (b.min.x + b.max.x) / 2,
      cz = (b.min.z + b.max.z) / 2;
    J.rumo = Math.atan2(cx - J.pos.x, cz - J.pos.z);
    if (i.rua === 'carro') {
      J.p.pose = 'alcanca';
      await wait(t, 0.3);
      const g = new T.Group();
      S.cena.add(g);
      const m = new T.MeshBasicMaterial({ color: '#ffb52e' }),
        C = Math.cos(s.ang),
        N = Math.sin(s.ang);
      for (const u of [-1, 1])
        for (const w of [-1, 1]) {
          const o = new T.Mesh(new T.BoxGeometry(0.16, 0.14, 0.2), m);
          o.position.set(
            s.x + C * u * (s.L + 0.03) - N * w * 0.6,
            s.h + 0.69,
            -(s.y + N * u * (s.L + 0.03) + C * w * 0.6),
          );
          o.rotation.y = s.ang;
          g.add(o);
        }
      t.sai.push(() => {
        S.cena.remove(g);
        g.traverse((o) => o.geometry?.dispose());
      });
      for (let k = 0; k < 5; k++) {
        g.visible = true;
        for (const f of [392, 494]) nota(f, 0, 0.22, 0.1, 'sawtooth');
        await wait(t, 0.28);
        g.visible = false;
        await wait(t, 0.22);
      }
    } else if (i.rua === 'espreguicadeira') {
      const v = s.v;
      occupy(t, v ? b.max.x + 0.55 : cx, v ? cz : b.max.z + 0.55, 0.52, v ? PI / 2 : 0);
      J.p.deita(true);
      J.p.pose = 'deitado';
      diz('Sol gostoso.');
      await wait(t, 1e9);
    } else if (i.rua === 'balanco') {
      occupy(t, s.x, -s.y, 0.66 - 0.79 + 0.02, 0);
      J.p.pose = 'sentado';
      J.balanco = 0.4;
      await wait(t, 1e9);
    } else {
      J.preso = true;
      t.sai.push(() => {
        J.preso = false;
      });
      const { x, y } = s;
      t.ocupa = {};
      J.pos.set(x + 0.7, J.pos.y, -(y + 0.7));
      await move(t, [[x + 0.7, 1.34, -(y + 0.7)]], 1.8, 'alcanca');
      await move(t, [[x + 1.45, 1.34, -(y + 0.7)]], 1.4);
      J.p.pose = 'sentado';
      for (let k = 0; k < 12; k++) nota(500 + k * 55, k * 0.05, 0.07, 0.05, 'sine');
      J.pos.y -= 0.7;
      await move(t, [[x + 3.65, -0.4, -(y + 0.7)]], 3.6, 'sentado');
      J.p.pose = 'parado';
      J.pos.y = 0.25;
      await move(t, [[x + 4.1, 0.25, -(y + 0.7)]], 2);
    }
  });
}
function balls(q1) {
  for (const b of J.bolas || []) c.limpa(b.g);
  J.bolas = (q1 ? q1.am.filter((a) => a[0] === 'quadra').map((a) => a.slice(1)) : c.Q.quadras).map(
    (q, n) => {
      const [a, b, d, e] = q,
        g = new T.Group(),
        m = new T.Mesh(
          new T.IcosahedronGeometry(0.14, 2),
          new T.MeshLambertMaterial({ color: '#f6f4ec' }),
        ),
        p = new T.Mesh(
          new T.IcosahedronGeometry(0.142, 0),
          new T.MeshBasicMaterial({ color: '#2a2d33', wireframe: true }),
        );
      g.add(m, p);
      S.cena.add(g);
      return {
        rua: 'bola',
        id: 'bola' + n,
        g,
        q,
        x: (a + d) / 2 + 0.6,
        z: -(b + e) / 2 - 0.4,
        x0: (a + d) / 2,
        z0: -(b + e) / 2,
        vx: 0,
        vz: 0,
        h: 0,
        vh: 0,
        caixas: [new T.Box3()],
      };
    },
  );
  for (const b of J.bolas) b.b = b;
}
function rollBalls(dt) {
  for (const b of J.bolas) {
    const dx = b.x - J.pos.x,
      dz = b.z - J.pos.z,
      d = Math.hypot(dx, dz);
    if (d < 0.42 && !J.sumido && b.h < 0.8 && J.t - (b.chute || -9) > 0.25) {
      const v = 4.5 + J.p.vel * 1.5,
        l = d || 1,
        fx = Math.sin(J.rumo),
        fz = Math.cos(J.rumo);
      b.vx = ((dx / l) * 0.4 + fx * 0.8) * v;
      b.vz = ((dz / l) * 0.4 + fz * 0.8) * v;
      b.vh = 1.8 + J.p.vel * 0.5;
      b.chute = J.t;
      J.pausa = 0.05;
      const forca = Math.min(1, v / 12),
        ponto = { x: b.x, y: 0.4 + b.h, z: b.z, forca };
      S.fx?.emite?.('bola', ponto);
      S.fx?.emite?.('poeira', { ...ponto, y: 0.25 });
      if (forca > 0.6) J.impacto = J.t;
      chiado(0.09, 190, 0.5);
    }
    const px = b.x,
      pz = b.z;
    for (const [k, v] of [
      ['x', 'vx'],
      ['z', 'vz'],
    ]) {
      const a = b[k];
      b[k] += b[v] * dt;
      if (!J.rua.livre(b.x, b.z)) {
        b[k] = a;
        b[v] *= -0.6;
      }
    }
    const f = Math.exp(-dt * (b.h > 0.01 ? 0.25 : 1.1));
    b.vx *= f;
    b.vz *= f;
    b.vh -= 9.8 * dt;
    b.h += b.vh * dt;
    if (b.h < 0) {
      b.h = 0;
      b.vh = b.vh < -1 ? -b.vh * 0.55 : 0;
    }
    const [q0, q1, q2, q3] = b.q,
      v = q3 - q1 > q2 - q0,
      ao = v ? b.x - b.x0 : b.z - b.z0,
      vai = v ? -b.z : b.x,
      foi = v ? -pz : px,
      gols = v ? [q1 + 1.4, q3 - 1.4] : [q0 + 1.4, q2 - 1.4];
    for (const [n, l] of gols.entries())
      if (Math.abs(ao) < 1.4 && b.h < 2 && (n ? foi < l && vai >= l : foi > l && vai <= l)) {
        J.gols = (J.gols || 0) + 1;
        diz(`Goool! ${J.gols} até agora.`);
        [523, 659, 784, 1047].forEach((f, i) => nota(f, i * 0.11, 0.3, 0.14));
        setTimeout(() => {
          b.x = b.x0;
          b.z = b.z0;
          b.vx = b.vz = b.h = 0;
        }, 1500);
      }
    b.g.position.set(b.x, 0.4 + b.h, b.z);
    b.g.rotation.x += (b.vz * dt) / 0.14;
    b.g.rotation.z -= (b.vx * dt) / 0.14;
    b.caixas[0].min.set(b.x - 0.25, 0.2, b.z - 0.25);
    b.caixas[0].max.set(b.x + 0.25, 0.8 + b.h, b.z + 0.25);
  }
}
const gates = () => S.fixos.flatMap((g) => g.children.filter((x) => x.userData.portao));
function animateGates(dt) {
  const [ax, ay] = c.doQuadro([J.pos.x, -J.pos.z]);
  if (S.quadro && Math.hypot(ax, ay) > 200) return;
  for (const g of gates()) {
    const p = g.userData.portao,
      x = (p.a[0] + p.b[0]) / 2,
      z = -(p.a[1] + p.b[1]) / 2,
      perto = Math.hypot(ax - x, -ay - z) < p.w / 2 + 2.6;
    if (perto && !p.abre) chiado(0.9, 260, 0.07);
    p.abre = perto;
    p.u = (p.u || 0) + ((perto ? 0.93 : 0) - (p.u || 0)) * Math.min(1, dt * 4);
    g.position.set(p.t[0] * p.w * p.u, 0, -p.t[1] * p.w * p.u);
  }
}

/* ---------- Stairs and elevator ---------- */
// Display the current elevator floor and direction at the center of the screen.
function showFloor(floor, up) {
  if (J.mobile && !$('jvisor')) {
    showNotice(floor === null ? '' : `${up ? '▲' : '▼'} ${c.nomeAndar(floor)}`);
  } else {
    showFloorIndicator(floor, up, (k) => c.nomeAndar(k));
  }
}
async function changeFloor(k) {
  const D = S.dentro;
  await c.antecipa(D.id, k);
  showNotice('');
  for (let n = 0; n < 2; n++)
    if (await c.vaiPiso(k)) {
      if (S.dentro !== D || !J.vivo) throw new TaskCancelled();
      mountFloor();
      return true;
    }
  diz('Este andar não abriu. Tente de novo.');
  return false;
}
const RAMP = [
  [0.575, 1.95, 0],
  [0.575, -0.65, 1.45],
  [0.575, -1.2, 1.45],
  [-0.575, -1.2, 1.45],
  [-0.575, -0.65, 1.45],
  [-0.575, 1.7, 2.9],
];
function takeStairs(i, sobe) {
  const D = S.dentro,
    k = D.k + (sobe ? 1 : -1);
  if (k < 0 || k >= D.n) {
    diz(k < 0 ? 'Este já é o térreo.' : 'A cobertura está trancada.');
    J.escadaEm = J.t + 1.2;
    return;
  }
  fechaPainel();
  return runTask(async (t) => {
    const lx = sobe ? 0.575 : -0.575,
      [px, pz] = local(i, lx, 2.02);
    if (Math.hypot(px - J.pos.x, pz - J.pos.z) > 0.5) {
      const r = routeTo(px, pz);
      if (!r) return diz('Não dá para chegar na escada.');
      await walkRoute(t, r);
    }
    J.preso = true;
    t.sai.push(() => {
      J.preso = false;
      J.yFixo = null;
      J.escadaEm = J.t + 0.5;
    });
    t.ocupa = {};
    c.antecipa(D.id, k);
    const w = (i, [x, z, y]) => {
        const [X, Z] = local(i, x, z);
        return [X, J.y + y, Z];
      },
      acha = () =>
        J.infos
          .filter((q) => q.acao === 'escada')
          .sort((a, b) => Math.hypot(a.X - i.X, a.Z - i.Z) - Math.hypot(b.X - i.X, b.Z - i.Z))[0];
    if (sobe) {
      await move(
        t,
        RAMP.map((p) => w(i, p)),
        2.5,
      );
      if (!(await changeFloor(k))) {
        J.pos.y = J.y;
        [J.pos.x, J.pos.z] = local(i, 0.575, 2.1);
        return;
      }
      const e = acha();
      [J.pos.x, J.pos.z] = local(e, -0.575, 1.8);
      J.pos.y = J.y;
      await move(t, [w(e, [-0.575, 2.12, 0])], 1.8);
    } else {
      await move(t, [w(i, [-0.575, 1.85, 0])], 1.8);
      if (!(await changeFloor(k))) return;
      const e = acha();
      const v = [...RAMP].reverse();
      J.pos.set(...w(e, v[0]));
      await move(
        t,
        v.slice(1).map((p) => w(e, p)),
        2.7,
      );
      await move(t, [w(e, [0.575, 2.12, 0])], 2);
    }
    if (!J.mapa.livre(J.pos.x, J.pos.z)) releasePlayer();
  });
}
function elevatorDoor(i) {
  const g = quadroDe(i),
    f = [-1, 1].map((s) => {
      const o = new T.Mesh(
        new T.BoxGeometry(0.49, 2.06, 0.02),
        material(i.o.materiais?.porta || 'aco'),
      );
      o.position.set(s * 0.248, 1.04, i.P / 2 + 0.012);
      g.add(o);
      return [o, s];
    }),
    v = new T.Mesh(new T.PlaneGeometry(1, 2.08), new T.MeshBasicMaterial({ color: '#f3dfb4' }));
  v.position.set(0, 1.05, i.P / 2 + 0.002);
  g.add(v);
  S.windowLighting.enableMeshes(g);
  const e = {
    g,
    i,
    u: 0,
    alvo: 0,
    t: 0,
    k: Symbol('elevador'),
    passo(t, dt) {
      e.u += Math.sign(e.alvo - e.u) * Math.min(Math.abs(e.alvo - e.u), dt * 1.9);
      for (const [o, s] of f) {
        o.scale.x = 1 - e.u * 0.86;
        o.position.x = s * (0.248 + e.u * 0.21);
      }
    },
    fim() {
      J.camada.remove(g);
      g.traverse((o) => {
        if (o.isMesh) o.geometry.dispose();
      });
      J.efeitos.delete(e.k);
    },
  };
  J.efeitos.set(e.k, e);
  return e;
}
function takeElevator(i, k) {
  const D = S.dentro;
  fechaPainel();
  if (k === D.k) return;
  const prewarmed = J.mobile ? c.antecipa(D.id, k) : null;
  return runTask(async (t) => {
    const [px, pz] = local(i, 0, 1.3),
      r = routeTo(px, pz);
    if (!r) return diz('Não dá para chegar no elevador.');
    await walkRoute(t, r);
    J.preso = true;
    t.sai.push(() => {
      showFloor(null);
      J.preso = false;
      J.sumido = false;
      J.p.g.visible = true;
      J.yFixo = null;
    });
    t.ocupa = {};
    const pronto = prewarmed || c.antecipa(D.id, k);
    J.rumo = i.t + PI;
    let e = elevatorDoor(i);
    nota(1047, 0, 0.5, 0.14, 'sine');
    nota(784, 0.18, 0.6, 0.14, 'sine');
    e.alvo = 1;
    await wait(t, 0.55);
    const [ax, az] = local(i, 0, 0.35);
    await move(t, [[ax, J.y, az]], 1.9);
    J.sumido = true;
    J.p.g.visible = false;
    e.alvo = 0;
    await wait(t, 0.55);
    const n = Math.abs(k - D.k),
      tempo = Math.min(2.6, 0.7 + n * 0.12),
      t0 = J.t,
      de = D.k;
    while (J.t - t0 < tempo) {
      const u = (J.t - t0) / tempo;
      showFloor(Math.round(de + (k - de) * u), k > de);
      chiado(0.1, 130, 0.06);
      await wait(t, 0.08);
    }
    showFloor(k, k > de);
    await pronto;
    const abriu = await changeFloor(k);
    showFloor(null);
    if (!abriu) {
      [J.pos.x, J.pos.z] = local(i, 0, 1.3);
      return;
    }
    const q = J.infos
      .filter((x) => x.acao === 'elevador')
      .sort((a, b) => Math.hypot(a.X - i.X, a.Z - i.Z) - Math.hypot(b.X - i.X, b.Z - i.Z))[0];
    [J.pos.x, J.pos.z] = local(q, 0, 0.35);
    J.pos.y = J.y;
    e = elevatorDoor(q);
    e.alvo = 1;
    nota(1319, 0, 0.6, 0.14, 'sine');
    await wait(t, 0.5);
    J.sumido = false;
    J.p.g.visible = true;
    const [bx, bz] = local(q, 0, 1.35);
    await move(t, [[bx, J.y, bz]], 1.9);
    e.alvo = 0;
    setTimeout(() => J.vivo && J.efeitos.has(e.k) && e.fim(), 1200);
    if (!J.mapa.livre(J.pos.x, J.pos.z)) releasePlayer();
  });
}
function openElevatorPanel(i) {
  const building = S.dentro;
  J.elevador = i;
  showElevatorPanel(
    building.n,
    building.k,
    (k) => c.nomeAndar(k),
    (k) => takeElevator(i, k),
  );
}
function openStairsPanel(i) {
  const { k, n } = S.dentro;
  showStairPanel(k < n - 1, k > 0, (up) => takeStairs(i, up));
}

/* ---------- Picking and input dispatch ---------- */
const pointer = new T.Vector2(),
  aimRay = new T.Raycaster(),
  hit = new T.Vector3(),
  fixtureRay = new T.Ray();
function pickAt(x, y, includeCeiling = false) {
  return pickInBounds(x, y, S.canvas.getBoundingClientRect(), includeCeiling);
}
function pickInBounds(x, y, r, includeCeiling) {
  pointer.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
  aimRay.setFromCamera(pointer, S.cam);
  const o = aimRay.ray.origin;
  const l = [];
  const testa = (i, folga) => {
    let m = 1e9,
      p;
    for (const b of i.caixas) {
      const q = folga ? b.clone().expandByScalar(folga) : b;
      if (aimRay.ray.intersectBox(q, hit)) {
        const d = hit.distanceTo(o);
        if (d < m) {
          m = d;
          p = hit.clone();
        }
      }
    }
    if (p) l.push({ i, m, p });
  };
  const w = pickWall();
  if (S.dentro?.aberto && J.infos.length && J.andar) {
    for (const i of J.infos)
      if (
        J.vistos?.has(i.o.id) &&
        !J.some?.has(floorMesh()?.userData.donos.get(i.o.id)) &&
        !/^(porta|passagem|janela)/.test(i.o.modulo) &&
        !(MODULOS[i.o.modulo].livre && MODULOS[i.o.modulo].apoio === 'piso')
      )
        testa(i, i.o.sobre || i.H < 0.3 ? 0.03 : 0);
  }
  if (!S.dentro?.k) {
    for (const i of J.ru) testa(i);
    for (const b of J.bolas) testa(b);
  }
  // Test bounding boxes first, then exact geometry so the player can click through openings.
  l.sort((a, b) => a.m - b.m);
  if (w) {
    const n = l.findIndex((q) => q.m > w.d + 0.12);
    if (n >= 0) l.length = n;
  }
  let a = null,
    m = 1e9;
  for (const q of l) {
    if (q.m > m) break;
    const d = q.i.o ? insideShape(q.i) : q.m;
    if (d < m) {
      m = d;
      a = q;
    }
  }
  if (includeCeiling) {
    const fixture = pickCeilingFixture(Math.min(m, w?.d ?? Infinity));
    if (fixture) return { i: fixture, x: fixture.X, z: fixture.Z };
  }
  a ||= l.find((q) => q.i.acao !== 'escada');
  return a && a.i.acao !== 'nada' ? { i: a.i, x: a.p.x, z: a.p.z } : null;
}

function pickCeilingFixture(maxDistance) {
  const mesh = floorMesh();
  const ceiling = mesh?.userData.teto;
  if (!mesh?.visible || !ceiling?.visible || !J.iluminacao) return null;

  // Ground-floor meshes and collision boxes use different vertical origins.
  const offsetY = mesh.position.y - J.andar.y;
  fixtureRay.copy(aimRay.ray);
  fixtureRay.origin.y -= offsetY;
  const candidates = [];
  for (const circuit of J.iluminacao.salas.values())
    for (const fixture of circuit.teto)
      if (
        fixture.o &&
        isCeilingLight(fixture.o) &&
        fixture.caixas.some((box) => fixtureRay.intersectsBox(box))
      )
        candidates.push(fixture);
  if (!candidates.length) return null;

  for (const intersection of aimRay.intersectObject(ceiling, true)) {
    if (intersection.distance >= maxDistance) break;
    let object = intersection.object;
    while (object !== ceiling && object.visible) object = object.parent;
    if (object !== ceiling) continue;
    hit.copy(intersection.point);
    hit.y -= offsetY;
    const fixture = candidates.find((item) => item.caixas.some((box) => box.containsPoint(hit)));
    if (fixture) return fixture;
  }
  return null;
}
const pickWall = () =>
  S.dentro?.aberto && J.andar && modoParede() !== 'cortadas'
    ? floorMesh()?.userData.muros?.acerta(aimRay.ray)
    : null;
// Pick a ground point or the base of the wall in front of it.
function pickGround(x, y) {
  const r = S.canvas.getBoundingClientRect();
  pointer.set(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2);
  aimRay.setFromCamera(pointer, S.cam);
  const p = new T.Vector3(),
    no = aimRay.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -J.pos.y), p),
    w = pickWall();
  if (w && (!no || p.distanceTo(aimRay.ray.origin) > w.d)) return p.set(w.x, J.pos.y, w.z);
  return no;
}
function pickTower(ground) {
  if (S.dentro) return null;
  let distance = ground ? ground.distanceTo(aimRay.ray.origin) - 0.5 : Infinity;
  let tower = null;
  for (const id of J.entradas.keys()) {
    const building = S.predios.get(id);
    if (!building?.visible) continue;
    const meshes = [];
    building.traverseVisible((object) => {
      if (object.isMesh) meshes.push(object);
    });
    const intersection = aimRay.intersectObjects(meshes, false)[0];
    if (intersection && intersection.distance < distance) {
      distance = intersection.distance;
      tower = id;
    }
  }
  return tower;
}

function enterTower(id) {
  if (J.preso || J.viajando || S.dentro) return;
  const entrance = J.entradas.get(id);
  if (!entrance) return;
  const route = routeTo(entrance.x, entrance.z);
  if (!route) return diz('Não achei caminho até lá.');
  c.antecipa(id, 0);
  markGround(entrance.x, entrance.z);
  return runTask(async (task) => {
    await walkRoute(task, route);
    // The neighborhood switches to the tower's local frame as the player approaches it.
    for (let i = 0; i < 40 && !J.terreos.has(id); i++) await wait(task, 0.1);
    const floor = J.terreos.get(id);
    const door = J.entradas.get(id);
    if (!floor || !door || Math.hypot(door.x - J.pos.x, door.z - J.pos.z) > 6) {
      return diz('Não achei caminho até a entrada.');
    }
    const rooms = floor.salas
      .map(({ r: [left, top, right, bottom] }) => [(left + right) / 2, (top + bottom) / 2])
      .sort(
        ([ax, az], [bx, bz]) =>
          Math.hypot(ax - door.x, az - door.z) - Math.hypot(bx - door.x, bz - door.z),
      );
    for (const [x, z] of rooms) {
      const inside = routeTo(x, z);
      if (!inside?.length) continue;
      const [endX, endZ] = inside.at(-1);
      if (!floor.salas.some(({ r }) => naCaixa(endX, endZ, r))) continue;
      await walkRoute(task, inside);
      // Keep the entry task pending until the ground floor and its interaction objects mount.
      for (let i = 0; i < 40 && !(J.andar && S.dentro?.id === id); i++) await wait(task, 0.1);
      if (J.andar && S.dentro?.id === id) return;
      break;
    }
    diz('Não achei caminho até a entrada.');
  });
}
const objectLabel = (i) =>
  i.rua
    ? STREET_LABELS[i.rua]
    : [
        MODULOS[i.o.modulo].nome,
        i.acao === 'elevador'
          ? 'Escolher o andar'
          : i.acao === 'escada'
            ? 'Subir ou descer'
            : ACOES[i.acao].rot(
                i.acao === 'interruptor' ? roomCircuit(i.o.sala)?.nivel : !!activeEffect(i),
              ),
      ];
let brilho;
function highlight(i) {
  if (J.real?.i === i) return;
  if (J.real) {
    S.cena.remove(J.real.g);
    J.real.g.traverse((o) => o.isLineSegments && o.geometry.dispose());
  }
  J.real = null;
  if (!i) return;
  brilho ||= new T.MeshBasicMaterial({
    color: '#8deff0',
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -200,
  });
  const g = new T.Group();
  if (i.o) {
    const n = copyObject(i).clone();
    n.traverse((o) => {
      if (o.isMesh) {
        o.material = brilho;
        o.castShadow = false;
        o.renderOrder = 5;
      }
    });
    g.add(n);
    g.position.set(i.X, i.Y, i.Z);
    g.rotation.y = i.t;
  } else {
    const b = i.caixas[0],
      s = b.getSize(new T.Vector3()),
      n = new T.LineSegments(
        new T.EdgesGeometry(new T.BoxGeometry(s.x + 0.1, s.y + 0.05, s.z + 0.1)),
        new T.LineBasicMaterial({ color: '#8deff0' }),
      );
    b.getCenter(g.position);
    g.add(n);
  }
  S.cena.add(g);
  J.real = { i, g, inicio: J.t };
}
function updatePointer() {
  const d = $('jdica');
  let i = null;
  let bounds;
  if (J.mouse && !J.preso) {
    bounds = J.pointerBounds ??= S.canvas.getBoundingClientRect();
    i = pickInBounds(J.mouse[0], J.mouse[1], bounds, false)?.i || null;
  }
  highlight(i);
  const hidden = !i;
  if (d.hidden !== hidden) {
    d.hidden = hidden;
    S.canvas.style.cursor = i ? 'pointer' : '';
  }
  if (!i) return;

  const [name, action] = objectLabel(i);
  if (name !== J.pointerName || action !== J.pointerAction) {
    d.replaceChildren(el('b', { textContent: action }), ' ' + name);
    J.pointerName = name;
    J.pointerAction = action;
  }
  const x = Math.min(bounds.width - 90, Math.max(90, J.mouse[0] - bounds.left));
  const y = Math.max(30, J.mouse[1] - bounds.top - 26);
  if (x !== J.pointerX) d.style.left = (J.pointerX = x) + 'px';
  if (y !== J.pointerY) d.style.top = (J.pointerY = y) + 'px';
}
const interact = (i, x, z) => (i.rua ? useStreetObject(i) : useObject(i, x, z));
// Find the nearest object for the Space shortcut.
function closestTarget() {
  const { x, z } = J.pos;
  const sin = Math.sin(J.rumo);
  const cos = Math.cos(J.rumo);
  let bestDistance = 1.3;
  let best = null;
  for (let group = S.dentro?.aberto ? 0 : 1; group < (S.dentro?.k ? 1 : 3); group++) {
    const objects = group === 0 ? J.infos : group === 1 ? J.ru : J.bolas;
    for (const i of objects) {
      if (group === 0 && (!J.vistos.has(i.o.id) || i.acao === 'nada' || i.acao === 'olha'))
        continue;
      const b = i.caixas[0];
      const dx = Math.max(b.min.x - x, 0, x - b.max.x);
      const dz = Math.max(b.min.z - z, 0, z - b.max.z);
      const cx = (b.min.x + b.max.x) / 2 - x;
      const cz = (b.min.z + b.max.z) / 2 - z;
      const d = Math.hypot(dx, dz) + 0.35 * (1 - (cx * sin + cz * cos) / (Math.hypot(cx, cz) || 1));
      if (d < bestDistance && !(i.o && wallAt(x, z, b))) {
        bestDistance = d;
        best = i;
      }
    }
  }
  return best;
}
function setupInput() {
  const unbind = bindGameInput(J, S, {
    mobile: J.mobile && {
      dismiss: () => J.mobile.fecha(),
      tap(x, y) {
        if (J.preso || J.viajando) return;
        chiado(0.03, 1500, 0.05);
        J.mobile.tocou('toque');
        const target = pickAt(x, y, true);
        if (target) return interact(target.i, target.x, target.z);
        const point = pickGround(x, y);
        const tower = pickTower(point);
        if (tower) return enterTower(tower);
        selectGround(point);
      },
      follow(x, y) {
        if (J.preso || J.viajando) return;
        if (!J.guia) J.mobile.tocou('segura');
        J.guia = [x, y];
      },
      release: () => {
        J.guia = null;
      },
      zoom(factor) {
        const zoom = S.dentro?.k || J.sala ? 'zoomDentro' : 'zoomFora';
        J[zoom] = T.MathUtils.clamp(J[zoom] * factor, 0.55, 2.2);
        S.sujo = true;
      },
      rotate: rotateView,
    },
    closePanel: fechaPainel,
    hideHelp,
    toggleCamera: J.mobile ? undefined : toggleCamera,
    rotateCamera: rotateView,
    toggleNight: isNight,
    toggleLight: () => toggleCeilingLight(),
    toggleAudio: calar,
    cycleWalls: () => diz('Paredes: ' + proximaParede()),
    toggleMap: toggleMap,
    interrupt: interruptTask,
    nearestTarget: closestTarget,
    interact: interact,
    noNearbyTarget: () => diz('Nada para usar aqui perto.'),
    isPanelOpen: () => !$('jpainel').hidden,
    isMapOpen: () => $('jmapao')?.hidden === false,
    isHelpOpen: () => !$('jajuda').hidden,
    end: endSession,
    selectPoint(x, y) {
      const target = pickAt(x, y, true);
      if (target) return interact(target.i, target.x, target.z);
      selectGround(pickGround(x, y));
    },
  });
  if (J.mobile) return unbind;

  const game = J;
  const invalidatePointerBounds = () => {
    game.pointerBounds = null;
  };
  const observer = new ResizeObserver(invalidatePointerBounds);
  observer.observe(S.canvas);
  window.addEventListener('resize', invalidatePointerBounds);
  window.addEventListener('scroll', invalidatePointerBounds, true);
  return () => {
    unbind();
    observer.disconnect();
    window.removeEventListener('resize', invalidatePointerBounds);
    window.removeEventListener('scroll', invalidatePointerBounds, true);
  };
}
function selectGround(point) {
  if (!point) return;
  const route = routeTo(point.x, point.z);
  if (route?.length) {
    markGround(...route.at(-1));
    runTask((task) => walkRoute(task, route));
  } else if (!route) diz('Não dá para chegar aí.');
}
function rotateView(k) {
  if (J.vista) {
    J.vista.destino += (k * PI) / 2;
    return;
  }
  c.giraVista(k);
}
const isNight = () => {
    c.anoitece(!S.noite);
    if (J.mobile) J.mobile.estado?.();
    else $('jnoite').textContent = S.noite ? 'Dia' : 'Noite';
  },
  calar = () => {
    mudo(som.ligado);
    if (J.mobile) J.mobile.estado?.();
    else $('jsom').textContent = som.ligado ? 'Som ligado' : 'Som desligado';
  };
function roomCircuit(id = J.sala?.id) {
  return S.dentro ? J.iluminacao?.salas.get(id) : undefined;
}
function rememberLightMode(mode) {
  if (mode === J.lightMode) return;
  J.lightMode = mode;
  try {
    localStorage.setItem(LIGHT_MODE_STORAGE_KEY, mode);
  } catch {
    // The current session can still use the selected mode.
  }
}
function setLightLevel(c, nivel) {
  rememberLightMode('manual');
  if (J.iluminacao.muda(c, nivel)) J.roomLightsChanged = true;
  S.sujo = true;
  updateLocationLabel();
  nota(1400, 0, 0.04, 0.08, 'square');
}
function lightMode(mode) {
  if (isLightMode(mode) && mode !== J.lightMode) {
    rememberLightMode(mode);
    if (J.iluminacao?.setMode(mode)) J.roomLightsChanged = true;
    S.sujo = true;
    updateLocationLabel();
  }
  return J.lightMode;
}
function toggleCeilingLight(id) {
  const c = roomCircuit(id);
  if (!c) return;
  setLightLevel(c, c.nivel ? 0 : 1);
  diz(c.sala.nome + (c.nivel ? ' · Luz acesa' : ' · Luz apagada'));
}
function openLightingPanel(id) {
  const current = roomCircuit(id);
  if (current) showLightingPanel(apartmentCircuits(J.iluminacao.salas, current), setLightLevel);
}
function markGround(x, z) {
  const m = new T.Mesh(
    new T.RingGeometry(0.12, 0.17, 28),
    new T.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthTest: false }),
  );
  m.rotation.x = -PI / 2;
  m.position.set(x, J.pos.y + 0.03, z);
  m.renderOrder = 4;
  S.cena.add(m);
  const t0 = J.t;
  (J.marcas ||= []).push(() => {
    const u = (J.t - t0) / 0.6;
    if (u >= 1) {
      S.cena.remove(m);
      m.geometry.dispose();
      m.material.dispose();
      return true;
    }
    m.scale.setScalar(spring(u * 2, 0.8) + (reducedMotion.matches ? 0 : u * 0.8));
    m.material.opacity = 1 - u;
  });
}

/* ---------- HUD presentation ---------- */
const showNotice = (text) => {
  $('qaviso').textContent = text;
};
function updateLocationLabel() {
  if (J.mobile) {
    const D = J.andar && S.dentro;
    const room = J.sala;
    if (!D) J.mobile.lugar('Na rua');
    else {
      const apartment = room?.ap ? `Apto ${D.k}${String(room.ap).padStart(2, '0')}, ` : '';
      J.mobile.lugar(D.B.nome, c.nomeAndar(D.k), room && apartment + room.nome);
    }
    const circuit = roomCircuit();
    const level = !!circuit?.nivel;
    const mode = J.lightMode;
    if (level !== J.mobileRoomLight || mode !== J.mobileRoomLightMode) {
      J.mobileRoomLight = level;
      J.mobileRoomLightMode = mode;
      J.mobile.estado?.();
    }
    return;
  }
  showLocation(
    J.andar && S.dentro,
    (k) => c.nomeAndar(k),
    J.sala,
    J.iluminacao ? (roomCircuit()?.nivel ?? 0) : undefined,
  );
}
function hudState() {
  return {
    noite: !!S.noite,
    som: som.ligado,
    sala: !!(J.sala && S.dentro),
    luz: !!roomCircuit()?.nivel,
    lightMode: lightMode(),
  };
}
function showHud(visible) {
  if (J.mobile) {
    document.body.classList.add('jogando');
    J.mobile.monta({
      noite: isNight,
      som: calar,
      luz: () => toggleCeilingLight(),
      lightMode,
      gira: () => rotateView(1),
      mapa: () => toggleMap(),
      estado: hudState,
      fechaPainel() {
        const panelOpen = !$('jpainel').hidden;
        const mapOpen = $('jmapao')?.hidden === false;
        if (panelOpen) fechaPainel();
        if (mapOpen) toggleMap(false);
        return panelOpen || mapOpen;
      },
    });
    return;
  }
  setHudVisible(visible, J.guarda.nomes, {
    hasNeighborhood: !!S.bairro,
    soundEnabled: som.ligado,
    toggleCamera: toggleCamera,
    toggleNight: isNight,
    toggleLight: () => toggleCeilingLight(),
    lightMode,
    estado: hudState,
    openLighting: () => openLightingPanel(),
    toggleAudio: calar,
  });
}
function mobileAction() {
  if (J.preso || J.viajando || J.guia) return null;
  if (J.tarefa) return J.tarefa.ocupa ? { texto: 'Levantar', faz: interruptTask } : null;
  if (!S.dentro) {
    let entrance;
    let distance = 4;
    for (const candidate of J.entradas.values()) {
      const d = Math.hypot(candidate.x - J.pos.x, candidate.z - J.pos.z);
      if (d >= distance) continue;
      entrance = candidate;
      distance = d;
    }
    if (entrance)
      return { texto: 'Entrar', nome: entrance.nome, faz: () => enterTower(entrance.id) };
  }
  const target = closestTarget();
  if (!target) return null;
  const [nome, texto] = objectLabel(target);
  return { texto, nome, faz: () => interact(target) };
}
const signProjection = new T.Vector3();
const compareSigns = (a, b) => a.distance - b.distance || a.order - b.order;
function updateSigns(w, h) {
  const cx = $('jnomes');
  if (S.dentro) {
    if (!cx.hidden) cx.hidden = true;
    return;
  }
  if (cx.hidden) cx.hidden = false;
  const buttons = J.signButtons;
  if (cx.v !== J.entradasV) {
    cx.v = J.entradasV;
    buttons.length = 0;
    for (const e of J.entradas.values()) {
      const b = el('button', { type: 'button', textContent: e.nome });
      b.e = e;
      b.onclick = () => {
        b.blur();
        if (J.mobile) {
          if (J.mobile.fecha()) return;
          return enterTower(e.id);
        }
        const r = routeTo(e.x, e.z);
        if (r) runTask((t) => walkRoute(t, r));
        else diz('Não achei caminho até lá.');
      };
      buttons.push({ button: b, order: buttons.length });
    }
    cx.replaceChildren(...buttons.map((sign) => sign.button));
    J.signPlayerX = undefined;
  }
  const { x: playerX, z: playerZ } = J.pos;
  if (J.signPlayerX !== playerX || J.signPlayerZ !== playerZ) {
    J.signPlayerX = playerX;
    J.signPlayerZ = playerZ;
    for (const sign of buttons) {
      const b = sign.button;
      sign.distance = Math.hypot(b.e.x - playerX, b.e.z - playerZ);
      const meters = Math.round(sign.distance);
      if (sign.meters !== meters) {
        sign.meters = meters;
        b.title = meters + ' m';
      }
    }
    buttons.sort(compareSigns);
  }
  const visible = J.visibleSigns;
  visible.length = 0;
  let edgeCount = 0;
  const helpOpen = !$('jajuda').hidden;
  for (const sign of buttons) {
    const b = sign.button;
    // Clamp off-screen markers to the screen edge.
    const v = signProjection.set(b.e.x, 2.5, b.e.z).project(S.cam),
      X = ((v.x + 1) / 2) * w,
      Y = ((1 - v.y) / 2) * h,
      l = 74,
      k = Math.min(
        1,
        (w / 2 - l) / Math.abs(X - w / 2 || 1),
        Y > h / 2 ? (h / 2 - 78) / (Y - h / 2 || 1) : (h / 2 - 96) / (h / 2 - Y || 1),
      ),
      x = w / 2 + (X - w / 2) * k,
      y = h / 2 + (Y - h / 2) * k,
      borda = k < 1;
    let hidden =
      v.z < -1 ||
      v.z > 1 ||
      (borda && S.bairro && (J.mobile ? visible.length > 0 : edgeCount > 4)) ||
      (J.mobile && visible.length > 2) ||
      (helpOpen && x < 340);
    if (!hidden) {
      for (const previous of visible) {
        if (Math.abs(previous.x - x) < 150 && Math.abs(previous.y - y) < 34) {
          hidden = true;
          break;
        }
      }
    }
    if (b.hidden !== hidden) b.hidden = hidden;
    if (sign.edge !== borda) {
      sign.edge = borda;
      b.classList.toggle('longe', borda);
    }
    if (!hidden) {
      sign.x = x;
      sign.y = y;
      visible.push(sign);
      if (borda) edgeCount++;
    }
    const left = Math.round(x * 2) / 2;
    const top = Math.round(y * 2) / 2;
    if (sign.left !== left || sign.top !== top) {
      sign.left = left;
      sign.top = top;
      b.style.translate = `${left}px ${top}px`;
    }
  }
}

/* ---------- Camera and cutaways ---------- */
const reducedMotion = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') || {};
function spring(u, amplitude) {
  return reducedMotion.matches || u >= 1 ? 1 : 1 - amplitude * Math.exp(-6 * u) * Math.cos(11 * u);
}
function splash(forca) {
  J.proximo = J.t + 0.48;
  S.fx?.emite?.('respingo', { ...J.pos, y: 0, forca });
}
function toggleCamera() {
  J.toque = null;
  if (J.vista) {
    const k = J.vista.quarto - S.quarto;
    J.vista = null;
    S.cam = J.iso;
    if (k) c.giraVista(k);
    S.az = PI / 4 + (S.quarto * PI) / 2;
    clipBuildings();
  } else {
    for (const id of [...J.cortados]) restoreBuilding(id);
    const az = J.rumo - PI + 0.12;
    J.vista = {
      az,
      destino: az,
      quarto: S.quarto,
      el: 0.38,
      inclina: 0.38,
      zoom: 1,
      avanco: new T.Vector3(),
    };
    S.cam = new T.PerspectiveCamera(55, 1, 0.035, 500);
  }
  $('jcamera').ariaPressed = String(!!J.vista);
  $('jajuda').hidden = true;
  S.sujo = true;
}
// Intersect the camera arm with floor plan edges. Retract immediately and extend gradually.
const CAMERA_MARGIN = 0.15;
const CAMERA_BUILDING_RANGE = 40;
// Allow for rounding in the world-space prefilter before testing in the local frame.
const CAMERA_BOUNDS_PADDING = 0.001;
const cameraRay = { dx: 0, dz: 0, rise: 0, limit: 0 };
function cameraEdge(a, b, e, f, top) {
  const { x, y, z } = J.pos;
  const { dx, dz, rise, limit } = cameraRay;
  const u = e - a,
    v = f - b,
    det = dx * v - dz * u;
  if (Math.abs(det) < 1e-7) return;
  const d = ((a - x) * v - (b - z) * u) / det;
  if (d < 0 || d > limit + CAMERA_MARGIN || y + 1 + d * rise > top) return;
  const t = ((a - x) * dz - (b - z) * dx) / det;
  if (t >= 0 && t <= 1) cameraRay.limit = Math.min(limit, Math.max(0.06, d - CAMERA_MARGIN));
}
function cameraBox(a, b, e, f, h) {
  cameraEdge(a, b, e, b, h);
  cameraEdge(e, b, e, f, h);
  cameraEdge(e, f, a, f, h);
  cameraEdge(a, f, a, b, h);
}
function cameraObstacleBounds(o) {
  const [a, b, e, f, w] = o.d;
  if (o.t === 'circulo') {
    // The collision square is axis-aligned in the local frame and may rotate in world space.
    const radius = e * Math.SQRT2;
    return { left: a - radius, right: a + radius, bottom: b - radius, top: b + radius };
  }
  const halfWidth = o.t === 'barra' ? w / 2 : 0;
  return {
    left: Math.min(a, e) - halfWidth,
    right: Math.max(a, e) + halfWidth,
    bottom: Math.min(b, f) - halfWidth,
    top: Math.max(b, f) + halfWidth,
  };
}
function unobstructedDistance(dx, dz, subida, limite) {
  cameraRay.dx = dx;
  cameraRay.dz = dz;
  cameraRay.rise = subida;
  cameraRay.limit = limite;
  if (J.andar && S.dentro) for (const { r } of J.andar.salas) cameraBox(...r, J.y + 2.8);
  if (S.dentro?.k) return cameraRay.limit;

  const frame = S.quadro;
  const solids = S.solidos;
  if (J.cameraFrame !== frame || !J.cameraBuildings) {
    J.cameraFrame = frame;
    J.cameraBuildings = new WeakMap();
    J.cameraSolids = null;
  }
  if (J.cameraSolids !== solids) {
    J.cameraSolids = solids;
    J.cameraObstacles = new WeakMap();
  }
  const { x, z } = J.pos;
  const cos = frame ? Math.cos(frame.a) : 1;
  const sin = frame ? Math.sin(frame.a) : 0;
  const worldX = (frame?.x || 0) + x * cos + z * sin;
  const worldY = (frame?.y || 0) + x * sin - z * cos;
  const buildingCache = J.cameraBuildings;
  for (const g of S.predios.values()) {
    const { id, centro: center, topo: h } = g.userData;
    if (id === S.dentro?.id) continue;
    const range = cameraRay.limit + CAMERA_BUILDING_RANGE;
    if (Math.hypot(center[0] - worldX, center[1] - worldY) > range + CAMERA_BOUNDS_PADDING)
      continue;
    let building = buildingCache.get(g);
    if (!building) {
      building = { center: c.noQuadro(center), polygon: null };
      buildingCache.set(g, building);
    }
    const [cx, cy] = building.center;
    if (Math.hypot(cx - x, cy + z) > range) continue;
    const p = (building.polygon ??= c.formaDe(c.achaB(id)).map((q) => c.noQuadro(q)));
    for (let i = 0; i < p.length; i++) {
      const [a, b] = p[i];
      const [e, f] = p[(i + 1) % p.length];
      cameraEdge(a, -b, e, -f, h);
    }
  }
  const obstacleCache = J.cameraObstacles;
  for (const o of solids) {
    const h = cameraHeights[o.que];
    if (!h || !o.d) continue;
    let obstacle = obstacleCache.get(o);
    if (!obstacle) {
      obstacle = cameraObstacleBounds(o);
      obstacleCache.set(o, obstacle);
    }
    const reach = cameraRay.limit + CAMERA_MARGIN + CAMERA_BOUNDS_PADDING;
    if (
      worldX < obstacle.left - reach ||
      worldX > obstacle.right + reach ||
      worldY < obstacle.bottom - reach ||
      worldY > obstacle.top + reach
    )
      continue;
    const s = (obstacle.shape ??= transformObstacle(o, frame?.B || null, null));
    if (!s.d) continue;
    const [a, b, e, f, w] = s.d;
    if (s.t === 'caixa') cameraBox(a, -f, e, -b, h);
    else if (s.t === 'circulo') cameraBox(a - e, -b - e, a + e, -b + e, h);
    else {
      const k = w / (2 * Math.hypot(e - a, f - b)),
        u = (f - b) * k,
        v = (e - a) * k;
      cameraEdge(a + u, -b + v, e + u, -f + v, h);
      cameraEdge(a - u, -b - v, e - u, -f - v, h);
      cameraEdge(a - u, -b - v, a + u, -b + v, h);
      cameraEdge(e - u, -f - v, e + u, -f + v, h);
    }
  }
  return cameraRay.limit;
}
const cameraHeights = {
  arvore: 8,
  poste: 8,
  guarita: 3,
  trave: 2.5,
  alambrado: 4,
  cerca: 2,
  carro: 1.65,
  escorregador: 2.9,
  balanco: 2.6,
};
const cameraSize = new T.Vector2();
const cameraTarget = new T.Vector3();
function thirdPersonCamera(w, h) {
  const V = J.vista,
    { cam } = S,
    P = J.pos,
    dt = J.dt || 0.016;
  V.az = T.MathUtils.damp(V.az, V.destino, 16, dt);
  V.el = T.MathUtils.damp(V.el, V.inclina, 14, dt);
  const q = (V.az - PI / 4) / (PI / 2);
  if (S.dentro?.aberto && Math.abs(q - S.quarto) > 0.56) c.giraVista(Math.round(q) - S.quarto);
  S.az = V.az;
  const dx = Math.sin(V.az),
    dz = Math.cos(V.az),
    d = (J.sala || S.dentro?.k ? 2.8 : 4.5) * V.zoom;
  const livre = unobstructedDistance(dx, dz, Math.tan(V.el), d * Math.cos(V.el));
  V.raio = Math.min(livre, T.MathUtils.damp(V.raio ?? livre, livre, 6, dt));
  const r = V.raio,
    altura = Math.max(r * Math.tan(V.el), Math.min(1.55, 2 - r * 0.48));
  V.y = T.MathUtils.damp(V.y ?? P.y, P.y, 12, dt);
  cam.position.set(P.x + dx * r, V.y + 1 + altura, P.z + dz * r);
  const k = Math.min(1, r / 2.8),
    frente = Math.min(1, J.vel / RUN_SPEED) * 0.5 * k;
  V.avanco.lerp(
    cameraTarget.set(Math.sin(J.rumo) * frente, 0, Math.cos(J.rumo) * frente),
    1 - Math.exp(-dt * 7),
  );
  cam.lookAt(
    cameraTarget.set(P.x, V.y + 0.93 + 0.5 * k, P.z).addScaledVector(V.avanco, Math.min(1, r)),
  );
  cam.aspect = w / (h || 1);
  cam.fov = T.MathUtils.damp(
    cam.fov,
    55 + 9 * T.MathUtils.clamp((J.vel - WALK_SPEED) / (RUN_SPEED - WALK_SPEED), 0, 1),
    6,
    dt,
  );
  cam.updateProjectionMatrix();
  cam.projectionMatrix.elements[8] = 0.29 * k;
  cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
}
function updateCamera() {
  // The frame has already updated the renderer's logical size from the canvas.
  const { x: w, y: h } = S.render.getSize(cameraSize);
  if (J.vista) thirdPersonCamera(w, h);
  else isometricCamera(w || 1, h || 1);
  const t = J.t - J.impacto,
    cam = S.cam;
  if (!reducedMotion.matches && t < 0.3) {
    const a = (J.vista ? 0.027 : 0.065) * Math.exp(-12 * t);
    cam.translateX(a * (Math.sin(127 * t) + 0.5 * Math.cos(87 * t)));
    cam.translateY(a * Math.cos(103 * t));
  }
  cam.updateMatrixWorld();
  updateStreetLampVisibility(cam);
  updateSigns(w, h);
}
function isometricCamera(w, h) {
  const { cam, az } = S,
    casa = J.sala || S.dentro?.k,
    e = Math.atan(1 / Math.SQRT2),
    alt =
      (casa ? 8.5 / J.zoomDentro : 16 / J.zoomFora) *
      Math.max(1, ((0.62 * h) / w) * 1.6) *
      (J.mobile ? 0.92 : 1);
  J.alt = J.alt ? J.alt + (alt - J.alt) * 0.09 : alt;
  const u = J.alt / h;
  cam.left = (-w * u) / 2;
  cam.right = (w * u) / 2;
  cam.top = J.alt / 2;
  cam.bottom = -J.alt / 2;
  cam.position.set(
    J.alvoCam.x + Math.sin(az) * Math.cos(e) * 260,
    J.alvoCam.y + Math.sin(e) * 260,
    J.alvoCam.z + Math.cos(az) * Math.cos(e) * 260,
  );
  cam.lookAt(J.alvoCam);
  cam.updateProjectionMatrix();
}
function restoreBuilding(id) {
  J.cortados.delete(id);
  const g = S.predios.get(id);
  if (g && S.dentro?.id !== id) g.visible = true;
}
// Hide buildings between the camera and the player outdoors. Indoors, hide houses in front of the active building and use the selected wall mode.
function clipBuildings() {
  const az = PI / 4 + (S.quarto * PI) / 2,
    f = [Math.sin(az), Math.cos(az)],
    tapa = new Set(),
    casas = new Map(),
    D = S.dentro,
    [mx, my] = c.doQuadro(D ? D.centro : [J.pos.x, -J.pos.z]),
    [fx, fy] = c.doQuadro(
      D ? [D.centro[0] + f[0], D.centro[1] - f[1]] : [J.pos.x + f[0], -(J.pos.z + f[1])],
    ),
    dx = fx - mx,
    dy = fy - my,
    na = (p, alto) => {
      for (const l of [-5, -2.5, 0, 2.5, 5])
        for (let d = 0; d < alto * 1.42; d += 0.8)
          if (pointInPolygon(mx + dx * d + dy * l, my + dy * d - dx * l, p)) return true;
      return false;
    };
  if (!D)
    for (const [id, g] of S.predios) {
      const [x, y] = g.userData.centro,
        u = (x - mx) * dx + (y - my) * dy,
        v = Math.abs((x - mx) * dy - (y - my) * dx);
      if (v > 40 || u < -30 || u > g.userData.topo * 1.42 + 30) continue;
      if (na(c.formaDe(c.achaB(id)), g.userData.topo)) tapa.add(id);
    }
  // Indoors, house visibility depends on the floor and view angle.
  const anterior = D?.corteCasas;
  let mudou = false;
  if (
    S.bairro &&
    (!anterior ||
      anterior.h !== D.h ||
      anterior.quarto !== S.quarto ||
      anterior.quadro !== S.quadro)
  ) {
    if (D) D.corteCasas = { h: D.h, quarto: S.quarto, quadro: S.quadro };
    for (const { q, i } of S.bairro.quadras) {
      if (!naCaixa(mx, my, q.caixa, 60)) continue;
      const l = q.casas
        .filter((h) => {
          const [x, y] = h.pm[0],
            u = (x - mx) * dx + (y - my) * dy,
            v = Math.abs((x - mx) * dy - (y - my) * dx);
          return D
            ? u > 0 && v < D.raio + 12 && h.h + 2 - (u - D.raio - 8) * 0.7 > D.h - 2
            : u > -30 && u < 60 && v < 45 && na(h.pm, h.h + 2.5);
        })
        .map((h) => h.k);
      if (l.length) casas.set(i, l);
    }
    mudou = S.bairro.someCasas(casas);
  }
  for (const id of [...J.cortados])
    if (!tapa.has(id)) {
      restoreBuilding(id);
      mudou = true;
    }
  for (const id of tapa)
    if (!J.cortados.has(id)) {
      J.cortados.add(id);
      S.predios.get(id).visible = false;
      mudou = true;
    }
  if (mudou) c.sombra();
  if (D) hideWalls(f);
}
// Hide walls and their fixtures in cutaway mode or lower them to the baseboard in automatic mode.
// Full mode keeps all walls upright. Low mode lowers them all.
function hideWalls(f) {
  const D = S.dentro,
    g = floorMesh(),
    A = J.andar,
    M = g?.userData.muros;
  if (!D?.aberto || !M || !A) return;
  const modo = modoParede(),
    corta = modo === 'cortadas',
    auto = corta || modo === 'automatico',
    { x, z } = J.pos;
  if (J.sala) J.ultima = J.sala;
  const sala = J.sala || (A.salas.includes(J.ultima) ? J.ultima : null);
  // In third person, lower walls only where the camera passes over them.
  let olha = auto;
  if (J.vista && !corta) {
    f = [Math.sin(J.vista.az), Math.cos(J.vista.az)];
    const p = S.cam.position;
    olha = auto && p.y > J.y + 2.6 && !(sala && naCaixa(p.x, p.z, sala.r));
  }
  const areas = olha ? [sombraDe([x - 0.4, z - 0.4, x + 0.4, z + 0.4], f, 3.5)] : [];
  if (olha && sala) {
    const [a, b, e, h] = sala.r;
    areas.push(sombraDe([a + 0.2, b + 0.2, e - 0.2, h - 0.2], f, 3.4));
  }
  const some = new Set(),
    linhas = [];
  for (const s of A.salas)
    for (const k of [0, 90, 180, 270]) {
      const l = LADOS[k](s.r);
      if (modo === 'baixas' || areas.some((p, i) => trecho(...l, p) > (i ? 0.3 : 0.1))) {
        some.add(`m:${s.id}:${k}`);
        linhas.push(l);
      }
    }
  const novo = J.someEm !== M || J.corta !== corta;
  J.someEm = M;
  J.corta = corta;
  M.g.visible = !corta;
  let troca = false;
  if (M.tampa !== D.tampa) {
    M.tampa = D.tampa;
    troca = true;
    M.junta(
      (D.tampa?.children || [])
        .filter((m) => m.userData.fachada)
        .map((o, i) => ({
          chave: 'f:' + i,
          H: 2.73,
          a: o.userData.fachada[0],
          b: o.userData.fachada[1],
          objs: [{ o, y: 0, b: D.h }],
        })),
    );
  }
  for (const w of M.soltos)
    if (
      modo === 'baixas' ||
      ((linhas.length || areas.length) &&
        fachadaNaFrente([w.a[0], -w.a[1]], [w.b[0], -w.b[1]], { linhas, areas }))
    )
      some.add(w.chave);
  if (M.portas !== J.portas) {
    M.portas = J.portas;
    M.prende(
      J.portas.map((p) => ({
        chave: g.userData.donos.get(p.i.o.id),
        o: p.g,
        y: p.g.position.y,
        b: J.y,
      })),
    );
  }
  J.some = some;
  M.poe((k) => some.has(k), corta || novo || troca);
}

/* ---------- Frame update ---------- */
const STREET_LAMP_RANGE = 22,
  STREET_LAMP_POWER = 70,
  streetLampFrustum = new T.Frustum(),
  streetLampProjection = new T.Matrix4(),
  streetLampInfluence = new T.Sphere(new T.Vector3(), STREET_LAMP_RANGE);

function streetLamps() {
  const obstacles = S.solidos;
  if (J.postes && J.postesSource === obstacles && J.postesSourceSize === obstacles.length)
    return J.postes;

  const q = J.streetLampZone;
  const poles = obstacles.filter((s) => s.que === 'poste');
  J.postes =
    q === undefined
      ? poles
      : [
          ...poles.map((s) => transformObstacle(s, q, null)),
          ...S.bairro.quadras.flatMap(({ q: k }) =>
            k.postes.map((a) =>
              transformObstacle({ t: 'circulo', que: 'poste', d: [a[0], a[1], 0.2] }, q, null),
            ),
          ),
        ];
  J.postesSource = obstacles;
  J.postesSourceSize = obstacles.length;
  return J.postes;
}

function selectStreetLamps(candidates) {
  const limit = J.luzes.length;
  candidates.length = Math.min(candidates.length, limit);
  const pool = (J.streetLampCandidates ??= J.luzes.map(() => [
    0,
    0,
    6.5,
    0,
    '#ffe3b0',
    STREET_LAMP_POWER,
    STREET_LAMP_RANGE,
    true,
  ]));
  let used = 0;
  for (const pole of streetLamps()) {
    const x = pole.d[0],
      z = -pole.d[1],
      dx = x - J.pos.x,
      dz = z - J.pos.z,
      cutoff = candidates.length === limit ? candidates[limit - 1][0] : Infinity;
    if (Math.abs(dx) >= cutoff || Math.abs(dz) >= cutoff) continue;
    const distance = Math.hypot(dx, dz);
    if (distance >= cutoff) continue;

    const last = candidates.length === limit ? candidates.pop() : null;
    const lamp = last?.[7] ? last : pool[used++];
    lamp[0] = distance;
    lamp[1] = x;
    lamp[3] = z;
    let index = candidates.length;
    while (index > 0 && distance < candidates[index - 1][0]) {
      candidates[index] = candidates[index - 1];
      index--;
    }
    candidates[index] = lamp;
  }
}

function updateStreetLampVisibility(cam) {
  const lamps = J.selectedStreetLights;
  if (!lamps?.length || !S.noite || S.dentro) return;
  const fx = S.fx,
    q = fx?.q;
  // Reflected geometry can be outside the main camera's frustum.
  const capturesReflections =
    fx?.modulos?.reflexos &&
    fx.nivel >= 2 &&
    q?.pos &&
    q.reflexos &&
    ((q.cityReflection ?? 1) || (q.waterMirror ?? 1) || (q.reflexos > 1 && (q.wetMirror ?? 1)));
  if (!capturesReflections) {
    streetLampProjection.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    streetLampFrustum.setFromProjectionMatrix(streetLampProjection, S.render.coordinateSystem);
  }
  for (let i = 0; i < lamps.length; i++) {
    if (!lamps[i][7]) continue;
    const light = J.luzes[i];
    streetLampInfluence.center.copy(light.position);
    // Include lamps that enter the player's nearest-shadow blend.
    const nearPlayer = light.position.distanceToSquared(J.pos) <= (STREET_LAMP_RANGE + 1.2) ** 2;
    light.intensity =
      capturesReflections || nearPlayer || streetLampFrustum.intersectsSphere(streetLampInfluence)
        ? STREET_LAMP_POWER
        : 0;
  }
}

const compareLightDistance = (a, b) => a[0] - b[0];
function updateLighting() {
  const l = (J.lightCandidates ??= []),
    n = S.fx?.nivel ? S.fx.u.uNoite.value : +!!S.noite,
    indoors = !!S.dentro;
  l.length = 0;
  J.lightsIndoors = indoors;
  J.roomLightsChanged = false;
  for (const e of J.efeitos.values())
    if (e.luz) {
      const [x, y, z, cor, f] = e.luz,
        [X, Z] = local(e.i, x, z);
      l.push([
        Math.hypot(X - J.pos.x, Z - J.pos.z),
        X,
        e.i.Y + y,
        Z,
        cor,
        f * (3 + 6 * n),
        e.i.acao === 'luz' ? 3.4 : 8,
      ]);
    }
  // The floor map covers every room. The existing scene lights add shading
  // to nearby furniture and the player.
  if (J.iluminacao && indoors)
    for (const c of J.iluminacao.litRooms) {
      const alcance = Math.min(6, 2 + (0.42 * Math.min(c.sala.largura, c.sala.profundidade)) / 100);
      for (const f of c.teto) {
        const d = Math.hypot(f.X - J.pos.x, f.Z - J.pos.z);
        if (d > 10) continue;
        l.push([
          d - (c.sala === J.sala ? 2 : 0),
          f.X,
          f.Y + f.H * 0.15 - 0.08,
          f.Z,
          c.cor,
          c.nivel * c.potencia * (0.42 + 0.38 * n),
          alcance,
        ]);
      }
    }
  if (l.length > 1) l.sort(compareLightDistance);
  const streetAtNight = S.noite && !indoors;
  if (streetAtNight) selectStreetLamps(l);
  J.selectedStreetLights = streetAtNight ? l : null;
  for (let i = 0; i < J.luzes.length; i++) {
    const p = J.luzes[i];
    const q = l[i];
    p.intensity = q ? q[5] : 0;
    if (q) {
      p.position.set(q[1], q[2], q[3]);
      p.color.set(q[4]);
      p.distance = q[6];
    }
  }
}
const playerLookTarget = new T.Vector3();
function renderFrame(agora = performance.now()) {
  J.dt = Math.max(0.001, (agora - (J.antes || agora - 16)) / 1000);
  J.antes = agora;
  const dt = Math.min(0.05, J.dt);
  if (J.pausa > 0) J.pausa -= J.dt;
  else for (let i = 0; i < (J.rapido || 1) && !(J.pausa > 0); i++) stepSimulation(dt);
  J.n = (J.n || 0) + 1;
  if (!S.dentro && J.n % 30 === 0) {
    let m = J.mobile ? 20 : 15,
      q = null;
    for (const e of J.entradas.values()) {
      const d = Math.hypot(e.x - J.pos.x, e.z - J.pos.z);
      if (d < m) {
        m = d;
        q = e;
      }
    }
    if (q) (J.mobile && c.adianta ? c.adianta : c.antecipa)(q.id, 0);
  } // Start assembling the ground floor when approaching an entrance.
  if (J.n % 6 === 1 && (!J.vista || S.dentro)) clipBuildings();
  if (S.bairro) {
    refreshDetails();
    watchZone();
    if (J.n % (J.mobile ? 6 : 3) === 1) drawMinimap();
  }
  if (J.n % 3 === 0) {
    updatePointer();
    updateLocationLabel();
  }
  if (J.roomLightsChanged || J.n % 3 === 0 || J.lightsIndoors !== !!S.dentro) updateLighting();
  updateDoors();
  const i = J.real?.i || closestTarget();
  J.p.fantasma.visible = !S.cam.isPerspectiveCamera;
  J.p.olhaPara?.(i ? i.caixas[0].getCenter(playerLookTarget) : null);
  if (J.real) {
    if (!J.real.i.o) J.real.i.caixas[0].getCenter(J.real.g.position);
    J.real.g.scale.setScalar(spring((J.t - J.real.inicio) / 0.29, 0.06));
  }
  if (J.mobile) {
    if (J.n % 12 === 0) J.mobile.acao(mobileAction());
    return !!(
      J.guia ||
      J.rota ||
      J.preso ||
      J.viajando ||
      J.desliza ||
      J.vel > 0.025 ||
      J.marcas?.length ||
      J.n % 2
    );
  }
}

function moveOnGrid(dx, dz, speed, dt, distance = speed * dt) {
  const position = J.pos;
  const map = J.mapa;
  const steps = Math.ceil((speed * dt) / 0.04);
  const step = distance / steps;
  let traveled = 0;
  let x = 0;
  let z = 0;
  for (let i = 0; i < steps; i++) {
    if (map.livre(position.x + dx * step, position.z + dz * step)) {
      position.x += dx * step;
      position.z += dz * step;
      x += dx;
      z += dz;
      traveled++;
    } else if (Math.abs(dx) > 0.1 && map.livre(position.x + dx * step, position.z)) {
      position.x += dx * step;
      x += dx;
      traveled += Math.abs(dx);
    } else if (Math.abs(dz) > 0.1 && map.livre(position.x, position.z + dz * step)) {
      position.z += dz * step;
      z += dz;
      traveled += Math.abs(dz);
    }
  }
  vira1(traveled ? Math.atan2(x, z) : Math.atan2(dx, dz));
  return (speed * traveled) / steps;
}

function followFinger(dt) {
  const point = pickGround(...J.guia);
  if (!point || J.desliza) return 0;
  const dx = point.x - J.pos.x;
  const dz = point.z - J.pos.z;
  const distance = Math.hypot(dx, dz);
  if (distance < 0.2) return 0;
  const speed =
    (distance > (S.dentro ? 3.5 : 5) ? RUN_SPEED : WALK_SPEED + 0.3) * (J.pos.y < -0.3 ? 0.55 : 1);
  const x = dx / distance;
  const z = dz / distance;
  const velocity = moveOnGrid(x, z, speed, dt, Math.min(speed * dt, distance));
  stepOnStairs(x, z);
  return velocity;
}

const movementTarget = new T.Vector3();
function stepSimulation(dt) {
  J.t += dt;
  const P = J.pos,
    az = J.vista?.az ?? PI / 4 + (S.quarto * PI) / 2;
  let vel = 0;
  const q = J.esperas;
  if (q.length) {
    J.esperas = q.filter((e) => e.ate > J.t);
    for (const e of q) if (e.ate <= J.t) e.ok();
  }
  const t = J.teclas,
    h = (t.has('d') ? 1 : 0) - (t.has('a') ? 1 : 0),
    v = (t.has('w') ? 1 : 0) - (t.has('s') ? 1 : 0);
  const andaTecla = (h || v) && !J.preso;
  const following = J.guia && !J.preso && !J.viajando && !andaTecla;
  if ((andaTecla || following) && J.tarefa) interruptTask();
  if (J.preso || J.desliza || J.tarefa || following) J.mov.setScalar(0);
  else {
    const alvo = movementTarget.set(
      h * Math.cos(az) - v * Math.sin(az),
      0,
      -h * Math.sin(az) - v * Math.cos(az),
    );
    alvo.setLength((t.has('shift') ? RUN_SPEED : WALK_SPEED) * (P.y < -0.3 ? 0.55 : 1));
    J.mov.lerp(alvo, 1 - Math.exp(-dt * 28));
  }
  if (following) vel = followFinger(dt);
  else if (J.mov.length() > 0.025) {
    vel = J.mov.length();
    const dx = J.mov.x / vel,
      dz = J.mov.z / vel;
    vel = moveOnGrid(dx, dz, vel, dt);
    if (andaTecla) stepOnStairs(dx, dz);
  } else if (J.rota) {
    let resta = (J.longe = J.rota.length > 6 ? RUN_SPEED : WALK_SPEED + 0.3) * dt;
    vel = J.longe;
    while (J.rota && resta > 0) {
      const [x, z] = J.rota[0],
        d = Math.hypot(x - P.x, z - P.z);
      if (d > 0.02) vira1(Math.atan2(x - P.x, z - P.z), dt);
      if (d <= resta) {
        P.x = x;
        P.z = z;
        resta -= d;
        J.rota.shift();
        if (!J.rota.length) {
          J.rota = null;
          J.tarefa?.chegou?.ok();
        }
      } else {
        P.x += ((x - P.x) / d) * resta;
        P.z += ((z - P.z) / d) * resta;
        resta = 0;
      }
    }
  }
  if (J.desliza) {
    const d = J.desliza;
    d.u = Math.min(1, d.u + dt * 5);
    P.x = d.de.x + (d.x - d.de.x) * d.u;
    P.z = d.de.z + (d.z - d.de.z) * d.u;
    if (d.u >= 1) J.desliza = null;
  }
  if (J.corre) vel = J.corre;
  J.balancoT = (J.balancoT || 0) + dt;
  const ocupado = J.tarefa?.ocupa;
  if (!ocupado) {
    const y = J.mapa === J.rua ? streetHeight(P.x, P.z) : J.y;
    P.y += (y - P.y) * Math.min(1, dt * 14);
    if (y < -0.3) {
      J.p.pose = 'nada';
      if (!J.agua) {
        J.agua = true;
        J.impacto = J.t;
        splash(1);
        chiado(0.6, 900, 0.2);
      } else if (vel > 0.1 && J.t > J.proximo) splash(0.3);
    } else if (J.agua) {
      J.agua = false;
      J.p.pose = 'parado';
    }
  }
  if (J.balanco) {
    const b = Math.sin(J.balancoT * 2.4) * J.balanco;
    J.p.corpo.position.set(0, J.balanco * 0.5 * (1 - Math.cos(b * 2)), b * 1.5);
    J.p.corpo.rotation.x = -b;
  } else if (!J.p.deitado) {
    J.p.corpo.rotation.x = 0;
    J.p.corpo.position.set(0, 0, 0);
  }
  currentLocation();
  J.p.g.position.copy(P);
  let g = J.rumo - J.p.g.rotation.y;
  g = Math.atan2(Math.sin(g), Math.cos(g));
  J.p.g.rotation.y += g * Math.min(1, dt * 16);
  J.vel = vel;
  J.p.passo(dt, vel);
  animateDoors(dt);
  animateGates(dt);
  rollBalls(dt);
  if (J.efeitos.size) {
    for (const e of [...J.efeitos.values()]) {
      e.t += dt;
      e.passo?.(e.t, dt);
    }
  }
  if (J.marcas?.length) J.marcas = J.marcas.filter((f) => !f());
  J.alvoCam.lerp(
    movementTarget.set(P.x, (ocupado && !J.preso ? (J.yChao ?? P.y) : P.y) + 0.85, P.z),
    1 - Math.exp(-dt * (J.alvoCam.distanceTo(P) > 12 ? 30 : 7)),
  );
  if (!ocupado) J.yChao = P.y;
}
const vira1 = (a) => {
  J.rumo = a;
};
function stepOnStairs(dx, dz) {
  if (!S.dentro?.aberto || J.t < (J.escadaEm || 0)) return;
  for (const i of J.infos)
    if (i.acao === 'escada') {
      const [x, z] = paraLocal(i, J.pos.x, J.pos.z),
        [, vz] = paraLocal(i, i.X + dx, i.Z + dz);
      if (z > 1.7 && z < 2.02 && Math.abs(x) < 1.05 && Math.abs(x) > 0.1 && vz < -0.45)
        return takeStairs(i, x > 0);
    }
}
// Track the current room and open or close the ground floor on entry or exit.
function roomAtPlayer() {
  if (!S.dentro?.aberto || !J.andar || J.sumido) return null;
  return J.andar.salas.find((s) => naCaixa(J.pos.x, J.pos.z, s.r, 0.06)) || null;
}
function setCurrentRoom(room) {
  if (J.sala === room) return false;
  J.sala = room;
  if (J.iluminacao?.setOccupied(room?.id)) J.roomLightsChanged = true;
  return true;
}
function currentLocation() {
  const D = S.dentro,
    P = J.pos;
  if (setCurrentRoom(roomAtPlayer())) updateLocationLabel();
  if (J.mapa !== J.rua || J.preso) return;
  if (!D) {
    for (const id of J.terreos.keys()) {
      const B = c.achaB(id);
      if (pointInPolygon(P.x, -P.z, c.desloca(B.p, 0.5))) {
        if (J.entrando) return;
        J.entrando = true;
        c.antecipa(id, 0).then(() => {
          J.entrando = false;
          if (!J.vivo || S.dentro || !pointInPolygon(P.x, -P.z, c.desloca(B.p, 0.5))) return;
          J.andar = null;
          for (const x of [...J.cortados]) restoreBuilding(x);
          return c.entraPredio(id, 0).then((ok) => {
            if (ok && S.dentro?.id === id && J.vivo) mountFloor();
          });
        });
        return;
      }
    }
  } else if (!D.k && !pointInPolygon(P.x, -P.z, c.desloca(D.B.p, 1.5))) leaveGroundFloor();
}

function leaveGroundFloor() {
  clearLayer();
  J.andar = null;
  J.infos = [];
  c.sai(false);
  S.render.localClippingEnabled = true;
  J.luzEm = null;
  clipBuildings();
  updateLocationLabel();
}

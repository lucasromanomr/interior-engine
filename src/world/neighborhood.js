import * as T from 'three';
import {
  Peca,
  corta,
  torre,
  recorta,
  carro,
  sorteio,
  semSolidos,
  piscina,
  quadra,
  parquinho,
  PISO,
  TERREO,
  ANDAR,
} from './city-block.js';
import { Vista, tapume } from '../rendering/effects/visibility.js';
import {
  DEGREES_TO_RADIANS,
  pointInPolygon,
  transformPolygon,
  polygonBounds,
  distanceToBounds,
} from './neighborhood/coordinates.js';
import { mapData } from './neighborhood/map-data.js';
import {
  buildHouse,
  buildSimpleTower,
  buildGround,
  buildFixedBlock,
  buildWalls,
  buildVegetation,
} from './neighborhood/scenery.js';
import {
  GeometryBatch,
  nightLight,
  getFinish,
  createBatchMesh,
  appendDrawRange,
  countVertices,
  writeGeometry,
  getColorGeometry,
  refreshBatchMaterials,
} from './neighborhood/geometry-batches.js';

export { pointInPolygon as naForma } from './neighborhood/coordinates.js';
export {
  loadNeighborhood as carrega,
  getTowers as torres,
  getMapData as dados,
} from './neighborhood/map-data.js';

/* ---------- Neighborhood scene ---------- */
// Local transforms are static. A parent world rotation forces a world-matrix update.
const freezeTransforms = (g) => {
  g.traverse((o) => {
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
  const f = g.updateMatrixWorld;
  let pronta = false;
  g.updateMatrixWorld = function (force) {
    if (force || !pronta) {
      pronta = true;
      f.call(this, true);
    }
  };
  return g;
};
// Distance from the ray to the footprint prism in world space. A miss returns null.
const localRay = new T.Ray(),
  inverseTransform = new T.Matrix4();
function intersectTower(raio, matriz, p, topo) {
  const { origin: o, direction: d } = localRay
    .copy(raio)
    .applyMatrix4(inverseTransform.copy(matriz).invert());
  let m = null;
  const vale = (t) => {
    if (t > 0 && (m === null || t < m)) m = t;
  };
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length],
      ex = b[0] - a[0],
      ez = a[1] - b[1],
      det = d.x * ez - d.z * ex;
    if (Math.abs(det) < 1e-9) return;
    const x = a[0] - o.x,
      z = -a[1] - o.z,
      t = (x * ez - z * ex) / det,
      u = (x * d.z - z * d.x) / det,
      y = o.y + d.y * t;
    if (u >= 0 && u <= 1 && y >= PISO && y <= topo) vale(t);
  });
  if (d.y < 0) {
    const t = (topo - o.y) / d.y;
    if (pointInPolygon(o.x + d.x * t, -(o.z + d.z * t), p)) vale(t);
  }
  return m;
}
const grupo = (nome) => {
  const g = new T.Group();
  g.name = nome;
  g.matrixAutoUpdate = false;
  return g;
};
class Neighborhood {
  constructor(ctx) {
    this.c = ctx;
    this.quadras = mapData.quadras.map((q, i) => ({ q, i }));
    this.g = grupo('bairro');
    this.base = mapData.base;
    this.caixa = polygonBounds(this.base);
    this.centro = [(this.caixa[0] + this.caixa[2]) / 2, (this.caixa[1] + this.caixa[3]) / 2];
    this.vista = new Vista();
    this.luz = new Vista();
    this.captureView = new Vista();
    this.batches = new Map();
    this.itens = [];
    this.extras = [];
    this.detailQueue = [];
    this.units = [];
    this.casas = [];
    this.torres = new Map();
    this.grupo = {};
    for (const k of ['chao', 'quadras', 'casas', 'torres', 'aberta'])
      this.g.add((this.grupo[k] = grupo(k)));
    this.hiddenHouses = this.grupo.casas.userData.sumidas = new Set();
    this.tudo = false;
    // Export each piece as one mesh per color, as in the city block.
    this.g.clone = () => {
      const g = new T.Group(),
        faz = (nome, l) => {
          const s = new T.Group();
          s.name = nome;
          for (const { P } of l) s.add(...P.grupo(nome).children);
          g.add(s);
        };
      g.name = 'bairro';
      faz('bairro_chao', buildGround(mapData));
      for (const { q, i } of this.quadras) {
        const det = (k) => this.units.some((u) => u.q === q && u.tipo === k && u.det),
          P = new Peca();
        q.casas.forEach((c, k) => buildHouse(P, c, !!this.casas[i][k].det, i));
        faz('bairro_quadra' + i, buildFixedBlock(q, i, mapData));
        faz('casas', [{ P }]);
        faz('muros', buildWalls(q, det('muros')));
        faz('plantas', buildVegetation(q, i, det('plantas')));
      }
      return g;
    };
  }
  getBatch(tipo, f) {
    const k = tipo + '_' + f;
    let l = this.batches.get(k);
    if (!l) {
      this.batches.set(k, (l = new GeometryBatch('bairro_' + k, f)));
      this.grupo[tipo].add(l.o);
      l.o.onBeforeShadow = (r, o, c, luz) => {
        this.updateShadowRanges(luz, r.info.render.frame);
        this.setDrawRanges(l, l.luz);
      };
      l.o.onAfterShadow = () => this.setDrawRanges(l, l.vista);
    }
    return l;
  }
  setDrawRanges(l, f) {
    const o = l.o;
    o._multiDrawStarts = f.de;
    o._multiDrawCounts = f.quanto;
    o._multiDrawCount = f.n;
  }
  // Add a piece and return its visibility record. Towers supply a position and angle.
  addPiece(tipo, { P, tam }, m, g = null) {
    const por = new Map(),
      it = {
        x0: 1e9,
        y0: 1e9,
        z0: 1e9,
        x1: -1e9,
        y1: -1e9,
        z1: -1e9,
        d: 0,
        visto: false,
        liga: true,
        u: null,
        tam,
        g,
        partes: [],
      };
    for (const [cor, l] of getColorGeometry(P)) {
      const f = getFinish(cor, tipo === 'torres');
      if (!por.has(f)) por.set(f, []);
      por.get(f).push([cor, l]);
    }
    for (const [f, l] of por) {
      let nv = 0,
        ni = 0;
      for (const [, t] of l) {
        nv += countVertices(t);
        ni += t.length / 3;
      }
      if (!ni) continue;
      const p = this.getBatch(tipo, f).allocate(nv, ni);
      let v = p.v,
        x = p.i;
      for (const [cor, t] of l) [v, x] = writeGeometry(p, v, x, t, cor, m, it);
      p.l.upload(p);
      it.partes.push(p);
    }
    this.recorte = null;
    this.itens.push(it);
    return it;
  }
  removePiece(it) {
    this.recorte = null;
    for (const p of it.partes) p.l.release(p);
    this.itens.splice(this.itens.indexOf(it), 1);
  }
  // A unit keeps simple geometry ready and loads detailed geometry within range.
  addUnit(tipo, q, caixa, simples, faz, m, g) {
    const u = {
      tipo,
      q,
      caixa,
      faz,
      m,
      g,
      simples: simples.map((p) =>
        this.addPiece(tipo === 'casas' || tipo === 'torres' ? tipo : 'quadras', p, m, g),
      ),
      det: null,
      oculta: false,
    };
    for (const it of u.simples) it.u = u;
    this.units.push(u);
    return u;
  }
  monta() {
    for (const p of buildGround(mapData)) this.addPiece('chao', p);
    for (const { q, i } of this.quadras) {
      for (const p of buildFixedBlock(q, i, mapData)) this.addPiece('quadras', p);
      this.casas.push(
        q.casas.map((c) => {
          const P = new Peca();
          buildHouse(P, c, false, i);
          const u = this.addUnit('casas', q, c.caixa, [{ P, tam: 99 }], () => {
            const P = new Peca();
            buildHouse(P, c, true, i);
            return [{ P, tam: 99 }];
          });
          this.vista.tapumes.push(
            (u.tapa = tapume(
              c.pm.map(([x, y]) => [x, -y]),
              PISO + c.h,
            )),
          );
          return Object.assign(u, { i, k: c.k });
        }),
      );
      for (const [k, f] of [
        ['muros', (det, c) => buildWalls(q, det, c)],
        ['plantas', (det, c) => buildVegetation(q, i, det, c)],
      ])
        for (const p of f(false)) this.addUnit(k, q, p.caixa, [p], () => f(true, p.k));
    }
  }
  grupos() {
    return [this.grupo.chao, this.grupo.quadras, this.grupo.casas];
  }
  // Hide the supplied house indices by block and report whether visibility changed.
  someCasas(quais) {
    const t = this.hiddenHouses;
    let mudou = false;
    const poe = (u, v) => {
      u.oculta = u.tapa.oculto = mudou = true;
      if (v) t.add(u);
      else {
        u.oculta = u.tapa.oculto = false;
        t.delete(u);
      }
    };
    for (const u of t) if (!quais.get(u.i)?.includes(u.k)) poe(u, false);
    for (const [i, l] of quais)
      for (const k of l) if (!this.casas[i][k].oculta) poe(this.casas[i][k], true);
    return mudou;
  }
  // Restore the open tower when leaving the building.
  acerta() {
    this.abre(null);
  }
  // Draw the open tower separately so the top plane clips only its shared geometry.
  abre(id, plano) {
    if (id === this.openTowerId) return;
    const foi = this.torres.get(this.openTowerId);
    if (foi) foi.tapa.oculto = false;
    this.openTowerId = id;
    const g = this.grupo.aberta;
    for (const o of [...g.children]) g.remove(o);
    const u = id && this.torres.get(id);
    if (!u) return;
    u.tapa.oculto = true;
    for (const it of u.det || u.simples)
      for (const p of it.partes) {
        const o = createBatchMesh(p.l.o.name, p.l.o.material);
        Object.assign(o, {
          _multiDrawStarts: new Int32Array([p.i * 4]),
          _multiDrawCounts: new Int32Array([p.ni]),
          _multiDrawCount: 1,
          geometry: p.l.o.geometry,
        });
        o.userData.lote = p.l;
        g.add(o);
      }
    g.updateMatrixWorld(true);
    corta(g, plano);
  }
  // The tower group owns metadata and picking. The batch owns the rendered geometry.
  torre(B, v) {
    const velha = this.torres.get(B.id);
    if (velha) {
      for (const it of [...velha.simples, ...(velha.det || [])]) this.removePiece(it);
      this.units.splice(this.units.indexOf(velha), 1);
      this.vista.tapumes.splice(this.vista.tapumes.indexOf(velha.tapa), 1);
    }
    const g = new T.Group(),
      n = v.andares || B.andares,
      topo = PISO + TERREO + (n - 1) * ANDAR,
      c = this.c;
    g.name = 'predio_' + B.id;
    c.poe(g, B.mundo);
    g.userData = {
      id: B.id,
      topo: topo + 6,
      centro: [B.mundo.x, B.mundo.y],
      andares: n,
      cores: { ...B.cores, ...(v.cor && { parede: v.cor }) },
    };
    const alvo = new T.Object3D();
    alvo.raycast = (raio, l) => {
      const d = intersectTower(raio.ray, g.matrixWorld, B.p, topo + 1);
      if (d !== null) l.push({ distance: d, point: raio.ray.at(d, new T.Vector3()), object: alvo });
    };
    g.add(alvo);
    freezeTransforms(g);
    const det = () => torre(B, c.codigo(), n, g.userData.cores),
      u = this.addUnit(
        'torres',
        null,
        B.caixa,
        [{ P: buildSimpleTower(B, n, g.userData.cores), tam: 99 }],
        () => [{ P: det(), tam: 99 }],
        B.mundo,
        g,
      );
    u.tapa = tapume(
      transformPolygon(B.mundo.x, B.mundo.y, B.mundo.a, recorta(B.p, 0.74)).map(([x, y]) => [
        x,
        -y,
      ]),
      topo,
      g,
    );
    this.vista.tapumes.push(u.tapa);
    this.torres.set(B.id, u);
    this.lastFocus = null;
    g.clone = () => {
      const s = new T.Group();
      s.name = g.name;
      c.poe(s, B.mundo);
      s.userData = { ...g.userData };
      s.add(...(u.det ? det() : buildSimpleTower(B, n, g.userData.cores).grupo(g.name)).children);
      return s;
    };
    return g;
  }
  showDetail(u) {
    u.det = u
      .faz()
      .map((p) =>
        this.addPiece(u.tipo === 'casas' || u.tipo === 'torres' ? u.tipo : 'quadras', p, u.m, u.g),
      );
    for (const it of u.det) it.u = u;
    for (const it of u.simples) it.liga = false;
    if (u.g) u.g.userData.det = true;
  }
  hideDetail(u) {
    for (const it of u.det) this.removePiece(it);
    u.det = null;
    for (const it of u.simples) it.liga = true;
    if (u.g) u.g.userData.det = false;
  }
  // Stream detailed pieces within the radius in meters and signal shadow and clipping updates.
  foco(x, y, raio, predios, pressa) {
    const distance = this.S?.fx?.q?.viewDistance ?? 1;
    const f = this.lastFocus,
      distanceChanged = f && f[3] !== distance;
    if (!f || distanceChanged || Math.hypot(f[0] - x, f[1] - y) > 2 || f[2] !== raio) {
      this.lastFocus = [x, y, raio, distance];
      const radius =
        raio <= 0 || distance === 1
          ? raio
          : distance === 0
            ? raio * 0.75
            : raio + Math.min(45, raio * 0.35);
      const unloadMargin = distanceChanged ? 0 : 30;
      const fila = (this.detailQueue = []);
      for (const u of this.units) {
        const d = distanceToBounds(x, y, u.caixa),
          r = radius * (u.tipo === 'torres' || radius < 0 ? 1 : 1.4);
        if (d < r) {
          if (!u.det) {
            u.d = d;
            fila.push(u);
          }
        } else if (u.det && d > r + unloadMargin) {
          this.hideDetail(u);
          this.shadowDirty = true;
        }
      }
      fila.sort((a, b) => b.d - a.d);
    }
    const t = performance.now();
    while (this.detailQueue.length) {
      this.showDetail(this.detailQueue.pop());
      this.shadowDirty = true;
      if (!pressa && performance.now() - t > 4) break;
    }
    // Refresh shadows when the queue drains or periodically while processing it.
    if (!this.shadowDirty || (this.detailQueue.length && t - (this.lastShadowUpdate || 0) < 400))
      return false;
    this.shadowDirty = false;
    this.lastShadowUpdate = t;
    if (!this.S?.cam.isPerspectiveCamera || this.S.dentro) return true;
    this.S.render.shadowMap.needsUpdate = true;
    return false; // The third-person view needs a shadow refresh.
  }
  limpa() {
    this.g.removeFromParent();
    for (const l of this.batches.values()) l.o.geometry.dispose();
    this.batches.clear();
  }
  // Invalidate batch shaders when their source materials change.
  veste() {
    refreshBatchMaterials();
  }

  /* ---------- Frame visibility ---------- */
  // Run after the camera updates. Extra bounds include other meshes that can be occluded.
  enquadra(S) {
    const V = this.vista,
      l = (V.lista ||= []),
      campo = !!S.cam.isPerspectiveCamera;
    this.S = S;
    nightLight.value = S.noite ? 0.85 : 0;
    V.poe(S.cam, S.mundo, S.canvas.clientHeight || 1);
    // The third-person camera moves around buildings, so restore their visibility.
    if (campo && !S.dentro) {
      if (this.hiddenHouses.size) {
        this.someCasas(new Map());
        this.shadowDirty = true;
      }
      for (const [id, g] of S.predios)
        if (!g.visible) {
          g.visible = true;
          window.jogo?.cortados?.delete(id);
          this.shadowDirty = true;
        }
    }
    // The isometric interior selection includes a 5 m walking margin.
    // Visibility and clipping still run each frame,
    // including after reflection passes.
    const itens = V.estaticos(this.itens, S.dentro, this);
    if (this.itens.length + this.extras.length > V.cap) V.cresce(this.itens.length * 2);
    let n = 0;
    for (const it of itens) {
      it.visto = false;
      if (this.isEnabled(it) && V.caixa(it) && (it.tam > 9 || it.tam * V.ponto(it) > 0.2))
        l[n++] = it;
    }
    for (const e of V.estaticos(this.extras, S.dentro)) {
      e.visto = false;
      if (V.caixa(e)) l[n++] = e;
    }
    const ordem = campo ? V.tapa(l, n) : null;
    for (const x of this.batches.values()) {
      x.ensureDrawCapacity();
      x.vista.n = 0;
    }
    for (let i = 0; i < n; i++) {
      const it = ordem ? l[ordem[i] % 16384] : l[i];
      if (ordem ? !it.visto : !(it.visto = true)) continue;
      if (it.partes) for (const p of it.partes) appendDrawRange(p.l.vista, p);
    }
    for (const x of this.batches.values()) this.setDrawRanges(x, x.vista);
    for (const o of this.grupo.aberta.children) o.geometry = o.userData.lote.o.geometry;
    const t = this.openTowerId && this.torres.get(this.openTowerId);
    this.grupo.aberta.visible = !!t && t.g.visible;
  }
  isEnabled(it) {
    return (
      it.liga && !it.u?.oculta && (!it.g || (it.g.visible && it.g.userData.id !== this.openTowerId))
    );
  }
  // Use the light frustum because the shadow map persists across frames and cameras.
  updateShadowRanges(luz, vez) {
    if (this.shadowCamera === luz && this.shadowFrame === vez) return;
    this.shadowCamera = luz;
    this.shadowFrame = vez;
    const L = this.luz;
    L.poe(luz, this.g.parent, 2048);
    for (const x of this.batches.values()) {
      x.ensureDrawCapacity();
      x.luz.n = 0;
    }
    for (const it of this.itens)
      if (this.isEnabled(it) && it.tam * L.escala > 0.6 && L.caixa(it))
        for (const p of it.partes) appendDrawRange(p.l.luz, p);
  }
  updateCaptureRanges(cam, mundo, height, sidePlanesOnly, minPixels = 0.6) {
    const C = this.captureView;
    C.poe(cam, mundo, height, sidePlanesOnly);
    for (const x of this.batches.values()) {
      if (!x.capture || x.capture.de.length < x.partes) {
        const capacity = x.partes + 64;
        x.capture = { de: new Int32Array(capacity), quanto: new Int32Array(capacity), n: 0 };
      }
      x.capture.n = 0;
    }
    for (const it of this.itens)
      if (this.isEnabled(it) && C.caixa(it) && (!minPixels || it.tam * C.ponto(it) > minPixels))
        for (const p of it.partes) appendDrawRange(p.l.capture, p);
    for (const x of this.batches.values()) this.setDrawRanges(x, x.capture);
  }
  restoreViewRanges() {
    for (const x of this.batches.values()) this.setDrawRanges(x, x.vista);
  }

  /* ---------- Gameplay queries ---------- */
  // Yield nearby obstacles. Tower amenities carry their local frame.
  *solidos(x, y, raio) {
    const perto = (a, b, f = 0) => Math.abs(a - x) < raio + f && Math.abs(b - y) < raio + f;
    for (const [i, { q }] of this.quadras.entries()) {
      if (distanceToBounds(x, y, q.caixa) > raio + 12) continue;
      for (const c of q.casas)
        if (distanceToBounds(x, y, c.caixa) < raio) yield { t: 'forma', p: c.pm };
      for (const B of q.torres)
        if (distanceToBounds(x, y, B.caixa) < raio) yield { t: 'forma', p: B.pm, torre: B.id };
      for (const m of q.muros)
        if (perto(m[0], m[1], 40))
          yield { t: 'barra', d: [m[0], m[1], m[2], m[3], 0.24], que: 'cerca' };
      for (const l of [q.arvores, q.rua])
        for (const a of l)
          if (perto(a[0], a[1])) yield { t: 'circulo', d: [a[0], a[1], 0.28], que: 'arvore' };
      for (const a of q.postes)
        if (perto(a[0], a[1])) yield { t: 'circulo', d: [a[0], a[1], 0.2], que: 'poste' };
      for (const [j, [a, b, g]] of q.carros.entries())
        if (perto(a, b)) {
          const s = semSolidos(() =>
            carro(new Peca(), sorteio(`carro${i}/${j}`), a, b, g * DEGREES_TO_RADIANS),
          );
          yield* s;
        }
      for (const B of q.torres)
        if (B.am.length && perto(B.mundo.x, B.mundo.y, 50)) {
          B.solidos ||= semSolidos(() => {
            const P = new Peca();
            for (const [nome, ...c] of B.am)
              ({ piscina, quadra, parquinho })[nome](
                P,
                nome === 'quadra' ? [...c, '#fff', '#fff'] : c,
              );
          });
          for (const s of B.solidos) yield { ...s, B };
        }
    }
    for (const [a, b, r] of mapData.tanques)
      if (perto(a, b, r)) yield { t: 'circulo', d: [a, b, r + 0.2] };
    for (let i = 0; i < mapData.base.length; i++) {
      const a = mapData.base[i],
        b = mapData.base[(i + 1) % mapData.base.length];
      yield { t: 'barra', d: [...a, ...b, 0.9], que: 'fim' };
    }
  }
  // Get terrain height outside the central city block.
  altura(x, y) {
    for (const { q } of this.quadras)
      if (distanceToBounds(x, y, q.caixa) === 0 && pointInPolygon(x, y, q.p))
        return q.i.some((l) => pointInPolygon(x, y, l)) ? 0.21 : 0.16;
    return mapData.fora.some((q) => pointInPolygon(x, y, q)) ? 0.16 : 0.02;
  }
  // Draw the top-down map at k pixels per meter.
  mapa(k, casaDe) {
    const [x0, y0, x1, y1] = this.caixa,
      c = document.createElement('canvas');
    c.width = (x1 - x0) * k;
    c.height = (y1 - y0) * k;
    const g = c.getContext('2d'),
      f = (p, cor) => {
        g.fillStyle = cor;
        g.beginPath();
        for (const [x, y] of p) g.lineTo((x - x0) * k, (y1 - y) * k);
        g.fill();
      };
    f(mapData.base, '#6c7377');
    for (const q of mapData.fora) f(q, '#9fb58c');
    f(casaDe.guia, '#d9d2c4');
    for (const l of casaDe.lotes) f(l, '#d9d2c4');
    for (const l of casaDe.gramados) f(l, '#9cbb82');
    for (const { q } of this.quadras) {
      f(q.p, '#d9d2c4');
      for (const l of q.gramados) f(l, '#9cbb82');
      for (const h of q.casas) f(h.pm, h.c ? '#b98fc0' : '#c98a63');
      for (const B of q.torres) f(B.pm, '#3f6b8f');
    }
    for (const l of casaDe.predios) f(l, '#e0a52c');
    for (const [x, y, r] of mapData.tanques) {
      g.fillStyle = '#b9c5ca';
      g.beginPath();
      g.arc((x - x0) * k, (y1 - y) * k, r * k, 0, 7);
      g.fill();
    }
    return c;
  }
}

export { Neighborhood as Bairro };

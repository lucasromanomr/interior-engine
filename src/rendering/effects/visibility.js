// Cull objects outside the camera frustum, below a screen pixel, or behind buildings in third-person view.
// Camera culling does not remove shadow casters from the light's frustum.
//
// Vista works in block coordinates (S.mundo, with x, height, and z = -y). bairro.js uses the same class with or without effects.
// F.visivel describes the most recently rendered frame:
//   F.visivel.olho                    Camera position in block coordinates. S.mundo moves and rotates on tower entry.
//   F.visivel.eu                      Player position in the same coordinates, or null outside gameplay.
//   F.visivel.local(v, para)          Transform a scene point, such as J.pos, into block coordinates.
//   F.visivel.cena(v, para)           Transform a block point into scene coordinates.
//   F.visivel.longe                   Distance in meters from the player or orthographic view to the block edge, or 0 inside.
//   F.visivel.ativo                   The block is visible and close enough for local effects.
//   F.visivel.chao                    The ground-level block is visible up to 6 m high.
//   F.visivel.ponto(x, y, z)           Screen pixels per meter, used for detail and update frequency.
//   F.visivel.esfera(x, y, z, r)       Test a sphere against the camera frustum.
//   F.visivel.projeta(x, y, z, r, luz) Test whether a sphere's shadow can enter the view. luz points toward the sun in scene coordinates.
//                                    Use this only with per-frame shadow maps. Cached maps need all casters inside the light's frustum.
import * as T from 'three';
import { recorta, PISO } from '../../world/city-block.js';

const COL = 1024,
  FULL_TURN = Math.PI * 2,
  OCCLUSION_RANGE = 260,
  EDGE_SEGMENT_LENGTH = 8;
const dist2 = (x, z) => Math.sqrt(x * x + z * z);

// A vertical building occluder extends from ground level to topo. p is its footprint in meters (x, z), in either winding order.
export function tapume(p, topo, aceso = null) {
  let area = 0;
  p.forEach(([x, z], i) => {
    const [a, b] = p[(i + 1) % p.length];
    area += x * b - a * z;
  });
  if (area > 0) p = p.slice().reverse();
  const e = [];
  let x0 = 1e9,
    z0 = 1e9,
    x1 = -1e9,
    z1 = -1e9;
  p.forEach(([x, z], i) => {
    const [a, b] = p[(i + 1) % p.length],
      L = dist2(a - x, b - z),
      n = Math.max(1, Math.ceil(L / EDGE_SEGMENT_LENGTH));
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    z0 = Math.min(z0, z);
    z1 = Math.max(z1, z);
    if (L < 0.01) return;
    for (let k = 0; k < n; k++) {
      const f = k / n,
        g = (k + 1) / n;
      e.push(
        x + (a - x) * f,
        z + (b - z) * f,
        x + (a - x) * g,
        z + (b - z) * g,
        -(b - z) / L,
        (a - x) / L,
      );
    } // The last two components are the outward normal.
  });
  return { e: new Float32Array(e), n: e.length / 6, topo, y0: 0, y1: topo, x0, z0, x1, z1, aceso };
}

export class Vista {
  constructor() {
    this.pv = new T.Matrix4();
    this.inv = new T.Matrix4();
    this.olho = new T.Vector3();
    this.pl = new Float64Array(24);
    this.planeEnd = this.pl.length;
    this.hor = new Float32Array(COL);
    this.C = new Float32Array(COL + 1);
    this.N = new Float32Array(COL + 1);
    for (let i = 0; i <= COL; i++) {
      const a = (i / COL - 0.5) * FULL_TURN;
      this.C[i] = Math.cos(a);
      this.N[i] = Math.sin(a);
    }
    this.tapumes = [];
    this.cresce(2048);
    this.campo = false;
    this.escala = 1;
    this.ligada = true;
    this.ocultos = 0;
  }
  cresce(n) {
    this.chaves = new Float64Array(n);
    this.lados = new Float64Array(n);
    this.g = new Float32Array(n * 6);
    this.cap = n;
  }
  // Update the camera. mundo defines the coordinate axes and alto is the viewport height in pixels.
  poe(cam, mundo, alto, sidePlanesOnly = false) {
    const e = this.pv
        .multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
        .multiply(mundo.matrixWorld).elements,
      p = this.pl;
    this.campo = !!cam.isPerspectiveCamera;
    // CubeCamera uses a negative field of view, which flips the sign of the vertical scale.
    this.escala = (Math.abs(cam.projectionMatrix.elements[5]) * alto) / 2;
    this.planeEnd = sidePlanesOnly ? 16 : p.length;
    this.olho
      .setFromMatrixPosition(cam.matrixWorld)
      .applyMatrix4(this.inv.copy(mundo.matrixWorld).invert());
    for (let i = 0; i < this.planeEnd / 4; i++) {
      const s = i & 1 ? 1 : -1,
        c = i >> 1,
        a = e[3] + s * e[c],
        b = e[7] + s * e[4 + c],
        d = e[11] + s * e[8 + c],
        w = e[15] + s * e[12 + c],
        l = Math.sqrt(a * a + b * b + d * d);
      p[i * 4] = a / l;
      p[i * 4 + 1] = b / l;
      p[i * 4 + 2] = d / l;
      p[i * 4 + 3] = w / l;
    }
  }
  // The neighborhood includes the block's static objects. In the isometric interior, cache a nearby subset to test each frame.
  estaticos(itens, dentro, dono = this) {
    if (this.campo || !dentro) {
      dono.recorte = null;
      return itens;
    }
    const c = dono.recorte,
      e = this.pv.elements;
    if (
      c &&
      c.itens === itens &&
      c.id === dentro.id &&
      c.k === dentro.k &&
      this.olho.distanceToSquared(c.olho) <= 16 &&
      c.base.every((x, i) => Math.abs(x - e[i]) < 1e-9)
    )
      return c.lista;
    const lista = [];
    for (const it of itens) {
      it.visto = false;
      if (this.caixa(it, 5)) lista.push(it);
    }
    dono.recorte = {
      itens,
      id: dentro.id,
      k: dentro.k,
      base: e.slice(0, 12),
      olho: this.olho.clone(),
      lista,
    };
    return lista;
  }
  caixa(b, margin = 0) {
    const p = this.pl;
    for (let i = 0; i < this.planeEnd; i += 4) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2];
      if (
        x * (x > 0 ? b.x1 : b.x0) +
          y * (y > 0 ? b.y1 : b.y0) +
          z * (z > 0 ? b.z1 : b.z0) +
          p[i + 3] <
        -margin
      )
        return false;
    }
    return true;
  }
  esfera(x, y, z, r) {
    const p = this.pl;
    for (let i = 0; i < this.planeEnd; i += 4)
      if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -r) return false;
    return true;
  }
  // A swept sphere is outside the frustum when both endpoints are outside the same plane.
  rastro(x, y, z, X, Y, Z, r) {
    const p = this.pl;
    for (let i = 0; i < this.planeEnd; i += 4) {
      const d = p[i + 3] + r;
      if (
        p[i] * x + p[i + 1] * y + p[i + 2] * z + d < 0 &&
        p[i] * X + p[i + 1] * Y + p[i + 2] * Z + d < 0
      )
        return false;
    }
    return true;
  }
  // Screen pixels per meter at the closest point on the box.
  ponto(b) {
    if (!this.campo) return this.escala;
    const o = this.olho,
      x = Math.max(b.x0 - o.x, 0, o.x - b.x1),
      y = Math.max(b.y0 - o.y, 0, o.y - b.y1),
      z = Math.max(b.z0 - o.z, 0, o.z - b.z1);
    return this.escala / Math.max(0.1, Math.sqrt(x * x + y * y + z * z));
  }

  /* Occlusion treats buildings as upright prisms on flat ground. Each of 1024 directions stores the horizon slope blocked by buildings.
       Traverse from near to far and hide an object when its top falls below the horizon in every covered direction.
       Rebuild from geometry every frame. Process the first n objects in l ({ x0, z0, x1, z1, y1, visto }), set visto = false on
       occluded objects, and return their near-to-far order. */
  tapa(l, n) {
    const { x: ox, y: oy, z: oz } = this.olho,
      h = this.hor,
      C = this.C,
      S = this.N,
      g = this.g,
      q = this.chaves,
      w = this.lados,
      RAD = COL / FULL_TURN;
    h.fill(-1e9);
    this.ocultos = 0;
    for (let i = 0; i < n; i++) {
      const b = l[i],
        x = Math.max(b.x0 - ox, 0, ox - b.x1),
        z = Math.max(b.z0 - oz, 0, oz - b.z1);
      b.d = dist2(x, z);
      q[i] = Math.round(b.d * 1000) * 16384 + i;
    }
    const objectOrder = q.subarray(0, n).sort();
    let m = 0;
    if (this.ligada && this.campo)
      for (const t of this.tapumes) {
        const x = Math.max(t.x0 - ox, 0, ox - t.x1),
          z = Math.max(t.z0 - oz, 0, oz - t.z1);
        if (
          x * x + z * z > OCCLUSION_RANGE * OCCLUSION_RANGE ||
          (t.aceso && !t.aceso.visible) ||
          t.oculto ||
          !this.caixa(t)
        )
          continue;
        const e = t.e,
          k = t.n,
          facesCamera = (i) =>
            e[i * 6 + 4] * (ox - e[i * 6]) + e[i * 6 + 5] * (oz - e[i * 6 + 1]) > 0.05;
        for (let i = 0, f = facesCamera(k - 1), a = facesCamera(0); i < k; i++) {
          const s = i + 1 < k ? facesCamera(i + 1) : facesCamera(0);
          if (a && m < this.cap) {
            const o = i * 6,
              ax = e[o] - ox,
              az = e[o + 1] - oz,
              bx = e[o + 2] - ox,
              bz = e[o + 3] - oz,
              c0 = (Math.atan2(az, ax) / FULL_TURN + 0.5) * COL;
            let c1 = (Math.atan2(bz, bx) / FULL_TURN + 0.5) * COL;
            if (c1 - c0 > COL / 2) c1 -= COL;
            else if (c0 - c1 > COL / 2) c1 += COL;
            // Include the shared corner between adjacent walls and exclude a corner at the silhouette.
            const ascending = c1 > c0,
              lo = ascending
                ? f
                  ? Math.floor(c0)
                  : Math.ceil(c0)
                : s
                  ? Math.floor(c1)
                  : Math.ceil(c1),
              hi = ascending
                ? s
                  ? Math.ceil(c1)
                  : Math.floor(c1)
                : f
                  ? Math.ceil(c0)
                  : Math.floor(c0),
              j = m * 6;
            if (hi > lo) {
              g[j] = lo;
              g[j + 1] = hi;
              g[j + 2] = e[o + 4];
              g[j + 3] = e[o + 5];
              g[j + 4] = ax * e[o + 4] + az * e[o + 5];
              g[j + 5] = t.topo - oy;
              w[m] = Math.round(Math.max(dist2(ax, az), dist2(bx, bz)) * 1000) * 16384 + m;
              m++;
            }
          }
          f = a;
          a = s;
        }
      }
    const lados = w.subarray(0, m).sort();
    let v = 0;
    for (let i = 0; i < n; i++) {
      const b = l[objectOrder[i] % 16384];
      while (v < m && lados[v] < objectOrder[i]) {
        const j = (lados[v++] % 16384) * 6,
          lo = g[j],
          hi = g[j + 1],
          nx = g[j + 2],
          nz = g[j + 3],
          c = g[j + 4],
          y = g[j + 5];
        let a = ((lo % COL) + COL) % COL,
          d0 = c / Math.min(-1e-4, nx * C[a] + nz * S[a]);
        for (let k = lo; k < hi; k++) {
          const d1 = c / Math.min(-1e-4, nx * C[a + 1] + nz * S[a + 1]),
            r = y / (y > 0 ? Math.max(d0, d1) : Math.min(d0, d1));
          if (r > h[a]) h[a] = r;
          d0 = d1;
          if (++a === COL) a = 0;
        }
      }
      b.visto = true;
      if (!v || b.d < 1) continue;
      // Find the two footprint corners that define the object's silhouette from the camera.
      const px = ox < b.x0 ? -1 : ox > b.x1 ? 1 : 0,
        pz = oz < b.z0 ? -1 : oz > b.z1 ? 1 : 0,
        nx = px < 0 ? b.x0 : b.x1,
        nz = pz < 0 ? b.z0 : b.z1,
        fx = px < 0 ? b.x1 : b.x0,
        fz = pz < 0 ? b.z1 : b.z0;
      let c0 =
          Math.atan2((px ? (pz ? nz : b.z0) : nz) - oz, (px ? (pz ? fx : nx) : b.x0) - ox) * RAD +
          COL / 2,
        c1 = Math.atan2((px ? (pz ? fz : b.z1) : nz) - oz, (px ? nx : b.x1) - ox) * RAD + COL / 2;
      if (c1 - c0 > COL / 2) c1 -= COL;
      else if (c0 - c1 > COL / 2) c1 += COL;
      if (c0 > c1) {
        const t = c0;
        c0 = c1;
        c1 = t;
      }
      const alto = b.y1 + 0.3 - oy,
        r =
          alto > 0
            ? alto / b.d
            : alto / dist2(Math.max(ox - b.x0, b.x1 - ox), Math.max(oz - b.z0, b.z1 - oz));
      let a = ((Math.floor(c0) % COL) + COL) % COL,
        visible = false;
      for (let k = Math.floor(c0); k <= c1; k++) {
        if (h[a] < r) {
          visible = true;
          break;
        }
        if (++a === COL) a = 0;
      }
      if (!visible) {
        b.visto = false;
        this.ocultos++;
      }
    }
    return objectOrder;
  }
}

export function cria(F) {
  const { S, Q } = F,
    BASE = T.Object3D.prototype,
    { mundo } = S,
    localView = new Vista(),
    v = new T.Vector3(),
    w = new T.Vector3(),
    m = new T.Matrix4(),
    rel = new T.Matrix4(),
    caixa = new T.Box3(),
    frozenGroups = new WeakSet();
  let itens = [],
    tapumes = [],
    occluderOwner = null,
    needsRebuild = true,
    layersMasked = false;
  const vista = () => S.bairro?.vista || localView,
    lados = (k) => Q.guia.map((p) => p[k]),
    groundBounds = {
      x0: Math.min(...lados(0)) - 12,
      y0: -1,
      z0: -Math.max(...lados(1)) - 12,
      x1: Math.max(...lados(0)) + 12,
      y1: 6,
      z1: -Math.min(...lados(1)) + 12,
      visto: true,
      d: 0,
    },
    blockBounds = { ...groundBounds, y1: 75 },
    eu = new T.Vector3();
  const visivel = (F.visivel = {
    get vista() {
      return vista();
    },
    olho: new T.Vector3(),
    eu: null,
    longe: 0,
    ativo: true,
    chao: true,
    local: (p, para = new T.Vector3()) =>
      para.copy(p).applyMatrix4(m.copy(mundo.matrixWorld).invert()),
    cena: (p, para = new T.Vector3()) => para.copy(p).applyMatrix4(mundo.matrixWorld),
    ponto(x, y, z) {
      const V = vista(),
        o = V.olho;
      return V.campo ? V.escala / Math.max(0.1, Math.hypot(x - o.x, y - o.y, z - o.z)) : V.escala;
    },
    esfera: (x, y, z, r) => vista().esfera(x, y, z, r),
    projeta(x, y, z, r, luz) {
      const d = v.copy(luz).transformDirection(m.copy(mundo.matrixWorld).invert()),
        t = Math.max(0, y + r) / Math.max(0.05, d.y);
      return vista().rastro(x, y, z, x - d.x * t, y - d.y * t, z - d.z * t, r);
    },
  });

  /* ---------- Frozen transforms for static objects ---------- */
  // Only poeQuadro moves S.mundo and then forces a matrix update. Leaving matrixAutoUpdate enabled on a group would update every child each frame.
  S.cena.matrixAutoUpdate = mundo.matrixAutoUpdate = F.grupo.matrixAutoUpdate = false;
  mundo.updateMatrixWorld = function (force) {
    if (force) this.updateMatrix();
    BASE.updateMatrixWorld.call(this, force);
  };
  function freezeTransforms(g) {
    let hasMovingGate = false;
    g.traverse((o) => {
      if (o.userData.portao) hasMovingGate = true;
      else {
        o.updateMatrix();
        o.matrixAutoUpdate = false;
      }
    });
    g.updateMatrixWorld(true);
    if (hasMovingGate || frozenGroups.has(g)) return; // Gameplay opens and closes gates.
    frozenGroups.add(g);
    if (!Object.hasOwn(g, 'updateMatrixWorld'))
      g.updateMatrixWorld = function (force) {
        if (force) BASE.updateMatrixWorld.call(this, true);
      };
  }

  /* ---------- Cullable objects ---------- */
  const STATIC_GROUP_NAMES = ['fundidos', 'vegetacao', 'cenario'];
  function rebuildBounds() {
    needsRebuild = false;
    restoreLayers();
    mundo.updateMatrixWorld(true);
    const grupos = [...S.fixos, ...S.predios.values()].filter(
        (g) => !g.userData.id?.startsWith('t'),
      ),
      fixos = F.grupo.children.filter((g) => STATIC_GROUP_NAMES.includes(g.name));
    grupos.push(...fixos);
    m.copy(mundo.matrixWorld).invert();
    const volta = m.clone();
    itens = [];
    for (const g of grupos) {
      freezeTransforms(g);
      g.traverse((o) => {
        if (
          !o.isMesh ||
          o.userData.portao ||
          !o.frustumCulled ||
          (!o.isInstancedMesh && Object.hasOwn(o, 'boundingSphere'))
        )
          return; // A mesh with its own bounding sphere may already be hidden by mesh merging.
        if (o.userData.caixa) caixa.copy(o.userData.caixa).expandByScalar(2);
        else if (o.isInstancedMesh) {
          const n = o.count;
          o.count = o.instanceMatrix.count;
          o.computeBoundingBox();
          o.count = n;
          caixa.copy(o.boundingBox).expandByScalar(0.3);
        } else {
          if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
          caixa.copy(o.geometry.boundingBox).expandByScalar(0.1);
        }
        caixa.applyMatrix4(rel.multiplyMatrices(volta, o.matrixWorld));
        const { min: a, max: b } = caixa;
        if (a.x <= b.x)
          itens.push({
            x0: a.x,
            y0: a.y,
            z0: a.z,
            x1: b.x,
            y1: b.y,
            z1: b.z,
            d: 0,
            visto: true,
            o,
            mascara: 1,
          });
      });
    }
    if (occluderOwner)
      occluderOwner.tapumes = occluderOwner.tapumes.filter((t) => !tapumes.includes(t));
    occluderOwner = vista();
    const c = (p) => p.map(([x, y]) => [x, -y]);
    tapumes = [
      ...Q.predios.map((B) => [B.id, B.baixo ? B.p : recorta(B.p, 0.74)]),
      ...Q.baixos.map((b) => [
        b.id,
        [
          [b.c[0], b.c[1]],
          [b.c[2], b.c[1]],
          [b.c[2], b.c[3]],
          [b.c[0], b.c[3]],
        ],
        PISO + b.h,
      ]),
    ].map(([id, p, h]) => {
      const g = S.predios.get(id),
        t = tapume(c(p), h || g.userData.topo - 6, g);
      t.id = id;
      return t;
    });
    occluderOwner.tapumes.push(...tapumes);
    const l = [...itens, groundBounds, blockBounds];
    if (S.bairro) S.bairro.extras = l;
    else {
      localView.itens = l;
      localView.fila = new Array(l.length);
      if (l.length > localView.cap) localView.cresce(l.length);
    }
  }
  // Outside the neighborhood, run the same visibility pass that bairro.js runs before rendering.
  function updateCulling(cam) {
    const V = localView,
      f = V.fila;
    V.poe(cam, mundo, S.canvas.clientHeight || 1);
    let n = 0;
    for (const e of V.estaticos(V.itens, S.dentro)) {
      e.visto = false;
      if (V.caixa(e)) f[n++] = e;
    }
    if (V.campo) V.tapa(f, n);
    else for (let i = 0; i < n; i++) f[i].visto = true;
  }
  // Mask occluded objects only for the camera pass. Restore their layers before rendering shadows and leave visible under its existing owners.
  function maskOccludedLayers() {
    restoreLayers();
    for (const e of itens)
      if (!e.visto) {
        e.mascara = e.o.layers.mask;
        e.o.layers.mask = 0;
      }
    layersMasked = true;
  }
  function restoreLayers() {
    if (!layersMasked) return;
    layersMasked = false;
    for (const e of itens) if (!e.visto) e.o.layers.mask = e.mascara;
  }
  const fim = new T.Object3D();
  fim.isLOD = fim.autoUpdate = true;
  fim.update = restoreLayers;
  fim.name = 'fim-da-vista';
  S.cena.add(fim); // Three.js updates LOD objects while building the render list. This one follows the world group.

  const previousBeforeRender = S.cena.onBeforeRender;
  const previousAfterRender = S.cena.onAfterRender;
  S.cena.onAfterRender = function (r, c, cam) {
    if (cam !== S.cam && c.overrideMaterial) S.bairro?.restoreViewRanges();
    previousAfterRender.call(this, r, c, cam);
  };
  S.cena.onBeforeRender = function (r, c, cam, ...renderTargetArgs) {
    const activeCamera = cam === S.cam && !needsRebuild;
    if (activeCamera) {
      if (!S.bairro) updateCulling(cam);
      const V = vista(),
        J = F.jogo();
      visivel.olho.copy(V.olho);
      visivel.eu = J ? visivel.local(J.pos, eu) : null;
      visivel.ativo = blockBounds.visto && V.ponto(blockBounds) > 1.2;
      visivel.chao = groundBounds.visto && visivel.ativo;
      const o = visivel.eu || (V.campo ? V.olho : null);
      visivel.longe = o
        ? Math.hypot(
            Math.max(blockBounds.x0 - o.x, 0, o.x - blockBounds.x1),
            Math.max(blockBounds.z0 - o.z, 0, o.z - blockBounds.z1),
          )
        : visivel.ativo
          ? 0
          : 1e3;
    }
    previousBeforeRender.call(this, r, c, cam, ...renderTargetArgs);
    // Rain's top-down height pass needs every surface within its coverage.
    if (cam !== S.cam && c.overrideMaterial && renderTargetArgs[0])
      S.bairro?.updateCaptureRanges(cam, mundo, renderTargetArgs[0].height, false, 0);
    if (activeCamera && renderTargetArgs.length && F.nivel) maskOccludedLayers();
    else restoreLayers(); // A call without a render target only compiles shaders.
  };
  return {
    atualizaCaixas() {
      needsRebuild = true;
    },
    refez() {
      needsRebuild = true;
      S.bairro?.veste();
    },
    nivel() {
      needsRebuild = true;
      // passo() stops with effects off, so these occluders would miss building and floor changes.
      if (!F.nivel && occluderOwner)
        occluderOwner.tapumes = occluderOwner.tapumes.filter((t) => !tapumes.includes(t));
      S.bairro?.veste();
    },
    passo() {
      if (needsRebuild || occluderOwner !== vista()) rebuildBounds();
      const id = S.dentro?.id;
      for (const t of tapumes) t.oculto = t.id !== undefined && t.id === id;
    }, // An open building is cut away and does not occlude anything.
  };
}

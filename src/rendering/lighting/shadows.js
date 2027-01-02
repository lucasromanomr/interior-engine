// Cache sun and nearest-lamp shadows between frames at F.q.sombra quality 1 or 2. ceu.js configures this module.
//
// Static casters use a cached map. Sun movement, focus crossing a cell, or F.sombra() starts a replacement in a separate buffer.
// Draw that map in slices, then publish it together with its matrix.
// Moving casters draw over a copy of the cached map. Restore only the regions they touch. Moving casters include the player,
// doors, game effects, balls, gates, the vida group, and objects with userData.move === true.
// Set userData.move on the moving root before adding it to the scene. Moving it then needs no F.sombra() call.
// Opaque meshes in a moving group cast shadows automatically. Set userData.semSombra to exclude a mesh.
// One depth atlas holds the far, near, and lamp maps. A single sampler and one map per point keep shader compilation light.
// Hardware interpolates depth comparisons with percentage-closer filtering (PCF).
import * as T from 'three';

const { min, max, floor, ceil, abs } = Math;
export const SOMBRA = `
#if defined( USE_FOG ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
	uniform highp sampler2DShadow ceuMapa;
	uniform mat4 ceuM[ 2 ], ceuMLamp; uniform vec4 ceuInfo[ 2 ], ceuLampInfo, ceuLugar; uniform float ceuTemPerto, ceuRaio;
	// The near map sits to the right of the far map, above the lamp map.
	// Medium quality takes one PCF sample and High takes four. Reflections use the same filter.
	float ceuPCF( vec3 q, float raio ) {
		if ( raio == 0. ) return textureGrad( ceuMapa, q, vec2( 0. ), vec2( 0. ) );
		vec3 d = vec3( ceuLugar.xy * raio, 0. );
		return .25 * ( textureGrad( ceuMapa, q + d, vec2( 0. ), vec2( 0. ) )
			+ textureGrad( ceuMapa, q - d, vec2( 0. ), vec2( 0. ) )
			+ textureGrad( ceuMapa, q + vec3( d.x, -d.y, 0. ), vec2( 0. ), vec2( 0. ) )
			+ textureGrad( ceuMapa, q - vec3( d.x, -d.y, 0. ), vec2( 0. ), vec2( 0. ) ) );
	}
	float ceuFiltra( int i, vec4 P, vec4 F, out float borda ) {
		vec4 I = ceuInfo[ i ];
		vec3 q = ( ceuM[ i ] * ( P + F * I.y ) ).xyz;
		vec2 b = min( q.xy, 1. - q.xy );
		borda = smoothstep( 0., I.w, min( b.x, b.y ) );
		if ( borda <= 0. || q.z >= 1. || q.z <= 0. ) return 1.;
		#ifdef DOUBLE_SIDED
			q.z -= ( .05 + I.y * .25 ) / I.z;
		#else
			q.z -= ( .009 + I.y * .25 ) / I.z;
		#endif
		q.xy = ( vec2( i == 0 ? ceuLugar.z : 0., 0. ) + clamp( q.xy * I.x, vec2( 1.5 ), vec2( I.x - 1.5 ) ) ) * ceuLugar.xy;
		return ceuPCF( q, ceuRaio );
	}
	float ceuSombra( float nl ) {
		vec3 N = cross( dFdx( vCeuP ), dFdy( vCeuP ) );
		#ifdef STANDARD
			if ( nl <= 0. ) return 1.;
		#endif
		float n2 = dot( N, N );
		N = n2 > 0. ? N * inversesqrt( n2 ) : ceuLuz;
		float c = dot( N, ceuLuz );
		if ( c < 0. ) N = -N;
		vec4 P = vec4( vCeuP + N * .003, 1. ), F = vec4( N * .9 * sqrt( max( 0., 1. - c * c ) ), 0. );
		float perto = 1., peso = 0., borda;
		if ( ceuTemPerto > .5 ) perto = ceuFiltra( 0, P, F, peso );
		if ( peso >= 1. ) return perto;
		float longe = ceuFiltra( 1, P, F, borda );
		return mix( mix( 1., longe, borda ), perto, peso );
	}
	float ceuSombraLampada() {
		if ( ceuLampInfo.x <= 0. ) return 1.;
		vec4 p = ceuMLamp * vec4( vCeuP, 1. );
		if ( p.w <= 0. ) return 1.;
		vec3 q = p.xyz / p.w;
		vec2 b = min( q.xy, 1. - q.xy );
		float borda = min( b.x, b.y );
		if ( borda <= 0. || q.z >= 1. ) return 1.;
		q.xy = ( ceuLugar.zw + clamp( q.xy * 512., vec2( 1.5 ), vec2( 510.5 ) ) ) * ceuLugar.xy;
		q.z -= ceuLampInfo.w / p.w;
		return 1. - ceuLampInfo.x * smoothstep( 0., .1, borda ) * ( 1. - ceuPCF( q, ceuRaio ) );
	}
#endif`;

export function criaSombras(F) {
  const { S, u } = F,
    R = S.render,
    gl = R.getContext(),
    canvas = R.domElement,
    atlasTexture = new T.ExternalTexture(),
    UNIT_EXTENTS = new T.Vector2(1, 1),
    UP = new T.Vector3(0, 1, 0);
  const m4 = () => new T.Matrix4(),
    v4 = () => new T.Vector4();
  Object.assign(u, {
    ceuMapa: { value: null },
    ceuM: { value: [m4(), m4()] },
    ceuMLamp: { value: m4() },
    ceuInfo: { value: [v4(), v4()] },
    ceuLampInfo: { value: v4() },
    ceuTemPerto: { value: 0 },
    ceuRaio: { value: 0 },
    ceuLugar: { value: v4() },
  });
  let E = R.state,
    mapa = null,
    original = null,
    q = 0,
    shadowDistance = 1,
    G = null,
    P = null,
    L = null,
    version = 0,
    build = null,
    activeNear = 0,
    activeFar = 0,
    context = null,
    request = null,
    rebuildCount = 0,
    lastNearUpdate = 0,
    lastFarUpdate = 0,
    mundo = m4(),
    movingCasters = [],
    movingRoots = new Set(),
    collectionGame = null,
    collectionChildren = -1,
    collectionDoor = null,
    collectionItem = null,
    collectionBall = null,
    boundsReady = false,
    boundsRevision = 0,
    enabledCasters = new Set(),
    vez = 0,
    lastCollectionTime = -1e9,
    lastCollectionVersion = -1;

  /* ---------- GPU resources ---------- */
  function faz(w, h, compareDepth) {
    const t = gl.createTexture(),
      filter = compareDepth ? gl.LINEAR : gl.NEAREST;
    E.bindTexture(gl.TEXTURE_2D, t, gl.TEXTURE0);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, w, h);
    for (const [k, v] of [
      [gl.TEXTURE_MIN_FILTER, filter],
      [gl.TEXTURE_MAG_FILTER, filter],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, k, v);
    if (compareDepth) {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    const f = gl.createFramebuffer();
    E.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
    gl.drawBuffers([gl.NONE]);
    const rt = new T.WebGLRenderTarget(w, h);
    R.setRenderTargetFramebuffer(rt, f);
    return { t, f, rt, w, h }; // Three.js binds the existing framebuffer as it does for VR.
  }
  const regions = () => ({ rects: [], count: 0 });
  // est is the static target at column col. The atlas region starts at (x, 0). alvo is 0 for near and 1 for far.
  const createCascade = (est, tam, col, alvo) => ({
    est,
    tam,
    col,
    alvo,
    x: alvo ? 0 : G.l,
    cam: new T.OrthographicCamera(-1, 1, 1, -1, 1, 460),
    M: m4(),
    info: v4(),
    frente: new T.Frustum(),
    dir: new T.Vector3(),
    foco: new T.Vector3(),
    r: 0,
    version: -1,
    ok: false,
    cheio: false,
    movingRegions: regions(),
    doorRegions: regions(),
    movingIds: [],
    doors: [],
  });
  const mapSizeFor = (n, distance) => {
    const base = F.movel ? 1024 : 2048;
    const scale = distance === 0 ? 0.75 : distance === 2 ? 1.25 : 1;
    // The fixed 512px lamp tile needs at least half of a 1024px far map.
    return min(max(1024, base * n * scale), base * 2, R.capabilities.maxTextureSize >> 1);
  };
  function allocateMaps() {
    disposeMaps();
    const l = mapSizeFor(q, shadowDistance),
      p = l / 2,
      previousTarget = R.getRenderTarget(),
      face = R.getActiveCubeFace(),
      mip = R.getActiveMipmapLevel();
    try {
      G = {
        l,
        p,
        movel: F.movel,
        longeE: [faz(l, l), faz(l, l)],
        pertoE: faz(l, p),
        mapa: faz(l + p, l, true),
      };
    } finally {
      R.setRenderTarget(previousTarget, face, mip);
    }
    atlasTexture.sourceTexture = G.mapa.t;
    P = [0, 1].map((i) => createCascade(G.pertoE, p, i, 0));
    L = [0, 1].map((i) => createCascade(G.longeE[i], l, 0, 1));
    u.ceuRaio.value = q === 1 ? 0 : 0.65;
    u.ceuTemPerto.value = 0;
    u.ceuLugar.value.set(1 / (l + p), 1 / l, l, p);
    u.ceuLampInfo.value.set(0, 0, 0, 0.0012);
    build = null;
    context = null;
    activeNear = activeFar = 0;
  }
  function disposeMaps() {
    atlasTexture.sourceTexture = null;
    u.ceuMapa.value = null; // Three.js supplies a comparison texture for the empty sampler.
    u.ceuInfo.value[1].x = u.ceuTemPerto.value = u.ceuLampInfo.value.x = 0;
    build = null;
    luz.shadow.map = null;
    if (!G) return;
    if (E === R.state && !gl.isContextLost()) {
      for (const x of [...G.longeE, G.pertoE, G.mapa]) {
        gl.deleteTexture(x.t);
        gl.deleteFramebuffer(x.f);
        R.properties.remove(x.rt);
      }
      E.unbindTexture();
    }
    G = P = L = null;
  }

  /* ---------- Shadow rendering through Three.js, including materials, leaf cutouts, clipping, and copies ---------- */
  const NO_CULLING = { intersectsObject: () => true },
    viewport = v4(),
    luz = {
      name: 'sombra',
      shadow: {
        autoUpdate: true,
        needsUpdate: true,
        mapSize: new T.Vector2(),
        map: null,
        camera: null,
        getFrameExtents: () => UNIT_EXTENTS,
        getViewportCount: () => 1,
        getViewport: () => viewport,
        getCamera() {
          return this.camera;
        },
        updateMatrices() {},
        getFrustum: () => NO_CULLING,
      },
    },
    emptyCasters = [],
    shadowLights = [luz],
    skipClear = () => {},
    shadowScene = { visible: true, layers: { test: () => false }, children: emptyCasters };
  function renderCasters(l, rt, cam, tam, x, y = 0) {
    if (!l.length) return;
    const s = luz.shadow,
      originalClear = R.clear;
    s.map = rt;
    s.camera = cam;
    s.mapSize.set(tam, tam);
    s.needsUpdate = true;
    viewport.set(x / tam, y / tam, 1, 1);
    shadowScene.children = l;
    R.clear = skipClear;
    mapa.needsUpdate = true;
    try {
      original.call(mapa, shadowLights, shadowScene, S.cam);
    } finally {
      R.clear = originalClear;
      mapa.needsUpdate = false;
      shadowScene.children = emptyCasters;
    }
  }
  const ret = v4();
  function clearDepthRegion(d, tam, x, y = 0) {
    E.bindFramebuffer(gl.FRAMEBUFFER, d.f);
    E.buffers.depth.setMask(true);
    E.buffers.depth.setClear(1);
    E.setScissorTest(true);
    E.scissor(ret.set(x, y, tam, tam));
    gl.clear(gl.DEPTH_BUFFER_BIT);
    E.setScissorTest(false);
  }
  // Blit rectangles between the D16 depth buffers and restore the bindings tracked by Three.js WebGLState.
  // The blit requires neither a fullscreen shader nor a synchronous VAO query.
  function restoreDepthRegions(c, l) {
    E.bindFramebuffer(gl.FRAMEBUFFER, G.mapa.f);
    E.setScissorTest(false);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, c.est.f);
    const x = c.col * c.tam;
    try {
      for (let i = 0; i < l.count; i++) {
        const [a, b, d, e] = l.rects[i];
        gl.blitFramebuffer(
          a + x,
          b,
          d + x,
          e,
          a + c.x,
          b,
          d + c.x,
          e,
          gl.DEPTH_BUFFER_BIT,
          gl.NEAREST,
        );
      }
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, G.mapa.f);
    }
  }

  /* ---------- Moving casters ---------- */
  const isOpaqueCaster = (o) =>
    o.isMesh &&
    o.userData.semSombra !== true &&
    !o.geometry.attributes.aVida &&
    ![o.material]
      .flat()
      .some(
        (m) =>
          m.transparent || m.isMeshBasicMaterial || m.isShaderMaterial || m.depthWrite === false,
      );
  function collectMovingCasters() {
    // Release references to doors and effects from unloaded floors.
    for (const o of enabledCasters) o.castShadow = false;
    enabledCasters.clear();
    const J = F.jogo(),
      vida = F.grupo.getObjectByName('vida'),
      l = [
        J?.p?.g,
        J?.camada,
        ...(J?.bolas || []).map((b) => b.g),
        vida,
        ...S.fixos.flatMap((g) => g.children.filter((o) => o.userData.portao)),
        ...markedCasters,
      ].filter(Boolean);
    movingRoots = new Set(l);
    movingCasters = [];
    for (const r of movingRoots)
      r.traverse((o) => {
        if (!o.isMesh || !(o.castShadow || isOpaqueCaster(o)) || o.userData.semSombra) return;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        if (!o.isSkinnedMesh && o.geometry.boundingSphere.radius < 0.04) return;
        if (!o.castShadow) {
          o.castShadow = true;
          enabledCasters.add(o);
        }
        const player = r === J?.p?.g && o.isSkinnedMesh ? J.p : null;
        // Three.js also visits children of each submitted mesh. Keep that subtree together.
        let nested = o.children.length > 0;
        for (let p = o.parent; p && p !== r.parent; p = p.parent) nested ||= p.isMesh;
        const bounded =
          !nested &&
          !o.isSkinnedMesh &&
          !o.customDepthMaterial &&
          !o.morphTargetInfluences &&
          !o.material.displacementMap &&
          !Array.isArray(o.material);
        movingCasters.push({
          o,
          player,
          bounds: [],
          boundsWorld:
            o.pecas || (bounded && r.userData.portao && !o.isInstancedMesh) ? m4() : null,
          revision: 0,
          bounded,
        });
      });
    // Leave a faint contact shadow from the decals on the ground.
    const m = vida?.children.find((o) => o.isInstancedMesh && o.material.alphaMap);
    if (m)
      m.onBeforeRender = () => {
        if (q) m.material.opacity = 0.24 + 0.1 * u.uNoite.value;
      };
  }
  let markedCasters = [];
  const isInScene = (o) => {
    while (o && o !== S.cena) {
      if (!o.visible) return false;
      o = o.parent;
    }
    return !!o;
  };
  const bola = new T.Sphere(),
    M = m4(),
    V = new T.Vector3();
  function setBounds(x, i, a, b, c, r) {
    const v = (x.bounds[i] ||= new T.Vector4());
    v.set(a, b, c, r);
  }
  function setTransformedBounds(x, i, s, matrix) {
    bola.center.copy(s.center).applyMatrix4(matrix);
    // Bound the largest stretch, including shear from rotated nonuniform scales.
    const e = matrix.elements,
      xx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2],
      yy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6],
      zz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10],
      xy = abs(e[0] * e[4] + e[1] * e[5] + e[2] * e[6]),
      xz = abs(e[0] * e[8] + e[1] * e[9] + e[2] * e[10]),
      yz = abs(e[4] * e[8] + e[5] * e[9] + e[6] * e[10]),
      radius = s.radius * Math.sqrt(max(xx + xy + xz, yy + xy + yz, zz + xz + yz));
    setBounds(
      x,
      i,
      bola.center.x,
      bola.center.y,
      bola.center.z,
      x.o.isSkinnedMesh ? max(2, radius) : radius,
    );
  }
  function updateBounds(x) {
    const { o, player, boundsWorld } = x;
    if (player) {
      V.setFromMatrixPosition(player.g.matrixWorld);
      setBounds(x, 0, V.x, V.y + 0.9, V.z, player.deitado ? 2.2 : 1.35);
      return;
    }
    const s = o.geometry.boundingSphere;
    if (o.isInstancedMesh) {
      // Doors change when they open, close, or follow a moving wall.
      if (
        boundsWorld &&
        x.version === o.instanceMatrix.version &&
        x.count === o.count &&
        boundsWorld.equals(o.matrixWorld)
      )
        return;
      boundsWorld?.copy(o.matrixWorld);
      x.version = o.instanceMatrix.version;
      x.count = o.count;
      x.revision = ++boundsRevision;
      for (let i = 0; i < o.count; i++) {
        M.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld);
        setTransformedBounds(x, i, s, M);
      }
      return;
    }
    if (boundsWorld) {
      if (x.revision && boundsWorld.equals(o.matrixWorld)) return;
      boundsWorld.copy(o.matrixWorld);
      x.revision = ++boundsRevision;
    }
    setTransformedBounds(x, 0, s, o.matrixWorld);
  }
  function mergeRegion(l, a, b, c, d) {
    const { rects } = l;
    for (let i = 0; i < l.count; i++) {
      const r = rects[i];
      if (a <= r[2] && c >= r[0] && b <= r[3] && d >= r[1]) {
        a = min(a, r[0]);
        b = min(b, r[1]);
        c = max(c, r[2]);
        d = max(d, r[3]);
        rects[i] = rects[--l.count];
        rects[l.count] = r;
        i = -1;
      }
    }
    const r = (rects[l.count++] ||= [0, 0, 0, 0]);
    r[0] = a;
    r[1] = b;
    r[2] = c;
    r[3] = d;
  }
  function mergeRegions(to, from) {
    for (let i = 0; i < from.count; i++) {
      const r = from.rects[i];
      mergeRegion(to, r[0], r[1], r[2], r[3]);
    }
  }
  const viewFrustum = new T.Frustum(),
    viewWorld = m4(),
    viewProjection = m4(),
    movingList = [],
    doorList = [],
    restore = regions();
  let cullReceivers = false,
    nextMoving = regions(),
    nextDoors = regions(),
    nextMovingIds = [],
    nextDoorState = [];
  function reachesReceiver(c, sphere, lightDepth) {
    // Extrude the caster away from the sun through the cascade. A camera plane can
    // reject it only when the entire swept sphere misses that plane.
    // Include the receiver's normal offset and the full depth-filter footprint.
    const radius = sphere.w + 0.005 + 4 * c.info.y,
      depth = (1 - lightDepth) * c.info.z + radius;
    let first = 0,
      last = depth;
    for (const plane of viewFrustum.planes) {
      const d = plane.normal.dot(sphere) + plane.constant + radius,
        slope = -plane.normal.dot(c.dir);
      if (slope > 0) first = max(first, -d / slope);
      else if (slope < 0) last = min(last, -d / slope);
      else if (d < 0) return false;
      if (first > last) return false;
    }
    return true;
  }
  function overlaps(a, b) {
    for (let i = 0; i < a.count; i++) {
      const r = a.rects[i];
      for (let j = 0; j < b.count; j++) {
        const s = b.rects[j];
        if (r[0] < s[2] && r[2] > s[0] && r[1] < s[3] && r[3] > s[1]) return true;
      }
    }
    return false;
  }
  function sameState(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  const casterRegions = regions();
  function drawMovingCasters(c, animate) {
    nextMoving.count = nextDoors.count = restore.count = casterRegions.count = 0;
    nextMovingIds.length = nextDoorState.length = movingList.length = doorList.length = 0;
    const t = c.tam,
      e = c.M.elements;
    for (const x of movingCasters) {
      if (!x.vivo) continue;
      const porta = !!x.boundsWorld;
      let entra = false;
      casterRegions.count = 0;
      const count = x.o.count ?? 1;
      for (let i = 0; i < count; i++) {
        const sphere = x.bounds[i],
          { x: X, y: Y, z: Z, w: r } = sphere;
        const a = (e[0] * X + e[4] * Y + e[8] * Z + e[12]) * t,
          b = (e[1] * X + e[5] * Y + e[9] * Z + e[13]) * t,
          k = r / c.info.y + 2,
          x0 = max(0, floor((a - k) / 32) * 32),
          y0 = max(0, floor((b - k) / 32) * 32),
          x1 = min(t, ceil((a + k) / 32) * 32),
          y1 = min(t, ceil((b + k) / 32) * 32);
        if (x0 >= x1 || y0 >= y1) continue;
        const z = e[2] * X + e[6] * Y + e[10] * Z + e[14];
        if (x.bounded && (z * c.info.z + r < 0 || (z - 1) * c.info.z > r)) continue;
        if (!entra) entra = !x.bounded || !cullReceivers || reachesReceiver(c, sphere, z);
        // A batch is drawn as a whole. Save every region its instances can touch.
        mergeRegion(casterRegions, x0, y0, x1, y1);
      }
      if (!entra) continue;
      if (porta) {
        doorList.push(x.o);
        nextDoorState.push(x.o.id, x.revision);
        mergeRegions(nextDoors, casterRegions);
      } else {
        movingList.push(x.o);
        nextMovingIds.push(x.o.id);
        mergeRegions(nextMoving, casterRegions);
      }
    }
    const doorsChanged = c.cheio || !sameState(c.doors, nextDoorState);
    if (!doorsChanged && !(animate && movingList.length) && sameState(c.movingIds, nextMovingIds))
      return;
    if (c.cheio) mergeRegion(restore, 0, 0, t, t);
    else {
      mergeRegions(restore, c.movingRegions);
      mergeRegions(restore, nextMoving);
      if (doorsChanged) {
        mergeRegions(restore, c.doorRegions);
        mergeRegions(restore, nextDoors);
      }
    }
    if (restore.count) {
      restoreDepthRegions(c, restore);
      if (doorsChanged || overlaps(restore, nextDoors)) {
        for (const o of doorList) movingList.push(o);
      }
      renderCasters(movingList, G.mapa.rt, c.cam, t, c.x);
    }
    c.cheio = false;
    let previous = c.movingRegions;
    c.movingRegions = nextMoving;
    nextMoving = previous;
    previous = c.doorRegions;
    c.doorRegions = nextDoors;
    nextDoors = previous;
    let state = c.movingIds;
    c.movingIds = nextMovingIds;
    nextMovingIds = state;
    state = c.doors;
    c.doors = nextDoorState;
    nextDoorState = state;
  }

  /* ---------- Requesting, building, and switching cached maps ---------- */
  const X = new T.Vector3(),
    Y = new T.Vector3(),
    K = new T.Vector3();
  function positionCascade(c, { dir, foco, r, prof }) {
    // Snap the center to whole light-space texels so a stationary sun produces the same map.
    const passo = (2 * r) / c.tam;
    X.crossVectors(UP, dir).normalize();
    Y.crossVectors(dir, X);
    const a = foco.dot(X),
      b = foco.dot(Y);
    K.copy(foco)
      .addScaledVector(X, Math.round(a / passo) * passo - a)
      .addScaledVector(Y, Math.round(b / passo) * passo - b);
    c.dir.copy(dir);
    c.foco.copy(foco);
    c.r = r;
    const k = c.cam;
    k.left = k.bottom = -r;
    k.right = k.top = r;
    k.near = 1;
    k.far = prof;
    k.position.copy(K).addScaledVector(dir, (prof + 1) / 2);
    k.lookAt(K);
    k.updateMatrixWorld(true);
    k.updateProjectionMatrix();
    M.multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse);
    c.frente.setFromProjectionMatrix(M);
    c.M.makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5).multiply(M);
    c.info.set(c.tam, passo, prof - 1, 0.1);
  }
  const triangleCount = (o) => {
    const g = o.geometry;
    return (
      ((g.index ? g.index.count : g.attributes.position?.count || 0) / 3) *
      (o.isInstancedMesh ? o.instanceMatrix.count : 1)
    );
  };
  function beginBuild(c, pedido) {
    const agora = performance.now(),
      fila = [];
    if (lastCollectionVersion !== version || agora - lastCollectionTime > 2000) {
      lastCollectionVersion = version;
      lastCollectionTime = agora;
      const l = [];
      S.cena.traverseVisible((o) => {
        if (o.userData.move === true) l.push(o);
      });
      markedCasters = l;
      collectMovingCasters();
    }
    positionCascade(c, pedido);
    c.version = version;
    c.ok = false;
    clearDepthRegion(c.est, c.tam, c.col * c.tam);
    // Include each caster with its children and skip roots that are handled as moving casters.
    const anda = (o) => {
      if (!o.visible || movingRoots.has(o)) return;
      if (o.castShadow && o.isMesh && o.layers.test(S.cam.layers)) {
        if (!o.frustumCulled || o.children.length || c.frente.intersectsObject(o)) fila.push(o);
        return;
      }
      for (const f of o.children) anda(f);
    };
    anda(S.cena);
    build = { c, fila, i: 0 };
  }
  // Draw a slice per frame, within the time and triangle budgets.
  function drawBuildSlice(tudo) {
    const { c, fila } = build,
      ate = performance.now() + 0.7;
    let tri = 0;
    while (build.i < fila.length) {
      const l = [];
      let n = 0;
      while (build.i < fila.length && l.length < 10 && n < 15e4) {
        const o = fila[build.i++];
        if (isInScene(o)) {
          l.push(o);
          n += triangleCount(o);
        }
      }
      renderCasters(l, c.est.rt, c.cam, c.tam, c.col * c.tam);
      tri += n;
      if (!tudo && (tri > (q > 1 ? 4e5 : 2e5) || performance.now() > ate)) break;
    }
    if (build.i < fila.length) return false;
    c.ok = c.cheio = true;
    build = null;
    rebuildCount++;
    return true;
  }
  const needsRebuild = (c, p, giro, andar) =>
    !c.ok ||
    c.r !== p.r ||
    c.version !== version ||
    c.dir.distanceToSquared(p.dir) > giro * giro ||
    c.foco.distanceTo(p.foco) > andar;
  // Publish the new matrices on the same frame as the atlas update.
  function publishCascade(c) {
    if (c.alvo) {
      activeFar = L.indexOf(c);
      u.ceuMapa.value = atlasTexture;
    } else activeNear = P.indexOf(c);
    u.ceuM.value[c.alvo].copy(c.M);
    u.ceuInfo.value[c.alvo].copy(c.info);
  }
  function rebuildCascade(c, p) {
    beginBuild(c, p);
    drawBuildSlice(true);
    publishCascade(c);
  }
  function prepareMovingBounds() {
    if (boundsReady) return;
    boundsReady = true;
    for (const x of movingCasters) {
      const o = x.o;
      x.vivo = !!(o.count ?? 1) && o.castShadow && o.layers.test(S.cam.layers) && isInScene(o);
      if (x.vivo) updateBounds(x);
    }
  }
  function hasSecondaryReceivers(J) {
    // Secondary captures share this atlas and can sample receivers beyond the main camera.
    const reflections = F.modulos.reflexos,
      quality = F.q,
      master = F.nivel >= 2 && quality.pos ? quality.reflexos : 0,
      indoor = S.dentro;
    if (!reflections) return false;
    // An error in an effect callback can leave its previously configured render hook active.
    if (reflections.quebrou) return true;
    if (!master) return false;
    if (indoor) return master > 1 && !!indoor.aberto && !!indoor.caixa && Number.isFinite(indoor.h);
    return (
      !!(J && (quality.cityReflection ?? 1)) ||
      !!(quality.waterMirror ?? 1) ||
      (master > 1 && !!(quality.wetMirror ?? 1))
    );
  }
  function updateReceiverFrustum(J) {
    const cull = !hasSecondaryReceivers(J),
      changed = cull !== cullReceivers;
    cullReceivers = cull;
    if (!cull) return changed;
    const cam = S.cam;
    if (
      !changed &&
      viewWorld.equals(cam.matrixWorld) &&
      viewProjection.equals(cam.projectionMatrix)
    )
      return false;
    viewWorld.copy(cam.matrixWorld);
    viewProjection.copy(cam.projectionMatrix);
    viewFrustum.setFromProjectionMatrix(M.multiplyMatrices(viewProjection, cam.matrixWorldInverse));
    return true;
  }
  const lastPlayerPosition = new T.Vector3(Infinity, Infinity, Infinity);
  const movingDoor = (o) => o.instanceMatrix.version !== o.versaoSombra;
  function hasMovingEffects(J) {
    // A lit lamp's halo is static and casts no shadow.
    for (const e of J.efeitos.values()) if (e.i.acao !== 'luz') return true;
    return false;
  }
  const adjustedNear = {},
    adjustedFar = {};
  function renderShadowFrame() {
    let { perto, longe } = request;
    const { chave } = request,
      agora = performance.now();
    if (shadowDistance !== 1) {
      const near = shadowDistance === 0;
      Object.assign(adjustedFar, longe);
      // Cover the same light-space volume in the projection and in the caster cull.
      adjustedFar.r *= near ? 0.7 : 1.35;
      adjustedFar.prof = max(longe.prof, adjustedFar.r * 2.6 + 120);
      longe = adjustedFar;
      if (perto) {
        Object.assign(adjustedNear, perto);
        adjustedNear.r *= near ? 0.85 : 1.15;
        perto = adjustedNear;
      }
    }
    if (mapa.needsUpdate) {
      mapa.needsUpdate = false;
      version++;
    }
    const A = mundo.elements,
      B = S.mundo.matrixWorld.elements;
    let worldTransformChanged = false;
    for (let i = 0; i < 16; i++) if (abs(A[i] - B[i]) > 1e-7) worldTransformChanged = true;
    if (worldTransformChanged) {
      mundo.copy(S.mundo.matrixWorld);
      version++;
    }
    if (chave !== context || worldTransformChanged) {
      // Rebuild both maps in the same frame when the location changes.
      context = chave;
      build = null;
      if (perto) rebuildCascade(P[activeNear ^ 1], perto);
      else P[0].ok = P[1].ok = false;
      rebuildCascade(L[activeFar ^ 1], longe);
    } else {
      if (!build) {
        const faltaP = perto && needsRebuild(P[activeNear], perto, 0.0015, perto.r * 0.17),
          faltaL = needsRebuild(L[activeFar], longe, perto ? 0.003 : 0.0015, longe.r * 0.3);
        if (faltaP && (!faltaL || (vez ^= 1))) beginBuild(P[activeNear ^ 1], perto);
        else if (faltaL) beginBuild(L[activeFar ^ 1], longe);
      }
      if (build) {
        const c = build.c;
        if (drawBuildSlice(false)) publishCascade(c);
      }
    }
    const a = perto && P[activeNear].ok;
    u.ceuTemPerto.value = a ? 1 : 0;

    // The near map follows the action. The far map updates at its own cadence.
    const J = F.jogo(),
      children = J?.camada.children.length,
      door = J?.lotesPortas?.[0],
      item = J?.p?.item,
      ball = J?.bolas?.[0];
    if (
      J !== collectionGame ||
      children !== collectionChildren ||
      door !== collectionDoor ||
      item !== collectionItem ||
      ball !== collectionBall
    ) {
      collectionGame = J;
      collectionChildren = children;
      collectionDoor = door;
      collectionItem = item;
      collectionBall = ball;
      collectMovingCasters();
    }
    if (J) {
      J.p.chao.material.opacity = 0.5 + 0.3 * u.uNoite.value;
    }
    // With one map, update frequently enough to keep the walking contact shadow. Idle animation can wait up to 100 ms.
    const interior = J?.lotesPortas && S.dentro?.k && !perto;
    const idle =
      interior &&
      !J.tarefa &&
      !J.sumido &&
      !hasMovingEffects(J) &&
      lastPlayerPosition.distanceToSquared(J.pos) < 0.0001 &&
      !J.lotesPortas.some(movingDoor);
    const updateInterval = q > 1 ? 15 : 32;
    const farUpdateInterval = perto ? 65 : idle ? 100 : updateInterval;
    // A camera move can expose a previously omitted caster between animation updates.
    const viewChanged = updateReceiverFrustum(J);
    const updateNear = a && (agora - lastNearUpdate > updateInterval || P[activeNear].cheio);
    const updateFar = agora - lastFarUpdate > farUpdateInterval || L[activeFar].cheio;
    boundsReady = false;
    if (updateNear || (a && viewChanged)) {
      prepareMovingBounds();
      drawMovingCasters(P[activeNear], updateNear);
      if (updateNear) lastNearUpdate = agora;
    }
    if (updateFar || viewChanged) {
      prepareMovingBounds();
      drawMovingCasters(L[activeFar], updateFar);
    }
    if (updateFar) {
      lastFarUpdate = agora;
      if (interior) {
        lastPlayerPosition.copy(J.pos);
        for (const o of J.lotesPortas) o.versaoSombra = o.instanceMatrix.version;
      }
    }
    lampada.passo(J, perto ? updateNear : updateFar);
  }

  /* ---------- Nearest lamp shadows for moving casters ---------- */
  const lampada = {
    cam: new T.PerspectiveCamera(60, 1, 0.15, 24),
    frustum: new T.Frustum(),
    casters: [],
    passo(J, ja) {
      const I = u.ceuLampInfo.value,
        l = S.luzes,
        a = l[0];
      if (!J || J.sumido || !a.intensity || (u.uNoite.value < 0.3 && !S.dentro)) {
        I.x = 0;
        G.lampadaOk = false;
        return;
      }
      const p = J.pos,
        d = a.position.distanceTo(p),
        d2 = l[1].intensity ? l[1].position.distanceTo(p) : 99;
      // Fade the shadow as another lamp gets equally close to avoid a sudden jump.
      I.x = 0.9 * min(1, max(0, (d2 - d) / 1.2)) * min(1, max(0, (a.distance - d) / 4));
      if (I.x <= 0) {
        G.lampadaOk = false;
        return;
      }
      const c = this.cam;
      if (!ja && G.lampadaOk && c.position.equals(a.position) && c.far === a.distance + 2) {
        if (!this.casters.length) I.x = 0;
        return;
      }
      prepareMovingBounds();
      c.position.copy(a.position);
      V.copy(p);
      V.y += 0.8;
      c.up.set(0.01, 0.02, 1);
      c.fov = min(110, (2 * Math.atan(3.2 / max(1.2, a.position.distanceTo(V))) * 180) / Math.PI);
      c.far = a.distance + 2;
      c.lookAt(V);
      c.updateMatrixWorld(true);
      c.updateProjectionMatrix();
      M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      this.frustum.setFromProjectionMatrix(M);
      const casters = this.casters;
      casters.length = 0;
      for (const x of movingCasters) {
        if (!x.vivo) continue;
        if (!x.bounded) {
          casters.push(x.o);
          continue;
        }
        const count = x.o.count ?? 1;
        for (let i = 0; i < count; i++) {
          const b = x.bounds[i];
          bola.center.set(b.x, b.y, b.z);
          bola.radius = b.w;
          if (!this.frustum.intersectsSphere(bola)) continue;
          casters.push(x.o);
          break;
        }
      }
      G.lampadaOk = true;
      if (!casters.length) {
        I.x = 0;
        return;
      }
      u.ceuMLamp.value.makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5).multiply(M);
      clearDepthRegion(G.mapa, 512, G.l, G.p);
      renderCasters(casters, G.mapa.rt, c, 512, G.l, G.p);
    },
  };

  function renderShadows(luzes, cena, cam) {
    if (cam !== S.cam || cena !== S.cena || !request || !luzes.length) return;
    if (!G) allocateMaps();
    const alvo = R.getRenderTarget(),
      face = R.getActiveCubeFace(),
      nivel = R.getActiveMipmapLevel();
    try {
      renderShadowFrame();
    } finally {
      R.setRenderTarget(alvo, face, nivel);
    }
  }
  function attachShadowMap() {
    E = R.state;
    mapa = R.shadowMap;
    original = mapa.render;
    mapa.render = renderShadows;
  }
  function detachShadowMap() {
    if (mapa?.render === renderShadows) mapa.render = original;
    mapa = original = null;
    canvas.removeEventListener('webglcontextlost', disposeMaps);
    canvas.removeEventListener('webglcontextrestored', restoreShadowMap);
  }
  function restoreShadowMap() {
    // Three.js replaces its shadow map and WebGL state in its restore listener.
    if (gl.isContextLost() || mapa === R.shadowMap) return;
    const stillActive = q && S.render === R && (!mapa || mapa.render === renderShadows);
    disposeMaps();
    detachShadowMap();
    if (stillActive) watchContext();
  }
  function watchContext() {
    if (!gl.isContextLost()) attachShadowMap();
    canvas.addEventListener('webglcontextlost', disposeMaps);
    canvas.addEventListener('webglcontextrestored', restoreShadowMap);
  }
  return {
    // perto and longe carry { dir, foco, r, prof }. perto can be null. chave changes with location.
    pede(x) {
      request = x;
    },
    nivel(n) {
      const distance = F.q?.shadowDistance ?? 1;
      if (shadowDistance !== distance) {
        shadowDistance = distance;
        context = null;
      }
      if (n === q && (!n || (G?.l === mapSizeFor(n, distance) && G.movel === F.movel))) return;
      q = n;
      if (q) {
        S.sol.shadow.map?.dispose();
        S.sol.shadow.map = null;
        collectionChildren = -1;
        if (!gl.isContextLost()) allocateMaps();
        if (!mapa) watchContext();
      } else {
        disposeMaps();
        detachShadowMap();
        for (const o of enabledCasters) o.castShadow = false;
        enabledCasters.clear();
        movingCasters = [];
        movingList.length = doorList.length = lampada.casters.length = 0;
        request = null;
        const J = F.jogo();
        if (J) J.p.chao.material.opacity = 1;
        R.shadowMap.needsUpdate = true;
      }
    },
    estado: () => ({
      mapa: G?.l || 0,
      leituras: !G ? 0 : q === 1 ? 1 : 4,
      refeitos: rebuildCount,
      versao: version,
      atual: activeNear,
      distante: activeFar,
      obra: !!build,
      moveis: movingCasters.length,
    }),
  };
}

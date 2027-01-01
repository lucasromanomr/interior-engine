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
    E = R.state,
    mapa = R.shadowMap,
    original = mapa.render,
    UNIT_EXTENTS = new T.Vector2(1, 1),
    UP = new T.Vector3(0, 1, 0);
  const textureUniform = () => ({ value: new T.Texture() }),
    m4 = () => new T.Matrix4(),
    v4 = () => new T.Vector4();
  Object.assign(u, {
    ceuMapa: textureUniform(),
    ceuM: { value: [m4(), m4()] },
    ceuMLamp: { value: m4() },
    ceuInfo: { value: [v4(), v4()] },
    ceuLampInfo: { value: v4() },
    ceuTemPerto: { value: 0 },
    ceuRaio: { value: 0 },
    ceuLugar: { value: v4() },
  });
  let q = 0,
    shadowDistance = 1,
    G = null,
    P = null,
    L = null,
    version = 0,
    build = null,
    activeNear = 0,
    activeFar = 0,
    context = '',
    request = null,
    rebuildCount = 0,
    lastNearUpdate = 0,
    lastFarUpdate = 0,
    mundo = m4(),
    movingCasters = [],
    movingRoots = new Set(),
    movingCasterKey = '',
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
  const bindDepthTexture = (uniforme, x) => {
    const p = R.properties.get(uniforme.value);
    p.__webglTexture = x.t;
    p.__webglInit = true;
  };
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
    sujos: [],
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
      previousTarget = R.getRenderTarget();
    G = {
      l,
      p,
      movel: F.movel,
      longeE: [faz(l, l), faz(l, l)],
      pertoE: faz(l, p),
      mapa: faz(l + p, l, true),
    };
    bindDepthTexture(u.ceuMapa, G.mapa);
    P = [0, 1].map((i) => createCascade(G.pertoE, p, i, 0));
    L = [0, 1].map((i) => createCascade(G.longeE[i], l, 0, 1));
    u.ceuRaio.value = q === 1 ? 0 : 0.65;
    u.ceuTemPerto.value = 0;
    u.ceuLugar.value.set(1 / (l + p), 1 / l, l, p);
    u.ceuLampInfo.value.set(0, 0, 0, 0.0012);
    build = null;
    context = '';
    activeNear = activeFar = 0;
    R.setRenderTarget(previousTarget);
  }
  function disposeMaps() {
    if (!G) return;
    for (const x of [...G.longeE, G.pertoE, G.mapa]) {
      gl.deleteTexture(x.t);
      gl.deleteFramebuffer(x.f);
      R.properties.remove(x.rt);
    }
    R.properties.remove(u.ceuMapa.value);
    u.ceuMapa.value = new T.Texture();
    G = P = L = null;
    E.unbindTexture();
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
    shadowScene = { visible: true, layers: { test: () => false }, children: [] };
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
    R.clear = () => {};
    mapa.needsUpdate = true;
    try {
      original.call(mapa, [luz], shadowScene, S.cam);
    } finally {
      R.clear = originalClear;
      mapa.needsUpdate = false;
      shadowScene.children = [];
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
      for (const [a, b, d, e] of l)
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
        movingCasters.push({ o, r, ser: r === J?.p?.g && o.isSkinnedMesh ? J.p : null });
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
  // World-space bounding spheres for moving casters, stored as [x, y, z, radius].
  function updateBounds(x) {
    const { o, ser } = x,
      l = (x.l ||= []);
    if (ser) {
      const p = ser.g.position;
      l.length = 1;
      l[0] = [p.x, p.y + 0.9, p.z, ser.deitado ? 2.2 : 1.35];
      return l;
    }
    const s = o.geometry.boundingSphere;
    if (o.isInstancedMesh) {
      // Doors change when they open, close, or follow a moving wall.
      if (o.pecas && x.version === o.instanceMatrix.version && l.length === o.count) return l;
      x.version = o.instanceMatrix.version;
      l.length = o.count;
      for (let i = 0; i < o.count; i++) {
        M.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld);
        bola.copy(s).applyMatrix4(M);
        l[i] = [bola.center.x, bola.center.y, bola.center.z, bola.radius];
      }
      return l;
    }
    bola.copy(s).applyMatrix4(o.matrixWorld);
    l.length = 1;
    l[0] = [
      bola.center.x,
      bola.center.y,
      bola.center.z,
      o.isSkinnedMesh ? max(2, bola.radius) : bola.radius,
    ];
    return l;
  }
  function mergeRegion(l, a, b, c, d) {
    for (let i = 0; i < l.length; i++) {
      const r = l[i];
      if (a <= r[2] && c >= r[0] && b <= r[3] && d >= r[1]) {
        l.splice(i, 1);
        return mergeRegion(l, min(a, r[0]), min(b, r[1]), max(c, r[2]), max(d, r[3]));
      }
    }
    l.push([a, b, c, d]);
  }
  function drawMovingCasters(c) {
    // Stationary doors are already in the atlas. Restore their affected regions only when the door batch changes.
    // When clearing a region under the player, redraw the doors with the player to restore the overlaps.
    const portas = [];
    for (const x of movingCasters)
      if (x.o.pecas && x.vivo) portas.push(x.o.id, x.version, x.o.count);
    const mudou =
      c.cheio || c.portas?.length !== portas.length || portas.some((v, i) => c.portas[i] !== v);
    const novas = [],
      novos = [],
      l = [],
      t = c.tam,
      e = c.M.elements;
    for (const x of movingCasters) {
      if (!x.vivo) continue;
      const porta = !!x.o.pecas;
      if (porta && !mudou) {
        l.push(x.o);
        continue;
      }
      let entra = false;
      for (const [X, Y, Z, r] of x.l) {
        const a = (e[0] * X + e[4] * Y + e[8] * Z + e[12]) * t,
          b = (e[1] * X + e[5] * Y + e[9] * Z + e[13]) * t,
          k = r / c.info.y + 2,
          x0 = max(0, floor((a - k) / 32) * 32),
          y0 = max(0, floor((b - k) / 32) * 32),
          x1 = min(t, ceil((a + k) / 32) * 32),
          y1 = min(t, ceil((b + k) / 32) * 32);
        if (x0 >= x1 || y0 >= y1) continue;
        entra = true;
        mergeRegion(porta ? novas : novos, x0, y0, x1, y1);
      }
      if (entra) l.push(x.o);
    }
    const mexe = c.cheio ? [[0, 0, t, t]] : c.sujos.map((r) => [...r]);
    if (!c.cheio) {
      for (const r of novos) mergeRegion(mexe, ...r);
      if (mudou) for (const r of [...(c.regioes || []), ...novas]) mergeRegion(mexe, ...r);
    }
    if (mudou) {
      c.portas = portas;
      c.regioes = novas;
    }
    if (!mexe.length) return;
    c.cheio = false;
    c.sujos = novos;
    restoreDepthRegions(c, mexe);
    renderCasters(l, G.mapa.rt, c.cam, t, c.x);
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
    c.sujos = [];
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
    if (c.alvo) activeFar = L.indexOf(c);
    else activeNear = P.indexOf(c);
    u.ceuM.value[c.alvo].copy(c.M);
    u.ceuInfo.value[c.alvo].copy(c.info);
  }
  const lastPlayerPosition = new T.Vector3(Infinity, Infinity, Infinity);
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
    const faz = (c, p) => {
      beginBuild(c, p);
      drawBuildSlice(true);
      publishCascade(c);
    };
    if (chave !== context || worldTransformChanged) {
      // Rebuild both maps in the same frame when the location changes.
      context = chave;
      build = null;
      if (perto) faz(P[activeNear ^ 1], perto);
      else P[0].ok = P[1].ok = false;
      faz(L[activeFar ^ 1], longe);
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
      chaveM = `${J?.camada.children.length}|${J?.lotesPortas?.[0]?.id}|${J?.p?.item?.uuid}|${!!J}|${J?.bolas?.[0]?.g.id}`;
    if (chaveM !== movingCasterKey) {
      movingCasterKey = chaveM;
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
      !J.lotesPortas.some((o) => o.instanceMatrix.version !== o.versaoSombra);
    const updateInterval = q > 1 ? 15 : 32;
    const farUpdateInterval = perto ? 65 : idle ? 100 : updateInterval;
    const updateNear = perto && (agora - lastNearUpdate > updateInterval || P[activeNear].cheio);
    const updateFar = agora - lastFarUpdate > farUpdateInterval || L[activeFar].cheio;
    if (!updateNear && !updateFar) return lampada.passo(J, false);
    for (const x of movingCasters)
      if ((x.vivo = isInScene(x.o) && !!(x.o.count ?? 1))) updateBounds(x);
    if (updateNear) {
      lastNearUpdate = agora;
      if (a) drawMovingCasters(P[activeNear]);
    }
    if (updateFar) {
      lastFarUpdate = agora;
      drawMovingCasters(L[activeFar]);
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
    passo(J, ja) {
      const I = u.ceuLampInfo.value,
        l = S.luzes,
        a = l[0];
      if (!J || J.sumido || !a.intensity || (u.uNoite.value < 0.3 && !S.dentro)) {
        I.x = 0;
        return;
      }
      const p = J.pos,
        d = a.position.distanceTo(p),
        d2 = l[1].intensity ? l[1].position.distanceTo(p) : 99;
      // Fade the shadow as another lamp gets equally close to avoid a sudden jump.
      I.x = 0.9 * min(1, max(0, (d2 - d) / 1.2)) * min(1, max(0, (a.distance - d) / 4));
      if (I.x <= 0 || (!ja && G.lampadaOk)) return;
      const c = this.cam;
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
      u.ceuMLamp.value.makeScale(0.5, 0.5, 0.5).setPosition(0.5, 0.5, 0.5).multiply(M);
      clearDepthRegion(G.mapa, 512, G.l, G.p);
      G.lampadaOk = true;
      const perto = movingCasters
        .filter(
          (x) =>
            x.vivo && x.l.some(([X, Y, Z, r]) => Math.hypot(X - p.x, Y - p.y, Z - p.z) < 5 + r),
        )
        .map((x) => x.o);
      renderCasters(perto, G.mapa.rt, c, 512, G.l, G.p);
    },
  };

  mapa.render = (luzes, cena, cam) => {
    if (!q) return original.call(mapa, luzes, cena, cam);
    if (cam !== S.cam || cena !== S.cena || !request || !luzes.length) return;
    const alvo = R.getRenderTarget(),
      face = R.getActiveCubeFace(),
      nivel = R.getActiveMipmapLevel();
    try {
      renderShadowFrame();
    } finally {
      R.setRenderTarget(alvo, face, nivel);
    }
  };
  return {
    // perto and longe carry { dir, foco, r, prof }. perto can be null. chave changes with location.
    pede(x) {
      request = x;
    },
    nivel(n) {
      const distance = F.q?.shadowDistance ?? 1;
      if (shadowDistance !== distance) {
        shadowDistance = distance;
        context = '';
      }
      if (n === q && (!n || (G?.l === mapSizeFor(n, distance) && G.movel === F.movel))) return;
      q = n;
      if (q) {
        S.sol.shadow.map?.dispose();
        S.sol.shadow.map = null;
        movingCasterKey = '';
        allocateMaps();
      } else {
        disposeMaps();
        for (const o of enabledCasters) o.castShadow = false;
        enabledCasters.clear();
        movingCasters = [];
        request = null;
        const J = F.jogo();
        if (J) J.p.chao.material.opacity = 1;
        mapa.needsUpdate = true;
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

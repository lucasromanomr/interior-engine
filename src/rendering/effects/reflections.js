// Reflections render one plane per frame (pool, wet ground, or glossy floor) using a mirrored camera at half resolution,
// plus a small environment cube near the viewer for windows and cars. Materials sample both through uniforms.
//   refLe(P, R, cone)   reflexo do plano no ponto P, na direção R; cone é a abertura do borrão (aspereza). O alfa diz o quanto vale.
//   refVolta(P, R, lod, c)   o que não é plano: o cubo, com correção de caixa, no lugar da cor de céu c.
//   refPeso             quanto do brilho do mapa de ambiente já foi trocado pelo reflexo neste ponto
// Toggling reflections updates uniforms without recompiling shaders. refPlano holds height, mode (1 pool, 2 wet ground, 3 floor), and strength.
import * as T from 'three';

const REFLECTION_SAMPLING = `\n#if defined( USE_FOG ) && ! defined( TEM_REFLEXO )
#define TEM_REFLEXO
uniform sampler2D refMapa; uniform mat4 refVP; uniform vec4 refArea, refTela; uniform vec3 refPlano; float refPeso = 0.;
// Alpha stores the reflected surface height, which determines distance for the sample position and blur.
vec4 refLe( vec3 P, vec3 R, float cone ) {
	R.y = max( R.y, .03 ); float y = P.y - refPlano.x; vec4 q = refVP * vec4( P + R * 1.5, 1. );
	float a = textureLod( refMapa, clamp( q.xy / q.w, refArea.xy, refArea.zw ), 2. ).a, L = clamp( ( 5. / max( a, .02 ) - 5. - y ) / R.y, .02, 150. );
	q = refVP * vec4( P + R * L, 1. ); vec2 u = q.xy / q.w; float px = refTela.z * cone * L / ( isOrthographic ? 1. : distance( P, cameraPosition ) + L ), lod = log2( max( 1., px ) ); vec3 c;
	if ( lod < .6 ) c = textureLod( refMapa, clamp( u, refArea.xy, refArea.zw ), lod ).rgb;
	else { c = vec3( 0. ); vec2 e = vec2( 0., px * 1.3 * refTela.y ); for ( int i = - 2; i <= 2; i ++ ) c += textureLod( refMapa, clamp( u + e * float( i ), refArea.xy, refArea.zw ), min( lod, 5. ) ).rgb * ( i == 0 ? .3 : abs( i ) == 1 ? .22 : .13 ); }
	return vec4( c, refPlano.z );
}
// For box projection, intersect the ray with the surrounding facades and sample from the cube center. Two cubes allow a gradual blend.
uniform samplerCube refCubo0, refCubo1; uniform vec3 refMeio[2], refCaixa[4]; uniform vec2 refCubo;      // Strength and blend between cubes.
vec3 refDir( vec3 P, vec3 R, int i ) { vec3 m = max( ( refCaixa[ i * 2 ] - P ) / R, ( refCaixa[ i * 2 + 1 ] - P ) / R ); return P + R * max( 0., min( m.x, min( m.y, m.z ) ) ) - refMeio[ i ]; }
vec3 refVolta( vec3 P, vec3 R, float lod, vec3 c ) {
	float k = refCubo.x * ( 1. - smoothstep( 18., 42., distance( P, refMeio[1] ) ) ); if ( k < .01 ) return c; R += ( 1. - step( vec3( 1e-4 ), abs( R ) ) ) * 1e-4;
	vec3 e = textureLod( refCubo1, refDir( P, R, 1 ), lod ).rgb; if ( refCubo.y < .999 ) e = mix( textureLod( refCubo0, refDir( P, R, 0 ), lod ).rgb, e, refCubo.y ); return mix( c, min( e, 4. ), k );
}
#endif
`;
// Glossy interior floors reduce the environment-map contribution where reflections are present.
const GLOSSY_FLOOR = `
#if defined( TEM_REFLEXO ) && defined( STANDARD )
	if ( refPlano.y > 2.5 && abs( vCeuP.y - refPlano.x ) < .03 ) {
		vec3 refN = transformNormalByInverseViewMatrix( normal, viewMatrix ), refV = isOrthographic ? - vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] ) : normalize( vCeuP - cameraPosition );
		float refK = 1. - smoothstep( .3, .75, material.roughness );
		if ( refN.y > .95 && refK > .01 ) { vec4 c = refLe( vCeuP, reflect( refV, vec3( 0., 1., 0. ) ), material.roughness * material.roughness * .5 ); refK *= ( .05 + .6 * pow( 1. - max( - refV.y, 0. ), 4. ) ) * c.a; reflectedLight.indirectSpecular += c.rgb * refK; reflectedLight.indirectDiffuse *= 1. - refK; }
	}
	reflectedLight.indirectSpecular *= 1. - refPeso;
#endif
`;
const REFLECTION_SETUP = `
uniform sampler2D tCor, tProf; uniform vec4 uY, uW; uniform vec3 uCeu; uniform float uPlano, uOrto, uTeto; varying vec2 vUv;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy ); float d = texelFetch( tProf, p, 0 ).r; vec3 c = clamp( texelFetch( tCor, p, 0 ).rgb, 0., 4. ); vec4 n = vec4( vec3( vUv, d ) * 2. - 1., 1. );
	float h = max( 0., dot( uY, n ) / dot( uW, n ) - uPlano ), a = d > .99999 ? 0. : 5. / ( 5. + h ); if ( d > .99999 && uOrto > .5 ) c = uCeu; gl_FragColor = vec4( c, a );
}`;

export function cria(F) {
  const { S, u } = F,
    R = S.render,
    C = T.ShaderChunk,
    gl = R.getContext();
  if (C.ceuPronto === undefined) return {}; // The shader chunks use declarations from the sky module.
  if (!C.refPronto) {
    C.refPronto = ' ';
    C.fog_pars_fragment += REFLECTION_SAMPLING;
    C.lights_fragment_end += GLOSSY_FLOOR;
  }
  const reflectionPlane = new T.Vector3(0, 0, 0),
    area = new T.Vector4(0, 0, 1, 1),
    screenBounds = new T.Vector4(),
    VP = new T.Matrix4(),
    refMapa = { value: null };
  Object.assign(u, {
    refMapa,
    refVP: { value: VP },
    refArea: { value: area },
    refTela: { value: screenBounds },
    refPlano: { value: reflectionPlane },
    refCubo0: { value: null },
    refCubo1: { value: null },
    refMeio: { value: [0, 0].map(() => new T.Vector3()) },
    refCaixa: { value: [0, 0, 0, 0].map(() => new T.Vector3()) },
    refCubo: { value: new T.Vector2(0, 1) },
  });
  const rawTarget = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    generateMipmaps: false,
    minFilter: T.NearestFilter,
    magFilter: T.NearestFilter,
  });
  const reflectionTarget = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  });
  const M = new T.ShaderMaterial({
    vertexShader:
      'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }',
    fragmentShader: REFLECTION_SETUP,
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    toneMapped: false,
    uniforms: {
      tCor: { value: rawTarget.texture },
      tProf: { value: rawTarget.depthTexture },
      uY: { value: new T.Vector4() },
      uW: { value: new T.Vector4() },
      uCeu: { value: new T.Color() },
      uPlano: { value: 0 },
      uOrto: { value: 0 },
    },
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), M),
    resolveScene = new T.Scene(),
    resolveCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  resolveScene.add(quad);
  resolveScene.matrixWorldAutoUpdate = false;
  const cams = [new T.OrthographicCamera(), new T.PerspectiveCamera()];
  for (const c of cams) {
    c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false;
  }

  /* Screen coverage */
  const m4 = new T.Matrix4(),
    v4 = new T.Vector4(),
    q4 = new T.Vector4(),
    v = new T.Vector3(),
    bufferSize = new T.Vector2();
  // Clip a rectangle on the y plane to the view and accumulate the screen area fraction and bounds in a.
  const CLIP_PLANES = [
    (p) => p[2] - 0.05,
    (p) => p[2] + p[0],
    (p) => p[2] - p[0],
    (p) => p[2] + p[1],
    (p) => p[2] - p[1],
  ];
  function clipPolygon(l, a) {
    for (const f of CLIP_PLANES) {
      const r = [];
      for (let i = 0; i < l.length; i++) {
        const p = l[i],
          q = l[(i + 1) % l.length],
          d = f(p),
          e = f(q);
        if (d >= 0) r.push(p);
        if (d >= 0 !== e >= 0) {
          const t = d / (d - e);
          r.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]);
        }
      }
      l = r;
      if (l.length < 3) return;
    }
    let s = 0;
    l.forEach((p, i) => {
      const q = l[(i + 1) % l.length],
        x = p[0] / p[2],
        y = p[1] / p[2];
      s += (x * q[1]) / q[2] - (q[0] / q[2]) * y;
      a.x0 = Math.min(a.x0, x);
      a.x1 = Math.max(a.x1, x);
      a.y0 = Math.min(a.y0, y);
      a.y1 = Math.max(a.y1, y);
    });
    a.s += Math.abs(s) / 8;
  }
  const projectCorner = (x, y, z) => {
      v4.set(x, y, z, 1).applyMatrix4(m4);
      return [v4.x, v4.y, v4.w];
    },
    emptyBounds = () => ({ s: 0, x0: 1, x1: -1, y0: 1, y1: -1 });
  const projectRectangle = (x0, z0, x1, z1, y, a, localSpace) =>
    clipPolygon(
      [
        [x0, z0],
        [x1, z0],
        [x1, z1],
        [x0, z1],
      ].map(([x, z]) => {
        if (localSpace) {
          v.set(x, y, z).applyMatrix4(S.mundo.matrixWorld);
          return projectCorner(v.x, y, v.z);
        }
        return projectCorner(x, y, z);
      }),
      a,
    );

  // Skip pool reflections if no water samples pass the depth test, such as when a building hides the pool.
  let poolMesh = null,
    query = null,
    queryPending = false,
    poolVisible = true;
  function trackPoolVisibility() {
    const m = F.grupo.children
      .find((o) => o.name === 'agua')
      ?.children.find((o) => o.name === 'agua-piscinas');
    if (!m || m === poolMesh) return;
    poolMesh = m;
    query = gl.createQuery();
    let queryActive = false;
    m.onBeforeRender = (r, c, cam) => {
      if (cam !== S.cam || queryPending) return;
      gl.beginQuery(gl.ANY_SAMPLES_PASSED, query);
      queryActive = true;
    };
    m.onAfterRender = () => {
      if (queryActive) {
        gl.endQuery(gl.ANY_SAMPLES_PASSED);
        queryActive = false;
        queryPending = true;
      }
    };
  }

  const POOL_SURFACE_HEIGHT = 0.327,
    poolBounds = F.Q.piscinas.map(([a, b, c, d]) => [a, -d, c, -b]);
  let quality = 0;
  function selectPlane() {
    const cam = S.cam,
      D = S.dentro,
      J = F.jogo(),
      orthographic = !cam.isPerspectiveCamera;
    m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const mpp = orthographic
      ? (cam.top - cam.bottom) / cam.zoom / Math.max(1, S.canvas.clientHeight)
      : 0;
    if (D) {
      if (quality < 2 || !D.aberto || !D.caixa || !Number.isFinite(D.h)) return null;
      const y = D.h + (D.k ? 0.02 : 0.13),
        a = emptyBounds(),
        [x0, y0, x1, y1] = D.caixa;
      if (J && !orthographic) {
        const p = J.pos;
        projectRectangle(
          Math.max(x0, p.x - 12),
          Math.max(-y1, p.z - 12),
          Math.min(x1, p.x + 12),
          Math.min(-y0, p.z + 12),
          y,
          a,
        );
      } else projectRectangle(x0, -y1, x1, -y0, y, a);
      return a.s > 0.01 ? { mode: 3, y, a } : null;
    }
    const p = emptyBounds(),
      e = cam.matrixWorld.elements;
    if (poolVisible && poolMesh?.visible !== false && mpp < 0.075)
      for (const q of poolBounds) {
        if (!orthographic) {
          S.mundo.worldToLocal(v.set(e[12], 0, e[14]));
          if (
            Math.hypot(Math.max(q[0] - v.x, 0, v.x - q[2]), Math.max(q[1] - v.z, 0, v.z - q[3])) >
            28
          )
            continue;
        }
        projectRectangle(...q, POOL_SURFACE_HEIGHT, p, true);
      }
    const g = emptyBounds(),
      mo = u.uMolhado.value;
    if (quality > 1 && mo > 0.04 && mpp < 0.045) {
      const r = orthographic ? 400 : 60,
        x = orthographic ? 0 : e[12],
        z = orthographic ? 0 : e[14];
      projectRectangle(x - r, z - r, x + r, z + r, 0, g);
    }
    const np = p.s > 0.0012 ? p.s * 6 : 0,
      ng = g.s * mo,
      previous = reflectionPlane.y === 1 ? 1.4 : reflectionPlane.y === 2 ? 0.7 : 1;
    if (!np && ng < 0.01) return null;
    return np * previous > ng ? { mode: 1, y: POOL_SURFACE_HEIGHT, a: p } : { mode: 2, y: 0, a: g };
  }

  /* Rendering */
  // Exclude water, particles, grass, small props, ground viewed from below, and merged meshes. Refresh the list periodically as buildings change.
  const hiddenObjects = [],
    hide = (o) => {
      if (o && o.visible) {
        o.visible = false;
        hiddenObjects.push(o);
      }
    },
    exclusionLists = [null, [], []];
  let lastListUpdate = 0;
  const SMALL_PROPS =
      /^cenario_(pare|palete|papelao|saco|lixeira|bueiro|placaRua|floreira|duto|varal|varalzinho|exaustor|parabolica|claraboia|antena|solar|caixadagua|jornal|grelha)$/,
    isDistant = (o) => !o.isMesh || !o.visible || o.boundingSphere?.center.y > 1e6;
  function collectExclusions() {
    const a = (exclusionLists[1] = []),
      b = (exclusionLists[2] = []);
    for (const g of S.mundo.children)
      if (
        g !== F.grupo &&
        g.children.length &&
        g.children.every(isDistant) &&
        !g.children.some((o) => o.children.length)
      ) {
        a.push(g);
        b.push(g);
      }
    for (const g of F.grupo.children) {
      if (g.name === 'agua' || g.name === 'particulas') {
        a.push(g);
        b.push(g);
      } else if (g.name === 'vida') {
        a.push(g);
        b.push(g.children[1]);
      } else if (g.name === 'cenario')
        for (const l of [a, b])
          l.push(g.children[0], ...g.children.filter((o) => SMALL_PROPS.test(o.name)));
      else if (g.name === 'vegetacao')
        for (const l of [a, b])
          l.push(...g.children.filter((m) => /^fx-(grama|chao|pedra)/.test(m.material?.name)));
      else if (g.name === 'fundidos')
        for (const m of g.children) {
          const chao = m.name === 'fundido_terreno' && /_(0|1|2|3|7|11)$/.test(m.material.name);
          if (chao || m.name === 'fundido_rua') a.push(m);
          if (chao) b.push(m);
        }
    }
    for (const g of S.mundo.children)
      g.traverse((o) => {
        if (o.name === 'portao') a.push(o);
      });
  }
  function hideExcluded(mode, orthographic) {
    const J = F.jogo(),
      G = F.grupo.children;
    hide(S.marca);
    if (J?.p) hide(J.p.fantasma);
    if (orthographic) hide(G.find((o) => o.name === 'ceu'));
    if (mode === 3) {
      for (const o of S.mundo.children) if (o !== F.grupo) hide(o);
      for (const o of G) if (!o.isLight && o.type !== 'Object3D') hide(o);
      return;
    }
    if (--lastListUpdate < 0) {
      lastListUpdate = 90;
      collectExclusions();
    }
    exclusionLists[mode].forEach(hide);
  }
  const E = new T.Matrix4(),
    V = new T.Matrix4(),
    P = new T.Matrix4(),
    inv = new T.Matrix4(),
    Cp = new T.Vector4(),
    lastCameraMatrix = new T.Matrix4();
  let W = 0,
    H = 0,
    frameIndex = 0,
    lastPlaneRender = 0,
    planeRendered = false;
  function renderMirroredPlane(scene, { mode, y, a }) {
    const cam = S.cam,
      orthographic = !cam.isPerspectiveCamera,
      c = cams[orthographic ? 0 : 1];
    R.getDrawingBufferSize(bufferSize);
    const k = Math.max(2, bufferSize.x / 1280),
      w = Math.max(2, Math.ceil(bufferSize.x / k)),
      h = Math.max(2, Math.ceil(bufferSize.y / k));
    if (w !== W || h !== H) {
      W = w;
      H = h;
      rawTarget.setSize(W, H);
      reflectionTarget.setSize(W, H);
    }
    // Flip x on the mirrored camera to preserve face winding. refVP reverses the resulting image flip.
    E.set(1, 0, 0, 0, 0, -1, 0, 2 * y, 0, 0, 1, 0, 0, 0, 0, 1);
    c.matrixWorld.multiplyMatrices(E, cam.matrixWorld).scale(v.set(-1, 1, 1));
    V.copy(c.matrixWorld).invert();
    c.matrixWorldInverse.copy(V);
    P.copy(cam.projectionMatrix);
    const e = P.elements;
    e[8] *= -1;
    e[12] *= -1;
    c.near = cam.near;
    c.far = cam.far;
    if (!orthographic) {
      const n = cam.near,
        f = (c.far = mode === 3 ? 16 : 170);
      e[10] = -(f + n) / (f - n);
      e[14] = (-2 * f * n) / (f - n);
    }
    VP.multiplyMatrices(
      E.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1),
      P,
    ).multiply(V);
    // An oblique clipping plane excludes everything below the reflection plane.
    Cp.set(0, 1, 0, -y + 0.004).applyMatrix4(inv.copy(c.matrixWorld).transpose());
    inv.copy(P).invert();
    q4.copy(Cp).applyMatrix4(E.copy(inv).transpose());
    q4.set(Math.sign(q4.x), Math.sign(q4.y), 1, 1).applyMatrix4(inv);
    Cp.multiplyScalar(2 / Cp.dot(q4));
    e[2] = Cp.x - e[3];
    e[6] = Cp.y - e[7];
    e[10] = Cp.z - e[11];
    e[14] = Cp.w - e[15];
    // Render only the screen region covered by the plane, padded in whole pixels for waves and blur.
    const fx = 24 / W,
      fy = 24 / H,
      X0 = Math.max(0, Math.floor((0.5 - a.x1 / 2 - fx) * W)),
      X1 = Math.min(W, Math.ceil((0.5 - a.x0 / 2 + fx) * W)),
      Y0 = Math.max(0, Math.floor((a.y0 / 2 + 0.5 - fy) * H)),
      Y1 = Math.min(H, Math.ceil((a.y1 / 2 + 0.5 + fy * (mode === 1 ? 2 : 1)) * H)),
      L = X1 - X0,
      A = Y1 - Y0;
    if (L < 2 || A < 2) return false;
    E.set(W / L, 0, 0, (W - X0 - X1) / L, 0, H / A, 0, (H - Y0 - Y1) / A, 0, 0, 1, 0, 0, 0, 0, 1);
    c.projectionMatrix.multiplyMatrices(E, P);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    for (const t of [rawTarget, reflectionTarget]) {
      t.viewport.set(X0, Y0, L, A);
      t.scissor.set(X0, Y0, L, A);
      t.scissorTest = true;
    }
    const renderTarget = R.getRenderTarget(),
      sm = R.shadowMap.needsUpdate,
      auto = scene.matrixWorldAutoUpdate,
      autoClear = R.autoClear,
      previousMode = reflectionPlane.y;
    hideExcluded(mode, orthographic);
    R.shadowMap.needsUpdate = false;
    scene.matrixWorldAutoUpdate = false;
    R.autoClear = true;
    reflectionPlane.y = 0;
    try {
      R.setRenderTarget(rawTarget);
      R.render(scene, c);
      const U = M.uniforms,
        m = inv.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse).elements;
      U.uY.value.set(m[1], m[5], m[9], m[13]);
      U.uW.value.set(m[3], m[7], m[11], m[15]);
      U.uPlano.value = y;
      U.uOrto.value = orthographic ? 1 : 0;
      if (orthographic) {
        const t = Math.min(1, Math.max(0, cam.matrixWorld.elements[9] / 0.7));
        U.uCeu.value.copy(u.uNevoaCor.value).lerp(u.uCeuCor.value, t * t * (3 - 2 * t));
      }
      R.autoClear = false;
      R.setRenderTarget(reflectionTarget);
      R.render(resolveScene, resolveCamera);
    } finally {
      reflectionPlane.y = previousMode;
      for (const o of hiddenObjects) o.visible = true;
      hiddenObjects.length = 0;
      R.shadowMap.needsUpdate = sm;
      scene.matrixWorldAutoUpdate = auto;
      R.autoClear = autoClear;
      R.setRenderTarget(renderTarget);
    }
    area.set((X0 + 1) / W, (Y0 + 1) / H, (X1 - 1) / W, (Y1 - 1) / H);
    screenBounds.set(1 / W, 1 / H, (cam.projectionMatrix.elements[5] * H) / 2, 0);
    refMapa.value = reflectionTarget.texture;
    reflectionPlane.x = y;
    return true;
  }

  /* Environment cube around the player */
  // Render one face at a time after movement or lighting changes. Both uniforms point to the other cube while rendering to avoid WebGL feedback.
  const cubeTargets = [0, 1].map(
      () =>
        new T.WebGLCubeRenderTarget(256, {
          type: T.HalfFloatType,
          generateMipmaps: true,
          minFilter: T.LinearMipmapLinearFilter,
        }),
    ),
    cubeCamera = new T.CubeCamera(0.3, 130, cubeTargets[0]),
    foco = new T.Vector3(1e9, 0, 0),
    luzes = [9, 9, 9],
    buildingBox = new T.Box3(),
    buildingBounds = [...F.Q.predios, ...F.Q.baixos]
      .map(
        (b) =>
          b.p ||
          (b.c && [
            [b.c[0], b.c[1]],
            [b.c[2], b.c[3]],
            [b.c[0], b.c[3]],
            [b.c[2], b.c[1]],
          ]),
      )
      .filter(Boolean);
  let face = -1,
    nextCube = 0,
    cubeFrame = 0;
  // Find the nearest facades on all four sides.
  function measureEnvironment(p, a, b) {
    a.set(-40, 0, -40).add(p);
    b.set(40, 0, 40).add(p);
    a.y = 0;
    b.y = 26;
    for (const l of buildingBounds) {
      buildingBox.makeEmpty();
      for (const [x, y] of l)
        buildingBox.expandByPoint(v.set(x, 0, -y).applyMatrix4(S.mundo.matrixWorld));
      const { min: m, max: M } = buildingBox;
      if (p.z > m.z - 4 && p.z < M.z + 4) {
        if (m.x > p.x) b.x = Math.min(b.x, m.x);
        else if (M.x < p.x) a.x = Math.max(a.x, M.x);
      }
      if (p.x > m.x - 4 && p.x < M.x + 4) {
        if (m.z > p.z) b.z = Math.min(b.z, m.z);
        else if (M.z < p.z) a.z = Math.max(a.z, M.z);
      }
    }
    for (const k of ['x', 'z']) {
      a[k] = Math.min(a[k], p[k] - 3);
      b[k] = Math.max(b[k], p[k] + 3);
    }
  }
  function renderEnvironmentCube(scene) {
    const J = F.jogo(),
      k = u.refCubo.value,
      enabled = J && !S.dentro;
    k.y = Math.min(1, k.y + dt * 1.6);
    if (!enabled || !u.refCubo1.value) k.x = Math.max(0, k.x - dt * 3);
    else k.x = Math.min(1, k.x + dt * 3);
    if (!enabled) {
      face = -1;
      return;
    }
    if (face < 0) {
      const now = [F.hora, u.uMolhado.value, u.uNoite.value];
      if (
        k.y < 1 ||
        (Math.hypot(J.pos.x - foco.x, J.pos.z - foco.z) < 5 &&
          now.every((x, i) => Math.abs(x - luzes[i]) < 0.12))
      )
        return;
      foco.copy(J.pos);
      now.forEach((x, i) => {
        luzes[i] = x;
      });
      face = 0;
      u.refCubo0.value = u.refCubo1.value;
      cubeCamera.position.copy(foco);
      cubeCamera.position.y += 2.4;
      cubeCamera.updateMatrixWorld();
      return;
    }
    if (++cubeFrame % 3) return;
    const renderTarget = R.getRenderTarget(),
      sm = R.shadowMap.needsUpdate,
      auto = scene.matrixWorldAutoUpdate,
      autoClear = R.autoClear,
      m = reflectionPlane.y,
      c = cubeCamera.children[face];
    hideExcluded(2, false);
    hide(J.p.g);
    R.shadowMap.needsUpdate = false;
    scene.matrixWorldAutoUpdate = false;
    R.autoClear = true;
    reflectionPlane.y = 0;
    try {
      R.setRenderTarget(cubeTargets[nextCube], face);
      R.render(scene, c);
    } finally {
      reflectionPlane.y = m;
      for (const o of hiddenObjects) o.visible = true;
      hiddenObjects.length = 0;
      R.shadowMap.needsUpdate = sm;
      scene.matrixWorldAutoUpdate = auto;
      R.autoClear = autoClear;
      R.setRenderTarget(renderTarget);
    }
    if (++face < 6) return;
    face = -1;
    const M = u.refMeio.value,
      X = u.refCaixa.value;
    M[0].copy(M[1]);
    X[0].copy(X[2]);
    X[1].copy(X[3]);
    M[1].copy(cubeCamera.position);
    measureEnvironment(M[1], X[2], X[3]);
    u.refCubo0.value = u.refCubo1.value;
    u.refCubo1.value = cubeTargets[nextCube].texture;
    k.y = u.refCubo0.value ? 0 : 1;
    nextCube = 1 - nextCube;
  }

  let activePlane = null,
    renderingReflection = false,
    dt = 0.016,
    lastScale = 0,
    floorReflection = null;
  // The saved projection (refVP) accounts for movement between updates.
  // Recalculate coverage when the floor, rotation, or zoom changes.
  function updateFloorReflection(cam, now) {
    const e = cam.matrixWorld.elements,
      l = lastCameraMatrix.elements,
      z = cam.projectionMatrix.elements[5];
    const distanceMoved = Math.hypot(e[12] - l[12], e[13] - l[13], e[14] - l[14]);
    if (
      floorReflection !== S.dentro?.aberto ||
      Math.abs(z - lastScale) > 0.025 * z ||
      distanceMoved > 0.35
    )
      return true;
    return now - lastPlaneRender >= (distanceMoved > 0.01 ? 60 : 200);
  }
  const previous = S.cena.onBeforeRender;
  S.cena.onBeforeRender = function (...x) {
    if (renderingReflection) return;
    previous.apply(this, x);
    if (x.length < 4 || x[2] !== S.cam || !quality || !F.q.pos || F.nivel < 2) return; // F.aquece passes three arguments and only compiles shaders.
    renderingReflection = true;
    try {
      renderEnvironmentCube(this);
      const requestedPlane = selectPlane(),
        samePlane =
          requestedPlane &&
          activePlane &&
          requestedPlane.mode === activePlane.mode &&
          requestedPlane.y === activePlane.y;
      if (samePlane) activePlane = requestedPlane;
      else if (reflectionPlane.z <= 0 || !activePlane) activePlane = requestedPlane;
      // Update at most every other frame and at least 12 ms apart. refVP lets sampling compensate for motion. Fast turns update every frame.
      const e = S.cam.matrixWorld.elements,
        l = lastCameraMatrix.elements,
        rotated = Math.abs(e[8] - l[8]) + Math.abs(e[9] - l[9]) + Math.abs(e[10] - l[10]) > 0.02;
      frameIndex++;
      if (activePlane && (requestedPlane || reflectionPlane.z > 0)) {
        const now = performance.now(),
          mobileFloor = F.movel && activePlane.mode === 3 && S.cam.isOrthographicCamera;
        if (
          !planeRendered ||
          rotated ||
          (mobileFloor
            ? updateFloorReflection(S.cam, now)
            : frameIndex > 1 && now - lastPlaneRender > 12)
        ) {
          planeRendered = renderMirroredPlane(this, activePlane);
          lastCameraMatrix.copy(S.cam.matrixWorld);
          frameIndex = 0;
          lastPlaneRender = now;
          lastScale = S.cam.projectionMatrix.elements[5];
          floorReflection = S.dentro?.aberto;
        }
        reflectionPlane.y = planeRendered ? activePlane.mode : 0;
      } else {
        planeRendered = false;
        floorReflection = null;
      }
      const fadeIn = samePlane || (activePlane === requestedPlane && requestedPlane);
      reflectionPlane.z = Math.min(
        1,
        Math.max(0, reflectionPlane.z + (fadeIn && planeRendered ? dt : -dt) * 4),
      );
      if (!reflectionPlane.z && !fadeIn) {
        reflectionPlane.y = 0;
        activePlane = null;
        planeRendered = false;
      }
    } finally {
      renderingReflection = false;
    }
  };
  return {
    refez() {
      trackPoolVisibility();
      lastListUpdate = 0;
    },
    nivel(n) {
      quality = n ? (F.q.reflexos ?? 0) : 0;
      trackPoolVisibility();
      if (quality) return;
      reflectionPlane.set(0, 0, 0);
      activePlane = floorReflection = null;
      planeRendered = false;
      refMapa.value = null;
      rawTarget.dispose();
      reflectionTarget.dispose();
      W = H = 0;
      u.refCubo0.value = u.refCubo1.value = null;
      u.refCubo.value.set(0, 1);
      cubeTargets.forEach((c) => c.dispose());
      face = -1;
      foco.x = 1e9;
    },
    passo(d) {
      dt = d;
      if (queryPending && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        poolVisible = !!gl.getQueryParameter(query, gl.QUERY_RESULT);
        queryPending = false;
      }
    },
  };
}

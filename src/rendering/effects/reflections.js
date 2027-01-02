// Update at most one mirrored plane per frame. Water and indoor floors share a target.
// Plane uniforms hold world height, mode (1 water, 2 wet ground, 3 floor), and strength.
// Plane samples return RGB and blend strength; cone controls the roughness blur.
import * as T from 'three';

const REFLECTION_SAMPLING = `\n#if defined( USE_FOG ) && ! defined( TEM_REFLEXO )
#define TEM_REFLEXO
uniform sampler2D refMapa, refMapaChao; uniform mat4 refVP, refVPMolhado;
uniform vec4 refArea, refTela, refAreaMolhado, refTelaMolhado;
uniform vec3 refPlano, refPlanoMolhado;
float refPeso = 0.; // Fraction of the environment contribution replaced by the reflection.
// Alpha stores the reflected surface height, which determines distance for the sample position and blur.
vec4 refAmostra( vec3 P, vec3 R, float cone, sampler2D mapa, mat4 vp, vec4 area, vec4 tela, vec3 plano ) {
	R.y = max( R.y, .03 ); float y = P.y - plano.x; vec4 q = vp * vec4( P + R * 1.5, 1. );
	float a = textureLod( mapa, clamp( q.xy / q.w, area.xy, area.zw ), 2. ).a, L = clamp( ( 5. / max( a, .02 ) - 5. - y ) / R.y, .02, 150. );
	q = vp * vec4( P + R * L, 1. ); vec2 u = q.xy / q.w; float px = tela.z * cone * L / ( isOrthographic ? 1. : distance( P, cameraPosition ) + L ), lod = log2( max( 1., px ) ); vec3 c;
	if ( lod < .6 ) c = textureLod( mapa, clamp( u, area.xy, area.zw ), lod ).rgb;
	else { c = vec3( 0. ); vec2 e = vec2( 0., px * 1.3 * tela.y ); for ( int i = - 2; i <= 2; i ++ ) c += textureLod( mapa, clamp( u + e * float( i ), area.xy, area.zw ), min( lod, 5. ) ).rgb * ( i == 0 ? .3 : abs( i ) == 1 ? .22 : .13 ); }
	return vec4( c, plano.z );
}
vec4 refLe( vec3 P, vec3 R, float cone ) { return refAmostra( P, R, cone, refMapa, refVP, refArea, refTela, refPlano ); }
vec4 refLeMolhado( vec3 P, vec3 R, float cone ) { return refAmostra( P, R, cone, refMapaChao, refVPMolhado, refAreaMolhado, refTelaMolhado, refPlanoMolhado ); }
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
		if ( refN.y > .95 && refK > .01 ) { vec4 c = refAmostra( vCeuP, reflect( refV, vec3( 0., 1., 0. ) ), material.roughness * material.roughness * .5, refMapaChao, refVP, refArea, refTela, refPlano ); refK *= ( .05 + .6 * pow( 1. - max( - refV.y, 0. ), 4. ) ) * c.a; reflectedLight.indirectSpecular += c.rgb * refK; reflectedLight.indirectDiffuse *= 1. - refK; }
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
    gl = R.getContext(),
    canvas = R.domElement;
  if (C.ceuPronto === undefined) return {}; // The shader chunks use declarations from the sky module.
  if (!C.refPronto) {
    C.refPronto = ' ';
    C.fog_pars_fragment += REFLECTION_SAMPLING;
    C.lights_fragment_end += GLOSSY_FLOOR;
  }
  function createPlane(suffix) {
    const plane = new T.Vector3(),
      area = new T.Vector4(0, 0, 1, 1),
      screenBounds = new T.Vector4(),
      vp = new T.Matrix4(),
      map = { value: null },
      target = new T.WebGLRenderTarget(1, 1, {
        type: T.HalfFloatType,
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: T.LinearMipmapLinearFilter,
        magFilter: T.LinearFilter,
      });
    u['refVP' + suffix] = { value: vp };
    u['refArea' + suffix] = { value: area };
    u['refTela' + suffix] = { value: screenBounds };
    u['refPlano' + suffix] = { value: plane };
    return {
      plane,
      area,
      screenBounds,
      vp,
      map,
      target,
      targetMode: 0,
      camera: new T.Matrix4(),
      projection: new T.Matrix4(),
      last: 0,
      frame: 0,
      width: 0,
      height: 0,
      hour: 0,
      surface: null,
      floorMesh: null,
      needsVisibleCapture: true,
    };
  }
  const main = createPlane(''),
    wet = createPlane('Molhado');
  Object.assign(u, {
    refMapa: main.map,
    // Streets and indoor floors are mutually exclusive. Standard materials use one planar sampler.
    refMapaChao: { value: null },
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
    (p) => p[2] + p[3],
    (p) => p[2] - p[3],
    (p) => p[2] + p[0],
    (p) => p[2] - p[0],
    (p) => p[2] + p[1],
    (p) => p[2] - p[1],
  ];
  // A convex quad can gain at most one vertex per clipping plane.
  const clipBuffers = [0, 1].map(() => Array.from({ length: 10 }, () => new Float64Array(4)));
  function clipPolygon(l, a) {
    let count = l.length;
    for (let plane = 0; plane < CLIP_PLANES.length; plane++) {
      const f = CLIP_PLANES[plane],
        r = clipBuffers[plane % 2];
      let written = 0;
      for (let i = 0; i < count; i++) {
        const p = l[i],
          q = l[(i + 1) % count],
          d = f(p),
          e = f(q);
        if (d >= 0) r[written++].set(p);
        if (d >= 0 !== e >= 0) {
          const t = d / (d - e),
            point = r[written++];
          for (let axis = 0; axis < 4; axis++) point[axis] = p[axis] + (q[axis] - p[axis]) * t;
        }
      }
      if (written < 3) return;
      count = written;
      l = r;
    }
    let s = 0,
      x0 = 1,
      x1 = -1,
      y0 = 1,
      y1 = -1;
    for (let i = 0; i < count; i++) {
      const p = l[i],
        q = l[(i + 1) % count],
        x = p[0] / p[2],
        y = p[1] / p[2];
      s += (x * q[1]) / q[2] - (q[0] / q[2]) * y;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    if (Math.abs(s) < 1e-8) return;
    a.x0 = Math.min(a.x0, x0);
    a.x1 = Math.max(a.x1, x1);
    a.y0 = Math.min(a.y0, y0);
    a.y1 = Math.max(a.y1, y1);
    a.s += Math.abs(s) / 8;
  }
  const projectCorner = (x, y, z) => {
      v4.set(x, y, z, 1).applyMatrix4(m4);
      return [v4.x, v4.y, v4.w, v4.z];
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
          return projectCorner(v.x, v.y, v.z);
        }
        return projectCorner(x, y, z);
      }),
      a,
    );

  // Sample visibility on the real water draws and read only completed queries. An occluded
  // result applies to the camera and surface transforms that produced it.
  function trackWaterVisibility() {
    const previous = [new T.Matrix4(), new T.Matrix4(), new T.Matrix4()],
      sampled = [new T.Matrix4(), new T.Matrix4(), new T.Matrix4()];
    let mesh, query, detach, active, pending, occluded;
    return {
      attach(next, lost = false) {
        if (mesh === next) return;
        detach?.(lost);
        if (query && !lost) gl.deleteQuery(query);
        mesh = next;
        detach = query = null;
        active = pending = occluded = false;
        if (!next || !(query = gl.createQuery())) return;
        const { onBeforeRender, onAfterRender } = next;
        next.onBeforeRender = function (...args) {
          onBeforeRender.apply(this, args);
          if (args[2] !== S.cam || pending || active) return;
          sampled[0].copy(S.cam.matrixWorld);
          sampled[1].copy(S.cam.projectionMatrix);
          sampled[2].copy(next.matrixWorld);
          gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query);
          active = true;
        };
        next.onAfterRender = function (...args) {
          if (active) {
            gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
            active = false;
            pending = true;
          }
          onAfterRender.apply(this, args);
        };
        detach = (lost) => {
          if (active && !lost) gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE);
          next.onBeforeRender = onBeforeRender;
          next.onAfterRender = onAfterRender;
        };
      },
      visible() {
        return (
          mesh?.parent &&
          mesh.visible &&
          (!occluded ||
            !previous[0].equals(S.cam.matrixWorld) ||
            !previous[1].equals(S.cam.projectionMatrix) ||
            !previous[2].equals(mesh.matrixWorld))
        );
      },
      poll() {
        if (!pending || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return;
        occluded = !gl.getQueryParameter(query, gl.QUERY_RESULT);
        if (occluded) previous.forEach((matrix, i) => matrix.copy(sampled[i]));
        pending = false;
      },
    };
  }
  const poolVisibility = trackWaterVisibility(),
    riverVisibility = trackWaterVisibility();
  function syncWaterVisibility() {
    if (contextLost) return;
    const water = waterQuality && F.grupo.children.find((o) => o.name === 'agua');
    poolVisibility.attach(water ? water.children.find((o) => o.name === 'agua-piscinas') : null);
    riverVisibility.attach(waterQuality ? F.river?.mesh : null);
  }

  const POOL_SURFACE_HEIGHT = 0.327,
    poolBounds = F.Q.piscinas.map(([a, b, c, d]) => [a, -d, c, -b]);
  let waterQuality = 0,
    wetQuality = 0,
    cityQuality = 0,
    floorEnabled = false,
    contextLost = false;
  const localEye = new T.Vector3();
  function selectMainPlane(orthographic, mpp, game) {
    const D = S.dentro;
    if (D) {
      if (!floorEnabled || !D.aberto || !D.caixa || !Number.isFinite(D.h)) return null;
      const y = D.h + (D.k ? 0.02 : 0.13),
        a = emptyBounds(),
        [x0, y0, x1, y1] = D.caixa,
        eye = orthographic ? null : game?.pos;
      function projectFloor(left, near, right, far) {
        if (eye) {
          left = Math.max(left, eye.x - 12);
          right = Math.min(right, eye.x + 12);
          near = Math.max(near, eye.z - 12);
          far = Math.min(far, eye.z + 12);
        }
        if (left < right && near < far) projectRectangle(left, near, right, far, y, a);
      }
      // Rooms are in centimeters from the floor mesh's scene-space origin. Include the floor edge.
      if (D.aberto.salas?.length) {
        for (const room of D.aberto.salas) {
          const x = x0 + room.x / 100,
            z = -y1 + room.y / 100;
          projectFloor(
            x - 0.1,
            z - 0.1,
            x + room.largura / 100 + 0.1,
            z + room.profundidade / 100 + 0.1,
          );
        }
      } else projectFloor(x0, -y1, x1, -y0);
      if (a.s <= 0.0012) return null;
      let floorMesh;
      if (!game && D.malhas)
        for (const mesh of D.malhas.values())
          if (mesh.parent && mesh.visible) {
            floorMesh = mesh;
            break;
          }
      return { mode: 3, y, a, surface: D.aberto, floorMesh };
    }
    if (!waterQuality || mpp >= 0.075) return null;
    const a = emptyBounds(),
      river = F.river;
    if (poolVisibility.visible()) {
      if (!orthographic) {
        localEye.setFromMatrixPosition(S.cam.matrixWorld);
        S.mundo.worldToLocal(localEye);
      }
      const { x, z } = localEye;
      const range = waterQuality === 2 ? 36 : 28;
      for (const q of poolBounds)
        if (
          orthographic ||
          Math.hypot(Math.max(q[0] - x, 0, x - q[2]), Math.max(q[1] - z, 0, z - q[3])) <= range
        )
          projectRectangle(...q, POOL_SURFACE_HEIGHT, a, true);
    }
    if (riverVisibility.visible()) projectRectangle(...river.bounds, river.height, a, true);
    return a.s > 0.0012 ? { mode: 1, y: POOL_SURFACE_HEIGHT, a, surface: S.bairro } : null;
  }
  const groundView = new T.Matrix4(),
    groundWorld = new T.Matrix4(),
    groundTriangle = [null, null, null];
  let groundOutline, groundFaces, groundCorners, groundBounds, groundSurface;
  function selectWetPlane(mpp) {
    if (!wetQuality || S.dentro || u.uMolhado.value <= 0.04 || mpp >= 0.045) return null;
    const surface = S.bairro,
      ground = S.mundo.matrixWorld;
    if (
      !groundBounds ||
      surface !== groundSurface ||
      !groundView.equals(m4) ||
      !groundWorld.equals(ground)
    ) {
      groundBounds = projectWetGround(surface?.base);
      groundSurface = surface;
      groundView.copy(m4);
      groundWorld.copy(ground);
    }
    return groundBounds.s * u.uMolhado.value >= 0.0012
      ? { mode: 2, y: 0, a: groundBounds, surface }
      : null;
  }
  function projectWetGround(outline) {
    const a = emptyBounds();
    if (outline?.length >= 3) {
      if (outline !== groundOutline) {
        groundOutline = outline;
        groundFaces = T.ShapeUtils.triangulateShape(
          outline.map(([x, y]) => new T.Vector2(x, y)),
          [],
        );
        groundCorners = outline.map(() => new Float64Array(4));
      }
      // The asphalt follows this concave outline. Triangles clip independently at the view edges.
      for (let i = 0; i < outline.length; i++) {
        const [x, y] = outline[i],
          p = groundCorners[i];
        v4.set(x, -0.02, -y, 1).applyMatrix4(S.mundo.matrixWorld).applyMatrix4(m4);
        p[0] = v4.x;
        p[1] = v4.y;
        p[2] = v4.w;
        p[3] = v4.z;
      }
      for (const [i, j, k] of groundFaces) {
        groundTriangle[0] = groundCorners[i];
        groundTriangle[1] = groundCorners[j];
        groundTriangle[2] = groundCorners[k];
        clipPolygon(groundTriangle, a);
      }
    } else if (F.Q.base) {
      const [x0, y0, x1, y1] = F.Q.base;
      projectRectangle(x0, -y1, x1, -y0, 0, a, true);
    }
    return a;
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
    hide(F.river?.mesh);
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
    Cp = new T.Vector4();
  function renderCapture(scene, cam, height, sidePlanesOnly = false) {
    const neighborhood = S.bairro?.g.visible ? S.bairro : null,
      scenery = F.modulos.cenario;
    try {
      neighborhood?.updateCaptureRanges(cam, S.mundo, height, sidePlanesOnly);
      scenery?.beginCapture?.(cam, height, sidePlanesOnly);
      R.render(scene, cam);
    } finally {
      scenery?.endCapture?.();
      neighborhood?.restoreViewRanges();
    }
  }
  function capture(scene, mode, orthographic, draw, player) {
    const renderTarget = R.getRenderTarget(),
      face = R.getActiveCubeFace(),
      mip = R.getActiveMipmapLevel(),
      sm = R.shadowMap.needsUpdate,
      auto = scene.matrixWorldAutoUpdate,
      autoClear = R.autoClear,
      mainMode = main.plane.y,
      wetMode = wet.plane.y,
      mainTexture = main.map.value,
      groundTexture = u.refMapaChao.value,
      cube = u.refCubo.value,
      cubeStrength = cube.x,
      cube0 = u.refCubo0.value,
      cube1 = u.refCubo1.value;
    try {
      hideExcluded(mode, orthographic);
      hide(player);
      R.shadowMap.needsUpdate = false;
      scene.matrixWorldAutoUpdate = false;
      R.autoClear = true;
      main.plane.y = wet.plane.y = cube.x = 0;
      main.map.value = u.refMapaChao.value = null;
      u.refCubo0.value = u.refCubo1.value = null;
      draw();
    } finally {
      main.plane.y = mainMode;
      wet.plane.y = wetMode;
      main.map.value = mainTexture;
      u.refMapaChao.value = groundTexture;
      cube.x = cubeStrength;
      u.refCubo0.value = cube0;
      u.refCubo1.value = cube1;
      for (const o of hiddenObjects) o.visible = true;
      hiddenObjects.length = 0;
      R.shadowMap.needsUpdate = sm;
      scene.matrixWorldAutoUpdate = auto;
      R.autoClear = autoClear;
      R.setRenderTarget(renderTarget, face, mip);
    }
  }
  function renderMirroredPlane(scene, state, { mode, y, a }) {
    const { target, area, screenBounds, vp, map, plane } = state;
    const cam = S.cam,
      orthographic = !cam.isPerspectiveCamera,
      c = cams[orthographic ? 0 : 1];
    R.getDrawingBufferSize(bufferSize);
    const k = Math.max(2, bufferSize.x / 1280),
      W = Math.max(2, Math.ceil(bufferSize.x / k)),
      H = Math.max(2, Math.ceil(bufferSize.y / k));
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
    vp.multiplyMatrices(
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
    for (const t of [rawTarget, target]) {
      if (t.width !== W || t.height !== H) t.setSize(W, H);
      t.viewport.set(X0, Y0, L, A);
      t.scissor.set(X0, Y0, L, A);
      t.scissorTest = true;
    }
    capture(scene, mode, orthographic, () => {
      R.setRenderTarget(rawTarget);
      // The oblique depth row changes the near and far planes. Use the cropped side planes.
      renderCapture(scene, c, A, true);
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
      R.setRenderTarget(target);
      R.render(resolveScene, resolveCamera);
    });
    area.set((X0 + 1) / W, (Y0 + 1) / H, (X1 - 1) / W, (Y1 - 1) / H);
    screenBounds.set(1 / W, 1 / H, (cam.projectionMatrix.elements[5] * H) / 2, 0);
    map.value = target.texture;
    plane.x = y;
    return true;
  }

  /* Environment cube around the player */
  // Render one face at a time after movement or lighting changes, into the cube outside the current blend.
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
    cubeFrame = 0,
    cubeGame = null;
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
  function renderEnvironmentCube(scene, hadReceiver) {
    const J = F.jogo(),
      k = u.refCubo.value;
    if (J !== cubeGame) {
      clearCube();
      cubeGame = J;
      hadReceiver = false;
    }
    if (!J) return;
    const enabled = !S.dentro;
    if (enabled && !hadReceiver) return;
    k.y = Math.min(1, k.y + dt * 1.6);
    if (!enabled || !u.refCubo1.value) k.x = Math.max(0, k.x - dt * 3);
    else k.x = Math.min(1, k.x + dt * 3);
    if (!enabled) {
      if (face >= 0) foco.x = 1e9;
      face = -1;
      return;
    }
    if (face < 0) {
      const now = [F.hora, u.uMolhado.value, u.uNoite.value];
      if (
        k.y < 1 ||
        (Math.hypot(J.pos.x - foco.x, J.pos.z - foco.z) < (cityQuality === 2 ? 3 : 5) &&
          now.every((x, i) => Math.abs(x - luzes[i]) < (cityQuality === 2 ? 0.08 : 0.12)))
      )
        return;
      foco.copy(J.pos);
      now.forEach((x, i) => {
        luzes[i] = x;
      });
      face = 0;
      u.refCubo0.value = u.refCubo1.value;
      if (cubeCamera.coordinateSystem !== R.coordinateSystem) {
        cubeCamera.position.set(0, 0, 0);
        cubeCamera.updateMatrixWorld();
        cubeCamera.coordinateSystem = R.coordinateSystem;
        cubeCamera.updateCoordinateSystem();
      }
      cubeCamera.position.copy(foco);
      cubeCamera.position.y += 2.4;
      cubeCamera.updateMatrixWorld();
      return;
    }
    if (++cubeFrame % (cityQuality === 2 ? 2 : 3)) return;
    const c = cubeCamera.children[face],
      target = cubeTargets[nextCube];
    target.texture.mipmapsAutoUpdate = face === 5;
    capture(
      scene,
      2,
      false,
      () => {
        R.setRenderTarget(target, face);
        renderCapture(scene, c, target.height);
      },
      J.p?.g,
    );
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

  let renderingReflection = false,
    trackingCityReceivers = false,
    cityReceiverDrawn = false,
    dt = 0.016;
  function clearPlane(state) {
    state.plane.set(0, 0, 0);
    state.map.value = null;
    state.surface = state.floorMesh = null;
  }
  function disposePlane(state) {
    clearPlane(state);
    state.target.dispose();
    state.targetMode = 0;
  }
  function bindGroundTexture() {
    u.refMapaChao.value = main.plane.y === 3 ? main.map.value : wet.map.value;
  }
  function clearCube() {
    cityReceiverDrawn = false;
    u.refCubo0.value = u.refCubo1.value = null;
    u.refCubo.value.set(0, 1);
    face = -1;
    nextCube = cubeFrame = 0;
    foco.x = 1e9;
  }
  function onContextLost() {
    contextLost = true;
    poolVisibility.attach(null, true);
    riverVisibility.attach(null, true);
    trackingCityReceivers = false;
    disposePlane(main);
    disposePlane(wet);
    rawTarget.dispose();
    clearCube();
    cubeTargets.forEach((target) => target.dispose());
    bindGroundTexture();
  }
  function onContextRestored() {
    contextLost = false;
    syncWaterVisibility();
    S.sujo = true;
  }
  // The saved projection accounts for camera motion between updates.
  function needsCapture(state, request, cam, now) {
    if (!request) {
      state.needsVisibleCapture = true;
      return false;
    }
    if (
      state.plane.y !== request.mode ||
      state.plane.x !== request.y ||
      state.surface !== request.surface
    ) {
      clearPlane(state);
      return true;
    }
    const e = cam.matrixWorld.elements,
      l = state.camera.elements,
      scale = cam.projectionMatrix.elements[5],
      savedScale = state.projection.elements[5];
    if (
      state.width !== S.canvas.width ||
      state.height !== S.canvas.height ||
      Math.abs(e[8] - l[8]) + Math.abs(e[9] - l[9]) + Math.abs(e[10] - l[10]) > 0.02 ||
      Math.abs(scale - savedScale) > 0.025 * scale
    )
      return true;
    if (request.floorMesh && cam.isOrthographicCamera) {
      // In visit mode only a settled floor can reuse its capture for longer. Wall motion and
      // shadow invalidations take the normal update path, with a refresh after the motion ends.
      if (
        state.floorMesh !== request.floorMesh ||
        R.shadowMap.needsUpdate ||
        Math.abs(F.hora - state.hour) > 0.015
      )
        return true;
      if (
        state.camera.equals(cam.matrixWorld) &&
        state.projection.equals(cam.projectionMatrix) &&
        !request.floorMesh.userData.muros?.pedido
      )
        return now - state.last >= 200;
    }
    if (request.mode === 3 && F.movel && cam.isOrthographicCamera) {
      const moved = Math.hypot(e[12] - l[12], e[13] - l[13], e[14] - l[14]);
      return moved > 0.35 || now - state.last >= (moved > 0.01 ? 60 : 200);
    }
    const high = (request.mode === 1 ? waterQuality : request.mode === 2 ? wetQuality : 1) === 2;
    if (F.movel && request.mode !== 3) {
      const p = cam.projectionMatrix.elements,
        saved = state.projection.elements;
      // Reuse the captured world projection until camera movement or the refresh interval
      // calls for a new capture. A newly visible receiver also needs a fresh capture.
      return (
        state.needsVisibleCapture ||
        Math.hypot(e[12] - l[12], e[13] - l[13], e[14] - l[14]) > 0.35 ||
        Math.abs(p[0] - saved[0]) > 0.025 * p[0] ||
        Math.abs(p[8] - saved[8]) + Math.abs(p[9] - saved[9]) > 0.015 ||
        p[10] !== saved[10] ||
        p[11] !== saved[11] ||
        Math.abs(p[12] - saved[12]) + Math.abs(p[13] - saved[13]) > 0.015 ||
        p[14] !== saved[14] ||
        now - state.last >= (high ? 32 : 50)
      );
    }
    return ++state.frame >= (high ? 1 : 2) && now - state.last > (high ? 8 : 12);
  }
  function updatePlane(scene, state, request, cam, now) {
    if (!renderMirroredPlane(scene, state, request)) {
      clearPlane(state);
      return;
    }
    state.plane.y = request.mode;
    state.targetMode = request.mode;
    state.surface = request.surface;
    state.floorMesh = request.floorMesh;
    state.camera.copy(cam.matrixWorld);
    state.projection.copy(cam.projectionMatrix);
    state.width = S.canvas.width;
    state.height = S.canvas.height;
    state.hour = F.hora;
    state.last = now;
    state.frame = 0;
    state.needsVisibleCapture = false;
  }
  function fadePlane(state, request) {
    if (!state.map.value) return;
    state.plane.z = Math.min(1, Math.max(0, state.plane.z + (request ? dt : -dt) * 4));
    if (!state.plane.z && !request) clearPlane(state);
  }
  const previous = S.cena.onBeforeRender;
  const previousAfter = S.cena.onAfterRender;
  S.cena.onAfterRender = function (...args) {
    if (args[2] === S.cam) trackingCityReceivers = false;
    previousAfter.apply(this, args);
  };
  S.cena.onBeforeRender = function (...x) {
    if (renderingReflection) return;
    previous.apply(this, x);
    if (
      contextLost ||
      x.length < 4 ||
      x[2] !== S.cam ||
      !(cityQuality || waterQuality || wetQuality || floorEnabled)
    )
      return;
    const hadReceiver = cityReceiverDrawn;
    cityReceiverDrawn = false;
    trackingCityReceivers = false;
    renderingReflection = true;
    try {
      if (cityQuality) renderEnvironmentCube(this, hadReceiver);
      if (!(waterQuality || wetQuality || floorEnabled)) return;
      const cam = S.cam,
        orthographic = !cam.isPerspectiveCamera,
        mpp = orthographic
          ? (cam.top - cam.bottom) / cam.zoom / Math.max(1, S.canvas.clientHeight)
          : 0,
        now = performance.now();
      m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
      const indoor = S.dentro;
      if (indoor && wet.map.value) clearPlane(wet);
      if (
        main.map.value &&
        (indoor ? main.plane.y !== 3 || main.surface !== indoor.aberto : main.plane.y === 3)
      )
        clearPlane(main);
      if (!indoor && waterQuality) syncWaterVisibility();
      const mainRequest = selectMainPlane(orthographic, mpp, F.jogo()),
        wetRequest = selectWetPlane(mpp),
        updateMain = needsCapture(main, mainRequest, cam, now),
        updateWet = needsCapture(wet, wetRequest, cam, now);
      // Both textures remain available while captures alternate when both are due.
      if (updateMain && (!updateWet || main.last <= wet.last))
        updatePlane(this, main, mainRequest, cam, now);
      else if (updateWet) updatePlane(this, wet, wetRequest, cam, now);
      fadePlane(main, mainRequest);
      fadePlane(wet, wetRequest);
    } finally {
      bindGroundTexture();
      renderingReflection = false;
      trackingCityReceivers = cityQuality && !S.dentro;
    }
  };
  return {
    markCityReceiver(scene, camera, geometry, object, group) {
      if (!trackingCityReceivers || cityReceiverDrawn || scene !== S.cena || camera !== S.cam)
        return;
      if (object.isBatchedMesh) {
        cityReceiverDrawn = object._multiDrawCount > 0;
        return;
      }
      if (object.isInstancedMesh && !object.count) return;
      const range = geometry.drawRange,
        start = Math.max(range.start, group?.start ?? 0),
        end = Math.min(
          range.start + range.count,
          group ? group.start + group.count : Infinity,
          geometry.index?.count ?? geometry.attributes.position?.count ?? 0,
        );
      cityReceiverDrawn = end - start >= 3;
    },
    refez() {
      syncWaterVisibility();
      lastListUpdate = 0;
      groundBounds = null;
      clearPlane(main);
      clearPlane(wet);
      bindGroundTexture();
      clearCube();
    },
    nivel(n) {
      const master = n >= 2 && F.q.pos ? F.q.reflexos : 0,
        nextCity = master ? (F.q.cityReflection ?? 1) : 0,
        nextWater = master ? (F.q.waterMirror ?? 1) : 0,
        nextFloor = master > 1,
        nextWet = nextFloor ? (F.q.wetMirror ?? 1) : 0,
        wasEnabled = cityQuality || waterQuality || wetQuality || floorEnabled,
        nextEnabled = nextCity || nextWater || nextWet || nextFloor;
      if (nextEnabled && !wasEnabled) contextLost = gl.isContextLost();
      else if (wasEnabled && !nextEnabled) {
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        contextLost = false;
      }
      if (cityQuality && !nextCity) {
        clearCube();
        cubeTargets.forEach((target) => target.dispose());
      }
      if ((!nextWater && main.targetMode === 1) || (!nextFloor && main.targetMode === 3))
        disposePlane(main);
      if (!nextWet && wetQuality) disposePlane(wet);
      if ((waterQuality || wetQuality || floorEnabled) && !(nextWater || nextWet || nextFloor))
        rawTarget.dispose();
      cityQuality = nextCity;
      waterQuality = nextWater;
      wetQuality = nextWet;
      floorEnabled = nextFloor;
      bindGroundTexture();
      syncWaterVisibility();
      if (nextEnabled && !wasEnabled) {
        canvas.addEventListener('webglcontextlost', onContextLost);
        canvas.addEventListener('webglcontextrestored', onContextRestored);
      }
    },
    passo(d) {
      dt = d;
      poolVisibility.poll();
      riverVisibility.poll();
    },
  };
}

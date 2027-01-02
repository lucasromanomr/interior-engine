// Time-of-day sun and moon, procedural sky, environment lighting, fog, and cloud shadows. See sombras.js for sun shadow maps.
// The shared Three.js shader chunks require USE_FOG. The interior editor renders without fog.
// The ceu uniform prefix avoids GLSL redeclarations of shared names from F.u, such as uSol and uTempo.
import * as T from 'three';
import { SHADOWS } from '../feature-flags.js';
import { SOMBRA, criaSombras } from './shadows.js';

const { sin, cos, min, max, PI, abs, hypot } = Math,
  G = PI / 180;
const clamp = (v, a = 0, b = 1) => min(b, max(a, v)),
  smoothstep = (a, b, v) => {
    v = clamp((v - a) / (b - a));
    return v * v * (3 - 2 * v);
  };
const setDirection = (alt, az, v) =>
  v.set(sin(az * G) * cos(alt * G), sin(alt * G), cos(az * G) * cos(alt * G));

// Linear-light gains for the sun and the two sources of sky fill.
const DAYLIGHT = [
  { direct: 0.62, fill: 1.18, environment: 1.12 },
  { direct: 1, fill: 1, environment: 1 },
  { direct: 1.32, fill: 0.92, environment: 0.96 },
];
const ENVIRONMENT_WEATHER_INTERVAL_MS = 500;
const ENVIRONMENT_RAIN_SETTLED = 0.01;
const ENVIRONMENT_CACHE_LIMIT = 3;

/* ---------- Palette by solar elevation in degrees ---------- */
// Zenith, horizon, solar glow, direct light, skylight, ground bounce, fog, and the intensities of direct light, skylight, and glow.
const PALETTE = [
  [-16, '#060c20', '#17233f', '#1a2440', '#ff7a45', '#7f9ae0', '#4a4a66', '#16213a', [0, 1.15, 0]],
  [
    -7,
    '#16224a',
    '#5c4a72',
    '#a8506a',
    '#ff7a45',
    '#8a94d8',
    '#5a5068',
    '#3f3f62',
    [0, 1.05, 0.35],
  ],
  [
    -1,
    '#30488a',
    '#d98a72',
    '#ff7a48',
    '#ff7440',
    '#a9a5d6',
    '#8a6a66',
    '#a87f8a',
    [0.25, 1.25, 0.8],
  ],
  [7, '#3f6fae', '#f0b98c', '#ff9a52', '#ff9a56', '#b4bde0', '#b08a70', '#d8ae98', [2.4, 1.3, 1]],
  [
    21,
    '#3a78c0',
    '#ecd6b4',
    '#ffc07a',
    '#ffc283',
    '#c0cfe6',
    '#cfa678',
    '#e2cdb0',
    [4.3, 1.2, 0.9],
  ],
  [40, '#3277c8', '#cfe0ea', '#fff0cc', '#ffe6c4', '#c2dcf8', '#c4b498', '#c9d9e4', [3, 1.3, 0.5]],
  [
    64,
    '#2b70c6',
    '#bfdcf0',
    '#fff6e0',
    '#fff2de',
    '#cbe2fa',
    '#c6bca4',
    '#c2d8e8',
    [2.8, 1.3, 0.4],
  ],
].map(([g, ...r]) => ({ g, n: r.pop(), c: r.map((c) => new T.Color(c)) }));

/* ---------- Tileable noise: large clouds in R, detail in G, cellular noise in B ---------- */
function buildNoiseTexture(N = 256) {
  let s = 71;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647,
    d = new Uint8Array(N * N * 4),
    tab = {},
    sm = (t) => t * t * (3 - 2 * t);
  const noiseGrid = (f) => (tab[f] ||= Float32Array.from({ length: f * f }, R)),
    pts = (f) => (tab['p' + f] ||= Float32Array.from({ length: f * f * 2 }, R));
  const val = (x, y, f) => {
    const g = noiseGrid(f),
      X = x * f,
      Y = y * f,
      a = Math.floor(X),
      b = Math.floor(Y),
      u = sm(X - a),
      v = sm(Y - b),
      q = (i, j) => g[(j % f) * f + (i % f)];
    return (
      (q(a, b) * (1 - u) + q(a + 1, b) * u) * (1 - v) +
      (q(a, b + 1) * (1 - u) + q(a + 1, b + 1) * u) * v
    );
  };
  const cellNoise = (x, y, f) => {
    const g = pts(f),
      X = x * f,
      Y = y * f,
      a = Math.floor(X),
      b = Math.floor(Y);
    let m = 9;
    for (let j = -1; j < 2; j++)
      for (let i = -1; i < 2; i++) {
        const k = (((b + j + f) % f) * f + ((a + i + f) % f)) * 2,
          p = a + i + g[k] - X,
          q = b + j + g[k + 1] - Y;
        m = min(m, p * p + q * q);
      }
    return 1 - min(1, Math.sqrt(m));
  };
  const c = [new Float32Array(N * N), new Float32Array(N * N), new Float32Array(N * N)];
  for (let y = 0, i = 0; y < N; y++)
    for (let x = 0; x < N; x++, i++) {
      const u = x / N,
        v = y / N;
      c[0][i] =
        val(u, v, 4) * 0.5 + val(u, v, 8) * 0.27 + val(u, v, 16) * 0.15 + val(u, v, 32) * 0.08;
      c[1][i] = val(u, v, 16) * 0.5 + val(u, v, 32) * 0.3 + val(u, v, 64) * 0.2;
      c[2][i] = cellNoise(u, v, 7) * 0.65 + cellNoise(u, v, 15) * 0.35;
    }
  c.forEach((a, k) => {
    let m = 9,
      M = -9;
    for (const v of a) {
      if (v < m) m = v;
      if (v > M) M = v;
    }
    a.forEach((v, i) => {
      d[i * 4 + k] = ((v - m) / (M - m)) * 255;
    });
  });
  for (let i = 3; i < d.length; i += 4) d[i] = 255;
  const t = new T.DataTexture(d, N, N);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/* ---------- Shared shader chunks ---------- */
const CLOUD_LAYER = `
	uniform sampler2D uNuvemMapa;
	uniform vec4 ceuNuvem;
	uniform float ceuNuvemNivel;
	const float cloudBase = 420.;
	vec2 cloudUV( vec3 origin, vec3 direction, float height ) {
		float travel = max( height - origin.y, 0. ) / max( direction.y, .035 );
		return ( origin.xz + direction.xz * travel ) * .00052 + ceuNuvem.xy;
	}
	float cloudThreshold() { return 1. - ceuNuvem.z * 1.04; }
`;
const FOG_VERTEX_PARS = `#ifdef USE_FOG
	varying float vFogDepth;
	varying vec3 vCeuP;
#endif`,
  FOG_VERTEX = `#ifdef USE_FOG
	vFogDepth = - mvPosition.z;
	vCeuP = cameraPosition + mvPosition.xyz * mat3( viewMatrix );
#endif`,
  FOG_FRAGMENT_PARS = `#ifdef USE_FOG
	uniform vec3 fogColor;
	uniform float fogNear;
	uniform float fogFar;
	varying float vFogDepth;
	varying vec3 vCeuP;
	uniform sampler2D ceuPiso;
	uniform vec4 ceuPisoUV;
	uniform float ceuEletrica;
	uniform float ceuCantos;
	uniform vec4 ceuNevoa;
	${CLOUD_LAYER}
	uniform vec3 ceuLuz;
	uniform vec3 ceuNevoaCor;
	uniform vec3 ceuNevoaSol;
	// Fraction of direct light that passes through the clouds.
	float ceuPassa() {
		if ( ceuNuvem.w <= 0. || ceuLuz.y <= 0. || vCeuP.y >= cloudBase ) return 1.;
		vec2 p = cloudUV( vCeuP, ceuLuz, cloudBase + 14. );
		float n = texture2D( uNuvemMapa, p ).r * .6 + texture2D( uNuvemMapa, p * 2.3 + .37 ).b * .27 + .065;
		float threshold = cloudThreshold();
		return 1. - ceuNuvem.w * smoothstep( threshold, threshold + .22, n );
	}
#endif`,
  FOG_FRAGMENT = `#ifdef USE_FOG
	#ifdef WINDOW_LIGHTING
	if ( ! windowInsideRoom )
	#endif
	{
		// ceuNevoa stores density, height falloff, maximum opacity, and orthographic target-plane depth.
		vec3 ceuD = isOrthographic ? - vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] ) : normalize( vCeuP - cameraPosition );
		float ceuL, ceuH;
		if ( isOrthographic ) { ceuL = max( 0., vFogDepth - ceuNevoa.w + 45. ); ceuH = exp( - ceuNevoa.y * max( vCeuP.y, 0. ) ); }
		else {
			ceuL = length( vCeuP - cameraPosition );
			float ceuY = ceuNevoa.y * ( vCeuP.y - cameraPosition.y );
			ceuH = min( 3., exp( - ceuNevoa.y * max( cameraPosition.y, 0. ) ) * ( abs( ceuY ) < .001 ? 1. : ( 1. - exp( - ceuY ) ) / ceuY ) );
		}
		float ceuF = min( ceuNevoa.z, 1. - exp( - ceuL * ceuNevoa.x * ( .35 + ceuH ) ) );
		vec3 ceuC = ceuNevoaCor + ceuNevoaSol * pow( max( dot( ceuD, ceuLuz ), 0. ), 6. );
		#ifdef TONE_MAPPING
			ceuC = toneMapping( ceuC );
		#endif
		gl_FragColor.rgb = mix( gl_FragColor.rgb, linearToOutputTexel( vec4( ceuC, 1. ) ).rgb, ceuF );
	}
#endif`;
function patchShaderChunks() {
  const C = T.ShaderChunk;
  if (C.ceuPronto !== undefined) return;
  C.ceuPronto = '';
  C.fog_pars_vertex = FOG_VERTEX_PARS;
  C.fog_vertex = FOG_VERTEX;
  C.fog_pars_fragment = FOG_FRAGMENT_PARS;
  C.fog_fragment = FOG_FRAGMENT;
  C.shadowmap_pars_fragment += SOMBRA;
  const i = C.lights_fragment_begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'),
    a = C.lights_fragment_begin.slice(0, i);
  let b = C.lights_fragment_begin.slice(i);
  const f = b.indexOf('#pragma unroll_loop_end');
  let directionalLightLoop = b.slice(0, f);
  const replaceLightChunk = (de, por) => {
    if (!directionalLightLoop.includes(de)) throw new Error('trecho de luz mudou: ' + de);
    directionalLightLoop = directionalLightLoop.replace(de, por);
  };
  replaceLightChunk(
    '#if defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )',
    `#if defined( USE_FOG ) && UNROLLED_LOOP_INDEX == 0
			directLight.color *= ceuPassa();
		#endif
		#if defined( USE_FOG ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX < 2
			#if UNROLLED_LOOP_INDEX == 0
			if ( receiveShadow ) directLight.color *= ceuSombra( dot( geometryNormal, directLight.direction ) );
			#endif
		#elif defined( USE_SHADOWMAP ) && ( UNROLLED_LOOP_INDEX < NUM_DIR_LIGHT_SHADOWS )`,
  );
  // The black second directional light signals that shaders should use the shadow maps from sombras.js.
  replaceLightChunk(
    'RE_Direct( directLight,',
    `#if ! ( defined( USE_FOG ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 1 )
		RE_Direct( directLight,`,
  );
  directionalLightLoop = directionalLightLoop.replace(
    /(material, reflectedLight \);)(\s*\}\s*)$/,
    '$1\n\t\t#endif$2',
  );
  const lamp = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
  if (!a.includes(lamp)) throw new Error('trecho de luz mudou: ' + lamp);
  C.lights_fragment_begin =
    a.replace(
      lamp,
      lamp +
        `
		#if defined( USE_FOG ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
			if ( receiveShadow && directLight.visible ) directLight.color *= ceuSombraLampada();
		#endif`,
    ) +
    directionalLightLoop +
    b.slice(f);
  C.lights_fragment_end =
    `
	#if defined( USE_FOG ) && defined( WINDOW_LIGHTING ) && defined( RE_IndirectDiffuse )
		if ( windowInsideRoom && ceuPisoUV.z > 0. ) {
			vec3 luz = texture2D( ceuPiso, ( vCeuP.xz - ceuPisoUV.xy ) * ceuPisoUV.zw ).rgb;
			irradiance *= 1. - ceuCantos * luz.b;
			irradiance += luz.g * ceuEletrica * vec3( 1., .72, .42 );
		}
	#endif
` + C.lights_fragment_end;
}

/* ---------- Sky ---------- */
const SKY_DOME = `
uniform vec3 ceuAstro, ceuLua, ceuZen, ceuHor, ceuBrilho, ceuChao;
uniform float ceuCinza;
vec3 abobada( vec3 d ) {
	float y = max( d.y, 0. ), m = dot( d, ceuAstro );
	float ar = 1. / ( y + .15 * pow( 93.885 - degrees( acos( min( y, 1. ) ) ), -1.253 ) );      // Air mass.
	float e = 1. - exp( - ar * .17 );
	vec3 c = mix( ceuZen, ceuHor, pow( e, 1.35 ) ) * ( .86 + .16 * m * m );                      // Rayleigh
	float g = .78, mie = ( 1. - g * g ) / pow( 1. + g * g - 2. * g * m, 1.5 );
	c += ceuBrilho * ( mie * .022 * ( .35 + e ) + pow( max( m, 0. ), 3. ) * .3 * e * e ) * ( 1. - ceuCinza );
	c += vec3( .16, .2, .3 ) * pow( max( dot( d, ceuLua ), 0. ), 60. ) * uNoite * .5;
	return mix( c, ceuChao, 1. - smoothstep( -.35, 0., d.y ) );
}`;
const SKY_FRAGMENT_SHADER = `
varying vec2 vN; varying vec3 vD;
uniform float uNoite, uTempo, uNivel; uniform vec3 ceuNevoaCor, ceuLuz, ceuNuvemLuz, ceuNuvemSombra; uniform vec2 ceuRumo; uniform float ceuAspecto;
${CLOUD_LAYER}
${SKY_DOME}
float h31( vec3 p ) { p = fract( p * .1031 ); p += dot( p, p.zyx + 31.32 ); return fract( ( p.x + p.y ) * p.z ); }
float forma( vec2 p, float l ) { return textureLod( uNuvemMapa, p, l ).r * .6 + textureLod( uNuvemMapa, p * 2.3 + .37, l + 1. ).b * .27 + textureLod( uNuvemMapa, p * 6.1, l + 2. ).g * .13; }
// Sample the cloud layer in slices and attenuate illumination along the light direction.
vec4 nuvens( vec3 d, float giro ) {
	if ( ceuNuvemNivel < .5 || d.y < .015 || cameraPosition.y >= cloudBase ) return vec4( 0. );
	int N = uNivel > 1.5 ? 10 : 4; float k = 1. / ( d.y + .1 ), l = clamp( log2( k ) - 1.2, 0., 4. ), T0 = 1., m = max( dot( d, ceuLuz ), 0. ), lim = cloudThreshold(); vec3 c = vec3( 0. );
	for ( int i = 0; i < N; i ++ ) {
		float h = ( float( i ) + giro ) / float( N );
		vec2 p = cloudUV( cameraPosition, d, cloudBase + 70. * h );
		float b = lim + h * h * .2 + ( 1. - smoothstep( 0., .18, h ) ) * .1, n = forma( p, l ), e = smoothstep( b, b + .15, n );
		if ( e > .004 ) {
			float o = max( 0., forma( p + ceuLuz.xz * .016, l + .6 ) - b ) + max( 0., forma( p + ceuLuz.xz * .036, l + 1.2 ) - b ) * .7, luz = exp( - o * 6.5 ) * mix( .65, 1., h );
			vec3 q = mix( ceuNuvemSombra, ceuNuvemLuz, luz ) + ceuBrilho * pow( m, 10. ) * ( 1. - e ) * .9;
			float a = 1. - exp( - e * 9. / float( N ) ); c += T0 * a * q; T0 *= 1. - a;
		}
	}
	// Thin, high cirrus clouds.
	vec2 p = d.xz * k * vec2( .05, .13 ) + ceuNuvem.xy * .28; float f = smoothstep( .5, .95, textureLod( uNuvemMapa, p + textureLod( uNuvemMapa, p * 1.7, l ).g * .06, l ).r ) * .32 * ( 1. - ceuCinza );
	c += T0 * f * mix( ceuNuvemSombra, ceuNuvemLuz, .8 ); T0 *= 1. - f;
	return vec4( c, ( 1. - T0 ) ) * smoothstep( .015, .16, d.y );
}
vec3 estrelas( vec3 d ) {
	vec3 s = vec3( 0. );
	for ( int k = 0; k < 2; k ++ ) {
		vec3 p = d * ( k == 0 ? 95. : 170. ), i = floor( p ); float r = h31( i + float( k ) * 17. ); if ( r < .965 ) continue;
		vec3 o = vec3( h31( i + 3.1 ), h31( i + 7.7 ), h31( i + 5.3 ) ) * .6 + .2; float q = length( p - i - o ), z = fract( r * 917. );
		s += mix( vec3( .7, .82, 1. ), vec3( 1., .86, .68 ), z ) * smoothstep( .16, 0., q ) * ( .35 + z * z * 1.6 ) * ( .7 + .3 * sin( uTempo * ( 1.5 + z * 4. ) + r * 900. ) );
	}
	return s;
}
void main() {
	float giro = fract( 52.9829 * fract( dot( gl_FragCoord.xy, vec2( .06711056, .00583715 ) ) ) ); vec3 c;
	if ( isOrthographic ) {
		// Isometric view uses a time-of-day gradient, soft cloud banks, and a glow toward the light.
		float y = vN.y * .5 + .5; vec2 q = vN * vec2( ceuAspecto, 1. );
		c = mix( mix( ceuHor, ceuNevoaCor, .35 ), mix( ceuHor, ceuZen, .62 ), smoothstep( -.05, 1.15, y ) );
		c += ceuBrilho * .3 * exp( - dot( q - ceuRumo * 1.5, q - ceuRumo * 1.5 ) * .55 ) * ( 1. - ceuCinza );
		if ( ceuNuvemNivel > .5 ) {
			float n = forma( q * .11 + ceuNuvem.xy * .5, 1. );
			float threshold = cloudThreshold();
			c = mix( c, mix( ceuNuvemSombra, ceuNuvemLuz, .55 ), smoothstep( threshold - .11, threshold + .27, n ) * ( ceuNuvemNivel > 1.5 ? .46 : .3 ) );
		}
		c += estrelas( normalize( vec3( q * .55, 1. ) ) ) * uNoite * .35 * smoothstep( .1, 1., y );
	} else {
		vec3 d = normalize( vD ); c = abobada( d ); vec4 n = nuvens( d, giro ); float m = dot( d, ceuAstro );
		c += estrelas( d ) * uNoite * uNoite * smoothstep( 0., .25, d.y ) * ( 1. - ceuCinza );
		// Lunar maria and phase.
		vec3 x = normalize( cross( vec3( 0., 1., 0. ), ceuLua ) ), yy = cross( ceuLua, x ); vec2 q = vec2( dot( d, x ), dot( d, yy ) ) / .026; float r = dot( q, q );
		if ( r < 1. && dot( d, ceuLua ) > 0. ) { vec3 nn = vec3( q, sqrt( 1. - r ) ); float mar = textureLod( uNuvemMapa, q * .13 + .3, 1. ).r; c = mix( c, vec3( 1.5, 1.52, 1.48 ) * ( .55 + .5 * smoothstep( .7, .35, mar ) ) * smoothstep( -.15, .5, dot( nn, normalize( vec3( .75, .3, .6 ) ) ) ) + c * .4, smoothstep( 1., .88, r ) * uNoite ); }
		c += ceuBrilho * smoothstep( .99978, .99990, m ) * 14. * step( 0., d.y ) * ( 1. - uNoite ) * ( 1. - ceuCinza );
		c = c * ( 1. - n.a ) + n.rgb;
	}
	gl_FragColor = vec4( max( c + ( giro - .5 ) / 300., 0. ), 1. );
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
}`;

export function cria(F) {
  const { S, u } = F,
    v = () => ({ value: new T.Vector3() }),
    v4 = (...a) => ({ value: new T.Vector4(...a) }),
    k = () => ({ value: new T.Color() });
  patchShaderChunks();
  Object.assign(u, {
    ceuPiso: { value: null },
    ceuPisoUV: v4(),
    ceuEletrica: { value: 0 },
    ceuCantos: { value: 0 },
    uNuvemMapa: { value: buildNoiseTexture() },
    ceuNevoa: v4(0.001, 0.05, 0.5, 420),
    ceuNuvem: v4(0, 0, 0.45, SHADOWS ? 0.5 : 0),
    ceuNuvemNivel: { value: 1 },
    ceuAmbNuvem: { value: 0 },
    ceuLuz: v(),
    ceuNevoaCor: k(),
    ceuNevoaSol: k(),
    ceuAstro: v(),
    ceuLua: v(),
    ceuZen: k(),
    ceuHor: k(),
    ceuBrilho: k(),
    ceuChao: k(),
    ceuCinza: { value: 0 },
    ceuNuvemLuz: k(),
    ceuNuvemSombra: k(),
    ceuRumo: { value: new T.Vector2() },
    ceuAspecto: { value: 1.7 },
  });
  const { sol, ceu, cena, render } = S,
    som = sol.shadow,
    fog = new T.Fog('#d8dfe6', 1, 1000);

  // A fullscreen triangle draws after the other opaque meshes. Degenerate positions hide it in override-material passes. UVs provide its corners.
  const g = new T.BufferGeometry()
    .setAttribute('position', new T.Float32BufferAttribute(new Float32Array(9).fill(-500), 3))
    .setAttribute('uv', new T.Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2))
    .setAttribute('normal', new T.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  const skyMesh = new T.Mesh(
    g,
    new T.ShaderMaterial({
      name: 'ceu',
      uniforms: u,
      depthWrite: false,
      fragmentShader: SKY_FRAGMENT_SHADER,
      vertexShader: `varying vec2 vN; varying vec3 vD;
void main() { vN = uv; vD = vec3( ( uv.x + projectionMatrix[2][0] ) / projectionMatrix[0][0], ( uv.y + projectionMatrix[2][1] ) / projectionMatrix[1][1], -1. ) * mat3( viewMatrix ); gl_Position = vec4( uv, .999999, 1. ); }`,
    }),
  );
  skyMesh.name = 'ceu';
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = 900;
  skyMesh.raycast = () => {};
  F.grupo.add(skyMesh);

  // The black shadow light follows the sun in the scene, so it always has index 1.
  const perto = new T.DirectionalLight('#000', 1),
    sombras = criaSombras(F);
  perto.visible = perto.castShadow = SHADOWS;
  const rimLight = new T.DirectionalLight('#9fc0ff', 0.4);
  F.grupo.add(perto, perto.target, rimLight, rimLight.target);

  // Render the environment map with a sphere that shares the sky shader.
  const environmentScene = new T.Scene(),
    esfera = new T.Mesh(
      new T.SphereGeometry(10, 32, 24),
      new T.ShaderMaterial({
        uniforms: u,
        side: T.BackSide,
        depthWrite: false,
        toneMapped: false,
        vertexShader:
          'varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1. ); }',
        fragmentShader: `
varying vec3 vD;
uniform float uNoite, ceuAmbNuvem;
uniform vec3 ceuNuvemLuz, ceuNuvemSombra;
${SKY_DOME}
void main() {
	vec3 d = normalize( vD );
	vec3 sky = abobada( d );
	vec3 cloud = mix( ceuNuvemSombra, ceuNuvemLuz, .4 );
	sky = mix( sky, cloud, ceuAmbNuvem * smoothstep( -.08, .35, d.y ) );
	gl_FragColor = vec4( min( sky, vec3( 3. ) ), 1. );
}`,
      }),
    );
  environmentScene.add(esfera);
  const environmentCache = new Map();
  let pm = null,
    environmentUpdatedAt = -Infinity,
    environmentHour = -9,
    environmentRain = 0,
    environmentClouds = -1,
    environmentDaylight = -1,
    environmentCoverage = -1;
  const updateEnvironment = (hour, rain, clouds, daylight, coverage) => {
    // Keep cache bins finer than the time and weather thresholds that trigger a capture.
    const hourBin = Math.round(hour * 200);
    const rainBin = Math.round(rain * 200);
    const coverageBin = Math.round(coverage * 200);
    const key = `${hourBin}:${rainBin}:${clouds}:${daylight}:${coverageBin}`;
    let target = environmentCache.get(key);
    if (target) {
      environmentCache.delete(key);
    } else {
      // Three r188 clamps the face size to 256. The smooth sky needs no initial blur.
      pm ??= new T.PMREMGenerator(render);
      target = pm.fromScene(environmentScene, 0, 0.1, 50);
    }
    environmentCache.set(key, target);
    cena.environment = target.texture;
    if (environmentCache.size > ENVIRONMENT_CACHE_LIMIT) {
      const oldest = environmentCache.keys().next().value;
      environmentCache.get(oldest).dispose();
      environmentCache.delete(oldest);
    }
  };
  const clearEnvironment = () => {
    cena.environment = null;
    for (const target of environmentCache.values()) target.dispose();
    environmentCache.clear();
  };

  const dir = new T.Vector3(),
    sunDirection = new T.Vector3(),
    shadowDirection = new T.Vector3(0, -1, 0),
    foco = new T.Vector3(),
    shadowCenter = new T.Vector3(1e9, 0, 0),
    t = new T.Vector3(),
    P = k().value,
    NUV = k().value,
    cinza = new T.Color(),
    baseWind = u.uVento.value.clone(),
    pa = PALETTE[0].c.map(() => new T.Color()),
    gains = [0, 0, 0];
  const longe = { dir: new T.Vector3(), foco: new T.Vector3(), r: 128, prof: 460 },
    nearShadowRequest = { dir: new T.Vector3(), foco: new T.Vector3(), r: 24, prof: 460 };
  let R0 = 0,
    tSol = 0,
    enabled = false,
    q = 2,
    level = -1,
    windStrength;
  function samplePalette(alt) {
    let i = 0;
    while (i < PALETTE.length - 2 && PALETTE[i + 1].g < alt) i++;
    const a = PALETTE[i],
      b = PALETTE[i + 1],
      q = clamp((alt - a.g) / (b.g - a.g));
    for (let j = 0; j < pa.length; j++) pa[j].copy(a.c[j]).lerp(b.c[j], q);
    for (let j = 0; j < gains.length; j++) gains[j] = a.n[j] + (b.n[j] - a.n[j]) * q;
  }
  const desaturate = (c, rain, amount = 0.75) => {
    const l = (c.r * 0.25 + c.g * 0.6 + c.b * 0.15) * 0.72;
    return c.lerp(cinza.setRGB(l * 0.94, l, l * 1.06), rain * amount);
  };
  function updateWind(dt) {
    const target = F.calmo ? 0 : (F.q?.wind ?? 1),
      strength = target === 2 ? 1.95 : target,
      w = u.uVento.value;
    windStrength ??= strength;
    if (F.calmo) windStrength = 0;
    else windStrength += (strength - windStrength) * (1 - Math.exp(-3.5 * dt));
    if (abs(strength - windStrength) < 1e-4) windStrength = strength;
    const time = u.uTempo.value,
      gust = sin(time * 0.67) * 0.72 + sin(time * 1.63) * 0.28,
      speed = windStrength * (1 + gust * (0.07 + max(windStrength - 1, 0) * 0.18)),
      crosswind = windStrength * (0.05 + max(windStrength - 1, 0) * 0.16) * sin(time * 0.43);
    w.set(baseWind.x * speed - baseWind.y * crosswind, baseWind.y * speed + baseWind.x * crosswind);
  }
  const positionShadowLight = (l, c, R, d) => {
    l.target.position.copy(c);
    l.position.copy(c).addScaledVector(shadowDirection, d);
    l.target.updateMatrixWorld();
    const s = l.shadow.camera;
    if (s.right !== R) {
      Object.assign(s, { left: -R, right: R, top: R, bottom: -R });
      s.updateProjectionMatrix();
    }
  };

  function passo(dt) {
    if (!F.nivel) return;
    const h = F.hora,
      D = S.dentro,
      J = F.jogo(),
      cam = S.cam,
      orto = !cam.isPerspectiveCamera,
      rain = u.uChuva.value,
      now = performance.now(),
      night = u.uNoite.value;
    updateWind(dt);
    if (!enabled) {
      enabled = true;
      cena.fog = fog;
    }

    // In the default view, the sun arcs from right to left. It sits low on the left at 17:00.
    const daytime = h >= 6 && h <= 18.5,
      alt = daytime
        ? 64 * sin((PI * (h - 6)) / 12.5)
        : -52 * sin(PI * ((h > 18 ? h - 18.5 : h + 5.5) / 11.5));
    setDirection(alt, 145 - h * 10, sunDirection);
    u.ceuAstro.value.copy(sunDirection);
    const hn = h > 12 ? h - 18 : h + 6;
    setDirection(14 + 40 * sin(PI * clamp(hn / 12)), 50 - hn * 12, u.ceuLua.value);
    samplePalette(alt);
    const [fSol, fCeu, fBri] = gains,
      moonlight = smoothstep(-3, -11, alt),
      isSun = alt > -3,
      daylight = F.q?.daylight ?? 1,
      profile = DAYLIGHT[daylight],
      dayWeight = smoothstep(-7, 5, alt),
      sunGain = 1 + (profile.direct - 1) * dayWeight,
      skyGain = 1 + (profile.fill - 1) * dayWeight,
      clouds = F.q?.clouds ?? 1,
      cob = clouds ? clamp(u.uNuvem.value + rain * 0.5 + (clouds === 2 ? 0.21 : 0)) : 0;
    dir.copy(isSun ? sunDirection : u.ceuLua.value);
    u.uSol.value.copy(dir);
    const lightStrength = isSun ? fSol * smoothstep(0, 5, alt) * sunGain : moonlight * 1.5,
      nub = 1 - rain * 0.8;
    u.ceuCinza.value = rain * 0.9;

    // Palette colors.
    const [zen, hor, bri, luz, amb, chao, nev] = pa;
    u.ceuZen.value.copy(desaturate(zen, rain, 0.95));
    u.ceuHor.value.copy(desaturate(hor, rain, 0.95));
    u.ceuBrilho.value.copy(bri).multiplyScalar(fBri * sunGain);
    P.copy(luz);
    if (!isSun) P.set('#9db8ff');
    u.uSolCor.value.copy(P).multiplyScalar(clamp(lightStrength / (3.2 * sunGain)) * sunGain * nub);
    u.uCeuCor.value.copy(zen).lerp(hor, 0.45).multiplyScalar(skyGain);
    u.uNevoaCor.value.copy(desaturate(nev, rain, 0.85));
    u.ceuNevoaCor.value.copy(nev);
    u.ceuNevoaSol.value.copy(bri).multiplyScalar(fBri * 0.4 * nub * sunGain);
    u.ceuChao.value.copy(nev).lerp(chao, 0.5).multiplyScalar(0.8);
    NUV.copy(P)
      .multiplyScalar(isSun ? 0.42 + 0.4 * clamp(lightStrength) : 0.12)
      .add(cinza.copy(hor).multiplyScalar(0.42));
    u.ceuNuvemLuz.value.copy(desaturate(NUV, rain, 0.7));
    u.ceuNuvemSombra.value
      .copy(zen)
      .lerp(hor, 0.55)
      .multiplyScalar(0.85 - rain * 0.3);
    fog.color.copy(nev);
    cena.background?.isColor && cena.background.copy(hor);

    const piso = D && J?.iluminacao;
    u.ceuPiso.value = piso?.textura || null;
    const corners = SHADOWS ? (F.q?.corners ?? 1) : 0;
    u.ceuCantos.value = corners === 2 ? 0.28 : corners === 1 ? 0.14 : 0;
    if (piso) {
      u.ceuPisoUV.value.copy(piso.uv);
      u.ceuEletrica.value = 0.9 + 0.85 * night;
    } else {
      u.ceuPisoUV.value.set(0, 0, 0, 0);
      u.ceuEletrica.value = 0;
    }
    // The window lighting shader controls how much of this outdoor light reaches a room.
    ceu.color.copy(desaturate(amb, rain, 0.5));
    ceu.groundColor.copy(chao);
    ceu.intensity =
      (fCeu + rain * 0.35) * skyGain * (piso ? 1.1 - night * 0.22 : D ? 1.4 + night * 0.7 : 1);
    if (D && !piso) ceu.color.lerp(cinza.set('#ffe2bd'), night * 0.55);
    sol.color.copy(P);
    sol.intensity = lightStrength * nub * (piso ? 0.54 : D ? 0.8 : 1);
    rimLight.color.copy(zen).lerp(hor, 0.5).multiplyScalar(1.4);
    rimLight.intensity = (D ? 0.15 : 0.38 + 0.3 * (1 - night) * smoothstep(35, 10, alt)) * skyGain;
    rimLight.position.set(-dir.x, 0.45, -dir.z).multiplyScalar(100);
    const environmentGain = 1 + (profile.environment - 1) * dayWeight;
    cena.environmentIntensity = ((D ? 0.45 : 0.5) + night * 0.25) * environmentGain;
    // Use average cloud cover in the environment so cloud advection does not rebuild the PMREM.
    u.ceuAmbNuvem.value = cob * (clouds === 2 ? 0.52 : 0.24);
    // Coalesce weather changes between captures and include the settled rain level even below the normal threshold.
    const rainSettled =
      abs(rain - F.chuva) <= ENVIRONMENT_RAIN_SETTLED &&
      abs(environmentRain - F.chuva) > ENVIRONMENT_RAIN_SETTLED;
    const weatherChanged =
      abs(cob - environmentCoverage) > 0.08 || abs(rain - environmentRain) > 0.2 || rainSettled;
    // Above 40 degrees and below -16 degrees the palette barely changes, so the running day cycle
    // can wait longer. A stopped clock keeps the shorter step.
    const paletteIsFlat = alt < -16 || alt > 40,
      environmentStep = abs(alt) < 12 ? 0.08 : F.ciclo && !F.calmo && paletteIsFlat ? 0.3 : 0.2;
    if (
      !environmentCache.size ||
      clouds !== environmentClouds ||
      daylight !== environmentDaylight ||
      abs(h - environmentHour) > environmentStep ||
      (weatherChanged && now - environmentUpdatedAt >= ENVIRONMENT_WEATHER_INTERVAL_MS)
    ) {
      updateEnvironment(h, rain, clouds, daylight, cob);
      environmentUpdatedAt = now;
      environmentHour = h;
      environmentRain = rain;
      environmentClouds = clouds;
      environmentDaylight = daylight;
      environmentCoverage = cob;
    }

    // Clouds and fog.
    const w = u.uVento.value,
      nv = u.ceuNuvem.value;
    nv.x += w.x * dt * 0.0035;
    nv.y += w.y * dt * 0.0035;
    nv.z = cob;
    nv.w =
      SHADOWS && clouds
        ? (D ? 0.12 : 0.5) * (clouds === 2 ? 1.48 : 1) * (1 - night * 0.6) * (1 - rain * 0.7)
        : 0;
    u.ceuNuvemNivel.value = clouds;
    const e = cam.matrixWorld.elements,
      cai = e[9],
      n = u.ceuNevoa.value,
      base = D ? D.h : 0;
    n.x =
      (orto ? 0.00085 : 0.0011 + 0.0007 * smoothstep(30, 5, alt)) *
      (1 + rain * 1.6) *
      (D ? 0.35 : 1);
    n.y = 0.045;
    n.z = orto ? 0.32 : 0.92;
    n.w = cai > 0.05 ? (cam.position.y - base) / cai : 420;
    const lx = e[0] * dir.x + e[1] * dir.y + e[2] * dir.z,
      ly = e[4] * dir.x + e[5] * dir.y + e[6] * dir.z,
      ll = hypot(lx, ly) || 1;
    u.ceuRumo.value.set(lx / ll, ly / ll);
    u.ceuAspecto.value = S.canvas.clientWidth / (S.canvas.clientHeight || 1);
    u.ceuLuz.value.copy(dir);

    // Minimum quality uses one shadow map for the whole block or open building. Update it when the light or focus moves.
    const R = D ? D.raio + (J ? (D.k ? 5 : 22) : 3) : 128;
    t.set(D ? D.centro[0] : 0, D ? D.h : 0, D ? -D.centro[1] : 0);
    if (!q) {
      som.autoUpdate = true;
      const shadowMoved =
        (shadowDirection.distanceToSquared(dir) > 2e-6 && now - tSol > 200) ||
        R !== R0 ||
        t.distanceToSquared(shadowCenter) > 0.01;
      if (shadowMoved) {
        shadowDirection.copy(dir);
        tSol = now;
        R0 = R;
        shadowCenter.copy(t);
        som.normalBias = D ? 0.03 : 0.1;
      }
      positionShadowLight(sol, shadowCenter, R0, 240);
      if (shadowMoved) F.sombra();
      return;
    }
    // Higher quality uses cached maps. The far map follows the player or neighborhood view. The near map covers the player or view center.
    const B = S.bairro && !D,
      L = B && !J && S.luzEm,
      r0 = L ? L[2] : R;
    if (B) {
      if (J) t.copy(J.pos).setY(0);
      else if (L) S.mundo.localToWorld(t.set(L[0], 0, -L[1]));
    }
    longe.foco.copy(t);
    longe.dir.copy(dir);
    longe.r = r0;
    longe.prof = max(460, r0 * 2.6 + 120);
    shadowDirection.copy(dir);
    positionShadowLight(sol, t, r0, 240);
    const meio = orto ? max(cam.right - cam.left, cam.top - cam.bottom) / 2 / (cam.zoom || 1) : 0;
    if (J) foco.copy(J.pos);
    else foco.copy(cam.position).addScaledVector(t.set(-e[8], -e[9], -e[10]), n.w);
    if (J && !orto) foco.addScaledVector(t.set(-e[8], 0, -e[10]).normalize(), 12);
    // When a floor fits within the near map, keep its center fixed so room-to-room movement preserves static shadows. Changes to light or walls still invalidate them.
    const floorFits = J && orto && D?.k && R <= 24;
    if (floorFits) foco.copy(longe.foco);
    // When the main map already covers this floor at higher density, a second projection would draw moving objects twice.
    nearShadowRequest.r = J ? 24 : clamp(Math.ceil(meio / 8) * 8, 16, 64);
    nearShadowRequest.foco.copy(foco);
    nearShadowRequest.dir.copy(dir);
    const useNearShadow = J || D || meio < 85;
    sombras.pede({
      longe,
      perto: useNearShadow && !floorFits ? nearShadowRequest : null,
      chave: `${!!J}|${D ? D.id + D.k : ''}|${!!S.bairro}`,
    });
  }
  render.domElement.addEventListener('webglcontextlost', () => {
    if (!pm) return;
    // Release the old context's resources before Three.js initializes the replacement state.
    clearEnvironment();
    pm.dispose();
    pm = null;
    // Keep the capture mesh and uniforms so Three.js can upload them again on demand.
    esfera.material.dispose();
    esfera.geometry.dispose();
  });
  return {
    passo,
    sombras,
    refez() {
      R0 = 0;
    },
    nivel(n) {
      const nextQuality = !SHADOWS || n < 2 ? 0 : (F.q?.sombra ?? 2);
      sombras.nivel(nextQuality);
      if (level === n && q === nextQuality) return;
      level = n;
      q = nextQuality;
      const tam = n ? 2048 : 4096;
      if (som.mapSize.x !== tam) {
        som.mapSize.set(tam, tam);
        som.map?.dispose();
        som.map = null;
      }
      perto.visible = perto.castShadow = q > 0;
      R0 = 0;
      som.autoUpdate = true;
      Object.assign(som.camera, { near: 1, far: 460 });
      som.camera.updateProjectionMatrix();
      if (!n) {
        enabled = false;
        cena.fog = null;
        clearEnvironment();
        cena.environmentIntensity = 1;
        som.camera.right = 0;
      } // Reset the right edge so luz() restores the original shadow framing.
    },
  };
}

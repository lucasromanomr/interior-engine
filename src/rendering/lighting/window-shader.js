import { ShaderChunk } from 'three';

const WINDOW_PARS = `
#define WINDOW_LIGHTING
uniform highp sampler2D windowLayout;
uniform highp vec4 windowGrid;
uniform highp vec4 windowLevel;
uniform highp vec3 windowSun;

#if defined( WINDOW_LIGHT_MAP ) && ( ! defined( WINDOW_SKY_LIGHT_MAP ) || ! defined( USE_FOG ) )
	#define WINDOW_ELECTRIC_FALLBACK
	uniform sampler2D windowLightMap;
	uniform highp vec4 windowLightMapUV;
	uniform float windowElectric;
#endif

// The layout starts with the room grid. Each occupied cell points to its bounds and aperture list.
const float windowBoundsEpsilon = .002;
// The desktop and mobile floor meshes both use 5 cm wall extrusions.
const float windowWallDepth = .05;

bool windowContains( highp vec2 point, highp vec4 bounds, float margin ) {
	return all( greaterThanEqual( point, bounds.xy - margin ) ) &&
		all( lessThanEqual( point, bounds.zw + margin ) );
}

highp vec4 windowRead( highp int index, highp int width ) {
	return texelFetch( windowLayout, ivec2( index % width, index / width ), 0 );
}

highp vec4 windowCell( highp ivec2 index, highp ivec2 gridSize ) {
	if ( any( lessThan( index, ivec2( 0 ) ) ) || any( greaterThanEqual( index, gridSize ) ) )
		return vec4( 0. );
	return texelFetch( windowLayout, index, 0 );
}

bool windowRoomForSurface( highp vec3 point, highp vec3 normalWorld, highp vec4 cell,
		highp int width, out highp vec4 bounds ) {
	if ( cell.w < .5 ) {
		bounds = vec4( 0. );
		return false;
	}
	bounds = windowRead( int( cell.z ), width );
	if ( windowContains( point.xz, bounds, windowBoundsEpsilon ) ) return true;
	if ( ! windowContains( point.xz, bounds, windowWallDepth + windowBoundsEpsilon ) ) return false;

	// Include the jambs and cut wall caps in the wall band, and keep outward faces exposed.
	highp vec2 nearSide = step( vec2( windowBoundsEpsilon ), bounds.xy - point.xz );
	highp vec2 farSide = step( vec2( windowBoundsEpsilon ), point.xz - bounds.zw );
	bool facesOutside = any( greaterThan( ( farSide - nearSide ) * normalWorld.xz, vec2( .35 ) ) );
	return ! facesOutside && ( normalWorld.y < .5 || point.y > windowLevel.x + .05 );
}

float windowVisibility( highp vec3 point, highp vec4 bounds, highp vec4 cell,
		highp int width, highp vec3 pointDx, highp vec3 pointDy ) {
	// The closest outward wall is the first possible exit. Ties hit a wall junction.
	highp vec2 wall = mix( bounds.xy, bounds.zw, greaterThan( windowSun.xz, vec2( 0. ) ) );
	highp vec2 travel = vec2( 1e6 );
	if ( abs( windowSun.x ) > .001 ) travel.x = ( wall.x - point.x ) / windowSun.x;
	if ( abs( windowSun.z ) > .001 ) travel.y = ( wall.y - point.z ) / windowSun.z;
	highp float distanceToWall = min( travel.x, travel.y );
	if ( distanceToWall <= windowBoundsEpsilon || abs( travel.x - travel.y ) <= windowBoundsEpsilon ) return 0.;

	bool hitX = travel.x < travel.y;
	int edge = hitX ? ( windowSun.x < 0. ? 1 : 3 ) : ( windowSun.z < 0. ? 0 : 2 );
	highp float across = hitX ? windowSun.x : windowSun.z;
	highp vec2 along = hitX ? windowSun.zy : windowSun.xy;
	highp vec2 inner = ( hitX ? point.zy : point.xy ) + along * distanceToWall;
	highp vec2 outer = inner + along * ( windowWallDepth / abs( across ) );
	if ( inner.y >= windowLevel.y || outer.y >= windowLevel.y ) return 0.;

	// Project derivatives taken before the per-fragment control flow onto the aperture.
	highp vec2 slope = along / across;
	highp vec2 dx = hitX ? pointDx.zy - slope * pointDx.x : pointDx.xy - slope * pointDx.z;
	highp vec2 dy = hitX ? pointDy.zy - slope * pointDy.x : pointDy.xy - slope * pointDy.z;
	highp vec2 feather = clamp( abs( dx ) + abs( dy ), vec2( .002 ), vec2( .025 ) );

	float visibility = 0.;
	for ( highp int n = 0; n < int( cell.y ); n ++ ) {
		highp int index = int( cell.x ) + 2 * n;
		if ( int( windowRead( index + 1, width ).x ) != edge ) continue;
		highp vec4 aperture = windowRead( index, width );
		highp vec2 inside = min( min( inner, outer ) - aperture.xz, aperture.yw - max( inner, outer ) );
		// Feather only inside the opening so solid jambs, heads and sills stay opaque.
		vec2 coverage = smoothstep( vec2( 0. ), feather, inside );
		visibility = max( visibility, coverage.x * coverage.y );
		if ( visibility >= 1. ) break;
	}
	return visibility * smoothstep( .005, .025, windowSun.y );
}
`;

const WINDOW_ROOM = `
	bool windowInsideRoom = false;
	float windowSunlight = 0.;
	#ifdef WINDOW_ELECTRIC_FALLBACK
		float windowIrradiance = 0.;
	#endif
	highp vec4 windowRoomBounds = vec4( 0. );
	if ( windowLevel.z > .5 ) {
		highp vec3 windowPoint = cameraPosition - vViewPosition * mat3( viewMatrix );
		#if NUM_DIR_LIGHTS > 0 && defined( RE_Direct )
			bool windowTraceSun = windowLevel.w > .5 && windowSun.y > .005;
			highp vec3 windowPointDx = vec3( 0. ), windowPointDy = vec3( 0. );
			if ( windowTraceSun ) {
				windowPointDx = dFdx( windowPoint );
				windowPointDy = dFdy( windowPoint );
			}
		#endif
		if ( windowPoint.y >= windowLevel.x - windowBoundsEpsilon &&
				windowPoint.y <= windowLevel.y + windowBoundsEpsilon ) {
			highp ivec2 gridSize = ivec2( textureSize( windowLayout, 0 ).x, int( windowGrid.w ) );
			highp vec3 normalWorld = nonPerturbedNormal * mat3( viewMatrix );
			highp vec2 gridPoint = ( windowPoint.xz - windowGrid.xy ) / windowGrid.z;
			// Select the cell on the visible side of a wall. Use the original point for geometry tests.
			highp ivec2 cellIndex = ivec2( floor( gridPoint + normalWorld.xz * ( .012 / windowGrid.z ) ) );
			highp vec4 cell = windowCell( cellIndex, gridSize );
			windowInsideRoom = windowRoomForSurface( windowPoint, normalWorld, cell, gridSize.x, windowRoomBounds );
			if ( ! windowInsideRoom ) {
				highp ivec2 unbiased = ivec2( floor( gridPoint ) );
				if ( any( notEqual( cellIndex, unbiased ) ) ) {
					cell = windowCell( unbiased, gridSize );
					windowInsideRoom = windowRoomForSurface( windowPoint, normalWorld, cell, gridSize.x, windowRoomBounds );
				}
			}
			#if NUM_DIR_LIGHTS > 0 && defined( RE_Direct )
				if ( windowTraceSun && windowInsideRoom && cell.y >= 1. &&
						windowContains( windowPoint.xz, windowRoomBounds, - windowBoundsEpsilon ) )
					windowSunlight = windowVisibility( windowPoint, windowRoomBounds, cell,
						gridSize.x, windowPointDx, windowPointDy );
			#endif
			#ifdef WINDOW_ELECTRIC_FALLBACK
				if ( windowInsideRoom && windowElectric > 0. ) {
					highp vec2 uv = ( windowPoint.xz - windowLightMapUV.xy ) * windowLightMapUV.zw;
					windowIrradiance = texture2D( windowLightMap, uv ).g * windowElectric;
				}
			#endif
		}
	}
`;

const LIGHTING_END = `
	if ( windowInsideRoom ) {
		#if defined( RE_IndirectDiffuse )
			irradiance = vec3( .22 );
			#ifdef WINDOW_ELECTRIC_FALLBACK
				irradiance += windowIrradiance * vec3( 1., .72, .42 );
			#endif
		#endif
		#if defined( RE_IndirectSpecular )
			radiance = vec3( 0. );
			clearcoatRadiance = vec3( 0. );
		#endif
	}
`;

const DIRECTIONAL_LOOP =
  /(getDirectionalLightInfo\( directionalLight, directLight \);)([\s\S]*?)(\n\s*\}\s*#pragma unroll_loop_end)/;
const POINT_LIGHT = 'getPointLightInfo( pointLight, geometryPosition, directLight );';
const POINT_DIRECT = /^\t\t(RE_Direct\( directLight,[^\n]+\);)$/m;
const VISIBLE_POINT_DIRECT = `
		#if defined( TOON ) && ! defined( USE_GRADIENTMAP )
			// The procedural toon gradient uses fwidth, so evaluate it in uniform control flow.
			if ( pointLight.color != vec3( 0.0 ) ) {
				vec3 irradiance = getGradientIrradiance( geometryNormal, directLight.direction ) * directLight.color;
				if ( directLight.visible ) reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
			}
		#else
			if ( directLight.visible ) {
				$1
			}
		#endif`;
let pointLightVisibilityInstalled = false;

export function installPointLightVisibility() {
  if (pointLightVisibilityInstalled) return;

  const chunk = ShaderChunk.lights_fragment_begin;
  const start = chunk.indexOf(POINT_LIGHT);
  const end = chunk.indexOf('#pragma unroll_loop_end', start);
  const loop = chunk.slice(start, end);
  if (start < 0 || end < 0 || !POINT_DIRECT.test(loop)) {
    throw new Error('Three.js point-light loop changed');
  }

  // Keep the light-info call and unroll pragmas intact for the sky and room patches.
  ShaderChunk.lights_fragment_begin =
    chunk.slice(0, start) + loop.replace(POINT_DIRECT, VISIBLE_POINT_DIRECT) + chunk.slice(end);
  pointLightVisibilityInstalled = true;
}

export function injectWindowLighting(shader, uniforms) {
  const begin = '#include <lights_fragment_begin>';
  if (!shader.fragmentShader.includes(begin)) return;

  Object.assign(shader.uniforms, uniforms);
  // The sky's existing sampler handles the fog-enabled variant. A standalone shader
  // or the no-fog variant uses the fallback when the controller supplies a light map.
  const lightMapDefines = uniforms.windowLightMap
    ? '#define WINDOW_LIGHT_MAP\n' +
      (ShaderChunk.ceuPronto !== undefined ? '#define WINDOW_SKY_LIGHT_MAP\n' : '')
    : '';
  // Expand the live chunk so the sky's cloud/shadow patches and Three's unroll pragmas survive.
  const lights = ShaderChunk.lights_fragment_begin
    .replace(
      DIRECTIONAL_LOOP,
      (_, lightInfo, direct, close) => `
		if ( ! windowInsideRoom || ( UNROLLED_LOOP_INDEX == 0 && windowSunlight > 0. &&
				dot( nonPerturbedNormal, directionalLight.direction ) > 0. ) ) {
			${lightInfo}
			if ( windowInsideRoom ) directLight.color *= windowSunlight;
			${direct}
		}${close}`,
    )
    .replace(
      POINT_LIGHT,
      `${POINT_LIGHT}
		if ( windowInsideRoom && directLight.visible ) {
			highp vec3 lightPoint = cameraPosition + pointLight.position * mat3( viewMatrix );
			if ( ! windowContains( lightPoint.xz, windowRoomBounds, windowBoundsEpsilon ) ||
					lightPoint.y < windowLevel.x || lightPoint.y > windowLevel.y ) {
				directLight.color = vec3( 0. );
				directLight.visible = false;
			}
		}`,
    );

  // The live end chunk adds electric irradiance and room reflections after the sky terms are gated.
  shader.fragmentShader = shader.fragmentShader
    .replace('void main() {', `${lightMapDefines}${WINDOW_PARS}\nvoid main() {`)
    .replace('#include <emissivemap_fragment>', `${WINDOW_ROOM}\n#include <emissivemap_fragment>`)
    .replace(begin, lights)
    .replace('#include <lights_fragment_end>', `${LIGHTING_END}\n#include <lights_fragment_end>`)
    .replace(
      '#include <envmap_fragment>',
      'if ( ! windowInsideRoom ) {\n#include <envmap_fragment>\n}',
    );
}

// The west bank of the neighborhood runs next to streets near the central block.
const REACH = 125,
  STATION_SPACING = 5;

function westBank(outline) {
  const west = outline.reduce((a, b) => (b[0] < a[0] ? b : a));
  const minZ = Math.max(-west[1] - REACH, Math.min(...outline.map((p) => -p[1])));
  const maxZ = Math.min(-west[1] + REACH, Math.max(...outline.map((p) => -p[1])));
  const stations = new Set([minZ, maxZ]);
  for (let z = minZ + STATION_SPACING; z < maxZ; z += STATION_SPACING) stations.add(z);
  // Include all polygon vertices in the interval so each section follows the exact boundary.
  for (const [, y] of outline) if (-y > minZ && -y < maxZ) stations.add(-y);
  return [...stations]
    .sort((a, b) => a - b)
    .map((z) => {
      let x = Infinity;
      for (let i = 0; i < outline.length; i++) {
        const [ax, ay] = outline[i];
        const [bx, by] = outline[(i + 1) % outline.length];
        if (-z < Math.min(ay, by) || -z > Math.max(ay, by)) continue;
        x = Math.min(x, ay === by ? Math.min(ax, bx) : ax + ((-z - ay) / (by - ay)) * (bx - ax));
      }
      const along = z - minZ;
      const taper = Math.min(1, along / 26, (maxZ - z) / 26);
      const scale = taper * taper * (3 - 2 * taper);
      const inner = 1.55 + 0.36 * Math.sin(z * 0.16);
      const outer = inner + 9 + 1.8 * Math.sin(z * 0.061) + 0.72 * Math.sin(z * 0.18);
      return { x, z, along, scale, inner, outer };
    });
}

const VERTEX = `
varying vec2 vChannel, vAcross;
varying vec3 vWorld;
#include <common>
#include <fog_pars_vertex>
void main() {
  vChannel = uv;
  vAcross = modelMatrix[0].xz;
  vec4 worldPosition = modelMatrix * vec4(position, 1.);
  vec4 mvPosition = viewMatrix * worldPosition;
  vWorld = worldPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

function riverFragment(common, colorOutput) {
  return `
varying vec2 vChannel, vAcross;
varying vec3 vWorld;
uniform float uWaterMirror, uWindLevel, uCeuVivo;
#include <common>
#include <fog_pars_fragment>
${common}
void main() {
  vec2 across = normalize(vAcross), downstream = vec2(-across.y, across.x);
  vec2 wind = vec2(dot(gVento, across), dot(gVento, downstream)) * uWindLevel;
  float side = vChannel.x, along = vChannel.y;
  vec2 channel = vec2(side * 9., along);
  vec3 swell = texture2D(tOnda, channel * vec2(.18, .085) - vec2(.004 * wind.x, .035) * gTempo).rgb;
  vec3 ripples = texture2D(tOnda, channel * vec2(.64, .31) - (vec2(0., .102) + wind * .015) * gTempo).rgb;
  vec2 slope = (swell.xy * 2. - 1.) * .13 + (ripples.xy * 2. - 1.) * (.045 + .02 * length(wind));
  vec2 tilt = slope.x * across + slope.y * downstream;
  vec3 N = normalize(vec3(tilt.x, 1., tilt.y)), V = olhar(vWorld), E = reflect(-V, N);
  float depth = smoothstep(0., .31, min(side, 1. - side));
  vec3 deepWater = vec3(.013, .105, .124), shallowWater = vec3(.064, .226, .190);
  vec3 body = mix(shallowWater, deepWater, depth) * mix(.84, 1.13, swell.z);
  float night = mix(1., .25 + .25 * uCeuVivo, gNoite);
  float weather = mix(1., .68, gChuva);
  vec3 sky = mix(gNevoaCor, gCeuCor, smoothstep(0., .85, E.y)) * night * weather;
#ifdef TEM_REFLEXO
  if (uWaterMirror > 0. && refPlano.y == 1. && refPlano.z > 0.) {
    vec4 projected = refVP * vec4(vWorld, 1.);
    vec2 uv = projected.xy / projected.w;
    // A pool-only capture can be active while the river is elsewhere in the view.
    if (all(greaterThanEqual(uv, refArea.xy)) && all(lessThanEqual(uv, refArea.zw))) {
      vec4 reflected = refLe(vWorld, E, .022);
      sky = mix(sky, reflected.rgb, reflected.a * (.52 + .16 * uWaterMirror));
    }
  }
#endif
  float fresnel = pow(1. - clamp(dot(N, V), 0., 1.), 4.);
  vec3 color = mix(body * night * weather, sky, .14 + .68 * fresnel);
  vec3 L = normalize(gSol);
  float glint = pow(max(dot(N, normalize(L + V)), 0.), 150.);
  color += gSolCor * glint * .48 * weather * mix(1., .24, gNoite) * smoothstep(0., .2, L.y);
  float foam = (1. - smoothstep(.018, .081, min(side, 1. - side))) * smoothstep(.63, .87, ripples.z);
  color = mix(color, vec3(.43, .61, .54) * night, foam * .36);
  gl_FragColor = vec4(color, 1.);
  ${colorOutput}
}`;
}

export function createRiver(F, parent, height, makeMaterial, common, colorOutput, uniforms) {
  const { T, S } = F;
  let outline = null;
  let bank = null;
  F.river = null;

  function dispose() {
    for (const mesh of [F.river?.mesh, bank]) {
      if (!mesh) continue;
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    F.river = null;
    bank = null;
    outline = null;
  }

  function build(base) {
    const stations = westBank(base);
    const waterPosition = [];
    const waterUv = [];
    const waterIndices = [];
    const bankPosition = [];
    const bankColor = [];
    const bankIndices = [];
    const shoreColors = ['#807367', '#6a7751', '#92927f', '#a39d82', '#666a48', '#505b49'].map(
      (hex) => new T.Color(hex),
    );
    const foot = -0.021;
    stations.forEach(({ x, z, along, scale, inner, outer }, i) => {
      waterPosition.push(x - inner * scale, height, z, x - outer * scale, height, z);
      waterUv.push(0, along, 1, along);
      const profile = [
        [0, foot],
        [inner * 0.6, height + 0.23 * scale],
        [inner, height],
        [outer, height],
        [outer + 1.5, height + 0.42 * scale],
        [outer + 6, -1.45 * scale],
      ];
      profile.forEach(([distance, y], j) => {
        bankPosition.push(x - distance * scale, y, z);
        const { r, g, b } = shoreColors[j];
        const tone = 1 + 0.12 * Math.sin(along * 0.16 + j) + 0.06 * Math.sin(along * 0.63);
        bankColor.push(r * tone, g * tone, b * tone);
      });
      if (!i) return;
      const w = (i - 1) * 2;
      waterIndices.push(w, w + 1, w + 3, w, w + 3, w + 2);
      for (const j of [0, 1, 3, 4]) {
        const b = (i - 1) * 6 + j;
        bankIndices.push(b, b + 1, b + 7, b, b + 7, b + 6);
      }
    });

    const waterGeometry = new T.BufferGeometry();
    waterGeometry.setAttribute('position', new T.Float32BufferAttribute(waterPosition, 3));
    waterGeometry.setAttribute('uv', new T.Float32BufferAttribute(waterUv, 2));
    waterGeometry.setIndex(waterIndices);
    waterGeometry.computeBoundingBox();
    const mesh = new T.Mesh(
      waterGeometry,
      makeMaterial('rio', VERTEX, riverFragment(common, colorOutput), uniforms),
    );
    mesh.name = 'agua-rio';
    mesh.renderOrder = 800;
    const { min, max } = waterGeometry.boundingBox;
    F.river = { mesh, bounds: [min.x, min.z, max.x, max.z], height };

    const bankGeometry = new T.BufferGeometry();
    bankGeometry.setAttribute('position', new T.Float32BufferAttribute(bankPosition, 3));
    bankGeometry.setAttribute('color', new T.Float32BufferAttribute(bankColor, 3));
    bankGeometry.setIndex(bankIndices);
    bankGeometry.computeVertexNormals();
    bank = new T.Mesh(
      bankGeometry,
      new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    );
    bank.name = 'agua-rio-margens';
    bank.receiveShadow = true;
    parent.add(mesh, bank);
  }

  return {
    sync() {
      const base = F.nivel ? (S.bairro?.base ?? null) : null;
      if (outline !== base) {
        dispose();
        outline = base;
        if (base?.length >= 3) build(base);
      }
      if (F.river) F.river.mesh.visible = bank.visible = !S.dentro;
    },
  };
}

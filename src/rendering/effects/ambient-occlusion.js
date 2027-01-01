// The post-processing pass prepends COMMON for depth reconstruction and projection.
const disk = Array.from({ length: 12 }, (_, i) => {
  const angle = i * 2.39996;
  return 'vec2(' + [Math.cos(angle), Math.sin(angle)].map((v) => v.toFixed(9)).join(',') + ')';
}).join(', ');

// Half resolution. R stores ambient visibility and G stores sun contact visibility.
export const OCCLUSION = `
uniform vec3 uSolV;
uniform float uContato, uGtao, uAmbient;
uniform vec2 uTomadas;

const vec2 disk[12] = vec2[12](${disk});
const float PI = 3.14159265359;

vec3 legacyTangent(ivec2 pixel, ivec2 axis, vec3 P, float maxJump) {
  float before = rawDepth(pixel - axis), after = rawDepth(pixel + axis);
  float beforeZ = fundo(before), afterZ = fundo(after);
  float beforeJump = abs(beforeZ + P.z), afterJump = abs(afterZ + P.z);
  bool beforeValid = before < SKY_DEPTH && beforeJump < maxJump;
  bool afterValid = after < SKY_DEPTH && afterJump < maxJump;
  if (!beforeValid && !afterValid) return vec3(0.);
  if (beforeValid && (!afterValid || beforeJump < afterJump)) {
    return P - lugar((vec2(pixel - axis) + .5) / uTam, beforeZ);
  }
  return lugar((vec2(pixel + axis) + .5) / uTam, afterZ) - P;
}

vec3 legacyNormal(ivec2 pixel, vec3 P, float maxJump) {
  vec3 normal = cross(legacyTangent(pixel, ivec2(1, 0), P, maxJump),
                      legacyTangent(pixel, ivec2(0, 1), P, maxJump));
  float magnitude = length(normal);
  return magnitude > 0. ? normal / magnitude : vec3(0.);
}

float legacyAO(ivec2 pixel, vec3 P, vec3 N, float radius, float pixels, float noise, float bias) {
  float samples = clamp(uTomadas.x, 1., 12.);
  float angle = noise * 6.28318;
  mat2 rotation = mat2(cos(angle), sin(angle), -sin(angle), cos(angle));
  float occlusion = 0.;
  for (int i = 0; i < 12; i++) {
    if (i >= int(samples)) break;
    float stepFraction = (float(i) + .5 + noise * .5) / (samples + .5);
    ivec2 offset = ivec2(rotation * disk[i] * max(1.5, stepFraction * pixels));
    ivec2 tap = pixel + offset;
    float depth = rawDepth(tap);
    if (depth >= SKY_DEPTH) continue;
    vec3 delta = lugar((vec2(tap) + .5) / uTam, fundo(depth)) - P;
    float distanceSquared = dot(delta, delta);
    float weight = max(0., 1. - distanceSquared / (radius * radius));
    occlusion += weight * weight * max(0., dot(delta, N) - bias) / sqrt(distanceSquared + .0004);
  }
  return clamp(1. - occlusion * 2.6 / samples, 0., 1.);
}

vec3 surfaceTangent(ivec2 pixel, ivec2 axis, float depth, vec3 P, float maxJump) {
  float before = rawDepth(pixel - axis), after = rawDepth(pixel + axis);
  float beforeZ = fundo(before), afterZ = fundo(after);
  float beforeJump = abs(beforeZ + P.z), afterJump = abs(afterZ + P.z);
  bool beforeValid = before < SKY_DEPTH && beforeJump < maxJump;
  bool afterValid = after < SKY_DEPTH && afterJump < maxJump;
  if (!beforeValid && !afterValid) return vec3(0.);

  // Window depth is affine on a projected plane. Favor the side whose next texel
  // extrapolates back to the center, with a one-sided estimate at the viewport edge.
  float before2 = rawDepth(pixel - axis * 2), after2 = rawDepth(pixel + axis * 2);
  float beforeError = before2 < SKY_DEPTH ? abs(2. * before - before2 - depth) : abs(before - depth);
  float afterError = after2 < SKY_DEPTH ? abs(2. * after - after2 - depth) : abs(after - depth);
  ivec2 side = beforeValid && (!afterValid || beforeError < afterError) ? -axis : axis;
  bool reverse = any(lessThan(side, ivec2(0)));
  vec3 point = lugar((vec2(pixel + side) + .5) / uTam, reverse ? beforeZ : afterZ);
  return reverse ? P - point : point - P;
}

float horizonSample(ivec2 pixel, vec3 P, vec3 N, vec3 V, float radius, float bias, float openCos) {
  float depth = rawDepth(pixel);
  if (depth >= SKY_DEPTH) return openCos;
  float z = fundo(depth);
  if (z <= uCam.x + .005) return openCos;
  vec3 delta = lugar((vec2(pixel) + .5) / uTam, z) - P;
  float distanceSquared = dot(delta, delta);
  float height = dot(delta, N);
  if (distanceSquared >= radius * radius || height <= bias) return openCos;

  float distanceToSample = sqrt(distanceSquared);
  float towardEye = dot(delta, V);
  float sampleCos = clamp(towardEye / distanceToSample, -1., 1.);
  float weight = (1. - smoothstep(radius * .2, radius, distanceToSample)) *
                 smoothstep(bias, bias * 2., height);
  // Fade large foreground depth gaps that otherwise cast halos around silhouettes.
  weight *= 1. - smoothstep(radius * .3, radius * .75, towardEye);
  return mix(openCos, max(openCos, sampleCos), weight);
}

// Integral of (normalAlongView * cos(theta) + normalAlongSide * sin(theta)) * sin(theta).
float arcVisibility(float theta, float normalAlongView, float normalAlongSide) {
  float sine = sin(theta);
  return .5 * (normalAlongView * sine * sine + normalAlongSide * (theta - sine * cos(theta)));
}

float gtao(ivec2 pixel, float depth, vec3 P, float metersPerPixel, float radius, float pixels, float noise, float bias) {
  float maxJump = .03 + metersPerPixel * 16.;
  vec3 dx = surfaceTangent(pixel, ivec2(1, 0), depth, P, maxJump);
  vec3 dy = surfaceTangent(pixel, ivec2(0, 1), depth, P, maxJump);
  float tangentScale = max(metersPerPixel, .00001);
  vec3 normal = cross(dx / tangentScale, dy / tangentScale);
  float normalLength = length(normal);
  if (normalLength < .0001) return 1.;

  vec3 N = normal / normalLength;
  vec3 V = uCam.z > .5 ? normalize(-P) : vec3(0., 0., 1.);
  float normalAlongView = dot(N, V);
  if (normalAlongView <= .02) return 1.;
  float nearDistance = -P.z - uCam.x;
  float nearFade = smoothstep(.005, max(.025, metersPerPixel * 2.), nearDistance);
  if (nearFade <= 0.) return 1.;

  int count = uTomadas.x > 7. ? 4 : 3;
  vec2 planeScale = 1. / (uTam * uProj.xy);
  float visible = 0., unoccluded = 0.;
  for (int slice = 0; slice < 4; slice++) {
    if (slice >= count) break;
    float angle = PI * (float(slice) + noise) / float(count);
    vec2 direction = vec2(cos(angle), sin(angle));
    vec3 offset = vec3(direction * planeScale, 0.);
    // A perspective slice contains the ray to the camera, which can be oblique at screen edges.
    vec3 T = normalize(offset - V * dot(V, offset));
    float normalAlongSlice = dot(N, T);
    float normalAngle = atan(normalAlongSlice, normalAlongView);
    for (int side = -1; side <= 1; side += 2) {
      float signSide = float(side);
      float openAngle = PI * .5 + signSide * normalAngle;
      float openCos = cos(openAngle);
      float horizonCos = openCos;
      ivec2 previous = pixel;
      for (int tap = 0; tap < 4; tap++) {
        if (tap >= count) break;
        float fraction = (float(tap) + .65 + noise * .35) / float(count);
        float stepPixels = mix(1.5, pixels, fraction * fraction);
        ivec2 samplePixel = pixel + ivec2(round(direction * (signSide * stepPixels)));
        if (all(equal(samplePixel, previous))) continue;
        previous = samplePixel;
        horizonCos = max(horizonCos, horizonSample(samplePixel, P, N, V, radius, bias, openCos));
      }
      float normalAlongSide = normalAlongSlice * signSide;
      visible += arcVisibility(acos(clamp(horizonCos, -1., 1.)), normalAlongView, normalAlongSide);
      unoccluded += arcVisibility(openAngle, normalAlongView, normalAlongSide);
    }
  }
  float visibility = clamp(visible / max(unoccluded, .0001), 0., 1.);
  return mix(1., visibility, nearFade * smoothstep(.02, .12, normalAlongView));
}

float contactShadow(vec3 P, vec3 N, float metersPerPixel, float noise, float bias) {
  float facing = dot(N, uSolV);
  if (facing <= .05) return 0.;
  float rayLength = clamp(metersPerPixel * 26., .3, 1.6), thickness = rayLength * .55;
  float samples = clamp(uTomadas.y, 1., 9.);
  float shadow = 0.;
  for (int i = 0; i < 9; i++) {
    if (i >= int(samples)) break;
    float k = (float(i) + .35 + noise * .65) / samples;
    vec3 point = P + N * bias + uSolV * rayLength * k;
    if (-point.z <= uCam.x) break;
    vec2 uv = tela(point);
    if (outsideUV(uv)) break;
    float depth = rawDepth(ivec2(uv * uTam));
    if (depth >= SKY_DEPTH) continue;
    float gap = -point.z - fundo(depth);
    if (gap > bias && gap < thickness) shadow = max(shadow, 1. - k * k);
  }
  return shadow * smoothstep(.05, .3, facing);
}

void main() {
  gl_FragColor = vec4(1.);
  ivec2 pixel = ivec2(gl_FragCoord.xy) * 2;
  float depth = rawDepth(pixel);
  if (depth >= SKY_DEPTH) return;

  float z = fundo(depth);
  float distanceFade = uCam.z > .5 ? 1. - smoothstep(70., 170., z) : 1.;
  float m = metro(z), radius = clamp(m * 70., .45, 2.6), pixels = min(radius / m, 90.);
  float noise = grade(gl_FragCoord.xy), bias = .015 + m * .35;
  float ao = 1., shadow = 0.;
  bool ambientEnabled = uAmbient > .5;
  bool useGtao = uGtao > .5;
  bool contactEnabled = uContato > .01;
  vec3 P = lugar((vec2(pixel) + .5) / uTam, z);

  if (distanceFade > 0.) {
    if (contactEnabled || (ambientEnabled && !useGtao)) {
      vec3 N = legacyNormal(pixel, P, .03 + m * 16.);
      if (any(notEqual(N, vec3(0.)))) {
        if (ambientEnabled && !useGtao) ao = legacyAO(pixel, P, N, radius, pixels, noise, bias);
        if (contactEnabled) shadow = contactShadow(P, N, m, noise, bias);
      }
    }
    if (ambientEnabled && useGtao) ao = gtao(pixel, depth, P, m, radius, pixels, noise, bias);
  }
  gl_FragColor = vec4(mix(1., ao, distanceFade), 1. - shadow * uContato * distanceFade, 0., 1.);
}`;

// Appended to the post-processing shader's shared functions and uniforms.
export const FINAL = `
uniform sampler2D tCor;
uniform float uGrao, uNitidez, uTempo;
uniform vec4 uLook;   // Saturation, enhancement, local contrast, outlines.
uniform vec2 uFinish; // Antialiasing and color matrix.

const mat3 warmMatrix = mat3(
  1.025, .005, 0.,
  .018, .985, -.014,
  0., .008, .960
);
const mat3 coolMatrix = mat3(
  .957, .005, 0.,
  -.012, .985, .022,
  0., .011, 1.033
);

float acaso(vec2 p) {
  vec3 a = fract(vec3(p.xyx) * .1031);
  a += dot(a, a.yzx + 33.33);
  return fract((a.x + a.y) * a.z);
}

vec3 fxaa(vec2 e, float a, float b) {
  float no = luz(texture2D(tCor, vUv + vec2(-e.x, e.y)).rgb);
  float ne = luz(texture2D(tCor, vUv + e).rgb);
  float so = luz(texture2D(tCor, vUv - e).rgb);
  float se = luz(texture2D(tCor, vUv + vec2(e.x, -e.y)).rgb);
  vec2 d = vec2(no + ne - so - se, no + so - ne - se);
  d = clamp(d / (min(abs(d.x), abs(d.y)) + max((no + ne + so + se) * .03125, .0078)), -6., 6.) * e;
  vec3 A = .5 * (texture2D(tCor, vUv - d / 6.).rgb + texture2D(tCor, vUv + d / 6.).rgb);
  vec3 B = A * .5 + .25 * (texture2D(tCor, vUv - d * .5).rgb + texture2D(tCor, vUv + d * .5).rgb);
  float y = luz(B);
  return y < a || y > b ? A : B;
}

float depthEdge(ivec2 p, ivec2 axis, float depth) {
  ivec2 lo = p - axis, hi = p + axis;
  if (outside(lo, ivec2(uTam)) || outside(hi, ivec2(uTam))) return 0.;
  float a = texelFetch(tProf, lo, 0).r - depth;
  float b = texelFetch(tProf, hi, 0).r - depth;
  // Window depth is affine on a projected plane, including in perspective.
  return max(a, b) + min(0., min(a, b));
}

float silhouette(ivec2 p) {
  float depth = texelFetch(tProf, p, 0).r;
  if (depth >= SKY_DEPTH) return 0.;
  float z = fundo(depth);
  float edge = max(0., max(depthEdge(p, ivec2(1, 0), depth), depthEdge(p, ivec2(0, 1), depth)));
  float threshold = .04 + metro(z) * mix(3., 2., uLook.w - 1.);
  return smoothstep(threshold, threshold * 2.5, fundo(min(1., depth + edge)) - z);
}

void main() {
  vec3 M = texture2D(tCor, vUv).rgb, c = M;
  if (uFinish.x > .5 || uNitidez > 0. || uLook.z > .5) {
    vec2 e = 1. / uTam;
    vec3 n = texture2D(tCor, vUv + vec2(0., e.y)).rgb;
    vec3 s = texture2D(tCor, vUv - vec2(0., e.y)).rgb;
    vec3 l = texture2D(tCor, vUv + vec2(e.x, 0.)).rgb;
    vec3 o = texture2D(tCor, vUv - vec2(e.x, 0.)).rgb;
    float lM = luz(M), ln = luz(n), ls = luz(s), ll = luz(l), lo_ = luz(o);
    float a = min(lM, min(min(ln, ls), min(ll, lo_)));
    float b = max(lM, max(max(ln, ls), max(ll, lo_)));
    float edge = b - a;
    if (uFinish.x > .5 && edge > max(.045, b * .11)) c = fxaa(e, a, b);
    if (uNitidez > 0. || uLook.z > .5) {
      vec3 lo = min(M, min(min(n, s), min(l, o)));
      vec3 hi = max(M, max(max(n, s), max(l, o)));
      if (uNitidez > 0.) {
        vec3 k = sqrt(clamp(min(lo, 1. - hi) / max(hi, .001), 0., 1.)) * -.125 * uNitidez;
        c = clamp((c + (n + s + l + o) * k) / (1. + 4. * k), lo, hi);
      }
      if (uLook.z > .5) {
        // Preserve the FXAA result while preventing the detail boost from exceeding the local range.
        float mean = (lM * 2. + ln + ls + ll + lo_) / 6.;
        float detail = clamp(lM - mean, -.06, .06) * (1. - smoothstep(.10, .28, edge));
        c = clamp(c + detail * (.35 * uLook.z), min(c, lo), max(c, hi));
      }
    }
  }
  if (uLook.x != 1.) {
    float y = luz(c);
    c = clamp(mix(vec3(y), c, .78 + .22 * uLook.x), 0., 1.);
  }
  if (uLook.y > 1.5) {
    float y = luz(c);
    c = clamp(c + .16 * y * (1. - y) * (2. * y - 1.), 0., 1.);
  }
  if (uFinish.y > .5) c = clamp((uFinish.y < 1.5 ? warmMatrix : coolMatrix) * c, 0., 1.);
  if (uLook.w > .5) c *= 1. - .09 * uLook.w * silhouette(ivec2(gl_FragCoord.xy));

  vec2 p = gl_FragCoord.xy;
  if (uLook.y > .5 && uGrao > 0.) {
    float r = acaso(p + fract(uTempo * 7.13) * 311.), y = luz(c);
    c += (r - .5) * uGrao * (1. - .6 * y);
  }
  gl_FragColor = vec4(c + (acaso(p + 71.7) + acaso(p + 13.1) - 1.) / 255., 1.);
}`;

// High-quality post-processing runs HDR with MSAA, occlusion and contact shadows, bloom, sun rays, focus, color grading, and FXAA in that order.
// Passes use depth in meters for both orthographic and perspective cameras (see COMMON).
// For F.ajustes, 1 is the calibrated value and 0 disables the pass. exposicao is a multiplier.
const COMMON = `
varying vec2 vUv; uniform sampler2D tProf; uniform vec4 uCam, uProj; uniform vec2 uTam;   // uCam holds near and far distances, a perspective flag, and meters per pixel (at 1 m in perspective).
float fundo(float d) { return uCam.z > .5 ? uCam.x * uCam.y / (uCam.y - d * (uCam.y - uCam.x)) : uCam.x + d * (uCam.y - uCam.x); }
float prof(ivec2 p) { return fundo(texelFetch(tProf, clamp(p, ivec2(0), ivec2(uTam) - 1), 0).r); }
float metro(float z) { return uCam.w * (uCam.z > .5 ? z : 1.); }
vec3 lugar(vec2 uv, float z) { return vec3((uv * 2. - 1. - uProj.zw) / uProj.xy * (uCam.z > .5 ? z : 1.), -z); }
vec2 tela(vec3 v) { return (v.xy * uProj.xy / (uCam.z > .5 ? max(.01, -v.z) : 1.) + uProj.zw) * .5 + .5; }
float grade(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float luz(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
`;
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// Half resolution. R holds ambient occlusion and G holds contact shadows in the sun's direction.
// The CPU precomputes the fixed spiral vectors.
// The shader rotates the set by the pixel's random angle, including during blur.
const spiral = (n, focus) =>
  Array.from({ length: n }, (_, i) => {
    const a = i * 2.39996,
      r = focus ? Math.sqrt((i + 0.5) / n) : 1;
    return 'vec3(' + [Math.cos(a) * r, Math.sin(a) * r, r].map((x) => x.toFixed(9)).join(',') + ')';
  }).join(', ');
const OCCLUSION = `
const vec3 disco[12] = vec3[12](${spiral(12, false)});
uniform vec3 uSolV; uniform float uContato; uniform vec2 uTomadas;      // Samples for ambient occlusion and contact shadows.
vec3 em(ivec2 p) { return lugar((vec2(p) + .5) / uTam, prof(p)); }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy) * 2; float d0 = texelFetch(tProf, min(q, ivec2(uTam) - 1), 0).r; gl_FragColor = vec4(1.); if (d0 >= .99999) return;
  vec3 P = em(q), e = P - em(q - ivec2(1, 0)), d = em(q + ivec2(1, 0)) - P, b = P - em(q - ivec2(0, 1)), c = em(q + ivec2(0, 1)) - P;
  vec3 N = normalize(cross(abs(e.z) < abs(d.z) ? e : d, abs(b.z) < abs(c.z) ? b : c));
  float m = metro(-P.z), R = clamp(m * 70., .45, 2.6), px = min(R / m, 90.), gira = grade(gl_FragCoord.xy), soma = 0., folga = .015 + m * .35;
  float a = gira * 6.28318; mat2 giro = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < int(uTomadas.x); i++) {
    float r = (float(i) + .5 + gira * .5) / (uTomadas.x + .5); ivec2 o = q + ivec2(giro * disco[i].xy * max(1.5, r * px));
    vec3 v = em(o) - P; float vv = dot(v, v), f = max(0., 1. - vv / (R * R)); soma += f * f * max(0., dot(v, N) - folga) / sqrt(vv + .0004) ;
  }
  float ao = clamp(1. - soma * 2.6 / uTomadas.x, 0., 1.), ns = dot(N, uSolV), sombra = 0.;
  if (uContato > .01 && ns > .05) {
    float L = clamp(m * 26., .3, 1.6), grosso = L * .55;
    for (int i = 0; i < int(uTomadas.y); i++) { float k = (float(i) + .35 + gira * .65) / uTomadas.y; vec3 v = P + N * folga + uSolV * L * k; vec2 t = tela(v); if (t.x < 0. || t.y < 0. || t.x > 1. || t.y > 1.) break; float dz = -v.z - prof(ivec2(t * uTam)); if (dz > folga && dz < grosso) sombra = max(sombra, 1. - k * k); }
    sombra *= smoothstep(.05, .3, ns);
  }
  float longe = uCam.z > .5 ? 1. - smoothstep(70., 170., -P.z) : 1.; gl_FragColor = vec4(mix(1., ao, longe), 1. - sombra * uContato * longe, 0., 1.);
}`;
const BLUR = `
uniform sampler2D tAo; uniform vec2 uDir;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), lim = textureSize(tAo, 0) - 1; float z = prof(p * 2), m = metro(z), w = 1.; vec2 s = texelFetch(tAo, p, 0).rg;
  for (int i = -3; i <= 3; i++) { if (i == 0) continue; ivec2 o = clamp(p + ivec2(uDir) * i, ivec2(0), lim); float a = abs(float(i)), k = exp(-a * a * .14) * max(0., 1. - abs(prof(o * 2) - z) / (.04 + m * a * 5.)); s += texelFetch(tAo, o, 0).rg * k; w += k; }
  gl_FragColor = vec4(s / w, 0., 1.);
}`;
const BLOOM_THRESHOLD = `
uniform sampler2D tCor; uniform float uLimiar;
vec3 le(vec2 o) { vec3 c = clamp(texture2D(tCor, vUv + o / uTam).rgb, 0., 30.); float l = max(c.r, max(c.g, c.b)), j = clamp(l - uLimiar + .25, 0., .5); return c * max(j * j, l - uLimiar) / max(l, .001); }
void main() { vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++) { vec3 c = le(vec2(i & 1, i >> 1) * 2. - 1.); float k = 1. / (1. + luz(c)); s += c * k; w += k; } gl_FragColor = vec4(s / w, 1.); }`;
const DOWNSAMPLE = `
uniform sampler2D tCor; uniform vec2 uPasso;
void main() { vec3 s = texture2D(tCor, vUv).rgb * 4.; for (int i = 0; i < 4; i++) s += texture2D(tCor, vUv + (vec2(i & 1, i >> 1) * 2. - 1.) * uPasso).rgb; gl_FragColor = vec4(s / 8., 1.); }`;
const UPSAMPLE = `
uniform sampler2D tCor; uniform vec2 uPasso;
void main() { vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(tCor, vUv + vec2(x, y) * uPasso).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(s / 16., 1.); }`;
// Perspective only, at quarter resolution. Bright sky near the sun is stretched outward.
const SUN_RAYS = `
uniform vec2 uSolT;
void main() {
  vec2 passo = (uSolT - vUv) / 24. * .85, p = vUv + passo * grade(gl_FragCoord.xy); float s = 0., w = 1., t = 0.; vec2 asp = vec2(uTam.x / uTam.y, 1.);
  for (int i = 0; i < 24; i++) { vec2 c = clamp(p, 0., 1.); float z = prof(ivec2(c * uTam)); s += w * smoothstep(120., 260., z) * exp(-3.8 * length((p - uSolT) * asp)); t += w; w *= .955; p += passo; }
  gl_FragColor = vec4(vec3(s / t), 1.);
}`;
const COC = `
uniform vec4 uFoco;    // Blur start and end in meters, background strength, and edge strength.
float coc(vec2 uv, float z) { float b = smoothstep(.56, 1.05, abs(uv.y * 2. - 1.)); return max(uFoco.z * smoothstep(uFoco.x, uFoco.y, z), uFoco.w * b); }
`;
const FOCUS =
  COC +
  `
uniform sampler2D tCor; uniform float uRaio;
const vec3 disco[18] = vec3[18](${spiral(18, true)});
void main() {
  float z = prof(ivec2(vUv * uTam)), c0 = coc(vUv, z), g = grade(gl_FragCoord.xy) * 6.28318, w = 1.; vec3 s = min(texture2D(tCor, vUv).rgb, 12.);
  if (c0 > .01) {
    mat2 giro = mat2(cos(g), sin(g), -sin(g), cos(g));
    for (int i = 0; i < 18; i++) {
      float r = disco[i].z; vec2 u = vUv + giro * disco[i].xy * c0 * uRaio / uTam; float c = coc(u, prof(ivec2(u * uTam))), k = smoothstep(r * c0 * .35, r * c0 * .8 + .001, c);
      s += min(textureLod(tCor, u, 0.).rgb, 12.) * k; w += k;
    }
  }
  gl_FragColor = vec4(s / w, 1.);
}`;
const COLOR_GRADE =
  COC +
  `
uniform sampler2D tCor, tAo, tBrilho, tRaios, tFoco; uniform highp sampler3D tDia, tOuro, tNoite; uniform mat4 uMundo; uniform vec3 uEixo, uBal, uSolCor, uHoras; uniform vec2 uSolD;
uniform float uExp, uAo, uBrilho, uRaios, uFeixes, uVinheta, uTempo, uNoite;
vec2 oclui(ivec2 q, float z) {   // Upsample while preserving edges.
  ivec2 b = q / 2, lim = textureSize(tAo, 0) - 1; vec2 f = vec2(q - b * 2) * .5, s = vec2(0.); float w = 0., m = .03 + metro(z) * 5.;
  for (int i = 0; i < 4; i++) { ivec2 o = ivec2(i & 1, i >> 1), p = min(b + o, lim); vec2 l = mix(1. - f, f, vec2(o)); float k = l.x * l.y * (max(0., 1. - abs(prof(p * 2) - z) / m) + .001); s += texelFetch(tAo, p, 0).rg * k; w += k; }
  return s / w;
}
vec3 neutro(vec3 c) {            // Khronos PBR Neutral with reduced dark-end compensation to retain detail at night.
  float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o * mix(.6, .1, uNoite); float p = max(c.r, max(c.g, c.b)); if (p < .76) return c;
  float n = 1. - .0576 / (p - .52); c *= n / p; return mix(c, vec3(n), 1. - 1. / (.15 * (p - n) + 1.));
}
float onda(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(fract(sin(i * 127.1) * 43758.5), fract(sin((i + 1.) * 127.1) * 43758.5), f); }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); float d = texelFetch(tProf, q, 0).r, z = fundo(d); vec3 c = max(texelFetch(tCor, q, 0).rgb, 0.);
  vec2 ao = d < .99999 ? oclui(q, z) : vec2(1.);
  if (uFoco.z + uFoco.w > .001) c = mix(c, texture2D(tFoco, vUv).rgb, smoothstep(.06, .4, coc(vUv, z)));
  // Emissive surfaces barely darken. Shadows shift slightly toward the surface color.
  float o = ao.x * ao.y; o = mix(1., o, uAo * (1. - .65 * smoothstep(.7, 1.8, luz(c)))); c *= mix(vec3(o), vec3(1.), (1. - o) * .22 * c / (luz(c) + .05) * .6);
  c += texture2D(tBrilho, vUv).rgb * uBrilho;
  if (uRaios > .001) c += uSolCor * uRaios * .25 * (texture2D(tRaios, vUv + vec2(6., 2.) / uTam).r + texture2D(tRaios, vUv + vec2(-2., 6.) / uTam).r + texture2D(tRaios, vUv - vec2(6., 2.) / uTam).r + texture2D(tRaios, vUv + vec2(2., -6.) / uTam).r);
  if (uFeixes > .001) { float s = dot((uMundo * vec4(lugar(vUv, z), 1.)).xyz, uEixo), f = onda(s * .085 + uTempo * .012) * .65 + onda(s * .23 - uTempo * .02) * .35; c += uSolCor * smoothstep(.42, .85, f) * uFeixes * smoothstep(-.9, 1., dot(vUv * 2. - 1., uSolD)); }
  c = neutro(c * uExp * uBal); vec2 v = (vUv - .5) * vec2(mix(1., uTam.x / uTam.y, .35), 1.); c *= 1. - uVinheta * smoothstep(.12, .75, dot(v, v) * 1.6);
  c = clamp(c, 0., 1.); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  vec3 t = c * (31. / 32.) + .5 / 32.; c = vec3(0.);
  // Weights are uniform across the screen. Blend lookup tables only during transitions.
  if (uHoras.x > 0.) c += texture(tDia, t).rgb * uHoras.x;
  if (uHoras.y > 0.) c += texture(tOuro, t).rgb * uHoras.y;
  if (uHoras.z > 0.) c += texture(tNoite, t).rgb * uHoras.z;
  gl_FragColor = vec4(c, 1.);
}`;
const FINAL = `
uniform sampler2D tCor; uniform float uGrao, uNitidez, uTempo;
float acaso(vec2 p) { vec3 a = fract(vec3(p.xyx) * .1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
void main() {
  vec2 e = 1. / uTam; vec3 M = texture2D(tCor, vUv).rgb, n = texture2D(tCor, vUv + vec2(0., e.y)).rgb, s = texture2D(tCor, vUv - vec2(0., e.y)).rgb, l = texture2D(tCor, vUv + vec2(e.x, 0.)).rgb, o = texture2D(tCor, vUv - vec2(e.x, 0.)).rgb;
  float lM = luz(M), ln = luz(n), ls = luz(s), ll = luz(l), lo_ = luz(o), a = min(lM, min(min(ln, ls), min(ll, lo_))), b = max(lM, max(max(ln, ls), max(ll, lo_))), borda = b - a; vec3 c = M;
  if (borda > max(.045, b * .11)) {
    float no = luz(texture2D(tCor, vUv + vec2(-e.x, e.y)).rgb), ne = luz(texture2D(tCor, vUv + e).rgb), so = luz(texture2D(tCor, vUv - e).rgb), se = luz(texture2D(tCor, vUv + vec2(e.x, -e.y)).rgb);
    vec2 d = vec2(no + ne - so - se, no + so - ne - se); d = clamp(d / (min(abs(d.x), abs(d.y)) + max((no + ne + so + se) * .03125, .0078)), -6., 6.) * e;
    vec3 A = .5 * (texture2D(tCor, vUv - d / 6.).rgb + texture2D(tCor, vUv + d / 6.).rgb), B = A * .5 + .25 * (texture2D(tCor, vUv - d * .5).rgb + texture2D(tCor, vUv + d * .5).rgb); float y = luz(B); c = y < a || y > b ? A : B;
  }
  vec3 lo = min(M, min(min(n, s), min(l, o))), hi = max(M, max(max(n, s), max(l, o)));   // 32³ sRGB lookup tables control contrast, saturation, and separate shadow and highlight tints.
  vec3 k = sqrt(clamp(min(lo, 1. - hi) / max(hi, .001), 0., 1.)) * -.125 * uNitidez; c = clamp((c + (n + s + l + o) * k) / (1. + 4. * k), lo, hi);
  vec2 p = gl_FragCoord.xy; float r = acaso(p + fract(uTempo * 7.13) * 311.), y = luz(c); c += (r - .5) * uGrao * (1. - .6 * y);
  gl_FragColor = vec4(c + (acaso(p + 71.7) + acaso(p + 13.1) - 1.) / 255., 1.);
}`;

const smoothStep = (a, b, v) => {
  v = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return v * v * (3 - 2 * v);
};

export function cria(F) {
  const { T, S } = F,
    R = S.render,
    gl = R.getContext(),
    u = F.u;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float'))
    throw new Error('half-float render targets are unavailable');
  const A = (F.ajustes = {
    exposicao: 1,
    bloom: 1,
    ao: 1,
    raios: 1,
    dof: 1,
    vinheta: 1,
    grao: 1,
    nitidez: 1,
  });

  // Contrast Adaptive Sharpening (CAS).
  const createColorLut = (contrast, sat, shadowTint, highlightTint) => {
    const n = 32,
      d = new Uint16Array(n * n * n * 4);
    let i = 0;
    for (let b = 0; b < n; b++)
      for (let g = 0; g < n; g++)
        for (let r = 0; r < n; r++) {
          const c = [r, g, b].map((v) => {
              v /= n - 1;
              return v + (v * v * (3 - 2 * v) - v) * contrast;
            }),
            y = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722,
            s = (1 - y) ** 2 * Math.min(1, y * 6),
            h = y * y * (1 - y) * 4;
          c.forEach((v, k) => {
            d[i++] = T.DataUtils.toHalfFloat(
              Math.min(
                1,
                Math.max(0, y + (v - y) * sat + shadowTint[k] * s + highlightTint[k] * h),
              ),
            );
          });
          d[i++] = T.DataUtils.toHalfFloat(1);
        }
    return Object.assign(new T.Data3DTexture(d, n, n, n), {
      format: T.RGBAFormat,
      type: T.HalfFloatType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      wrapS: T.ClampToEdgeWrapping,
      wrapT: T.ClampToEdgeWrapping,
      wrapR: T.ClampToEdgeWrapping,
      needsUpdate: true,
    });
  };
  const createTarget = (type = T.HalfFloatType, options = {}) =>
    new T.WebGLRenderTarget(1, 1, {
      type: type,
      depthBuffer: false,
      generateMipmaps: false,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
      ...options,
    });
  const sceneTarget = createTarget(T.HalfFloatType, {
      samples: F.movel ? 0 : 2,
      depthBuffer: true,
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    }),
    RG = { format: T.RGFormat },
    ao = createTarget(T.UnsignedByteType, RG),
    ao2 = createTarget(T.UnsignedByteType, RG),
    focus = createTarget(),
    sunRays = createTarget(T.HalfFloatType, { format: T.RedFormat }),
    // Halve storage where alpha is unused with 10-bit channels for sRGB output and R11F for bloom.
    gradedTarget = createTarget('UNSIGNED_INT_2_10_10_10_REV', { internalFormat: 'RGB10_A2' }),
    F11 = gl.getExtension('EXT_color_buffer_float')
      ? { internalFormat: 'R11F_G11F_B10F', format: T.RGBFormat }
      : {},
    mips = Array.from({ length: 6 }, () => createTarget(T.HalfFloatType, F11));
  const targets = [sceneTarget, ao, ao2, focus, sunRays, gradedTarget, ...mips];
  const v = (x) => ({ value: x }),
    sharedUniforms = {
      tProf: v(sceneTarget.depthTexture),
      uCam: v(new T.Vector4()),
      uProj: v(new T.Vector4()),
      uTam: v(new T.Vector2(1, 1)),
      uFoco: v(new T.Vector4(0, 1, 0, 0)),
      tCor: v(sceneTarget.texture),
    };
  const mat = (frag, un = {}, options = {}) =>
    new T.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: COMMON + frag,
      uniforms: { ...sharedUniforms, ...u, ...un },
      depthTest: false,
      depthWrite: false,
      blending: T.NoBlending,
      toneMapped: false,
      ...options,
    });
  const M = {
    ao: mat(OCCLUSION, {
      uSolV: v(new T.Vector3()),
      uContato: v(0),
      uTomadas: v(new T.Vector2(12, 9)),
    }),
    blur: mat(BLUR, { tAo: v(null), uDir: v(new T.Vector2()) }),
    threshold: mat(BLOOM_THRESHOLD, { uLimiar: v(1) }),
    downsample: mat(DOWNSAMPLE, { tCor: v(null), uPasso: v(new T.Vector2()) }),
    upsample: mat(
      UPSAMPLE,
      { tCor: v(null), uPasso: v(new T.Vector2()) },
      { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor },
    ),
    sunRays: mat(SUN_RAYS, { uSolT: v(new T.Vector2()) }),
    focus: mat(FOCUS, { uRaio: v(6) }),
    colorGrade: mat(COLOR_GRADE, {
      tAo: v(ao.texture),
      tBrilho: v(mips[0].texture),
      tRaios: v(sunRays.texture),
      tFoco: v(focus.texture),
      tDia: v(createColorLut(0.08, 0.98, [-0.008, 0, 0.014], [0.012, 0.005, -0.01])),
      tOuro: v(createColorLut(0.1, 0.97, [-0.016, 0.002, 0.026], [0.03, 0.01, -0.022])),
      tNoite: v(createColorLut(0.06, 0.98, [-0.012, 0.002, 0.03], [0.026, 0.01, -0.018])),
      uMundo: v(new T.Matrix4()),
      uEixo: v(new T.Vector3()),
      uBal: v(new T.Vector3(1, 1, 1)),
      uHoras: v(new T.Vector3(1, 0, 0)),
      uSolD: v(new T.Vector2()),
      uExp: v(1),
      uAo: v(1),
      uBrilho: v(0),
      uRaios: v(0),
      uFeixes: v(0),
      uVinheta: v(0),
    }),
    final: mat(FINAL, { tCor: v(gradedTarget.texture), uGrao: v(0), uNitidez: v(0) }),
  };
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)),
    passScene = new T.Scene(),
    passCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  passScene.add(quad);
  passScene.matrixWorldAutoUpdate = false;
  const renderPass = (m, rt) => {
    quad.material = m;
    R.setRenderTarget(rt);
    R.render(passScene, passCamera);
  };
  const bufferSize = new T.Vector2(),
    sol = new T.Vector3(),
    viewSunDirection = new T.Vector3(),
    p = new T.Vector3(),
    beamAxis = new T.Vector3();
  let W = 0,
    H = 0,
    q = -1,
    nm = 6;
  const resizeTargets = () => {
    R.getDrawingBufferSize(bufferSize);
    if (bufferSize.x === W && bufferSize.y === H) return;
    W = bufferSize.x;
    H = bufferSize.y;
    sharedUniforms.uTam.value.copy(bufferSize);
    const s = (rt, k) => rt.setSize(Math.max(1, Math.ceil(W / k)), Math.max(1, Math.ceil(H / k)));
    s(sceneTarget, 1);
    s(gradedTarget, 1);
    s(ao, 2);
    s(ao2, 2);
    s(focus, F.movel ? 4 : 2);
    s(sunRays, 4);
    mips.forEach((m, i) => s(m, (q > 1 && !F.movel ? 2 : 4) << i));
  };

  function renderPostProcessing() {
    const cam = S.cam,
      persp = !!cam.isPerspectiveCamera,
      J = F.jogo(),
      n = u.uNoite.value,
      dryness = 1 - u.uChuva.value * 0.8,
      h = F.hora;
    resizeTargets();
    if (W < 2 || H < 2) return;
    R.setRenderTarget(sceneTarget);
    R.render(S.cena, cam);
    const info = R.info.render,
      { calls, triangles, points, lines } = info,
      previousAutoClear = R.autoClear;
    R.autoClear = false;
    try {
      const e = cam.projectionMatrix.elements;
      sharedUniforms.uCam.value.set(cam.near, cam.far, persp ? 1 : 0, 2 / (e[5] * H));
      sharedUniforms.uProj.value.set(e[0], e[5], persp ? -e[8] : e[12], persp ? -e[9] : e[13]);
      sol.copy(u.uSol.value).normalize();
      viewSunDirection.copy(sol).transformDirection(cam.matrixWorldInverse);
      const goldenHour = Math.max(
          smoothStep(5.6, 6.6, h) * (1 - smoothStep(7.4, 9, h)),
          smoothStep(15.2, 16.8, h) * (1 - smoothStep(18.2, 19.2, h)),
        ),
        daylight = sol.y > 0 ? 1 - n : 0,
        c = M.colorGrade.uniforms;

      // Ambient occlusion and contact shadows.
      if (A.ao > 0) {
        M.ao.uniforms.uSolV.value.copy(viewSunDirection);
        M.ao.uniforms.uContato.value = 0.42 * daylight * dryness;
        renderPass(M.ao, ao);
        const d = M.blur.uniforms;
        d.tAo.value = ao.texture;
        d.uDir.value.set(1, 0);
        renderPass(M.blur, ao2);
        d.tAo.value = ao2.texture;
        d.uDir.value.set(0, 1);
        renderPass(M.blur, ao);
      }
      // Bloom mip chain.
      if (A.bloom > 0) {
        M.threshold.uniforms.uLimiar.value = (1.35 - 0.5 * n) / A.exposicao;
        renderPass(M.threshold, mips[0]);
        const bindInput = (m, t) => {
          m.uniforms.tCor.value = t.texture;
          m.uniforms.uPasso.value.set(1 / t.width, 1 / t.height);
        };
        for (let i = 1; i < nm; i++) {
          bindInput(M.downsample, mips[i - 1]);
          renderPass(M.downsample, mips[i]);
        }
        for (let i = nm - 1; i > 0; i--) {
          bindInput(M.upsample, mips[i]);
          renderPass(M.upsample, mips[i - 1]);
        }
      }
      // Perspective uses radial rays with the sun in front. Orthographic uses parallel beams.
      c.uRaios.value = c.uFeixes.value = 0;
      if (q < 2) {
        /* Sun rays disabled. */
      } else if (persp) {
        if (viewSunDirection.z < -0.05 && daylight > 0.02) {
          const x = (-viewSunDirection.x / viewSunDirection.z) * e[0] - e[8],
            y = (-viewSunDirection.y / viewSunDirection.z) * e[5] - e[9],
            k =
              (0.1 + 0.3 * goldenHour) *
              daylight *
              dryness *
              A.raios *
              smoothStep(0.05, 0.35, -viewSunDirection.z) *
              (1 - smoothStep(1.3, 2.6, Math.hypot(x, y)));
          if (k > 0.005) {
            M.sunRays.uniforms.uSolT.value.set(x * 0.5 + 0.5, y * 0.5 + 0.5);
            renderPass(M.sunRays, sunRays);
            c.uRaios.value = k;
          }
        }
      } else {
        beamAxis.setFromMatrixColumn(cam.matrixWorld, 2).cross(sol);
        const l = beamAxis.length();
        if (l > 0.05) {
          c.uEixo.value.copy(beamAxis).divideScalar(l);
          c.uSolD.value.set(viewSunDirection.x, viewSunDirection.y).normalize();
          c.uFeixes.value = 0.11 * goldenHour * daylight * dryness * A.raios;
        }
      }
      // Perspective blurs the distant background. Orthographic blurs only the top and bottom edges, with no blur in the overview.
      const f = sharedUniforms.uFoco.value.set(0, 1, 0, 0);
      if (q < 2) {
        /* Depth of field disabled. */
      } else if (J && persp) {
        const z = -p.copy(J.pos).applyMatrix4(cam.matrixWorldInverse).z;
        f.set(z + 9, z + 75, A.dof, 0);
      } else if (!persp) f.w = A.dof * 0.45 * (J ? 1 : S.dentro ? 0 : smoothStep(3, 7, S.zoom));
      if (f.z + f.w > 0.001) {
        M.focus.uniforms.uRaio.value = (7 * H) / 1080;
        renderPass(M.focus, focus);
      }
      // Color grading.
      c.uMundo.value.copy(cam.matrixWorld);
      c.uExp.value = 1.06 * A.exposicao * R.toneMappingExposure;
      c.uAo.value = Math.min(1, A.ao);
      c.uBrilho.value = A.bloom * (0.05 + 0.17 * n);
      c.uVinheta.value = 0.16 * A.vinheta;
      const g = goldenHour * (1 - n);
      c.uHoras.value.set((1 - g) * (1 - n), g, n).divideScalar((1 - g) * (1 - n) + g + n);
      c.uBal.value.set(1 + 0.025 * g - 0.02 * n, 1, 1 - 0.035 * g + 0.03 * n);
      renderPass(M.colorGrade, gradedTarget);
      M.final.uniforms.uGrao.value = F.calmo ? 0 : 0.02 * A.grao;
      M.final.uniforms.uNitidez.value = Math.min(1.5, 0.55 * A.nitidez);
      renderPass(M.final, null);
    } finally {
      R.autoClear = previousAutoClear;
      R.setRenderTarget(null);
      Object.assign(info, { calls, triangles, points, lines });
    }
  }
  return {
    desenha: renderPostProcessing,
    alvoCena: sceneTarget,
    nivel(n) {
      const newQuality = n < 2 ? 0 : (F.q?.pos ?? 2),
        samples = F.movel ? 0 : 2;
      // Keep FXAA at output to avoid allocating and resolving another multisampled HDR target.
      if (newQuality === q && sceneTarget.samples === samples) return;
      q = newQuality;
      targets.forEach((t) => t.dispose());
      sceneTarget.samples = samples;
      W = H = 0;
      if (!q) return;
      // Bloom and blur are diffuse. Mobile uses a quarter of each
      // dimension while keeping scene, color grading, and output at full resolution.
      nm = q > 1 && !F.movel ? 6 : 5;
      M.ao.uniforms.uTomadas.value.set(...(q > 1 ? [12, 9] : [7, 5]));
    },
  };
}

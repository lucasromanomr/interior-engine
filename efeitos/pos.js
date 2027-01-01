// Pós-processamento da qualidade alta: cena em HDR com MSAA → oclusão e sombra de contato → brilho → raios → foco → cor → FXAA.
// Tudo sai da profundidade em metros, que funciona com câmera ortográfica e de perspectiva (veja COMUM).
// F.ajustes: 1 em cada item é o valor calibrado; 0 desliga (menos em exposicao, que multiplica a luz).
const COMUM = `
varying vec2 vUv; uniform sampler2D tProf; uniform vec4 uCam, uProj; uniform vec2 uTam;   // uCam: perto, longe, é perspectiva?, metros por pixel (a 1 m, na perspectiva)
float fundo(float d) { return uCam.z > .5 ? uCam.x * uCam.y / (uCam.y - d * (uCam.y - uCam.x)) : uCam.x + d * (uCam.y - uCam.x); }
float prof(ivec2 p) { return fundo(texelFetch(tProf, clamp(p, ivec2(0), ivec2(uTam) - 1), 0).r); }
float metro(float z) { return uCam.w * (uCam.z > .5 ? z : 1.); }
vec3 lugar(vec2 uv, float z) { return vec3((uv * 2. - 1. - uProj.zw) / uProj.xy * (uCam.z > .5 ? z : 1.), -z); }
vec2 tela(vec3 v) { return (v.xy * uProj.xy / (uCam.z > .5 ? max(.01, -v.z) : 1.) + uProj.zw) * .5 + .5; }
float grade(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
float luz(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
`;
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

// Meia resolução. R: oclusão do ambiente. G: sombra de contato na direção do sol.
// A espiral é fixa. A CPU calcula os vetores uma vez e o shader só gira
// o conjunto pelo ângulo aleatório do pixel, inclusive no desfoque.
const espiral = (n, foco) => Array.from({ length: n }, (_, i) => {
  const a = i * 2.39996, r = foco ? Math.sqrt((i + .5) / n) : 1;
  return 'vec3(' + [Math.cos(a) * r, Math.sin(a) * r, r].map(x => x.toFixed(9)).join(',') + ')';
}).join(', ');
const OCLUSAO = `
const vec3 disco[12] = vec3[12](${espiral(12, false)});
uniform vec3 uSolV; uniform float uContato; uniform vec2 uTomadas;      // amostras da oclusão e da sombra de contato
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
const DESFOCA = `
uniform sampler2D tAo; uniform vec2 uDir;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), lim = textureSize(tAo, 0) - 1; float z = prof(p * 2), m = metro(z), w = 1.; vec2 s = texelFetch(tAo, p, 0).rg;
  for (int i = -3; i <= 3; i++) { if (i == 0) continue; ivec2 o = clamp(p + ivec2(uDir) * i, ivec2(0), lim); float a = abs(float(i)), k = exp(-a * a * .14) * max(0., 1. - abs(prof(o * 2) - z) / (.04 + m * a * 5.)); s += texelFetch(tAo, o, 0).rg * k; w += k; }
  gl_FragColor = vec4(s / w, 0., 1.);
}`;
const LIMIAR = `
uniform sampler2D tCor; uniform float uLimiar;
vec3 le(vec2 o) { vec3 c = clamp(texture2D(tCor, vUv + o / uTam).rgb, 0., 30.); float l = max(c.r, max(c.g, c.b)), j = clamp(l - uLimiar + .25, 0., .5); return c * max(j * j, l - uLimiar) / max(l, .001); }
void main() { vec3 s = vec3(0.); float w = 0.; for (int i = 0; i < 4; i++) { vec3 c = le(vec2(i & 1, i >> 1) * 2. - 1.); float k = 1. / (1. + luz(c)); s += c * k; w += k; } gl_FragColor = vec4(s / w, 1.); }`;
const DESCE = `
uniform sampler2D tCor; uniform vec2 uPasso;
void main() { vec3 s = texture2D(tCor, vUv).rgb * 4.; for (int i = 0; i < 4; i++) s += texture2D(tCor, vUv + (vec2(i & 1, i >> 1) * 2. - 1.) * uPasso).rgb; gl_FragColor = vec4(s / 8., 1.); }`;
const SOBE = `
uniform sampler2D tCor; uniform vec2 uPasso;
void main() { vec3 s = vec3(0.); for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(tCor, vUv + vec2(x, y) * uPasso).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(s / 16., 1.); }`;
// Um quarto da resolução, só na perspectiva: o céu claro perto do sol é arrastado para longe dele
const RAIOS = `
uniform vec2 uSolT;
void main() {
  vec2 passo = (uSolT - vUv) / 24. * .85, p = vUv + passo * grade(gl_FragCoord.xy); float s = 0., w = 1., t = 0.; vec2 asp = vec2(uTam.x / uTam.y, 1.);
  for (int i = 0; i < 24; i++) { vec2 c = clamp(p, 0., 1.); float z = prof(ivec2(c * uTam)); s += w * smoothstep(120., 260., z) * exp(-3.8 * length((p - uSolT) * asp)); t += w; w *= .955; p += passo; }
  gl_FragColor = vec4(vec3(s / t), 1.);
}`;
const COC = `
uniform vec4 uFoco;    // começo e fim do desfoque em metros, força do fundo, força nas bordas
float coc(vec2 uv, float z) { float b = smoothstep(.56, 1.05, abs(uv.y * 2. - 1.)); return max(uFoco.z * smoothstep(uFoco.x, uFoco.y, z), uFoco.w * b); }
`;
const FOCO = COC + `
uniform sampler2D tCor; uniform float uRaio;
const vec3 disco[18] = vec3[18](${espiral(18, true)});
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
const COR = COC + `
uniform sampler2D tCor, tAo, tBrilho, tRaios, tFoco; uniform highp sampler3D tDia, tOuro, tNoite; uniform mat4 uMundo; uniform vec3 uEixo, uBal, uSolCor, uHoras; uniform vec2 uSolD;
uniform float uExp, uAo, uBrilho, uRaios, uFeixes, uVinheta, uTempo, uNoite;
vec2 oclui(ivec2 q, float z) {   // amplia respeitando os contornos
  ivec2 b = q / 2, lim = textureSize(tAo, 0) - 1; vec2 f = vec2(q - b * 2) * .5, s = vec2(0.); float w = 0., m = .03 + metro(z) * 5.;
  for (int i = 0; i < 4; i++) { ivec2 o = ivec2(i & 1, i >> 1), p = min(b + o, lim); vec2 l = mix(1. - f, f, vec2(o)); float k = l.x * l.y * (max(0., 1. - abs(prof(p * 2) - z) / m) + .001); s += texelFetch(tAo, p, 0).rg * k; w += k; }
  return s / w;
}
vec3 neutro(vec3 c) {            // Khronos PBR Neutral, com menos desconto no escuro para a noite não fechar
  float x = min(c.r, min(c.g, c.b)), o = x < .08 ? x - 6.25 * x * x : .04; c -= o * mix(.6, .1, uNoite); float p = max(c.r, max(c.g, c.b)); if (p < .76) return c;
  float n = 1. - .0576 / (p - .52); c *= n / p; return mix(c, vec3(n), 1. - 1. / (.15 * (p - n) + 1.));
}
float onda(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(fract(sin(i * 127.1) * 43758.5), fract(sin((i + 1.) * 127.1) * 43758.5), f); }
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy); float d = texelFetch(tProf, q, 0).r, z = fundo(d); vec3 c = max(texelFetch(tCor, q, 0).rgb, 0.);
  vec2 ao = d < .99999 ? oclui(q, z) : vec2(1.);
  if (uFoco.z + uFoco.w > .001) c = mix(c, texture2D(tFoco, vUv).rgb, smoothstep(.06, .4, coc(vUv, z)));
  // O que brilha por conta própria quase não escurece; a sombra puxa de leve para a cor da superfície
  float o = ao.x * ao.y; o = mix(1., o, uAo * (1. - .65 * smoothstep(.7, 1.8, luz(c)))); c *= mix(vec3(o), vec3(1.), (1. - o) * .22 * c / (luz(c) + .05) * .6);
  c += texture2D(tBrilho, vUv).rgb * uBrilho;
  if (uRaios > .001) c += uSolCor * uRaios * .25 * (texture2D(tRaios, vUv + vec2(6., 2.) / uTam).r + texture2D(tRaios, vUv + vec2(-2., 6.) / uTam).r + texture2D(tRaios, vUv - vec2(6., 2.) / uTam).r + texture2D(tRaios, vUv + vec2(2., -6.) / uTam).r);
  if (uFeixes > .001) { float s = dot((uMundo * vec4(lugar(vUv, z), 1.)).xyz, uEixo), f = onda(s * .085 + uTempo * .012) * .65 + onda(s * .23 - uTempo * .02) * .35; c += uSolCor * smoothstep(.42, .85, f) * uFeixes * smoothstep(-.9, 1., dot(vUv * 2. - 1., uSolD)); }
  c = neutro(c * uExp * uBal); vec2 v = (vUv - .5) * vec2(mix(1., uTam.x / uTam.y, .35), 1.); c *= 1. - uVinheta * smoothstep(.12, .75, dot(v, v) * 1.6);
  c = clamp(c, 0., 1.); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  vec3 t = c * (31. / 32.) + .5 / 32.; c = vec3(0.);
  // O peso é igual na tela toda. Só misture tabelas durante as transições.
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
  vec3 lo = min(M, min(min(n, s), min(l, o))), hi = max(M, max(max(n, s), max(l, o)));   // nitidez adaptativa (CAS)
  vec3 k = sqrt(clamp(min(lo, 1. - hi) / max(hi, .001), 0., 1.)) * -.125 * uNitidez; c = clamp((c + (n + s + l + o) * k) / (1. + 4. * k), lo, hi);
  vec2 p = gl_FragCoord.xy; float r = acaso(p + fract(uTempo * 7.13) * 311.), y = luz(c); c += (r - .5) * uGrao * (1. - .6 * y);
  gl_FragColor = vec4(c + (acaso(p + 71.7) + acaso(p + 13.1) - 1.) / 255., 1.);
}`;

const sobe = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

export function cria(F) {
  const { T, S } = F, R = S.render, gl = R.getContext(), u = F.u;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('sem alvos de meia precisão');
  const A = F.ajustes = { exposicao: 1, bloom: 1, ao: 1, raios: 1, dof: 1, vinheta: 1, grao: 1, nitidez: 1 };

  // Tabelas de cor (32³, em sRGB): contraste, saturação e tons separados de sombra e luz
  const tabela = (contraste, sat, fria, quente) => {
    const n = 32, d = new Uint16Array(n * n * n * 4); let i = 0;
    for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
      const c = [r, g, b].map(v => { v /= n - 1; return v + (v * v * (3 - 2 * v) - v) * contraste; }), y = c[0] * .2126 + c[1] * .7152 + c[2] * .0722, s = (1 - y) ** 2 * Math.min(1, y * 6), h = y * y * (1 - y) * 4;
      c.forEach((v, k) => { d[i++] = T.DataUtils.toHalfFloat(Math.min(1, Math.max(0, y + (v - y) * sat + fria[k] * s + quente[k] * h))); }); d[i++] = T.DataUtils.toHalfFloat(1);
    }
    return Object.assign(new T.Data3DTexture(d, n, n, n), { format: T.RGBAFormat, type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.ClampToEdgeWrapping, wrapT: T.ClampToEdgeWrapping, wrapR: T.ClampToEdgeWrapping, needsUpdate: true });
  };
  const alvo = (tipo = T.HalfFloatType, mais = {}) => new T.WebGLRenderTarget(1, 1, { type: tipo, depthBuffer: false, generateMipmaps: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, ...mais });
  const cena = alvo(T.HalfFloatType, { samples: F.movel ? 0 : 2, depthBuffer: true, depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType) }), RG = { format: T.RGFormat }, ao = alvo(T.UnsignedByteType, RG), ao2 = alvo(T.UnsignedByteType, RG), foco = alvo(), raios = alvo(T.HalfFloatType, { format: T.RedFormat }),
    // Metade dos bytes onde não há alfa: 10 bits por canal na imagem já em sRGB, R11F no brilho
    pronta = alvo('UNSIGNED_INT_2_10_10_10_REV', { internalFormat: 'RGB10_A2' }), F11 = gl.getExtension('EXT_color_buffer_float') ? { internalFormat: 'R11F_G11F_B10F', format: T.RGBFormat } : {}, mips = Array.from({ length: 6 }, () => alvo(T.HalfFloatType, F11));
  const todos = [cena, ao, ao2, foco, raios, pronta, ...mips];
  const v = x => ({ value: x }), geral = { tProf: v(cena.depthTexture), uCam: v(new T.Vector4()), uProj: v(new T.Vector4()), uTam: v(new T.Vector2(1, 1)), uFoco: v(new T.Vector4(0, 1, 0, 0)), tCor: v(cena.texture) };
  const mat = (frag, un = {}, mais = {}) => new T.ShaderMaterial({ vertexShader: VERT, fragmentShader: COMUM + frag, uniforms: { ...geral, ...u, ...un }, depthTest: false, depthWrite: false, blending: T.NoBlending, toneMapped: false, ...mais });
  const M = {
    ao: mat(OCLUSAO, { uSolV: v(new T.Vector3()), uContato: v(0), uTomadas: v(new T.Vector2(12, 9)) }), desfoca: mat(DESFOCA, { tAo: v(null), uDir: v(new T.Vector2()) }), limiar: mat(LIMIAR, { uLimiar: v(1) }), desce: mat(DESCE, { tCor: v(null), uPasso: v(new T.Vector2()) }),
    sobe: mat(SOBE, { tCor: v(null), uPasso: v(new T.Vector2()) }, { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor }), raios: mat(RAIOS, { uSolT: v(new T.Vector2()) }), foco: mat(FOCO, { uRaio: v(6) }),
    cor: mat(COR, { tAo: v(ao.texture), tBrilho: v(mips[0].texture), tRaios: v(raios.texture), tFoco: v(foco.texture), tDia: v(tabela(.08, .98, [-.008, 0, .014], [.012, .005, -.01])), tOuro: v(tabela(.1, .97, [-.016, .002, .026], [.03, .01, -.022])), tNoite: v(tabela(.06, .98, [-.012, .002, .03], [.026, .01, -.018])),
      uMundo: v(new T.Matrix4()), uEixo: v(new T.Vector3()), uBal: v(new T.Vector3(1, 1, 1)), uHoras: v(new T.Vector3(1, 0, 0)), uSolD: v(new T.Vector2()), uExp: v(1), uAo: v(1), uBrilho: v(0), uRaios: v(0), uFeixes: v(0), uVinheta: v(0) }),
    final: mat(FINAL, { tCor: v(pronta.texture), uGrao: v(0), uNitidez: v(0) })
  };
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), palco = new T.Scene(), olho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; palco.add(quad); palco.matrixWorldAutoUpdate = false;
  const passa = (m, rt) => { quad.material = m; R.setRenderTarget(rt); R.render(palco, olho); };
  const tam = new T.Vector2(), sol = new T.Vector3(), solV = new T.Vector3(), p = new T.Vector3(), eixo = new T.Vector3(); let W = 0, H = 0, q = -1, nm = 6;
  const mede = () => {
    R.getDrawingBufferSize(tam); if (tam.x === W && tam.y === H) return; W = tam.x; H = tam.y; geral.uTam.value.copy(tam);
    const s = (rt, k) => rt.setSize(Math.max(1, Math.ceil(W / k)), Math.max(1, Math.ceil(H / k))); s(cena, 1); s(pronta, 1); s(ao, 2); s(ao2, 2); s(foco, F.movel ? 4 : 2); s(raios, 4); mips.forEach((m, i) => s(m, (q > 1 && !F.movel ? 2 : 4) << i));
  };

  function desenha() {
    const cam = S.cam, persp = !!cam.isPerspectiveCamera, J = F.jogo(), n = u.uNoite.value, seco = 1 - u.uChuva.value * .8, h = F.hora; mede();
    if (W < 2 || H < 2) return;
    R.setRenderTarget(cena); R.render(S.cena, cam);
    const info = R.info.render, { calls, triangles, points, lines } = info, limpava = R.autoClear; R.autoClear = false;
    try {
      const e = cam.projectionMatrix.elements; geral.uCam.value.set(cam.near, cam.far, persp ? 1 : 0, 2 / (e[5] * H)); geral.uProj.value.set(e[0], e[5], persp ? -e[8] : e[12], persp ? -e[9] : e[13]);
      sol.copy(u.uSol.value).normalize(); solV.copy(sol).transformDirection(cam.matrixWorldInverse);
      const ouro = Math.max(sobe(5.6, 6.6, h) * (1 - sobe(7.4, 9, h)), sobe(15.2, 16.8, h) * (1 - sobe(18.2, 19.2, h))), dia = sol.y > 0 ? 1 - n : 0, c = M.cor.uniforms;

      // Oclusão e sombra de contato
      if (A.ao > 0) {
        M.ao.uniforms.uSolV.value.copy(solV); M.ao.uniforms.uContato.value = .42 * dia * seco; passa(M.ao, ao); const d = M.desfoca.uniforms;
        d.tAo.value = ao.texture; d.uDir.value.set(1, 0); passa(M.desfoca, ao2); d.tAo.value = ao2.texture; d.uDir.value.set(0, 1); passa(M.desfoca, ao);
      }
      // Brilho em cadeia
      if (A.bloom > 0) {
        M.limiar.uniforms.uLimiar.value = (1.35 - .5 * n) / A.exposicao; passa(M.limiar, mips[0]); const lig = (m, t) => { m.uniforms.tCor.value = t.texture; m.uniforms.uPasso.value.set(1 / t.width, 1 / t.height); };
        for (let i = 1; i < nm; i++) { lig(M.desce, mips[i - 1]); passa(M.desce, mips[i]); }
        for (let i = nm - 1; i > 0; i--) { lig(M.sobe, mips[i]); passa(M.sobe, mips[i - 1]); }
      }
      // Raios: radiais na perspectiva, com o sol à frente; feixes paralelos na ortográfica
      c.uRaios.value = c.uFeixes.value = 0;
      if (q < 2) { /* sem raios */ } else if (persp) {
        if (solV.z < -.05 && dia > .02) {
          const x = -solV.x / solV.z * e[0] - e[8], y = -solV.y / solV.z * e[5] - e[9], k = (.1 + .3 * ouro) * dia * seco * A.raios * sobe(.05, .35, -solV.z) * (1 - sobe(1.3, 2.6, Math.hypot(x, y)));
          if (k > .005) { M.raios.uniforms.uSolT.value.set(x * .5 + .5, y * .5 + .5); passa(M.raios, raios); c.uRaios.value = k; }
        }
      } else {
        eixo.setFromMatrixColumn(cam.matrixWorld, 2).cross(sol); const l = eixo.length(); if (l > .05) { c.uEixo.value.copy(eixo).divideScalar(l); c.uSolD.value.set(solV.x, solV.y).normalize(); c.uFeixes.value = .11 * ouro * dia * seco * A.raios; }
      }
      // Foco: fundo distante na perspectiva; só as bordas de cima e de baixo na ortográfica, e nada na vista geral
      const f = geral.uFoco.value.set(0, 1, 0, 0);
      if (q < 2) { /* sem foco */ } else if (J && persp) { const z = -p.copy(J.pos).applyMatrix4(cam.matrixWorldInverse).z; f.set(z + 9, z + 75, A.dof, 0); } else if (!persp) f.w = A.dof * .45 * (J ? 1 : S.dentro ? 0 : sobe(3, 7, S.zoom));
      if (f.z + f.w > .001) { M.foco.uniforms.uRaio.value = 7 * H / 1080; passa(M.foco, foco); }
      // Cor
      c.uMundo.value.copy(cam.matrixWorld); c.uExp.value = 1.06 * A.exposicao * R.toneMappingExposure; c.uAo.value = Math.min(1, A.ao); c.uBrilho.value = A.bloom * (.05 + .17 * n); c.uVinheta.value = .16 * A.vinheta;
      const g = ouro * (1 - n); c.uHoras.value.set((1 - g) * (1 - n), g, n).divideScalar((1 - g) * (1 - n) + g + n); c.uBal.value.set(1 + .025 * g - .02 * n, 1, 1 - .035 * g + .03 * n);
      passa(M.cor, pronta);
      M.final.uniforms.uGrao.value = F.calmo ? 0 : .02 * A.grao; M.final.uniforms.uNitidez.value = Math.min(1.5, .55 * A.nitidez); passa(M.final, null);
    } finally { R.autoClear = limpava; R.setRenderTarget(null); Object.assign(info, { calls, triangles, points, lines }); }
  }
  return { desenha, alvoCena: cena, nivel(n) {
    const novo = n < 2 ? 0 : F.q?.pos ?? 2, amostras = F.movel ? 0 : 2;
    // O FXAA continua na saída. Evita reservar e resolver outra cópia HDR multiamostrada.
    if (novo === q && cena.samples === amostras) return;
    q = novo; todos.forEach(t => t.dispose()); cena.samples = amostras; W = H = 0; if (!q) return;
    // O brilho e o desfoque são difusos. No celular, faça-os a 1/4 de cada
    // dimensão sem diminuir a resolução da cena, da cor ou da imagem final.
    nm = q > 1 && !F.movel ? 6 : 5; M.ao.uniforms.uTomadas.value.set(...q > 1 ? [12, 9] : [7, 5]);
  } };
}

// Partículas: poeira na luz, folhas, vaga-lumes, fumaça, vapor e a poeira que os outros módulos pedem por evento.
// Tudo é quadrado instanciado com tamanho em metros, então serve para a câmera ortográfica e para a de perspectiva.
// O que é ambiente anda no vertex shader; o que nasce e morre usa um conjunto fixo na CPU, sem alocar por quadro.
const MAX = 420, COLS = 4, LINHAS = 3;       // atlas: 8 quadros de fumaça, ponto macio e gota

// Fumaça em 8 quadros: a nuvem cresce, se abre e se desfaz
function atlas(T) {
  const L = 128, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = L * COLS; c.height = L * LINHAS; let h = 91; const n = () => (h = Math.imul(h ^ h >>> 15, 2246822519) + 0x6D2B79F5 | 0, ((h ^ h >>> 13) >>> 0) / 4294967296);
  const bolas = Array.from({ length: 26 }, () => [n() * 6.28, Math.sqrt(n()), .5 + n() * .5, n()]), furos = Array.from({ length: 20 }, () => [n() * 6.28, Math.sqrt(n()), .4 + n() * .6]);
  const mancha = (x, y, r, cor, a) => { const d = g.createRadialGradient(x, y, 0, x, y, r); d.addColorStop(0, `rgba(${cor},${a})`); d.addColorStop(.45, `rgba(${cor},${a * .55})`); d.addColorStop(1, `rgba(${cor},0)`); g.fillStyle = d; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const quadro = (i, f) => { const x = i % COLS * L, y = Math.floor(i / COLS) * L; g.save(); g.beginPath(); g.rect(x + 2, y + 2, L - 4, L - 4); g.clip(); g.translate(x + L / 2, y + L / 2); f(); g.restore(); };
  for (let q = 0; q < 8; q++) quadro(q, () => {
    const k = q / 7, R = 26 + k * 18; for (const [a, d, r, v] of bolas) { const s = Math.round(200 + 55 * v), A = a + k * .7; mancha(Math.cos(A) * d * R, Math.sin(A) * d * R - 2, (22 + 10 * k) * r + 5, `${s},${s},${s}`, .62 - k * .16); }
    g.globalCompositeOperation = 'destination-out'; for (const [a, d, r] of furos) mancha(Math.cos(a + k) * d * 46, Math.sin(a + k) * d * 46, 4 + k * 20 * r, '0,0,0', k * .3);
    g.globalCompositeOperation = 'destination-in'; const d = g.createRadialGradient(0, 0, 0, 0, 0, 61); d.addColorStop(.5, '#000'); d.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = d; g.fillRect(-L, -L, 2 * L, 2 * L);
  });
  quadro(8, () => mancha(0, 0, 60, '255,255,255', 1)); quadro(9, () => { mancha(0, 0, 34, '255,255,255', 1); mancha(0, 0, 22, '255,255,255', 1); });
  const t = new T.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = T.LinearFilter; return t;
}

export function cria(F) {
  const { T, S, Q, PISO, u } = F; if (F.calmo) return {};
  const grupo = new T.Group(), fora = new T.Group(); grupo.name = 'particulas'; grupo.add(fora); F.grupo.add(grupo);
  const tex = atlas(T), pLuz = { value: new T.Color() }, pCentro = { value: new T.Vector3(0, -99, 0) }, pOuro = { value: 0 }, pLume = { value: 0 }, ale = (a = 0, b = 1) => a + Math.random() * (b - a);
  const quad = () => { const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); return g; };
  // Nomes próprios (p...) para não repetir declarações que a névoa já faça. A saída é pré-multiplicada: vAditivo = 1 só soma luz.
  const VERT = `uniform float pTempo, pNoite, pChuva, pOuro, pLume; uniform vec2 pVento; uniform vec3 pCentro, pLuz; varying vec2 vUvP; varying vec4 vCorP; varying float vAditivo; varying float vAlto; varying float vFaixa;
    #include <common>
    #include <fog_pars_vertex>
    vec3 direita() { return vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); } vec3 acima() { return vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]); }`;
  // As posições são do quarteirão, que no bairro gira e anda com S.mundo: modelMatrix leva o centro para a cena. A poeira na luz já nasce nas coordenadas da cena.
  const FIM = `vec4 worldPosition = vec4(transformed, 1.); vec4 mvPosition = viewMatrix * worldPosition; gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
`;
  const FRAG = corpo => `uniform sampler2D pMapa; varying vec2 vUvP; varying vec4 vCorP; varying float vAditivo; varying float vAlto; varying float vFaixa;
    #include <common>
    #include <fog_pars_fragment>
    void main() { vec4 c = vCorP; ${corpo} if (c.a < .003) discard; gl_FragColor = c;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    gl_FragColor.rgb *= c.a; gl_FragColor.a = c.a * (1. - vAditivo); }`;
  const malha = (g, vert, frag, mais = {}) => {
    const m = new T.ShaderMaterial({ uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), ...u, pTempo: u.uTempo, pNoite: u.uNoite, pChuva: u.uChuva, pVento: u.uVento, pMapa: { value: tex }, pLuz, pCentro, pOuro, pLume }, vertexShader: VERT + vert, fragmentShader: FRAG(frag), fog: true, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, ...mais });
    m.onBeforeCompile = s => F.injeta(s); const o = new T.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 6; return o;
  };
  const semente = (g, nome, n, k, f) => { const a = new Float32Array(n * k); for (let i = 0; i < n; i++) f(i).forEach((v, j) => { a[i * k + j] = v; }); g.setAttribute(nome, new T.InstancedBufferAttribute(a, k)); };

  /* ---------- Poeira na luz: uma caixa que acompanha o jogador ---------- */
  const N_PO = 240, gPo = quad(); semente(gPo, 'aS', N_PO, 4, () => [ale(), ale(), ale(), ale()]);
  const po = malha(gPo, `attribute vec4 aS; void main() { vec3 cx = vec3(13., 3.6, 13.), d = vec3(pVento.x * .05, .012, pVento.y * .05) * pTempo; vec3 q = aS.xyz * cx + d + vec3(sin(pTempo * .23 + aS.w * 40.), sin(pTempo * .31 + aS.x * 40.) * .5, cos(pTempo * .19 + aS.y * 40.)) * .3;
    vec3 r = mod(q - pCentro, cx); vec3 p = pCentro + vec3(r.x - cx.x * .5, r.y + .1, r.z - cx.z * .5); float borda = smoothstep(.5, .3, length(r.xz / cx.xz - .5)) * smoothstep(0., .2, r.y / cx.y) * smoothstep(1., .7, r.y / cx.y);
    float pisca = .35 + .65 * pow(.5 + .5 * sin(pTempo * (.5 + aS.w) + aS.z * 60.), 3.); vCorP = vec4(mix(vec3(1.5, 1.25, .9), vec3(1.6, 1.15, .6), pOuro), borda * pisca * pLume * .6); vAditivo = 1.; vUvP = position.xy * 2.;
    vec3 transformed = p + (direita() * position.x + acima() * position.y) * mix(.022, .05, aS.w * aS.w); ${FIM} }`, 'c.a *= pow(max(0., 1. - dot(vUvP, vUvP)), 1.5);'); grupo.add(po);

  /* ---------- Folhas: cada uma cai da sua árvore, descansa no chão e some ---------- */
  const TONS = ['#7f9a45', '#a3a548', '#c79a3c', '#b9772f', '#5f8a45', '#c9b35a'].map(c => new T.Color(c)), arv = [...Q.arvores, ...Q.ruaArvores], N_FO = 210, gFo = quad(), na = i => arv[i % arv.length];
  semente(gFo, 'aA', N_FO, 4, i => { const [x, y, t] = na(i), a = ale(0, 6.28), r = t * ale(.12, .36); return [x + Math.cos(a) * r, t * ale(.45, .72), -y + Math.sin(a) * r, ale()]; }); semente(gFo, 'aT', N_FO, 4, () => { const c = TONS[Math.floor(ale(0, 6))]; return [c.r, c.g, c.b, ale()]; });
  const folhas = malha(gFo, `attribute vec4 aA, aT; void main() { float vida = 13. + aT.w * 9., c = pTempo / vida + aA.w * 7., n = floor(c), f = fract(c); float s = fract(sin(n * 12.98 + aA.w * 78.2) * 4375.5); float cai = clamp(f / .62, 0., 1.), solta = 1. - step(1., cai), h = mix(aA.y, ${(PISO + .1).toFixed(2)}, cai); float t = cai * vida * .62;
    vec2 v = vec2(dot(pVento, modelMatrix[0].xz), dot(pVento, modelMatrix[2].xz)) * (.35 + .4 * s) * t + vec2(sin(t * 1.7 + s * 6.), cos(t * 1.4 + s * 9.)) * .45 * smoothstep(0., .15, cai); vec3 p = vec3(aA.x + v.x, h + sin(t * 3.4) * .1 * solta + .01, aA.z + v.y);
    float g = t * (1.6 + s * 2.) + s * 6., b = (sin(t * 2.6 + s * 5.) * 1.1 + .3) * smoothstep(1., .93, cai); vec3 e1 = vec3(cos(g), 0., sin(g)), e2 = vec3(-sin(g) * cos(b), sin(b), cos(g) * cos(b)); float tam = .13 * (.7 + .5 * aT.w) * smoothstep(0., .04, f) * smoothstep(1., .9, f);
    vUvP = position.xy * 2.; vAditivo = 0.; vCorP = vec4(aT.rgb * pLuz * (.75 + .35 * abs(cos(b))), 1.); vec3 transformed = (modelMatrix * vec4(p + (e1 * position.x + e2 * position.y) * tam, 1.)).xyz; ${FIM} }`,
    'float w = (1. - vUvP.y * vUvP.y) * (.62 - .16 * vUvP.y); c.a = smoothstep(0., .1, w - abs(vUvP.x)); c.rgb *= .82 + .3 * smoothstep(.02, .12, abs(vUvP.x));', { side: T.DoubleSide }); fora.add(folhas);

  /* ---------- Vaga-lumes nos jardins ---------- */
  const N_VA = 150, gVa = quad(), area = Q.gramados.map(([a, b, c, d]) => (c - a) * (d - b)), soma = area.reduce((a, b) => a + b);
  semente(gVa, 'aA', N_VA, 4, () => { let k = ale(0, soma), i = 0; while (i < area.length - 1 && (k -= area[i]) > 0) i++; const [a, b, c, d] = Q.gramados[i]; return [ale(a, c), PISO + ale(.35, 1.9), -ale(b, d), ale()]; });
  const lumes = malha(gVa, `attribute vec4 aA; void main() { float s = aA.w * 90., t = pTempo * (.35 + .3 * aA.w); vec3 p = aA.xyz + vec3(sin(t + s) + .5 * sin(t * 2.3 + s * 3.), .35 * sin(t * 1.4 + s * 2.), cos(t * .9 + s * 1.7) + .5 * cos(t * 1.9 + s)) * .8; float b = smoothstep(.25, .95, sin(pTempo * (.8 + aA.w * .9) + s * 5.));
    vUvP = position.xy * 2.; vAditivo = 1.; vCorP = vec4(vec3(1.5, 2.1, .42) * 2., b * smoothstep(.55, .95, pNoite) * (1. - pChuva)); vec3 transformed = (modelMatrix * vec4(p, 1.)).xyz + (direita() * position.x + acima() * position.y) * .3; ${FIM} }`,
    'float r = length(vUvP), m = smoothstep(.2, .06, r); c.a *= max(m, .16 * pow(max(0., 1. - r), 2.)); c.rgb *= 1. + m;'); fora.add(lumes);

  /* ---------- Conjunto fixo: fumaça, vapor, poeira, respingo e faísca ---------- */
  const D = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, vida: 0, tempo: 0, t0: 0, t1: 0, r: 0, g: 0, b: 0, a: 0, tipo: 0, giro: 0, vg: 0, piso: 0, peso: 0, arrasto: 0 }, P = Array.from({ length: MAX }, () => ({ ...D })), gFu = quad(), din = n => { const a = new T.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(T.DynamicDrawUsage); gFu.setAttribute(n, a); return a; }, aPos = din('aP'), aCor = din('aC'), aExt = din('aE');
  const fumaca = malha(gFu, `attribute vec4 aP, aC, aE; void main() { float c = cos(aE.y), s = sin(aE.y); vec2 q = vec2(c * position.x - s * position.y, s * position.x + c * position.y) * aP.w; vec3 transformed = (modelMatrix * vec4(aP.xyz, 1.)).xyz + direita() * q.x + acima() * q.y;
    vUvP = position.xy + .5; vFaixa = aE.x; vAditivo = aE.w > 1.5 ? 1. : 0.; vCorP = vec4(aC.rgb * (aE.w > 1.5 ? vec3(1.) : pLuz), aC.a); vAlto = aE.w > .5 ? 1. : (transformed.y - aE.z) / max(.05, aP.w * .35); ${FIM} }`,
    `float q = floor(vFaixa), m = fract(vFaixa); vec2 e = vec2(${1 / COLS}, ${1 / LINHAS}); vec4 a = texture2D(pMapa, vec2((mod(q, 4.) + vUvP.x) * e.x, 1. - (floor(q / 4.) + 1. - vUvP.y) * e.y)); if (q < 7.) { float w = q + 1.; a = mix(a, texture2D(pMapa, vec2((mod(w, 4.) + vUvP.x) * e.x, 1. - (floor(w / 4.) + 1. - vUvP.y) * e.y)), m); } c.rgb *= mix(.8, 1., a.r) * (.88 + .2 * vUvP.y); c.a *= a.a * smoothstep(0., 1., vAlto);`); grupo.add(fumaca);
  let vez = 0, limite = MAX, perto = true; const onde = new T.Vector3(), vento = new T.Vector2();      /* nos eixos do quarteirão */ const nasce = (o, x, y, z) => { const p = P[vez = (vez + 1) % limite]; Object.assign(p, D, o); p.x = x; p.y = y; p.z = z; p.tempo = p.vida; p.giro = p.tipo ? 0 : ale(0, 6.28); return p; };
  const poeira = (x, y, z, n, forca, cor, tam) => { for (let i = 0; i < n; i++) { const a = ale(0, 6.28), v = ale(.15, .55) * forca; const p = nasce(M_PO, x + Math.cos(a) * .08, y + tam * .25, z + Math.sin(a) * .08); p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = ale(.12, .38) * forca; p.vida = p.tempo = ale(.55, 1.05) * (.7 + .3 * forca); p.t0 = tam * .5; p.t1 = tam * ale(1.4, 2.1); p.r = cor[0]; p.g = cor[1]; p.b = cor[2]; p.a = Math.min(.7, .34 + .16 * forca); p.piso = y; p.vg = ale(-.7, .7); } };
  const M_PO = { arrasto: 2.4 }, M_FU = { arrasto: .1 }, M_GOTA = { tipo: 1, peso: 7, t0: .035, t1: .025, r: .8, g: .88, b: .95, a: .7 }, M_FAGULHA = { tipo: 2, peso: 8, t0: .09, t1: .04, r: 6, g: 3, b: .8, a: 1 }, TERRA = [.4, .31, .21], BORRACHA = [.55, .54, .53];
  // Exaustores: as caixas que baixo() desenha nas lajes. Bueiros: tampas no asfalto, fora dos carros parados
  const bocas = []; Q.baixos.filter(b => b.telhado === 'reto' && b.h > 4).forEach(b => bocas.push({ x: b.c[2] - 2, y: PISO + b.h + .85, z: -(b.c[1] + 1.8), que: 0, falta: 0 }));
  const BUEIROS = [[-42, -56.6], [44, 71.4], [79.6, 26]]; for (const [x, y] of BUEIROS) bocas.push({ x, y: .03, z: -y, que: 1, falta: 0 });
  const tampa = new T.InstancedMesh(new T.CylinderGeometry(.36, .36, .012, 20), new T.MeshStandardMaterial({ color: '#3b3d3f', roughness: .6, metalness: .4 }), BUEIROS.length); BUEIROS.forEach(([x, y], i) => tampa.setMatrixAt(i, new T.Matrix4().makeTranslation(x, .014, -y))); fora.add(tampa);
  const solta = b => {
    const v = vento; if (b.que) { const p = nasce(M_FU, b.x + ale(-.15, .15), b.y + .1, b.z + ale(-.15, .15)); p.vx = v.x * .22; p.vz = v.y * .22; p.vy = ale(.45, .75); p.vida = p.tempo = ale(1.8, 2.9); p.t0 = .35; p.t1 = ale(1.1, 1.6); p.r = p.g = p.b = .95; p.a = .38; p.piso = .02; p.vg = ale(-.4, .4); }
    else { const p = nasce(M_FU, b.x, b.y, b.z); p.vx = v.x * .5 + ale(-.1, .1); p.vz = v.y * .5 + ale(-.1, .1); p.vy = ale(1.3, 1.75); p.vida = p.tempo = ale(4, 5.6); p.t0 = .45; p.t1 = ale(2, 2.9); p.r = p.g = .82; p.b = .84; p.a = .5; p.piso = b.y - .4; p.vg = ale(-.3, .3); }
  };

  let q = 2; const conta = n => { q = n < 2 ? 0 : F.q?.vida ?? 2; const k = [1 / 3, .6, 1][q]; gPo.instanceCount = N_PO * k; gFo.instanceCount = N_FO * k; gVa.instanceCount = N_VA * k; limite = Math.floor(MAX * k); for (const p of P) p.tempo = 0; };
  const sino = (h, c, l) => Math.exp(-(((h - c) / l) ** 2));
  return {
    nivel(n) { grupo.visible = n > 0; conta(n || 1); },
    passo(dt) {
      const J = F.jogo(), V = F.visivel, alto = !!S.dentro && S.dentro.k > 0, dentro = !!(J && S.dentro && J.sala), noite = u.uNoite.value; perto = !V || V.ativo; fora.visible = !alto && perto; const M = S.mundo.matrixWorld.elements, { x: vx, y: vy } = u.uVento.value; vento.set(vx * M[0] + vy * M[2], vx * M[8] + vy * M[10]); lumes.visible = noite > .5; folhas.visible = !S.dentro || !!J;
      const luz = pLuz.value.setRGB(0, 0, 0); luz.r = S.sol.color.r * S.sol.intensity * .2 + S.ceu.color.r * S.ceu.intensity * .16; luz.g = S.sol.color.g * S.sol.intensity * .2 + S.ceu.color.g * S.ceu.intensity * .16; luz.b = S.sol.color.b * S.sol.intensity * .2 + S.ceu.color.b * S.ceu.intensity * .16; const m = Math.max(luz.r, luz.g, luz.b); if (m > 1.1) luz.multiplyScalar(1.1 / m);
      pOuro.value = Math.min(1, sino(F.hora, 17.4, 1.5) + sino(F.hora, 6.6, 1.2)); pLume.value = (dentro ? .5 : .3 * (1 - noite)) + .6 * pOuro.value * (1 - noite); pLume.value *= 1 - (dentro ? 0 : u.uChuva.value); po.visible = !!J && pLume.value > .01; if (J) pCentro.value.copy(J.pos);
      if (!alto && perto) for (const b of bocas) if ((b.falta -= dt) < 0) { b.falta = (b.que ? .5 : .36) * ale(.7, 1.3) * [2.4, 1.5, 1][q]; solta(b); }
      let n = 0; const A = aPos.array, C = aCor.array, E = aExt.array, v = vento;
      for (let i = 0; i < limite; i++) {
        const p = P[i]; if (p.tempo <= 0) continue; p.tempo -= dt; if (p.tempo <= 0) continue; const k = 1 - p.tempo / p.vida, r = Math.exp(-p.arrasto * dt); p.vx *= r; p.vz *= r; p.vy = p.vy * r - p.peso * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (!p.tipo) { p.x += v.x * .12 * k * dt; p.z += v.y * .12 * k * dt; } else if (p.y < p.piso) { p.y = p.piso; p.vy *= -.3; } p.giro += p.vg * dt;
        const j = n++ * 4, e = Math.sqrt(k); A[j] = p.x; A[j + 1] = p.y; A[j + 2] = p.z; A[j + 3] = p.t0 + (p.t1 - p.t0) * e; C[j] = p.r; C[j + 1] = p.g; C[j + 2] = p.b; C[j + 3] = p.a * Math.min(1, k * 9) * (1 - k) ** (p.tipo ? .5 : .75); E[j] = p.tipo === 0 ? k * 6.99 : p.tipo === 1 ? 9 : 8; E[j + 1] = p.giro; E[j + 2] = p.piso; E[j + 3] = p.tipo;
      }
      gFu.instanceCount = n; fumaca.visible = n > 0; if (n) for (const a of [aPos, aCor, aExt]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
    },
    evento(nome, d) {
      if (!F.nivel || !Number.isFinite(d.x)) return; onde.set(d.x, d.y ?? 0, d.z); F.visivel?.local(onde, onde); const { x, y, z } = onde, f = d.forca ?? 1;
      if (nome === 'passo') { if (d.casa) return; if (u.uMolhado.value > .4) { for (let i = 0; i < (d.corre ? 6 : 3); i++) { const p = nasce(M_GOTA, x + ale(-.06, .06), y + .03, z + ale(-.06, .06)), a = ale(0, 6.28), v = ale(.3, .9); p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = ale(.7, 1.6); p.vida = p.tempo = ale(.25, .42); p.piso = y; } } else poeira(x, y, z, d.corre ? 3 : 1, d.corre ? .9 : .45, TERRA, d.corre ? .26 : .16); }
      else if (nome === 'poeira') poeira(x, y, z, Math.min(10, Math.round(3 + 4 * f)), f, TERRA, .32);
      else if (nome === 'pneu') { if (u.uMolhado.value < .4) poeira(x, y, z, Math.min(5, Math.round(1 + 2 * f)), .9 * f, BORRACHA, .4); }
      else if (nome === 'faisca') for (let i = 0; i < 9; i++) { const p = nasce(M_FAGULHA, x, y, z), a = ale(0, 6.28), v = ale(.4, 1.8); p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v; p.vy = ale(.6, 2.2); p.vida = p.tempo = ale(.25, .6); p.piso = y - 1.5; }
    }
  };
}

// Vegetação: folhas em cartões sobre as copas, folíolos nas palmeiras, grama e cobertura de chão, tudo com vento.
// Lê a cena pronta (S.fixos e S.solidos) e põe o que cria em F.grupo. O sorteio usa S.e.codigo: mesmo código, mesmo jardim.
// A conta de onde fica cada folha está em vegetacao-calculo.js e roda num Worker. Aqui ficam os shaders, as malhas e o que muda a cada quadro.
import { COPAS, FRONDES, formas, sorteio, suave } from './vegetacao-calculo.js';
import { trabalha } from './trabalho.js';
const nomeDe = o => (o.userData.inteiro || o.material).name;

/* ---------- Shaders ---------- */
const VENTO = `
uniform float uTempo; uniform vec2 uVento; uniform float uNivel; uniform vec3 uEu;
vec3 ventoVeg(vec3 p) { float f = length(uVento) + .001; vec2 n = uVento / f; float a = dot(p.xz, n);
  float raj = .5 + .5 * sin(a * .13 - uTempo * .8 + sin(p.z * .07 + p.x * .03 + uTempo * .23) * 1.7);
  float k = f * (raj * .8 + (.25 + raj * .6) * (sin(a * .6 - uTempo * 1.9) * .5 + sin(p.x * .9 + p.z * 1.3 + uTempo * 2.7) * .25));
  return vec3(n.x * k, -abs(k) * .12, n.y * k); }
float pesoVeg(float y) { return .02 + .024 * clamp(y - .8, 0., 12.); }
`;
// Tamanho de um pixel em metros naquele ponto, para câmera ortográfica ou de perspectiva. K: quanto da grama aparece
const LOD = `
uniform float uAltura; uniform vec4 uVeg;      // uVeg: começo e fim da perda da grama, escala das folhas, começo da perda das folhas
float metroPixel(vec3 w) { vec4 c = projectionMatrix * viewMatrix * vec4(w, 1.); return 2. * c.w / (projectionMatrix[1][1] * uAltura); }
float fatorLod(float m) { return 1. - smoothstep(uVeg.x, uVeg.y, m); }
float folhasLod(float m) { return 1. - .5 * smoothstep(uVeg.w, uVeg.w * 3., m); }
`;
const SOL = `
#if NUM_DIR_LIGHTS > 0
  { vec3 luzV = directLight.direction; float contra = pow(max(dot(-geometryViewDir, luzV), 0.), 2.) * .9 + max(dot(-normal, luzV), 0.) * .32 + .1;
    reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vec3(1.15, 1.2, .45) * contra * TRANS * RECIPROCAL_PI; }
#endif
`;
// Depois daqui o vértice já está no mundo: os trechos seguintes não devem aplicar a matriz da instância outra vez
const NO_MUNDO = (corpo) => `vec3 transformed; { vec3 w = (instanceMatrix * vec4(position, 1.)).xyz; ${corpo} transformed = w; }
#undef USE_INSTANCING
#undef USE_BATCHING`;
const FOLHA_V = `vec3 c = instanceMatrix[3].xyz; w = c + (w - c) * uVeg.z * ESCALA; vec3 v = ventoVeg(c); float fase = aNormal.w * 40. + c.x * 3.;
  w += v * pesoVeg(c.y); vec3 q = w - c; w += vec3(sin(uTempo * 4.1 + fase), sin(uTempo * 5.3 + fase * 1.7), cos(uTempo * 4.7 + fase)) * dot(q, q) * (.1 + .16 * length(v)); vUvF = vec2((uv.x + aLado) * .5, uv.y);`;
const FOLHA_F = `vec4 tx = texture2D(uFolhas, vUvF); float pxF = max(fwidth(vUvF.x) * 1024., fwidth(vUvF.y) * 512.); diffuseColor.a = clamp(tx.g * (1. + max(0., log2(pxF)) * .22), 0., 1.);`;

function texturaFolhas(T) {       // vermelho: tom; verde: recorte. Sem transparência no canvas, para o mipmap não clarear a borda
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d'), R = sorteio('folhas'); g.fillStyle = 'rgb(105,0,0)'; g.fillRect(0, 0, 1024, 512);
  const folha = (x, y, a, L, tom, larg) => { g.save(); g.translate(x, y); g.rotate(a); for (const [s, k] of [[1, 1], [-1, .8]]) { g.fillStyle = `rgb(${tom * k | 0},255,0)`; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(L * .25, s * L * larg, L * .7, s * L * larg * .85, L, 0); g.lineTo(0, 0); g.fill(); } g.strokeStyle = `rgb(${Math.min(255, tom * 1.18) | 0},255,0)`; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(L * .92, 0); g.stroke(); g.restore(); };
  for (const v of [0, 1]) { const X = 256 + v * 512, n = v ? 120 : 96; for (let i = 0; i < n; i++) { const u = i / n, a = R.n() * 6.283, d = (1 - u) * 178 * Math.sqrt(R.de(.35, 1)), L = R.de(44, 66) * (v ? .9 : 1); folha(X + Math.cos(a) * d, 256 + Math.sin(a) * d, a + R.de(-.7, .7), L, 100 + u * 80 + R.de(-22, 40), v ? .27 : .36); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.NoColorSpace; t.anisotropy = 4; return t;
}
function texturaChao(T) {      // quatro desenhos: margarida, flor de cinco pétalas, trevo, folha seca. Aqui a cor vale; a instância só tinge
  const c = document.createElement('canvas'); c.width = 512; c.height = 128; const g = c.getContext('2d'), em = (i, f) => { g.save(); g.translate(64 + i * 128, 64); f(); g.restore(); }, petala = (n, d, a, b, cor) => { for (let i = 0; i < n; i++) { g.save(); g.rotate(i / n * 6.283); g.fillStyle = cor(i); g.beginPath(); g.ellipse(d, 0, a, b, 0, 0, 7); g.fill(); g.restore(); } }, miolo = (r, cor) => { g.fillStyle = cor; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
  em(0, () => { petala(11, 34, 24, 8, i => i % 2 ? '#fff' : '#e6e6ea'); miolo(15, '#e8b32c'); }); em(1, () => { petala(5, 30, 27, 21, i => i % 2 ? '#fff' : '#e2e2e2'); miolo(11, '#f4d968'); });
  em(2, () => { petala(3, 28, 25, 23, () => '#fff'); petala(3, 24, 14, 5, () => '#d5e8c8'); }); em(3, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-54, 4); g.bezierCurveTo(-24, -40, 26, -34, 54, 0); g.bezierCurveTo(26, 30, -20, 34, -54, 4); g.fill(); g.strokeStyle = '#a9a196'; g.lineWidth = 4; g.beginPath(); g.moveTo(-52, 4); g.lineTo(48, 0); g.stroke(); });
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

export function cria(F) {
  const { T, S, Q } = F;
  const uAltura = { value: 760 }, uFolhas = { value: texturaFolhas(T) }, uVeg = { value: new T.Vector4() }, grupo = new T.Group(); grupo.name = 'vegetacao'; F.grupo.add(grupo);
  let chave = null, nivelFeito = -1, feitas = [], grama = [], folhas = [], planos = null, plantas = null, pedido = null;

  /* ---------- Materiais ---------- */
  const faz = (m, id, mexe) => { m.name = 'fx-' + id; m.onBeforeCompile = s => { F.injeta(s); s.uniforms.uAltura = uAltura; s.uniforms.uFolhas = uFolhas; s.uniforms.uVeg = uVeg; mexe(s); }; m.customProgramCacheKey = () => 'veg-' + id; return m; };
  const troca = (s, onde, l) => { for (const [a, b] of l) s[onde] = s[onde].replace(`#include <${a}>`, b); };
  const normal = n => [['beginnormal_vertex', 'vec3 objectNormal = vec3(0., 1., 0.);'], ['defaultnormal_vertex', `vec3 transformedNormal = normalize((viewMatrix * vec4(${n}, 0.)).xyz);`]];
  const reta = ['normal_fragment_begin', '#include <normal_fragment_begin>\n normal = normalize(vNormal);'];
  const mFolha = faz(new T.MeshLambertMaterial({ side: T.DoubleSide, alphaTest: .5 }), 'folha', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute vec4 aNormal; attribute float aLado, aOrdem; varying vec2 vUvF; varying float vAo;' + VENTO + LOD], ...normal('aNormal.xyz'), ['begin_vertex', NO_MUNDO('float fl = folhasLod(metroPixel(instanceMatrix[3].xyz)); ' + FOLHA_V.replace('ESCALA', 'inversesqrt(fl) * (1. - smoothstep(fl - .06, fl, aOrdem * .94))') + ' vAo = aNormal.w;')]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nuniform sampler2D uFolhas; varying vec2 vUvF; varying float vAo;'], ['alphamap_fragment', FOLHA_F + ' diffuseColor.rgb *= mix(.5, 1.45, tx.r) * mix(.4, 1.1, vAo);'], reta, ['lights_fragment_end', '#include <lights_fragment_end>\n' + SOL.replace('TRANS', '(.35 + .65 * vAo)')]]);
  });
  const mSombra = faz(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide, alphaTest: .5 }), 'sombra', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute vec4 aNormal; attribute float aLado; varying vec2 vUvF;' + VENTO + LOD], ['begin_vertex', NO_MUNDO(FOLHA_V.replace('ESCALA', '1.32'))]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nuniform sampler2D uFolhas; varying vec2 vUvF;'], ['alphamap_fragment', FOLHA_F]]);
  });
  const mFronde = faz(new T.MeshLambertMaterial({ side: T.DoubleSide }), 'fronde', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute vec4 aNormal; varying float vAo;' + VENTO], ...normal('aNormal.xyz'), ['begin_vertex', NO_MUNDO('w += ventoVeg(w) * pesoVeg(w.y) * .8; w.y += sin(uTempo * 3.3 + aNormal.w * 30.) * .06 * position.y; vAo = .55 + position.y * .6;')]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nvarying float vAo;'], ['color_fragment', '#include <color_fragment>\n diffuseColor.rgb *= vAo;'], reta, ['lights_fragment_end', '#include <lights_fragment_end>\n' + SOL.replace('TRANS', '.8')]]);
  });
  const mGrama = faz(new T.MeshLambertMaterial({ side: T.DoubleSide }), 'grama', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute float aOrdem; attribute vec2 aFio; varying float vH;' + VENTO + LOD], ...normal('normalize(vec3(aFio.x * .5, 1.6, aFio.y * .5))'),
      ['begin_vertex', NO_MUNDO(`vec3 c = instanceMatrix[3].xyz; float mp = metroPixel(c), k = fatorLod(mp), some = smoothstep(aOrdem - .12, aOrdem + .02, k * 1.12 - .12), h = position.y; vH = h;
        float larg = max(1. + smoothstep(.03, .1, mp), inversesqrt(max(k, .35))); w = c + (w - c) * vec3(larg, some, larg); float alto = length(instanceMatrix[1].xyz) * some;
        w += ventoVeg(c) * h * h * alto * .75; vec2 q = w.xz - uEu.xz; float d = length(q), pisa = (1. - smoothstep(.15, .75, d)) * step(abs(uEu.y - c.y), 1.2); w.xz += q / max(d, .05) * pisa * h * .2; w.y -= pisa * h * alto * .72; if (some < .02) w = c - vec3(0., .5, 0.);`)]]);
    troca(s, 'fragmentShader', [['common', '#include <common>\nvarying float vH;'], ['color_fragment', '#include <color_fragment>\n diffuseColor.rgb *= mix(.52, 1.28, vH);'], reta, ['lights_fragment_end', '#include <lights_fragment_end>\n' + SOL.replace('TRANS', '(.6 * vH)')]]);
  });
  const chaoV = `vec3 c = instanceMatrix[3].xyz; float some = smoothstep(aOrdem - .15, aOrdem + .02, (1. - smoothstep(uVeg.x * 1.67, uVeg.y, metroPixel(c))) * 1.17 - .15); w = c + (w - c) * some;`;
  const mChao = faz(new T.MeshLambertMaterial({ side: T.DoubleSide, alphaTest: .5, map: texturaChao(T) }), 'chao', s => {
    troca(s, 'vertexShader', [['common', '#include <common>\nattribute float aOrdem; attribute float aLado;' + VENTO + LOD], ...normal('vec3(0., 1., 0.)'), ['uv_vertex', '#include <uv_vertex>\n vMapUv = vec2((uv.x + aLado) * .25, uv.y);'], ['begin_vertex', NO_MUNDO(chaoV + ' if (aLado < 1.5) { w += ventoVeg(c) * .1; vec2 q = w.xz - uEu.xz; w.y -= (1. - smoothstep(.15, .7, length(q))) * step(abs(uEu.y - c.y), 1.2) * .12; }')]]);
    troca(s, 'fragmentShader', [reta]);
  });
  const mPedra = faz(new T.MeshLambertMaterial({ flatShading: true }), 'pedra', s => { troca(s, 'vertexShader', [['common', '#include <common>\nattribute float aOrdem;' + VENTO + LOD], ['begin_vertex', NO_MUNDO(chaoV)]]); });
  const mMiolo = faz(new T.MeshLambertMaterial({ vertexColors: true }), 'miolo', s => { troca(s, 'vertexShader', [['common', '#include <common>\n' + VENTO], ['begin_vertex', '#include <begin_vertex>\n transformed += ventoVeg(transformed) * pesoVeg(transformed.y);']]); });
  // As folhas originais das palmeiras escurecem e balançam junto com os folíolos. Com a qualidade em 0 ficam como eram
  function miolos() {
    for (const c of FRONDES) {
      const m = F.materiais.get(c); if (!m || m.onBeforeCompile.veg) continue; const antes = m.onBeforeCompile, id = m.customProgramCacheKey();
      const f = function (s, r) {
        antes.call(this, s, r); F.injeta(s); if (s.vertexShader.includes('ventoVeg(')) return; const v = VENTO.replace(/uniform (\w+) (\w+);/g, (t, tipo, n) => new RegExp(`uniform\\s+\\w+\\s+${n}\\s*;`).test(s.vertexShader) ? '' : t);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + v).replace('#include <begin_vertex>', `#include <begin_vertex>\n if (uNivel > .5) transformed += ventoVeg(transformed) * pesoVeg(transformed.y) * .8;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + (/uniform\s+float\s+uNivel\s*;/.test(s.fragmentShader) ? '' : 'uniform float uNivel;')).replace('#include <color_fragment>', `#include <color_fragment>\n diffuseColor.rgb *= uNivel > 1.5 ? .6 : uNivel > .5 ? .7 : 1.;`);
      };
      f.veg = true; m.onBeforeCompile = f; m.customProgramCacheKey = () => id + '|veg'; m.needsUpdate = true;
    }
  }

  /* ---------- Malhas ---------- */
  const G = formas(T), faixa = (m, i) => { const f = m.geometry.userData.faixas[i]; m.geometry.setDrawRange(f[0], f[1]); };
  const poe = m => { m.receiveShadow = true; m.raycast = () => { }; grupo.add(m); feitas.push(m); return m; };
  // Os arrays já chegam prontos do Worker. InstancedMesh nasce vazia, porque o construtor preencheria cada matriz à toa
  const malhas = (base, mat, blocos, ajeita) => blocos.map(({ n, m, c, a, esfera: e, caixa }) => {
    const g = new T.BufferGeometry(); for (const k in base.attributes) g.setAttribute(k, base.attributes[k]); g.setIndex(base.index); g.userData.faixas = base.userData.faixas; if (g.userData.faixas) g.setDrawRange(...g.userData.faixas[0]); for (const k in a) g.setAttribute(k, new T.InstancedBufferAttribute(a[k], a[k].length / n));
    const im = new T.InstancedMesh(g, mat, 0); im.instanceMatrix = new T.InstancedBufferAttribute(m, 16); im.instanceColor = new T.InstancedBufferAttribute(c, 3); im.count = im.userData.total = n; im.boundingSphere = new T.Sphere(new T.Vector3(e[0], e[1], e[2]), e[3] + .6);
    im.userData.caixa = new T.Box3(new T.Vector3(caixa[0], caixa[1], caixa[2]), new T.Vector3(caixa[3], caixa[4], caixa[5])).expandByScalar(.4); im.matrixAutoUpdate = false; ajeita?.(im); return poe(im);
  });
  function arma(r) {
    // O miolo é a copa original, menor e escura. A original sai da vista por camada, e não por `visible`, para continuar no GLB
    for (const miolo of r.miolos) {
      const g = new T.BufferGeometry();
      for (const k in miolo) g.setAttribute(k, new T.BufferAttribute(miolo[k], 3));
      g.computeBoundingBox(); g.boundingBox.expandByScalar(.6);
      g.computeBoundingSphere(); g.boundingSphere.radius += .6;
      poe(new T.Mesh(g, mMiolo)).castShadow = true;
    }
    folhas = malhas(G.folha, mFolha, r.folhas, m => {
      let n = 0, d = 0; m.castShadow = true; m.customDepthMaterial = mSombra;
      m.onBeforeShadow = () => { n = m.count; d = m.geometry.drawRange.start; m.count = Math.ceil(m.userData.total * .55); faixa(m, 1); }; m.onAfterShadow = () => { m.count = n; faixa(m, d ? 1 : 0); };
    }); malhas(G.fronde, mFronde, r.frondes); grama = [...malhas(G.grama, mGrama, r.grama), ...malhas(G.chao, mChao, r.chao), ...malhas(G.pedra, mPedra, r.pedras)];
  }
  // O que a conta precisa da cena, só em números. Da planta, a malha inteira; do chão, a base, os muros e a rua
  const colhe = v => ({
    v, codigo: S.e.codigo, troncos: S.solidos.filter(s => s.que === 'arvore').slice(0, Q.arvores.length + Q.ruaArvores.length).map(s => s.d),
    plantas: plantas.children.filter(o => o.isMesh && [...COPAS, ...FRONDES].includes(nomeDe(o))).map(o => ({ nome: nomeDe(o), pos: o.geometry.attributes.position.array }))
  }), colheChao = () => ({
    base: Q.base, construcoes: [...Q.predios, ...Q.baixos].map(({ c, p }) => c ? { c } : { p }), solidos: S.solidos.map(({ t, d }) => ({ t, d })),
    terreno: S.fixos.slice(0, 4).flatMap((g, i) => { const l = []; if (i !== 2) g.traverse(o => { if (o.isMesh) l.push({ verde: i ? '' : nomeDe(o), pos: o.geometry.attributes.position.array, idx: o.geometry.index?.array }); }); return l; })
  });

  function limpa() { for (const m of feitas) { grupo.remove(m); for (const k of ['position', 'normal', 'uv', 'aFio']) m.geometry.deleteAttribute(k); m.geometry.setIndex(null); m.geometry.dispose(); m.dispose?.(); } feitas = []; grama = []; folhas = []; }
  const pede = D => Promise.all([trabalha('vegetacao', { ...D, parte: 'folhas', cercas: Q.cercas }), trabalha('vegetacao', { ...D, ...colheChao(), parte: 'chao' })]).then(l => Object.assign({}, ...l));
  const busca = v => pedido?.chave === S.fixos && pedido.v === v ? pedido : pedido = { chave: S.fixos, v, r: pede(colhe(v)) }, querPlantas = () => plantas = S.fixos.find(g => g.name === 'plantas');
  const escolhida = () => { const { nivel, vegetacao } = F.predef || !F.comeca ? { nivel: F.nivel, ...F.q } : F.comeca; return [nivel, nivel < 2 ? 0 : vegetacao ?? 2]; };      // antes do primeiro nivel(), vale a qualidade que vem aí
  // Na abertura, a grama da qualidade alta é calculada antes de cenario.js pôr os sólidos dele, e a das outras depois, no primeiro nivel()
  const adianta = v => v === 2;
  // Refaz só se a cena ou a qualidade mudou. Até a conta chegar, F.segura mantém o último quadro na tela
  function monta() {
    const [n, v] = escolhida(); miolos(); uVeg.value.set(...[[.012, .11, 1.55, .035], [.014, .12, 1.24, .03], [.018, .15, 1, .035]][v]); for (const o of S.fixos.find(g => g.name === 'plantas')?.children || []) if (o.isMesh && COPAS.includes(nomeDe(o))) o.layers.mask = n ? 0 : 1;
    if (!n || chave === S.fixos && nivelFeito === v || !F.predef && !adianta(v)) return; chave = S.fixos; nivelFeito = v; if (!querPlantas()) { pedido = null; return limpa(); } const meu = busca(v);
    F.segura?.(meu.r.then(r => { if (pedido !== meu) return; pedido = null; limpa(); planos = undefined; arma(r); cortes();
      // A primeira lista de caixas pode ser anterior à resposta do Worker.
      F.modulos.visibilidade?.atualizaCaixas(); F.sombra(); return F.aquece?.(); }, x => { console.error('vegetação', x); if (pedido === meu) pedido = chave = null; }));
  }
  // As folhas são cortadas pelos mesmos planos que a cena usa nas árvores quando um prédio está aberto
  function cortes() {
    const o = plantas?.children.find(m => m.isMesh); if (!o) return; const p = o.material.clippingPlanes || null; if (p === planos) return; planos = p;
    for (const m of [mFolha, mSombra, mFronde, mMiolo]) { m.clippingPlanes = p; m.clipIntersection = o.material.clipIntersection; m.clipShadows = o.material.clipShadows; m.needsUpdate = true; }
  }
  if (F.comeca?.nivel && adianta(escolhida()[1]) && querPlantas()) busca(2);      // o Worker já vai adiantando enquanto os outros módulos montam
  return {
    refez: monta, nivel: monta, cortes,
    passo() {
      cortes(); const c = S.cam, H = S.canvas.clientHeight || 1; uAltura.value = H; const base = 2 / (c.projectionMatrix.elements[5] * H), campo = c.isPerspectiveCamera;
      const u = uVeg.value, perto = m => base * (campo ? Math.max(.1, m.userData.caixa.distanceToPoint(c.position)) : 1);
      for (const m of grama) { const mp = perto(m), f = m.geometry.userData.faixas, k = 1 - suave(f ? u.x : u.x * 1.67, u.y, mp); m.count = Math.min(m.userData.total, Math.ceil(m.userData.total * Math.max(0, k * 1.17 - .02))); m.visible = k > .01; if (f) faixa(m, mp > .007 || !nivelFeito ? 1 : 0); }
      for (const m of folhas) { const mp = perto(m); m.count = Math.min(m.userData.total, Math.ceil(m.userData.total * 1.07 * (1 - .5 * suave(u.w, u.w * 3, mp)))); faixa(m, mp > .02 || !nivelFeito ? 1 : 0); }
    }
  };
}

// Reflexos. Um plano por quadro (piscina, chão molhado ou piso liso), desenhado por uma câmera espelhada em meia resolução,
// e um cubo pequeno em volta de quem olha, para os vidros e os carros. Os materiais leem os dois por uniforms:
//   refLe(P, R, cone)   reflexo do plano no ponto P, na direção R; cone é a abertura do borrão (aspereza). O alfa diz o quanto vale.
//   refVolta(P, R, lod, c)   o que não é plano: o cubo, com correção de caixa, no lugar da cor de céu c.
//   refPeso             quanto do brilho do mapa de ambiente já foi trocado pelo reflexo neste ponto
// Entrar e sair do reflexo só muda uniforms: nenhum shader é recompilado. refPlano: altura, modo (1 piscina, 2 chão molhado, 3 piso), força.
import * as T from 'three';

const LEITURA = `\n#if defined( USE_FOG ) && ! defined( TEM_REFLEXO )
#define TEM_REFLEXO
uniform sampler2D refMapa; uniform mat4 refVP; uniform vec4 refArea, refTela; uniform vec3 refPlano; float refPeso = 0.;
// O alfa do mapa guarda a altura do que foi refletido: dá a distância até ele, que acerta o ponto lido e o borrão
vec4 refLe( vec3 P, vec3 R, float cone ) {
	R.y = max( R.y, .03 ); float y = P.y - refPlano.x; vec4 q = refVP * vec4( P + R * 1.5, 1. );
	float a = textureLod( refMapa, clamp( q.xy / q.w, refArea.xy, refArea.zw ), 2. ).a, L = clamp( ( 5. / max( a, .02 ) - 5. - y ) / R.y, .02, 150. );
	q = refVP * vec4( P + R * L, 1. ); vec2 u = q.xy / q.w; float px = refTela.z * cone * L / ( isOrthographic ? 1. : distance( P, cameraPosition ) + L ), lod = log2( max( 1., px ) ); vec3 c;
	if ( lod < .6 ) c = textureLod( refMapa, clamp( u, refArea.xy, refArea.zw ), lod ).rgb;
	else { c = vec3( 0. ); vec2 e = vec2( 0., px * 1.3 * refTela.y ); for ( int i = - 2; i <= 2; i ++ ) c += textureLod( refMapa, clamp( u + e * float( i ), refArea.xy, refArea.zw ), min( lod, 5. ) ).rgb * ( i == 0 ? .3 : abs( i ) == 1 ? .22 : .13 ); }
	return vec4( c, refPlano.z );
}
// Cubo de ambiente: o raio vai até a caixa em volta (as fachadas da rua) e a direção é vista do centro do cubo. Dois cubos, para a troca ser gradual.
uniform samplerCube refCubo0, refCubo1; uniform vec3 refMeio[2], refCaixa[4]; uniform vec2 refCubo;      // força, mistura entre os dois
vec3 refDir( vec3 P, vec3 R, int i ) { vec3 m = max( ( refCaixa[ i * 2 ] - P ) / R, ( refCaixa[ i * 2 + 1 ] - P ) / R ); return P + R * max( 0., min( m.x, min( m.y, m.z ) ) ) - refMeio[ i ]; }
vec3 refVolta( vec3 P, vec3 R, float lod, vec3 c ) {
	float k = refCubo.x * ( 1. - smoothstep( 18., 42., distance( P, refMeio[1] ) ) ); if ( k < .01 ) return c; R += ( 1. - step( vec3( 1e-4 ), abs( R ) ) ) * 1e-4;
	vec3 e = textureLod( refCubo1, refDir( P, R, 1 ), lod ).rgb; if ( refCubo.y < .999 ) e = mix( textureLod( refCubo0, refDir( P, R, 0 ), lod ).rgb, e, refCubo.y ); return mix( c, min( e, 4. ), k );
}
#endif
`;
// Piso liso dentro dos prédios, e o desconto do mapa de ambiente onde há reflexo
const PISO_LISO = `
#if defined( TEM_REFLEXO ) && defined( STANDARD )
	if ( refPlano.y > 2.5 && abs( vCeuP.y - refPlano.x ) < .03 ) {
		vec3 refN = transformNormalByInverseViewMatrix( normal, viewMatrix ), refV = isOrthographic ? - vec3( viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2] ) : normalize( vCeuP - cameraPosition );
		float refK = 1. - smoothstep( .3, .75, material.roughness );
		if ( refN.y > .95 && refK > .01 ) { vec4 c = refLe( vCeuP, reflect( refV, vec3( 0., 1., 0. ) ), material.roughness * material.roughness * .5 ); refK *= ( .05 + .6 * pow( 1. - max( - refV.y, 0. ), 4. ) ) * c.a; reflectedLight.indirectSpecular += c.rgb * refK; reflectedLight.indirectDiffuse *= 1. - refK; }
	}
	reflectedLight.indirectSpecular *= 1. - refPeso;
#endif
`;
const PREPARA = `
uniform sampler2D tCor, tProf; uniform vec4 uY, uW; uniform vec3 uCeu; uniform float uPlano, uOrto, uTeto; varying vec2 vUv;
void main() {
	ivec2 p = ivec2( gl_FragCoord.xy ); float d = texelFetch( tProf, p, 0 ).r; vec3 c = clamp( texelFetch( tCor, p, 0 ).rgb, 0., 4. ); vec4 n = vec4( vec3( vUv, d ) * 2. - 1., 1. );
	float h = max( 0., dot( uY, n ) / dot( uW, n ) - uPlano ), a = d > .99999 ? 0. : 5. / ( 5. + h ); if ( d > .99999 && uOrto > .5 ) c = uCeu; gl_FragColor = vec4( c, a );
}`;

export function cria(F) {
  const { S, u } = F, R = S.render, C = T.ShaderChunk, gl = R.getContext(); if (C.ceuPronto === undefined) return {};      // os trechos usam o que o módulo de céu declara
  if (!C.refPronto) { C.refPronto = ' '; C.fog_pars_fragment += LEITURA; C.lights_fragment_end += PISO_LISO; }
  const plano = new T.Vector3(0, 0, 0), area = new T.Vector4(0, 0, 1, 1), tela = new T.Vector4(), VP = new T.Matrix4(), refMapa = { value: null };
  Object.assign(u, { refMapa, refVP: { value: VP }, refArea: { value: area }, refTela: { value: tela }, refPlano: { value: plano }, refCubo0: { value: null }, refCubo1: { value: null }, refMeio: { value: [0, 0].map(() => new T.Vector3()) }, refCaixa: { value: [0, 0, 0, 0].map(() => new T.Vector3()) }, refCubo: { value: new T.Vector2(0, 1) } });
  const bruto = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType), generateMipmaps: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
  const mapa = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter });
  const M = new T.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0., 1. ); }', fragmentShader: PREPARA, depthTest: false, depthWrite: false, blending: T.NoBlending, toneMapped: false, uniforms: { tCor: { value: bruto.texture }, tProf: { value: bruto.depthTexture }, uY: { value: new T.Vector4() }, uW: { value: new T.Vector4() }, uCeu: { value: new T.Color() }, uPlano: { value: 0 }, uOrto: { value: 0 } } });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), M), palco = new T.Scene(), olho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; palco.add(quad); palco.matrixWorldAutoUpdate = false;
  const cams = [new T.OrthographicCamera(), new T.PerspectiveCamera()]; for (const c of cams) { c.matrixAutoUpdate = c.matrixWorldAutoUpdate = false; }

  /* ---------- O que aparece na tela ---------- */
  const m4 = new T.Matrix4(), v4 = new T.Vector4(), q4 = new T.Vector4(), v = new T.Vector3(), tam = new T.Vector2();
  // Recorta um retângulo no plano y pela vista. Soma em `a` a área (fração da tela) e os limites.
  const LADOS = [p => p[2] - .05, p => p[2] + p[0], p => p[2] - p[0], p => p[2] + p[1], p => p[2] - p[1]];
  function cabe(l, a) {
    for (const f of LADOS) { const r = []; for (let i = 0; i < l.length; i++) { const p = l[i], q = l[(i + 1) % l.length], d = f(p), e = f(q); if (d >= 0) r.push(p); if (d >= 0 !== e >= 0) { const t = d / (d - e); r.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t]); } } l = r; if (l.length < 3) return; }
    let s = 0; l.forEach((p, i) => { const q = l[(i + 1) % l.length], x = p[0] / p[2], y = p[1] / p[2]; s += x * q[1] / q[2] - q[0] / q[2] * y; a.x0 = Math.min(a.x0, x); a.x1 = Math.max(a.x1, x); a.y0 = Math.min(a.y0, y); a.y1 = Math.max(a.y1, y); }); a.s += Math.abs(s) / 8;
  }
  const canto = (x, y, z) => { v4.set(x, y, z, 1).applyMatrix4(m4); return [v4.x, v4.y, v4.w]; }, nada = () => ({ s: 0, x0: 1, x1: -1, y0: 1, y1: -1 });
  const ret = (x0, z0, x1, z1, y, a, mundo) => cabe([[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => { if (mundo) { v.set(x, y, z).applyMatrix4(S.mundo.matrixWorld); return canto(v.x, y, v.z); } return canto(x, y, z); }), a);

  // Conta se algum ponto da água passou no teste de profundidade: atrás de um prédio, a piscina não pede reflexo
  let agua = null, consulta = null, pendente = false, vista = true;
  function vigia() {
    const m = F.grupo.children.find(o => o.name === 'agua')?.children.find(o => o.name === 'agua-piscinas'); if (!m || m === agua) return; agua = m; consulta = gl.createQuery(); let aberta = false;
    m.onBeforeRender = (r, c, cam) => { if (cam !== S.cam || pendente) return; gl.beginQuery(gl.ANY_SAMPLES_PASSED, consulta); aberta = true; }; m.onAfterRender = () => { if (aberta) { gl.endQuery(gl.ANY_SAMPLES_PASSED); aberta = false; pendente = true; } };
  }

  const TOPO = .327, piscinas = F.Q.piscinas.map(([a, b, c, d]) => [a, -d, c, -b]); let nivel = 0;
  function escolhe() {
    const cam = S.cam, D = S.dentro, J = F.jogo(), orto = !cam.isPerspectiveCamera; m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const mpp = orto ? (cam.top - cam.bottom) / cam.zoom / Math.max(1, S.canvas.clientHeight) : 0;
    if (D) { if (nivel < 2 || !D.aberto) return null; const y = D.h + (D.k ? .02 : .13), a = nada(), [x0, y0, x1, y1] = D.caixa; if (J && !orto) { const p = J.pos; ret(Math.max(x0, p.x - 12), Math.max(-y1, p.z - 12), Math.min(x1, p.x + 12), Math.min(-y0, p.z + 12), y, a); } else ret(x0, -y1, x1, -y0, y, a); return a.s > .01 ? { modo: 3, y, a } : null; }
    const p = nada(), e = cam.matrixWorld.elements; if (vista && agua?.visible !== false && mpp < .075) for (const q of piscinas) { if (!orto) { S.mundo.worldToLocal(v.set(e[12], 0, e[14])); if (Math.hypot(Math.max(q[0] - v.x, 0, v.x - q[2]), Math.max(q[1] - v.z, 0, v.z - q[3])) > 28) continue; } ret(...q, TOPO, p, true); }
    const g = nada(), mo = u.uMolhado.value; if (nivel > 1 && mo > .04 && mpp < .045) { const r = orto ? 400 : 60, x = orto ? 0 : e[12], z = orto ? 0 : e[14]; ret(x - r, z - r, x + r, z + r, 0, g); }
    const np = p.s > .0012 ? p.s * 6 : 0, ng = g.s * mo, antes = plano.y === 1 ? 1.4 : plano.y === 2 ? .7 : 1; if (!np && ng < .01) return null; return np * antes > ng ? { modo: 1, y: TOPO, a: p } : { modo: 2, y: 0, a: g };
  }

  /* ---------- Desenho ---------- */
  // Lista reduzida: sem água, partículas, grama, miudezas, chão visto por baixo nem malhas que já foram fundidas. Refeita de vez em quando, porque os prédios mudam.
  const fora = [], esconde = o => { if (o && o.visible) { o.visible = false; fora.push(o); } }, listas = [null, [], []]; let velha = 0;
  const MIUDEZA = /^cenario_(pare|palete|papelao|saco|lixeira|bueiro|placaRua|floreira|duto|varal|varalzinho|exaustor|parabolica|claraboia|antena|solar|caixadagua|jornal|grelha)$/, longe = o => !o.isMesh || !o.visible || o.boundingSphere?.center.y > 1e6;
  function separa() {
    const a = listas[1] = [], b = listas[2] = []; for (const g of S.mundo.children) if (g !== F.grupo && g.children.length && g.children.every(longe) && !g.children.some(o => o.children.length)) { a.push(g); b.push(g); }
    for (const g of F.grupo.children) {
      if (g.name === 'agua' || g.name === 'particulas') { a.push(g); b.push(g); } else if (g.name === 'vida') { a.push(g); b.push(g.children[1]); } else if (g.name === 'cenario') for (const l of [a, b]) l.push(g.children[0], ...g.children.filter(o => MIUDEZA.test(o.name)));
      else if (g.name === 'vegetacao') for (const l of [a, b]) l.push(...g.children.filter(m => /^fx-(grama|chao|pedra)/.test(m.material?.name)));
      else if (g.name === 'fundidos') for (const m of g.children) { const chao = m.name === 'fundido_terreno' && /_(0|1|2|3|7|11)$/.test(m.material.name); if (chao || m.name === 'fundido_rua') a.push(m); if (chao) b.push(m); }
    }
    for (const g of S.mundo.children) g.traverse(o => { if (o.name === 'portao') a.push(o); });
  }
  function tira(modo, orto) {
    const J = F.jogo(), G = F.grupo.children; esconde(S.marca); if (J?.p) esconde(J.p.fantasma); if (orto) esconde(G.find(o => o.name === 'ceu'));
    if (modo === 3) { for (const o of S.mundo.children) if (o !== F.grupo) esconde(o); for (const o of G) if (!o.isLight && o.type !== 'Object3D') esconde(o); return; }
    if (--velha < 0) { velha = 90; separa(); } listas[modo].forEach(esconde);
  }
  const E = new T.Matrix4(), V = new T.Matrix4(), P = new T.Matrix4(), inv = new T.Matrix4(), Cp = new T.Vector4(), ultima = new T.Matrix4(); let W = 0, H = 0, volta = 0, quando = 0, feito = false;
  function espelha(cena, { modo, y, a }) {
    const cam = S.cam, orto = !cam.isPerspectiveCamera, c = cams[orto ? 0 : 1]; R.getDrawingBufferSize(tam); const k = Math.max(2, tam.x / 1280), w = Math.max(2, Math.ceil(tam.x / k)), h = Math.max(2, Math.ceil(tam.y / k)); if (w !== W || h !== H) { W = w; H = h; bruto.setSize(W, H); mapa.setSize(W, H); }
    // Câmera espelhada. O eixo x também troca de lado, para as faces continuarem voltadas para o lado certo; a imagem sai virada e refVP desvira.
    E.set(1, 0, 0, 0, 0, -1, 0, 2 * y, 0, 0, 1, 0, 0, 0, 0, 1); c.matrixWorld.multiplyMatrices(E, cam.matrixWorld).scale(v.set(-1, 1, 1)); V.copy(c.matrixWorld).invert(); c.matrixWorldInverse.copy(V); P.copy(cam.projectionMatrix); const e = P.elements; e[8] *= -1; e[12] *= -1;
    c.near = cam.near; c.far = cam.far; if (!orto) { const n = cam.near, f = c.far = modo === 3 ? 16 : 170; e[10] = -(f + n) / (f - n); e[14] = -2 * f * n / (f - n); }
    VP.multiplyMatrices(E.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1), P).multiply(V);
    // Plano de corte oblíquo: nada do que está abaixo do plano entra
    Cp.set(0, 1, 0, -y + .004).applyMatrix4(inv.copy(c.matrixWorld).transpose()); inv.copy(P).invert(); q4.copy(Cp).applyMatrix4(E.copy(inv).transpose()); q4.set(Math.sign(q4.x), Math.sign(q4.y), 1, 1).applyMatrix4(inv); Cp.multiplyScalar(2 / Cp.dot(q4)); e[2] = Cp.x - e[3]; e[6] = Cp.y - e[7]; e[10] = Cp.z - e[11]; e[14] = Cp.w - e[15];
    // Só o pedaço da tela em que o plano aparece, com folga para as ondas e o borrão, em pixels inteiros
    const fx = 24 / W, fy = 24 / H, X0 = Math.max(0, Math.floor((.5 - a.x1 / 2 - fx) * W)), X1 = Math.min(W, Math.ceil((.5 - a.x0 / 2 + fx) * W)), Y0 = Math.max(0, Math.floor((a.y0 / 2 + .5 - fy) * H)), Y1 = Math.min(H, Math.ceil((a.y1 / 2 + .5 + fy * (modo === 1 ? 2 : 1)) * H)), L = X1 - X0, A = Y1 - Y0; if (L < 2 || A < 2) return false;
    E.set(W / L, 0, 0, (W - X0 - X1) / L, 0, H / A, 0, (H - Y0 - Y1) / A, 0, 0, 1, 0, 0, 0, 0, 1); c.projectionMatrix.multiplyMatrices(E, P); c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    for (const t of [bruto, mapa]) { t.viewport.set(X0, Y0, L, A); t.scissor.set(X0, Y0, L, A); t.scissorTest = true; }
    const alvo = R.getRenderTarget(), sm = R.shadowMap.needsUpdate, auto = cena.matrixWorldAutoUpdate, limpa = R.autoClear, modoAntes = plano.y; tira(modo, orto); R.shadowMap.needsUpdate = false; cena.matrixWorldAutoUpdate = false; R.autoClear = true; plano.y = 0;
    try {
      R.setRenderTarget(bruto); R.render(cena, c); const U = M.uniforms, m = inv.multiplyMatrices(c.matrixWorld, c.projectionMatrixInverse).elements; U.uY.value.set(m[1], m[5], m[9], m[13]); U.uW.value.set(m[3], m[7], m[11], m[15]); U.uPlano.value = y; U.uOrto.value = orto ? 1 : 0;
      if (orto) { const t = Math.min(1, Math.max(0, cam.matrixWorld.elements[9] / .7)); U.uCeu.value.copy(u.uNevoaCor.value).lerp(u.uCeuCor.value, t * t * (3 - 2 * t)); }
      R.autoClear = false; R.setRenderTarget(mapa); R.render(palco, olho);
    } finally { plano.y = modoAntes; for (const o of fora) o.visible = true; fora.length = 0; R.shadowMap.needsUpdate = sm; cena.matrixWorldAutoUpdate = auto; R.autoClear = limpa; R.setRenderTarget(alvo); }
    area.set((X0 + 1) / W, (Y0 + 1) / H, (X1 - 1) / W, (Y1 - 1) / H); tela.set(1 / W, 1 / H, cam.projectionMatrix.elements[5] * H / 2, 0); refMapa.value = mapa.texture; plano.x = y; return true;
  }

  /* ---------- Cubo em volta de quem joga ---------- */
  // Uma face por vez, e só quando a pessoa andou ou a luz mudou. Enquanto um cubo é desenhado, os dois uniforms apontam para o outro: ler o que está sendo desenhado é erro no WebGL.
  const cubos = [0, 1].map(() => new T.WebGLCubeRenderTarget(256, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })), cubica = new T.CubeCamera(.3, 130, cubos[0]), foco = new T.Vector3(1e9, 0, 0), luzes = [9, 9, 9], caixa = new T.Box3(), caixas = [...F.Q.predios, ...F.Q.baixos].map(b => b.p || (b.c && [[b.c[0], b.c[1]], [b.c[2], b.c[3]], [b.c[0], b.c[3]], [b.c[2], b.c[1]]])).filter(Boolean); let face = -1, novo = 0, pausa = 0;
  // Fachadas mais próximas nos quatro lados
  function mede(p, a, b) {
    a.set(-40, 0, -40).add(p); b.set(40, 0, 40).add(p); a.y = 0; b.y = 26; for (const l of caixas) {
      caixa.makeEmpty(); for (const [x, y] of l) caixa.expandByPoint(v.set(x, 0, -y).applyMatrix4(S.mundo.matrixWorld)); const { min: m, max: M } = caixa;
      if (p.z > m.z - 4 && p.z < M.z + 4) { if (m.x > p.x) b.x = Math.min(b.x, m.x); else if (M.x < p.x) a.x = Math.max(a.x, M.x); } if (p.x > m.x - 4 && p.x < M.x + 4) { if (m.z > p.z) b.z = Math.min(b.z, m.z); else if (M.z < p.z) a.z = Math.max(a.z, M.z); }
    } for (const k of ['x', 'z']) { a[k] = Math.min(a[k], p[k] - 3); b[k] = Math.max(b[k], p[k] + 3); }
  }
  function volteia(cena) {
    const J = F.jogo(), k = u.refCubo.value, liga = J && !S.dentro; k.y = Math.min(1, k.y + dt * 1.6); if (!liga || !u.refCubo1.value) k.x = Math.max(0, k.x - dt * 3); else k.x = Math.min(1, k.x + dt * 3); if (!liga) { face = -1; return; }
    if (face < 0) { const agora = [F.hora, u.uMolhado.value, u.uNoite.value]; if (k.y < 1 || Math.hypot(J.pos.x - foco.x, J.pos.z - foco.z) < 5 && agora.every((x, i) => Math.abs(x - luzes[i]) < .12)) return; foco.copy(J.pos); agora.forEach((x, i) => { luzes[i] = x; }); face = 0; u.refCubo0.value = u.refCubo1.value; cubica.position.copy(foco); cubica.position.y += 2.4; cubica.updateMatrixWorld(); return; }
    if (++pausa % 3) return; const alvo = R.getRenderTarget(), sm = R.shadowMap.needsUpdate, auto = cena.matrixWorldAutoUpdate, limpa = R.autoClear, m = plano.y, c = cubica.children[face]; tira(2, false); esconde(J.p.g); R.shadowMap.needsUpdate = false; cena.matrixWorldAutoUpdate = false; R.autoClear = true; plano.y = 0;
    try { R.setRenderTarget(cubos[novo], face); R.render(cena, c); } finally { plano.y = m; for (const o of fora) o.visible = true; fora.length = 0; R.shadowMap.needsUpdate = sm; cena.matrixWorldAutoUpdate = auto; R.autoClear = limpa; R.setRenderTarget(alvo); }
    if (++face < 6) return; face = -1; const M = u.refMeio.value, X = u.refCaixa.value; M[0].copy(M[1]); X[0].copy(X[2]); X[1].copy(X[3]); M[1].copy(cubica.position); mede(M[1], X[2], X[3]); u.refCubo0.value = u.refCubo1.value; u.refCubo1.value = cubos[novo].texture; k.y = u.refCubo0.value ? 0 : 1; novo = 1 - novo;
  }

  let ativo = null, dentro = false, dt = .016, escala = 0, piso = null;
  // A projeção guardada (refVP) acompanha os passos entre atualizações.
  // Ao trocar de andar, girar ou dar zoom, o recorte precisa ser novo.
  function atualizaPiso(cam, agora) {
    const e = cam.matrixWorld.elements, l = ultima.elements, z = cam.projectionMatrix.elements[5];
    const andou = Math.hypot(e[12] - l[12], e[13] - l[13], e[14] - l[14]);
    if (piso !== S.dentro?.aberto || Math.abs(z - escala) > .025 * z || andou > .35) return true;
    return agora - quando >= (andou > .01 ? 60 : 200);
  }
  const antes = S.cena.onBeforeRender;
  S.cena.onBeforeRender = function (...x) {
    if (dentro) return; antes.apply(this, x); if (x.length < 4 || x[2] !== S.cam || !nivel || !F.q.pos || F.nivel < 2) return;      // 3 argumentos: é F.aquece, que só compila
    dentro = true; try {
      volteia(this);
      const quer = escolhe(), mesmo = quer && ativo && quer.modo === ativo.modo && quer.y === ativo.y; if (mesmo) ativo = quer; else if (plano.z <= 0 || !ativo) ativo = quer;
      // No máximo um quadro sim, outro não, e a cada 12 ms: refVP guarda de onde o reflexo foi visto, e a leitura acerta a diferença. Girando depressa, todo quadro.
      const e = S.cam.matrixWorld.elements, l = ultima.elements, girou = Math.abs(e[8] - l[8]) + Math.abs(e[9] - l[9]) + Math.abs(e[10] - l[10]) > .02; volta++;
      if (ativo && (quer || plano.z > 0)) {
        const agora = performance.now(), pisoMovel = F.movel && ativo.modo === 3 && S.cam.isOrthographicCamera;
        if (!feito || girou || (pisoMovel ? atualizaPiso(S.cam, agora) : volta > 1 && agora - quando > 12)) {
          feito = espelha(this, ativo); ultima.copy(S.cam.matrixWorld); volta = 0; quando = agora;
          escala = S.cam.projectionMatrix.elements[5]; piso = S.dentro?.aberto;
        }
        plano.y = feito ? ativo.modo : 0;
      } else { feito = false; piso = null; }
      const sobe = mesmo || ativo === quer && quer; plano.z = Math.min(1, Math.max(0, plano.z + (sobe && feito ? dt : -dt) * 4)); if (!plano.z && !sobe) { plano.y = 0; ativo = null; feito = false; }
    } finally { dentro = false; }
  };
  return {
    refez() { vigia(); velha = 0; },
    nivel(n) { nivel = n ? F.q.reflexos ?? 0 : 0; vigia(); if (nivel) return; plano.set(0, 0, 0); ativo = piso = null; feito = false; refMapa.value = null; bruto.dispose(); mapa.dispose(); W = H = 0; u.refCubo0.value = u.refCubo1.value = null; u.refCubo.value.set(0, 1); cubos.forEach(c => c.dispose()); face = -1; foco.x = 1e9; },
    passo(d) { dt = d; if (pendente && gl.getQueryParameter(consulta, gl.QUERY_RESULT_AVAILABLE)) { vista = !!gl.getQueryParameter(consulta, gl.QUERY_RESULT); pendente = false; } }
  };
}

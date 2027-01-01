// Sombras do sol e da lâmpada mais próxima, guardadas de um quadro para o outro. Só nas qualidades com F.q.sombra 1 ou 2; ceu.js usa e chama.
//
// PARADOS: tudo o que não se mexe é desenhado num mapa que fica guardado. Ele só é refeito quando o sol anda, quando o foco sai da célula ou quando
//   alguém chama F.sombra(). O mapa novo é desenhado aos poucos, num espaço à parte, e entra de uma vez com a matriz correspondente.
// MÓVEIS: o que se mexe é desenhado por cima de uma cópia do mapa guardado, e só os pedaços tocados são copiados de volta. São móveis:
//   o personagem, as portas e efeitos do jogo, as bolas, os portões, o grupo "vida" e qualquer objeto com userData.move === true.
//   Quem marcar um objeto com userData.move não precisa chamar F.sombra() quando ele anda. Marque a raiz do que se mexe, antes de pôr na cena.
//   As peças opacas de um móvel passam a projetar sombra sozinhas; userData.semSombra === true deixa uma peça de fora.
// Um atlas de profundidade guarda os três mapas que os shaders leem: o distante, o próximo e o da lâmpada. Um amostrador e um mapa por ponto deixam o shader leve de compilar.
// A comparação de profundidade é interpolada pelo hardware (PCF).
import * as T from 'three';

const { min, max, floor, ceil, abs } = Math;
export const SOMBRA = `
#if defined( USE_FOG ) && defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
	uniform highp sampler2DShadow ceuMapa;
	uniform mat4 ceuM[ 2 ], ceuMLamp; uniform vec4 ceuInfo[ 2 ], ceuLampInfo, ceuLugar; uniform float ceuTemPerto, ceuRaio;
	// O mapa próximo fica à direita do distante, acima da lâmpada.
	// Uma leitura PCF na Média, quatro na Alta. Mesmo filtro no reflexo.
	float ceuPCF( vec3 q, float raio ) {
		if ( raio == 0. ) return textureGrad( ceuMapa, q, vec2( 0. ), vec2( 0. ) );
		vec3 d = vec3( ceuLugar.xy * raio, 0. );
		return .25 * ( textureGrad( ceuMapa, q + d, vec2( 0. ), vec2( 0. ) )
			+ textureGrad( ceuMapa, q - d, vec2( 0. ), vec2( 0. ) )
			+ textureGrad( ceuMapa, q + vec3( d.x, -d.y, 0. ), vec2( 0. ), vec2( 0. ) )
			+ textureGrad( ceuMapa, q - vec3( d.x, -d.y, 0. ), vec2( 0. ), vec2( 0. ) ) );
	}
	float ceuFiltra( int i, vec4 P, vec4 F, out float borda ) {
		vec4 I = ceuInfo[ i ];
		vec3 q = ( ceuM[ i ] * ( P + F * I.y ) ).xyz;
		vec2 b = min( q.xy, 1. - q.xy );
		borda = smoothstep( 0., I.w, min( b.x, b.y ) );
		if ( borda <= 0. || q.z >= 1. || q.z <= 0. ) return 1.;
		#ifdef DOUBLE_SIDED
			q.z -= ( .05 + I.y * .25 ) / I.z;
		#else
			q.z -= ( .009 + I.y * .25 ) / I.z;
		#endif
		q.xy = ( vec2( i == 0 ? ceuLugar.z : 0., 0. ) + clamp( q.xy * I.x, vec2( 1.5 ), vec2( I.x - 1.5 ) ) ) * ceuLugar.xy;
		return ceuPCF( q, ceuRaio );
	}
	float ceuSombra( float nl ) {
		vec3 N = cross( dFdx( vCeuP ), dFdy( vCeuP ) );
		#ifdef STANDARD
			if ( nl <= 0. ) return 1.;
		#endif
		float n2 = dot( N, N );
		N = n2 > 0. ? N * inversesqrt( n2 ) : ceuLuz;
		float c = dot( N, ceuLuz );
		if ( c < 0. ) N = -N;
		vec4 P = vec4( vCeuP + N * .003, 1. ), F = vec4( N * .9 * sqrt( max( 0., 1. - c * c ) ), 0. );
		float perto = 1., peso = 0., borda;
		if ( ceuTemPerto > .5 ) perto = ceuFiltra( 0, P, F, peso );
		if ( peso >= 1. ) return perto;
		float longe = ceuFiltra( 1, P, F, borda );
		return mix( mix( 1., longe, borda ), perto, peso );
	}
	float ceuSombraLampada() {
		if ( ceuLampInfo.x <= 0. ) return 1.;
		vec4 p = ceuMLamp * vec4( vCeuP, 1. );
		if ( p.w <= 0. ) return 1.;
		vec3 q = p.xyz / p.w;
		vec2 b = min( q.xy, 1. - q.xy );
		float borda = min( b.x, b.y );
		if ( borda <= 0. || q.z >= 1. ) return 1.;
		q.xy = ( ceuLugar.zw + clamp( q.xy * 512., vec2( 1.5 ), vec2( 510.5 ) ) ) * ceuLugar.xy;
		q.z -= ceuLampInfo.w / p.w;
		return 1. - ceuLampInfo.x * smoothstep( 0., .1, borda ) * ( 1. - ceuPCF( q, ceuRaio ) );
	}
#endif`;

export function criaSombras(F) {
  const { S, u } = F, R = S.render, gl = R.getContext(), E = R.state, mapa = R.shadowMap, original = mapa.render, UM = new T.Vector2(1, 1), CIMA = new T.Vector3(0, 1, 0);
  const textura = () => ({ value: new T.Texture() }), m4 = () => new T.Matrix4(), v4 = () => new T.Vector4();
  Object.assign(u, { ceuMapa: textura(), ceuM: { value: [m4(), m4()] }, ceuMLamp: { value: m4() }, ceuInfo: { value: [v4(), v4()] }, ceuLampInfo: { value: v4() }, ceuTemPerto: { value: 0 }, ceuRaio: { value: 0 }, ceuLugar: { value: v4() } });
  let q = 0, G = null, P = null, L = null, versao = 0, obra = null, atual = 0, distante = 0, contexto = '', quer = null, conta = 0, tPerto = 0, tLonge = 0, mundo = m4(), moveis = [], raizes = new Set(), chaveMoveis = '', ligados = new Set(), vez = 0, tJunta = -1e9, vJunta = -1;

  /* ---------- Recursos ---------- */
  function faz(w, h, compara) {
    const t = gl.createTexture(), filtro = compara ? gl.LINEAR : gl.NEAREST; E.bindTexture(gl.TEXTURE_2D, t, gl.TEXTURE0); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT16, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filtro], [gl.TEXTURE_MAG_FILTER, filtro], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); if (compara) { gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL); }
    const f = gl.createFramebuffer(); E.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]);
    const rt = new T.WebGLRenderTarget(w, h); R.setRenderTargetFramebuffer(rt, f); return { t, f, rt, w, h };      // o three.js só amarra o framebuffer pronto, como faz com o de realidade virtual
  }
  const usa = (uniforme, x) => { const p = R.properties.get(uniforme.value); p.__webglTexture = x.t; p.__webglInit = true; };
  // est: onde o guardado é desenhado, na coluna col; no atlas, o mapa começa em (x, 0). alvo: 0 próximo, 1 distante
  const cascata = (est, tam, col, alvo) => ({ est, tam, col, alvo, x: alvo ? 0 : G.l, cam: new T.OrthographicCamera(-1, 1, 1, -1, 1, 460), M: m4(), info: v4(), frente: new T.Frustum(), dir: new T.Vector3(), foco: new T.Vector3(), r: 0, versao: -1, ok: false, cheio: false, sujos: [] });
  const tamanho = n => min((F.movel ? 1024 : 2048) * n, R.capabilities.maxTextureSize >> 1);
  function abre() {
    fecha(); const l = tamanho(q), p = l / 2, alvoAntes = R.getRenderTarget();
    G = { l, p, movel: F.movel, longeE: [faz(l, l), faz(l, l)], pertoE: faz(l, p), mapa: faz(l + p, l, true) };
    usa(u.ceuMapa, G.mapa); P = [0, 1].map(i => cascata(G.pertoE, p, i, 0)); L = [0, 1].map(i => cascata(G.longeE[i], l, 0, 1));
    u.ceuRaio.value = q === 1 ? 0 : .65;
    u.ceuTemPerto.value = 0; u.ceuLugar.value.set(1 / (l + p), 1 / l, l, p); u.ceuLampInfo.value.set(0, 0, 0, .0012); obra = null; contexto = ''; atual = distante = 0; R.setRenderTarget(alvoAntes);
  }
  function fecha() { if (!G) return; for (const x of [...G.longeE, G.pertoE, G.mapa]) { gl.deleteTexture(x.t); gl.deleteFramebuffer(x.f); R.properties.remove(x.rt); } R.properties.remove(u.ceuMapa.value); u.ceuMapa.value = new T.Texture(); G = P = L = null; E.unbindTexture(); }

  /* ---------- Desenho das peças no mapa, pelo próprio three.js: material de sombra, recorte das folhas, cortes e cópias valem como sempre ---------- */
  const TUDO = { intersectsObject: () => true }, janela = v4(), luz = { name: 'sombra', shadow: { autoUpdate: true, needsUpdate: true, mapSize: new T.Vector2(), map: null, camera: null, getFrameExtents: () => UM, getViewportCount: () => 1, getViewport: () => janela, getCamera() { return this.camera; }, updateMatrices() { }, getFrustum: () => TUDO } }, palco = { visible: true, layers: { test: () => false }, children: [] };
  function desenha(l, rt, cam, tam, x, y = 0) {
    if (!l.length) return; const s = luz.shadow, limpa = R.clear; s.map = rt; s.camera = cam; s.mapSize.set(tam, tam); s.needsUpdate = true; janela.set(x / tam, y / tam, 1, 1); palco.children = l; R.clear = () => { }; mapa.needsUpdate = true;
    try { original.call(mapa, [luz], palco, S.cam); } finally { R.clear = limpa; mapa.needsUpdate = false; palco.children = []; }
  }
  const ret = v4(); function apaga(d, tam, x, y = 0) { E.bindFramebuffer(gl.FRAMEBUFFER, d.f); E.buffers.depth.setMask(true); E.buffers.depth.setClear(1); E.setScissorTest(true); E.scissor(ret.set(x, y, tam, tam)); gl.clear(gl.DEPTH_BUFFER_BIT); E.setScissorTest(false); }
  // Os dois buffers têm profundidade D16. Copie os retângulos diretamente,
  // sem shader de tela nem consulta síncrona ao VAO. Devolva os dois alvos
  // no estado registrado pelo WebGLState do three.js.
  function copia(c, l) {
    E.bindFramebuffer(gl.FRAMEBUFFER, G.mapa.f);
    E.setScissorTest(false);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, c.est.f);
    const x = c.col * c.tam;
    try {
      for (const [a, b, d, e] of l) gl.blitFramebuffer(a + x, b, d + x, e, a + c.x, b, d + c.x, e, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    } finally { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, G.mapa.f); }
  }

  /* ---------- Quem se mexe ---------- */
  const opaca = o => o.isMesh && o.userData.semSombra !== true && !o.geometry.attributes.aVida && ![o.material].flat().some(m => m.transparent || m.isMeshBasicMaterial || m.isShaderMaterial || m.depthWrite === false);
  function junta() {
    // Não reter portas e efeitos de andares já desmontados.
    for (const o of ligados) o.castShadow = false; ligados.clear();
    const J = F.jogo(), vida = F.grupo.getObjectByName('vida'), l = [J?.p?.g, J?.camada, ...(J?.bolas || []).map(b => b.g), vida, ...S.fixos.flatMap(g => g.children.filter(o => o.userData.portao)), ...marcados].filter(Boolean); raizes = new Set(l); moveis = [];
    for (const r of raizes) r.traverse(o => { if (!o.isMesh || !(o.castShadow || opaca(o)) || o.userData.semSombra) return; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (!o.isSkinnedMesh && o.geometry.boundingSphere.radius < .04) return; if (!o.castShadow) { o.castShadow = true; ligados.add(o); } moveis.push({ o, r, ser: r === J?.p?.g && o.isSkinnedMesh ? J.p : null }); });
    // As manchas pintadas no chão viram só um contato discreto
    const m = vida?.children.find(o => o.isInstancedMesh && o.material.alphaMap); if (m) m.onBeforeRender = () => { if (q) m.material.opacity = .24 + .1 * u.uNoite.value; };
  }
  let marcados = []; const naCena = o => { while (o && o !== S.cena) { if (!o.visible) return false; o = o.parent; } return !!o; };
  const bola = new T.Sphere(), M = m4(), V = new T.Vector3();
  // Esferas que envolvem cada móvel, no mundo: [x, y, z, raio]
  function esferas(x) {
    const { o, ser } = x, l = x.l ||= []; if (ser) { const p = ser.g.position; l.length = 1; l[0] = [p.x, p.y + .9, p.z, ser.deitado ? 2.2 : 1.35]; return l; }
    const s = o.geometry.boundingSphere; if (o.isInstancedMesh) {
      // As portas só mudam ao abrir, fechar ou acompanhar uma parede.
      if (o.pecas && x.versao === o.instanceMatrix.version && l.length === o.count) return l;
      x.versao = o.instanceMatrix.version;
      l.length = o.count; for (let i = 0; i < o.count; i++) { M.fromArray(o.instanceMatrix.array, i * 16).premultiply(o.matrixWorld); bola.copy(s).applyMatrix4(M); l[i] = [bola.center.x, bola.center.y, bola.center.z, bola.radius]; } return l; }
    bola.copy(s).applyMatrix4(o.matrixWorld); l.length = 1; l[0] = [bola.center.x, bola.center.y, bola.center.z, o.isSkinnedMesh ? max(2, bola.radius) : bola.radius]; return l;
  }
  function soma(l, a, b, c, d) { for (let i = 0; i < l.length; i++) { const r = l[i]; if (a <= r[2] && c >= r[0] && b <= r[3] && d >= r[1]) { l.splice(i, 1); return soma(l, min(a, r[0]), min(b, r[1]), max(c, r[2]), max(d, r[3])); } } l.push([a, b, c, d]); }
  function poeMoveis(c) {
    // Portas paradas já estão no atlas. Só restauramos a região delas
    // quando o lote muda. Ao limpar uma região sob o personagem, as portas
    // são redesenhadas junto com ele para restaurar as sobreposições.
    const portas = [];
    for (const x of moveis) if (x.o.pecas && x.vivo) portas.push(x.o.id, x.versao, x.o.count);
    const mudou = c.cheio || c.portas?.length !== portas.length || portas.some((v, i) => c.portas[i] !== v);
    const novas = [], novos = [], l = [], t = c.tam, e = c.M.elements;
    for (const x of moveis) {
      if (!x.vivo) continue;
      const porta = !!x.o.pecas;
      if (porta && !mudou) { l.push(x.o); continue; }
      let entra = false; for (const [X, Y, Z, r] of x.l) { const a = (e[0] * X + e[4] * Y + e[8] * Z + e[12]) * t, b = (e[1] * X + e[5] * Y + e[9] * Z + e[13]) * t, k = r / c.info.y + 2, x0 = max(0, floor((a - k) / 32) * 32), y0 = max(0, floor((b - k) / 32) * 32), x1 = min(t, ceil((a + k) / 32) * 32), y1 = min(t, ceil((b + k) / 32) * 32); if (x0 >= x1 || y0 >= y1) continue; entra = true; soma(porta ? novas : novos, x0, y0, x1, y1); }
      if (entra) l.push(x.o);
    }
    const mexe = c.cheio ? [[0, 0, t, t]] : c.sujos.map(r => [...r]);
    if (!c.cheio) {
      for (const r of novos) soma(mexe, ...r);
      if (mudou) for (const r of [...(c.regioes || []), ...novas]) soma(mexe, ...r);
    }
    if (mudou) { c.portas = portas; c.regioes = novas; }
    if (!mexe.length) return;
    c.cheio = false; c.sujos = novos;
    copia(c, mexe);
    desenha(l, G.mapa.rt, c.cam, t, c.x);
  }

  /* ---------- Mapa guardado: pedido, obra aos poucos e troca ---------- */
  const X = new T.Vector3(), Y = new T.Vector3(), K = new T.Vector3();
  function mira(c, { dir, foco, r, prof }) {
    // O centro cai num texel inteiro, visto da luz: com o sol parado, o mapa novo sai igual ao antigo
    const passo = 2 * r / c.tam; X.crossVectors(CIMA, dir).normalize(); Y.crossVectors(dir, X); const a = foco.dot(X), b = foco.dot(Y); K.copy(foco).addScaledVector(X, Math.round(a / passo) * passo - a).addScaledVector(Y, Math.round(b / passo) * passo - b);
    c.dir.copy(dir); c.foco.copy(foco); c.r = r; const k = c.cam; k.left = k.bottom = -r; k.right = k.top = r; k.near = 1; k.far = prof; k.position.copy(K).addScaledVector(dir, (prof + 1) / 2); k.lookAt(K); k.updateMatrixWorld(true); k.updateProjectionMatrix();
    M.multiplyMatrices(k.projectionMatrix, k.matrixWorldInverse); c.frente.setFromProjectionMatrix(M); c.M.makeScale(.5, .5, .5).setPosition(.5, .5, .5).multiply(M); c.info.set(c.tam, passo, prof - 1, .1);
  }
  const peso = o => { const g = o.geometry; return (g.index ? g.index.count : g.attributes.position?.count || 0) / 3 * (o.isInstancedMesh ? o.instanceMatrix.count : 1); };
  function comeca(c, pedido) {
    const agora = performance.now(), fila = []; if (vJunta !== versao || agora - tJunta > 2000) { vJunta = versao; tJunta = agora; const l = []; S.cena.traverseVisible(o => { if (o.userData.move === true) l.push(o); }); marcados = l; junta(); }
    mira(c, pedido); c.versao = versao; c.ok = false; apaga(c.est, c.tam, c.col * c.tam);
    // Uma peça entra com tudo o que tem dentro. Os móveis ficam de fora
    const anda = o => { if (!o.visible || raizes.has(o)) return; if (o.castShadow && o.isMesh && o.layers.test(S.cam.layers)) { if (!o.frustumCulled || o.children.length || c.frente.intersectsObject(o)) fila.push(o); return; } for (const f of o.children) anda(f); }; anda(S.cena); obra = { c, fila, i: 0 };
  }
  // Um trecho por quadro: para quando gasta o tempo ou os triângulos combinados
  function trabalha(tudo) {
    const { c, fila } = obra, ate = performance.now() + .7; let tri = 0; while (obra.i < fila.length) { const l = []; let n = 0; while (obra.i < fila.length && l.length < 10 && n < 15e4) { const o = fila[obra.i++]; if (naCena(o)) { l.push(o); n += peso(o); } } desenha(l, c.est.rt, c.cam, c.tam, c.col * c.tam); tri += n; if (!tudo && (tri > (q > 1 ? 4e5 : 2e5) || performance.now() > ate)) break; }
    if (obra.i < fila.length) return false; c.ok = c.cheio = true; c.sujos = []; obra = null; conta++; return true;
  }
  const longeDe = (c, p, giro, andar) => !c.ok || c.r !== p.r || c.versao !== versao || c.dir.distanceToSquared(p.dir) > giro * giro || c.foco.distanceTo(p.foco) > andar;
  // O mapa novo passa a valer: as matrizes trocam no mesmo quadro em que ele é copiado para o atlas
  function troca(c) { if (c.alvo) distante = L.indexOf(c); else atual = P.indexOf(c); u.ceuM.value[c.alvo].copy(c.M); u.ceuInfo.value[c.alvo].copy(c.info); }
  const ultimoPonto = new T.Vector3(Infinity, Infinity, Infinity);
  function efeitosEmMovimento(J) {
    // O halo de um abajur aceso é fixo e não projeta sombra.
    for (const e of J.efeitos.values()) if (e.i.acao !== 'luz') return true;
    return false;
  }
  function quadro() {
    const { perto, longe, chave } = quer, agora = performance.now();
    if (mapa.needsUpdate) { mapa.needsUpdate = false; versao++; } const A = mundo.elements, B = S.mundo.matrixWorld.elements; let girou = false; for (let i = 0; i < 16; i++) if (abs(A[i] - B[i]) > 1e-7) girou = true; if (girou) { mundo.copy(S.mundo.matrixWorld); versao++; }
    const faz = (c, p) => { comeca(c, p); trabalha(true); troca(c); };
    if (chave !== contexto || girou) {      // outro lugar: refaz tudo neste quadro
      contexto = chave; obra = null; if (perto) faz(P[atual ^ 1], perto); else P[0].ok = P[1].ok = false; faz(L[distante ^ 1], longe);
    } else {
      if (!obra) {
        const faltaP = perto && longeDe(P[atual], perto, .0015, perto.r * .17), faltaL = longeDe(L[distante], longe, perto ? .003 : .0015, longe.r * .3); if (faltaP && (!faltaL || (vez ^= 1))) comeca(P[atual ^ 1], perto); else if (faltaL) comeca(L[distante ^ 1], longe);
      }
      if (obra) { const c = obra.c; if (trabalha(false)) troca(c); }
    }
    const a = perto && P[atual].ok; u.ceuTemPerto.value = a ? 1 : 0;

    // O mapa próximo acompanha a ação e o distante tem um ritmo próprio.
    const J = F.jogo(), chaveM = `${J?.camada.children.length}|${J?.lotesPortas?.[0]?.id}|${J?.p?.item?.uuid}|${!!J}|${J?.bolas?.[0]?.g.id}`; if (chaveM !== chaveMoveis) { chaveMoveis = chaveM; junta(); } if (J) { J.p.chao.material.opacity = .5 + .3 * u.uNoite.value; }
    // Com um mapa só, preserve a sombra de contato enquanto o personagem
    // anda. Parado, a animação de repouso pode esperar até o próximo décimo.
    const interior = J?.lotesPortas && S.dentro?.k && !perto;
    const parado = interior && !J.tarefa && !J.sumido && !efeitosEmMovimento(J) &&
      ultimoPonto.distanceToSquared(J.pos) < .0001 && !J.lotesPortas.some(o => o.instanceMatrix.version !== o.versaoSombra);
    const intervalo = q > 1 ? 15 : 32;
    const distanteMs = perto ? 65 : parado ? 100 : intervalo;
    const jaP = perto && (agora - tPerto > intervalo || P[atual].cheio);
    const jaL = agora - tLonge > distanteMs || L[distante].cheio;
    if (!jaP && !jaL) return lampada.passo(J, false);
    for (const x of moveis) if (x.vivo = naCena(x.o) && !!(x.o.count ?? 1)) esferas(x);
    if (jaP) { tPerto = agora; if (a) poeMoveis(P[atual]); }
    if (jaL) {
      tLonge = agora; poeMoveis(L[distante]);
      if (interior) {
        ultimoPonto.copy(J.pos);
        for (const o of J.lotesPortas) o.versaoSombra = o.instanceMatrix.version;
      }
    }
    lampada.passo(J, perto ? jaP : jaL);
  }

  /* ---------- Lâmpada mais próxima do personagem, só com os móveis ---------- */
  const lampada = {
    cam: new T.PerspectiveCamera(60, 1, .15, 24),
    passo(J, ja) {
      const I = u.ceuLampInfo.value, l = S.luzes, a = l[0]; if (!J || J.sumido || !a.intensity || u.uNoite.value < .3 && !S.dentro) { I.x = 0; return; } const p = J.pos, d = a.position.distanceTo(p), d2 = l[1].intensity ? l[1].position.distanceTo(p) : 99;
      // Some quando outra lâmpada fica tão perto quanto esta, para a sombra não pular de uma para a outra
      I.x = .9 * min(1, max(0, (d2 - d) / 1.2)) * min(1, max(0, (a.distance - d) / 4)); if (I.x <= 0 || !ja && G.lampadaOk) return;
      const c = this.cam; c.position.copy(a.position); V.copy(p); V.y += .8; c.up.set(.01, .02, 1); c.fov = min(110, 2 * Math.atan(3.2 / max(1.2, a.position.distanceTo(V))) * 180 / Math.PI); c.far = a.distance + 2; c.lookAt(V); c.updateMatrixWorld(true); c.updateProjectionMatrix();
      M.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); u.ceuMLamp.value.makeScale(.5, .5, .5).setPosition(.5, .5, .5).multiply(M); apaga(G.mapa, 512, G.l, G.p); G.lampadaOk = true;
      const perto = moveis.filter(x => x.vivo && x.l.some(([X, Y, Z, r]) => Math.hypot(X - p.x, Y - p.y, Z - p.z) < 5 + r)).map(x => x.o); desenha(perto, G.mapa.rt, c, 512, G.l, G.p);
    }
  };

  mapa.render = (luzes, cena, cam) => { if (!q) return original.call(mapa, luzes, cena, cam); if (cam !== S.cam || cena !== S.cena || !quer || !luzes.length) return; const alvo = R.getRenderTarget(), face = R.getActiveCubeFace(), nivel = R.getActiveMipmapLevel(); try { quadro(); } finally { R.setRenderTarget(alvo, face, nivel); } };
  return {
    // perto e longe: { dir, foco, r, prof }; perto pode ser nulo. chave: muda quando o lugar é outro
    pede(x) { quer = x; },
    nivel(n) { if (n === q && (!n || G?.l === tamanho(n) && G.movel === F.movel)) return; q = n; if (q) { S.sol.shadow.map?.dispose(); S.sol.shadow.map = null; chaveMoveis = ''; abre(); } else { fecha(); for (const o of ligados) o.castShadow = false; ligados.clear(); moveis = []; quer = null; const J = F.jogo(); if (J) J.p.chao.material.opacity = 1; mapa.needsUpdate = true; } },
    estado: () => ({ mapa: G?.l || 0, leituras: !G ? 0 : q === 1 ? 1 : 4, refeitos: conta, versao, atual, distante, obra: !!obra, moveis: moveis.length })
  };
}

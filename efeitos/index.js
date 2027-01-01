// Efeitos visuais do quarteirão. Este arquivo só coordena; cada área fica em um módulo desta pasta.
//
// CONTRATO: cada módulo exporta `cria(F)`, que devolve um objeto com qualquer um destes métodos:
//   passo(dt, t)       a cada quadro, em segundos
//   refez()            os prédios ou materiais mudaram (sorteio, andares, cor, corte): reaplique o que depende deles
//   nivel(n)           a qualidade mudou: 0 desligado, 1 leve, 2 completo. Leia F.q aqui dentro (veja abaixo)
//   evento(nome, d)    recebe o que outros módulos avisam com F.emite(nome, d)
//   desenha()          só pos.js: desenha S.cena com S.cam na tela
// F.q são as opções do menu "Qualidade gráfica", sempre o mesmo objeto:
//   { sombra: 0..2, vegetacao: 0..2, pos: 0..2, vida: 0..2, reflexos: 0..2, resolucao: .5..1, auto: bool }
//   reflexos: 0 nada, 1 só piscina e ambiente (vidros e carros), 2 também chão molhado e piso liso. O plano espelhado precisa de pos 1 ou 2.
//   nivel(n) é chamado de novo a cada mudança em F.q, mesmo que n continue igual: compare com o que já está feito antes de refazer.
//   F.nivel sai das opções: 0 em Desligada, 1 quando tudo está no mínimo (Baixa), 2 no resto. Com pos 0, F.desenha não usa pos.js.
//   Resolução e auto são aplicados aqui, em F.escala. Fora do menu, mude por F.poeQualidade('media') ou F.poeQualidade({ sombra: 1 }).
//   Depois de nivel(n), todos os materiais da cena são recompilados se n, sombra, vegetacao, pos ou vida mudou. Reflexos só mexe em uniforms e não recompila.
// F.u são uniforms compartilhados POR REFERÊNCIA: todo material da página os recebe (basta declarar `uniform` no shader).
// Quem usa onBeforeCompile num material deve chamar F.injeta(shader) nele. Efeito em chunk global só vale com USE_FOG,
// porque o editor de interiores, que não tem névoa, usa o mesmo three.js.
// S.cam pode ser ortográfica ou de perspectiva, e pode trocar a qualquer momento. Um módulo que falha não derruba os outros.
import * as T from 'three';
import { cede } from './trabalho.js';

const ORDEM = ['ceu', 'materiais', 'vegetacao', 'agua', 'cenario', 'particulas', 'vida', 'som', 'reflexos', 'visibilidade', 'pos'];
const CHAVE = 'editor-visual-v1', $ = id => document.getElementById(id);
const el = (t, p = {}, ...f) => { const e = Object.assign(document.createElement(t), p); e.append(...f); return e; };
const PREDEF = {
  desligada: { sombra: 0, vegetacao: 0, pos: 0, vida: 0, reflexos: 0, resolucao: 1, auto: true },
  baixa: { sombra: 0, vegetacao: 0, pos: 0, vida: 0, reflexos: 0, resolucao: .75, auto: true },
  media: { sombra: 1, vegetacao: 1, pos: 1, vida: 1, reflexos: 1, resolucao: 1, auto: true },
  alta: { sombra: 1, vegetacao: 2, pos: 2, vida: 1, reflexos: 2, resolucao: 1, auto: true },
  maxima: { sombra: 2, vegetacao: 2, pos: 2, vida: 2, reflexos: 2, resolucao: 1, auto: true }
}, NOMES = { desligada: 'Desligada', baixa: 'Baixa', media: 'Média', alta: 'Alta', maxima: 'Máxima', personalizada: 'Personalizada' };
const ITENS = ['sombra', 'vegetacao', 'pos', 'vida', 'reflexos'], RECOMPILA = ITENS.slice(0, 4), VISUAL = ['desligada', 'baixa', 'maxima'], tem = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const v3 = (x, y, z) => ({ value: new T.Vector3(x, y, z) }), cor = c => ({ value: new T.Color(c) });

export async function inicia({ S, Q, materiais, anoitece, sombra, PISO }) {
  const url = new URLSearchParams(location.search), gl = S.render.getContext(), dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const lento = /swiftshader|llvmpipe|software|basic render/i.test(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : ''), celular = matchMedia('(pointer: coarse)').matches;
  let lido = {}; try { lido = JSON.parse(localStorage.getItem(CHAVE)); } catch { } if (!lido || typeof lido !== 'object') lido = {};
  const num = (v, a, b, p) => v !== null && v !== undefined && v !== '' && Number.isFinite(+v) ? Math.min(b, Math.max(a, +v)) : p;
  const valida = (q, base) => { const r = { ...base }; if (!q || typeof q !== 'object') return r; for (const k of ITENS) if ([0, 1, 2].includes(q[k])) r[k] = q[k]; if (Number.isFinite(q.resolucao)) r.resolucao = Math.min(1, Math.max(.5, q.resolucao)); if (typeof q.auto === 'boolean') r.auto = q.auto; return r; };
  // Só o que a pessoa escolheu é gravado, para o padrão poder mudar. O formato antigo era { nivel, ciclo }.
  const salvo = { ciclo: lido.ciclo !== false, fps: lido.fps === true };
  if (typeof lido.movel === 'boolean') salvo.movel = lido.movel;
  if (tem(PREDEF, lido.predef)) salvo.predef = lido.predef; else if (lido.predef === 'personalizada') { salvo.predef = lido.predef; /* gravado antes de existir a opção: vale a da predefinição com o mesmo pós */ const q = { ...lido.q }; if (!('reflexos' in q)) q.reflexos = q.pos; salvo.q = valida(q, PREDEF.maxima); } else if ([0, 1, 2].includes(lido.nivel)) salvo.predef = VISUAL[lido.nivel];
  const pedida = url.get('qualidade')?.toLowerCase(), visual = num(url.get('visual'), 0, 2, null), inicial = tem(PREDEF, pedida) ? pedida : visual !== null ? VISUAL[visual | 0] : salvo.predef || (lento ? 'desligada' : 'maxima');
  const F = {
    T, S, Q, PISO, materiais, sombra, calmo: matchMedia('(prefers-reduced-motion: reduce)').matches, celular,
    nivel: 2, predef: null, q: { ...PREDEF.maxima }, movel: salvo.movel ?? celular,
    hora: num(url.get('hora'), 0, 24, 17), ciclo: !url.has('hora') && salvo.ciclo, chuva: num(url.get('chuva'), 0, 1, 0), escala: 1,
    grupo: new T.Group(), modulos: {}, jogo: () => S.jogo ? window.jogo : null,
    u: {
      uTempo: { value: 0 }, uNoite: { value: 0 }, uSol: v3(.5, .5, .5), uSolCor: cor('#ffd9a8'), uCeuCor: cor('#9ec4e6'), uNevoaCor: cor('#d8dfe6'),
      uVento: { value: new T.Vector2(.8, .35) }, uNuvem: { value: .45 }, uChuva: { value: 0 }, uMolhado: { value: 0 }, uEu: v3(0, -99, 0), uNivel: { value: 2 }
    },
    injeta(shader) { for (const k in F.u) shader.uniforms[k] = F.u[k]; },
    emite(nome, d = {}) { for (const [k, m] of Object.entries(F.modulos)) chama(k, m, 'evento', nome, d); }
  };
  const chama = (k, m, f, ...a) => { if (!m[f] || m.quebrou) return; try { return m[f](...a); } catch (x) { m.quebrou = true; console.error('efeito ' + k, x); } };
  const todos = (f, ...a) => { for (const k in F.modulos) chama(k, F.modulos[k], f, ...a); };
  T.Material.prototype.onBeforeCompile = function (s) { F.injeta(s); };
  F.grupo.name = 'efeitos'; S.mundo.add(F.grupo); S.fx = F; window.fx = F;

  // A qualidade que vai valer, para os módulos já começarem por ela
  const comeco = inicial === 'personalizada' ? salvo.q : PREDEF[inicial]; F.comeca = { ...comeco, nivel: inicial === 'desligada' ? 0 : ITENS.some(k => comeco[k]) ? 2 : 1 };
  // Enquanto os módulos montam, a tela mostra a cena sem efeitos, uma vez só e já compilada
  const R = S.render, paralelo = !!gl.getExtension('KHR_parallel_shader_compile'), FALTA = {}, usados = new WeakSet(); let vista = null, ambiente = null;
  R.debug.checkShaderErrors = url.has('depura');      // conferir cada shader espera o driver e anula a compilação em paralelo
  if (paralelo) {
    naoEspera(); ambiente = new T.PMREMGenerator(R); apronta(seco(() => ambiente.fromScene(new T.Scene(), .02, .1, 50).dispose(), null)).catch(() => { });      // os shaders do mapa de ambiente, que ceu.js usa já no primeiro passo
    F.desenha = () => { vista ||= apronta(seco(() => R.render(S.cena, S.cam), [])).catch(() => { }).then(() => { const v = F.grupo.visible; F.grupo.visible = false; R.render(S.cena, S.cam); F.grupo.visible = v; }); };
  }
  const so = url.get('so')?.split(',');      // ?so=ceu,pos liga só esses módulos, para testar
  const prontos = await Promise.allSettled(ORDEM.map(k => so && !so.includes(k) ? null : import(`./${k}.js`)));
  // Um módulo por vez, devolvendo a página entre um e outro
  const respira = () => new Promise(f => setTimeout(f)); let pronto = false;
  for (const [i, k] of ORDEM.entries()) { const r = prontos[i]; if (r.status === 'rejected') { console.error('efeito ' + k, r.reason); continue; } if (r.value) try { F.modulos[k] = r.value.cria(F) || {}; } catch (x) { console.error('efeito ' + k, x); } await respira(); }
  await vista;

  const guarda = () => { try { localStorage.setItem(CHAVE, JSON.stringify(salvo)); } catch { } };
  let noite = null, antes = 0, voltas = 0, frio = false;      // frio: há shaders por compilar
  F.refez = () => { if (!pronto) return; todos('refez'); recomeca(2000); S.sujo = true; };
  // Aceita o nome de uma predefinição ou só as opções que mudam. Não grava: quem grava é o menu.
  F.poeQualidade = x => {
    const q = tem(PREDEF, x) ? PREDEF[x] : valida(x, F.q), velho = { ...F.q, nivel: F.nivel }, primeira = !F.predef;
    F.predef = tem(PREDEF, x) ? x : Object.keys(PREDEF).find(p => p !== 'desligada' && Object.keys(q).every(k => PREDEF[p][k] === q[k])) || 'personalizada';
    Object.assign(F.q, q); const n = F.nivel = F.predef === 'desligada' ? 0 : ITENS.some(k => q[k]) ? 2 : 1, refaz = primeira || velho.nivel !== n || RECOMPILA.some(k => velho[k] !== q[k]);
    F.escala = q.resolucao; F.u.uNivel.value = n; F.grupo.visible = n > 0; S.render.toneMapping = n && simples() ? T.NeutralToneMapping : T.NoToneMapping;
    todos('nivel', n); if (refaz) { noite = null; if (!n) { F.u.uChuva.value = F.u.uMolhado.value = 0; anoitece(!!S.noite); S.luz?.(); } S.cena.traverse(o => { for (const m of [o.material].flat()) if (m) m.needsUpdate = true; }); frio = true; }
    zeraMedida(); recomeca(2000); sombra(); mostra(); pinta();
  };
  F.poeNivel = n => F.poeQualidade(VISUAL[n]);
  const simples = () => F.nivel < 2 || !F.q.pos || !F.modulos.pos?.desenha || F.modulos.pos.quebrou;

  // Resolução adaptativa. Usa a mediana do intervalo entre quadros em janelas de 1 s; entre 18 e 22 ms não mexe.
  // Desce depois de duas janelas ruins e só sobe depois de várias boas. Se subir piora o quadro, a próxima tentativa demora o dobro.
  // Se nem a menor escala ajuda (o limite é o processador ou a tela), devolve a nitidez e espera cada vez mais para tentar de novo.
  let janela = [], desde = 0, espera = 0, ruins, bons, subida, subiu, descida, trava, demora, engasgos = 0, onde = [];
  const recomeca = (ms = 0) => { janela.length = 0; desde = 0; espera = Math.max(espera, performance.now() + ms); }, zeraMedida = () => { ruins = bons = trava = 0; subida = 4; subiu = -1e9; descida = null; demora = 180000; }; zeraMedida();
  const escala = (v, agora) => { F.escala = v; ruins = bons = 0; espera = agora + 1500; };
  function adapta(ms, agora) {
    const teto = F.q.resolucao, piso = Math.round(Math.max(.35, teto * .55) * 20) / 20; if (!F.q.auto) { F.escala = teto; return; }
    const D = S.dentro; if (onde[0] !== S.jogo || onde[1] !== D?.id || onde[2] !== D?.k || onde[3] !== S.cam) { onde = [S.jogo, D?.id, D?.k, S.cam]; zeraMedida(); return recomeca(2000); }
    if (document.hidden) return recomeca(1000);
    if (ms > 250) { if (++engasgos < 6) return recomeca(1000); } else engasgos = 0;      // um engasgo é carregamento; seis seguidos é lentidão mesmo
    if (agora < espera) return; desde ||= agora; janela.push(ms); if (agora - desde < 1000 || janela.length < 8) return;
    const m = janela.sort((a, b) => a - b)[janela.length >> 1]; janela.length = 0; desde = agora;
    if (m > 22) {
      bons = 0; if (++ruins < 2 || agora < trava) return; if (agora - subiu < 8000) { subida = Math.min(60, subida * 2); subiu = -1e9; }
      if (F.escala > piso) { descida ||= { escala: F.escala, m }; escala(Math.max(piso, Math.round(Math.min(F.escala - .05, Math.max(F.escala - .2, F.escala * Math.sqrt(18 / m))) * 20) / 20), agora); }
      else if (descida) { if (m > descida.m * .9) { escala(descida.escala, agora); trava = agora + demora; demora = Math.min(600000, demora * 2); } descida = null; }
    } else {
      ruins = 0; descida = null; if (m >= 18) bons = 0; else if (F.escala < teto && ++bons >= subida) { if (subiu > 0) subida = Math.max(4, subida / 2); subiu = agora; escala(Math.min(teto, Math.round((F.escala + .05) * 20) / 20), agora); }
    }
  }
  document.addEventListener('visibilitychange', () => { antes = 0; tFps = 0; recomeca(1000); });

  // Contador: quadros desenhados de verdade, duas vezes por segundo
  let tFps = 0, voltasFps = 0, feitos = 0; const fps = el('div', { id: 'fxfps', hidden: true }); fps.ariaHidden = 'true';
  // O painel mede só quadros desenhados. Não esperamos respostas da GPU.
  const tempos = [], msTexto = n => n == null ? '—' : n.toFixed(1).replace('.', ',') + ' ms';
  let ext, consulta, inicio, ultimo = 0, cpu = 0, amostras = 0, gpu = 0, medidas = 0, desenhou;
  function limpaMedidas() {
    if (consulta) gl.deleteQuery(consulta);
    consulta = null; tempos.length = 0; ultimo = cpu = gpu = amostras = medidas = 0;
  }
  document.addEventListener('visibilitychange', limpaMedidas);
  F.medeInicio = () => {
    if (fps.hidden || document.hidden) return;
    if (ext === undefined) ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (consulta && gl.getQueryParameter(consulta, gl.QUERY_RESULT_AVAILABLE)) {
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) { gpu += gl.getQueryParameter(consulta, gl.QUERY_RESULT) / 1e6; medidas++; }
      gl.deleteQuery(consulta); consulta = null;
    }
    inicio = performance.now(); desenhou = false;
  };
  F.medeFim = () => {
    if (fps.hidden || document.hidden || !desenhou) return;
    cpu += performance.now() - inicio; amostras++;
    if (ultimo) tempos.push({ t: inicio, ms: inicio - ultimo });
    ultimo = inicio;
  };
  function linhas(agora) {
    while (tempos.length && agora - tempos[0].t > 5000) tempos.shift();
    const l = tempos.map(x => x.ms).sort((a, b) => b - a), n = Math.ceil(l.length / 100);
    const baixo = l.length < 30 ? '—' : Math.round(1000 * n / l.slice(0, n).reduce((a, b) => a + b, 0));
    const texto = '1% low ' + baixo + ' FPS\nCPU ' + msTexto(amostras ? cpu / amostras : null) +
      ' · GPU ' + (ext ? msTexto(medidas ? gpu / medidas : null) : 'indisponível');
    cpu = amostras = gpu = medidas = 0;
    return texto;
  }
  const conta = agora => {
    if (!tFps || agora - tFps > 2000) { tFps = agora; voltasFps = feitos = 0; return; } voltasFps++; const d = agora - tFps; if (d < 500) return;
    F.fps = Math.round(feitos * 1000 / d); if (!fps.hidden) fps.textContent = feitos < voltasFps / 2 ? 'Parado' : `${F.fps} FPS · ${(d / feitos).toFixed(1).replace('.', ',')} ms · ${Math.round(F.escala * 100)}% · ${linhas(agora)}`; tFps = agora; voltasFps = feitos = 0;
  };
  // Botão Noite do jogo: pula para o anoitecer ou para o fim da tarde
  F.noite = v => { if (F.nivel) { F.hora = v ? 21 : 17; noite = v; mostra(); } };
  F.passo = agora => {
    if (!pronto) return;
    const ms = agora - (antes || agora - 16); antes = agora; conta(agora); if (!F.nivel) return; const dt = Math.min(.05, Math.max(.001, ms / 1000)), u = F.u;
    if (!F.calmo) u.uTempo.value += dt; if (F.ciclo && !F.calmo) F.hora = (F.hora + dt / 60) % 24;      // um dia dura 24 minutos
    const k = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
    u.uNoite.value = 1 - k(5, 6.8, F.hora) + k(18, 19.6, F.hora); u.uChuva.value += (F.chuva - u.uChuva.value) * Math.min(1, dt * .8); u.uMolhado.value += (F.chuva - u.uMolhado.value) * Math.min(1, dt * (F.chuva ? .35 : .05));
    const J = F.jogo(); if (J) u.uEu.value.copy(J.pos); else u.uEu.value.y = -99;
    const n = u.uNoite.value > .5; if (n !== noite) { noite = n; anoitece(n, true); }
    todos('passo', dt, u.uTempo.value); if (frio) { frio = false; F.aquece(); }
    adapta(ms, agora); if (++voltas % 30 === 0) mostra(); S.sujo = true;
  };
  // Segura o último quadro na tela até a promessa acabar, sem travar a página: shaders compilando, vegetação sendo calculada
  let aquecendo = null, compilando = null, denovo = false; const seguros = new Set(), dorme = ms => new Promise(f => setTimeout(f, ms));
  F.segura = p => { const q = Promise.race([Promise.resolve(p).catch(() => { }), dorme(10000)]).then(() => { seguros.delete(q); if (!seguros.size) { aquecendo = null; antes = 0; S.sujo = true; } }); seguros.add(q); return aquecendo = q; };
  // Quadro seco: percorre o quadro inteiro (sombras, cena e pós) como se fosse desenhar, mas para cada objeto logo depois de o three.js criar o programa.
  // Assim os shaders começam a compilar nas threads do driver com as luzes, os cortes e o alvo certos, e nada aparece na tela. mais: [material, objeto] fora da vista.
  // Devolve os programas que ainda não foram usados.
  function seco(desenha, mais) {
    const falta = () => { throw FALTA; }, um = R.renderBufferDirect, erros = R.debug.checkShaderErrors, sombraNova = R.shadowMap.needsUpdate, volta = R.getRenderTarget(), luzes = [], velhos = R.info.programs.map(p => [p, p.getUniforms]), gls = {};
    const poe = (n, f) => { gls[n] = Object.getOwnPropertyDescriptor(gl, n); gl[n] = f; };
    S.cena.traverse(o => { if (o.isLight && o.shadow) { luzes.push([o.shadow, o.shadow.needsUpdate]); o.shadow.needsUpdate = true; } });
    try {
      for (const [p] of velhos) p.getUniforms = falta; poe('getProgramInfoLog', falta); for (const n of ['clear', 'clearBufferfv', 'clearBufferiv', 'clearBufferuiv', 'clearBufferfi', 'blitFramebuffer', 'invalidateFramebuffer', 'drawElements', 'drawArrays', 'drawRangeElements', 'drawElementsInstanced', 'drawArraysInstanced']) poe(n, () => { });
      R.renderBufferDirect = (cam, cena, ...r) => { try { um(cam, cena, ...r); } catch (x) { if (x !== FALTA) throw x; } if (mais && cena === S.cena) { const l = mais; mais = null; for (const [m, o] of l) R.renderBufferDirect(cam, cena, o.geometry, m, o, null); } };
      R.debug.checkShaderErrors = R.shadowMap.needsUpdate = true; desenha();
    } finally {
      R.renderBufferDirect = um; R.debug.checkShaderErrors = erros; for (const [p, f] of velhos) p.getUniforms = f; for (const n in gls) if (gls[n]) Object.defineProperty(gl, n, gls[n]); else delete gl[n];
      for (const [l, v] of luzes) l.needsUpdate = v; R.shadowMap.needsUpdate = sombraNova; R.setRenderTarget(volta);
    }
    return R.info.programs.filter(p => !usados.has(p));
  }
  // Espera os programas ficarem prontos e lê os uniforms de cada um, alguns por vez: é a parte que só pode ser feita aqui
  async function apronta(l) {
    for (; l.some(p => p.program && !p.isReady());) await new Promise(f => setTimeout(f, 10)); let t = performance.now();
    for (const p of l) if (p.program && !usados.has(p)) { usados.add(p); p.getUniforms(); p.getAttributes(); if (performance.now() - t > 8) { await cede(); t = performance.now(); } }
  }
  // O que aparece sem passar pelo quadro seco não trava o desenho: o objeto entra alguns quadros depois, quando o shader dele ficar pronto
  function naoEspera() {
    const um = R.renderBufferDirect, le = gl.getProgramParameter; let pula = false; gl.getProgramParameter = (p, q) => { if (pula && q === gl.ACTIVE_UNIFORMS && !le.call(gl, p, 37297)) throw FALTA; return le.call(gl, p, q); };      // 37297: COMPLETION_STATUS_KHR
    R.renderBufferDirect = (cam, cena, ...r) => { pula = !cena || cena === S.cena; try { um(cam, cena, ...r); } catch (x) { if (x !== FALTA) throw x; S.sujo = true; if (!cena) queueMicrotask(() => { R.shadowMap.needsUpdate = true; }); } finally { pula = false; } };
  }
  const malhas = (raiz, f = () => true) => { const l = []; raiz.traverse(o => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) for (const m of [o.material].flat()) if (m && f(o, m)) l.push([m, o]); }); return l; };
  const compila = (mais = malhas({ traverse: f => S.cena.traverseVisible(f) }, o => o.layers.test(S.cam.layers))) => { F.modulos.vegetacao?.cortes?.(); return seco(() => { R.setRenderTarget(null); if (simples()) R.render(S.cena, S.cam); else F.modulos.pos.desenha(); }, mais); };
  F.aquece = () => {
    if (!F.nivel || !paralelo || !pronto) return Promise.resolve(); if (compilando) { denovo = true; return compilando; }
    compilando = F.segura((async () => { do { denovo = false; await apronta(compila()); } while (denovo); })().catch(x => console.error('efeito aquece', x)).finally(() => { compilando = null; })); return compilando;
  };
  // O mesmo, para algo que ainda não está à vista: o desenho continua, e quem chamou mostra quando a promessa termina
  F.aqueceFora = async raiz => {
    if (!F.nivel || !paralelo || !pronto) return;
    try {
      if (raiz === S.cena) return await Promise.race([apronta(compila(malhas(raiz))), dorme(6000)]);
      // Na r188, compila só o andar, mas com os cortes, as luzes e o espaço de cor do desenho final.
      const alvo = R.getRenderTarget(); let tarefa;
      try { R.setRenderTarget(simples() ? null : F.modulos.pos.alvoCena); tarefa = R.compileAsync(raiz, S.cam, S.cena); }
      finally { R.setRenderTarget(alvo); }
      await Promise.race([tarefa, dorme(6000)]);
    } catch (x) { console.error('efeito aquece', x); }
  };
  // Com a cena parada na tela, deixa pronto o que o jogo vai pedir: os módulos, o personagem e os shaders com corte. Um passo curto por vez, só com o navegador à toa.
  // Qualquer gesto adia o próximo passo, e entrar no jogo encerra. Os clones ficam guardados, porque o three.js apaga o programa que ninguém usa.
  let mexeu = 0; for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchmove']) addEventListener(e, () => { mexeu = performance.now(); }, { passive: true, capture: true });
  const ocioso = async () => { for (;;) { await new Promise(f => (window.requestIdleCallback || setTimeout)(f)); if (S.jogo) throw FALTA; if (pronto && F.nivel && !aquecendo && !document.hidden && !S.dentro && !$('quarteirao').hidden && !$('qjoga')?.disabled && performance.now() - mexeu > 1500) return; await dorme(500); } };
  async function adianta() {
    const extra = []; await dorme(1500); await ocioso(); await import('../jogo.js'); await ocioso(); if (navigator.userActivation?.hasBeenActive) (await import('../acoes.js')).esquenta(); await ocioso(); const { Personagem } = await import('../personagem.js'), p = await Personagem.cria(), { pele } = await import('./materiais.js');
    await ocioso(); pele(F, p.mats.pele); await apronta(compila(malhas(p.g))); extra.push(p);
    // [grupos, quantos planos de corte]: o que ainda está escondido (chuva, névoa, grama de longe), as ruas e muros, que abrem em dois planos, e as torres, em um. Os fundidos abrem dos dois jeitos
    const tem = new Set(), lista = [], de = n => F.grupo.children.filter(g => g.name === n), torres = [...S.predios.values()]; for (const [gs, n] of [[[F.grupo], 0], [[...S.fixos.slice(1), ...de('vegetacao'), ...de('fundidos')], 2], [[...torres, ...de('fundidos')], 1]]) for (const g of gs) g.traverse(o => { if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return; const m = o.userData.inteiro || o.material, k = m.uuid + o.castShadow + n; if (m.isMaterial && !tem.has(k)) { tem.add(k); lista.push([o, m, n]); } });
    for (let i = 0; i < lista.length; i += 8) {
      await ocioso(); const l = lista.slice(i, i + 8).map(([o, m, n]) => { if (!n) return [m, o, o.material]; const c = m.clone(); c.name = m.name; c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; c.clippingPlanes = Array.from({ length: n }, () => new T.Plane(new T.Vector3(0, -1, 0), 1e4)); c.clipIntersection = n > 1; c.clipShadows = n < 2; extra.push(c); return [c, o, o.material]; }), local = R.localClippingEnabled;
      let r; R.localClippingEnabled = true; for (const [c, o] of l) o.material = c; try { r = compila(l.map(([c, o]) => [c, o])); } finally { for (const [, o, m] of l) o.material = m; R.localClippingEnabled = local; } await apronta(r);
    }
    F.adiantado = extra;
  }
  // O jogo já preparou os cortes e o andar fora da cena. Entrar ou sair não exige compilar o bairro todo.
  let cara = ''; const passo = F.passo; F.passo = agora => { if (pronto && F.nivel) { const c = [!!S.jogo, !S.jogo && S.dentro?.id, S.cam.id, R.localClippingEnabled].join(); if (c !== cara) { cara = c; frio = true; chama('materiais', F.modulos.materiais || {}, 'passo', 1); } } passo(agora); };
  F.desenha = () => {
    if (!pronto || aquecendo) { S.sujo = true; return; }
    feitos++; desenhou = true;
    const medir = !fps.hidden && ext && !consulta && amostras % 6 === 0;
    if (medir) { consulta = gl.createQuery(); if (consulta) gl.beginQuery(ext.TIME_ELAPSED_EXT, consulta); }
    try {
      if (!simples()) {
        chama('pos', F.modulos.pos, 'desenha');
        if (!F.modulos.pos.quebrou) return;
        S.render.setRenderTarget(null); S.render.toneMapping = T.NeutralToneMapping;
      }
      S.render.render(S.cena, S.cam);
    } finally { if (medir && consulta) gl.endQuery(ext.TIME_ELAPSED_EXT); }
  };

  // Painel "Visual". Clique ou toque solta o foco, para as teclas voltarem ao jogo; pelo teclado (detail 0) o foco fica, para seguir navegando.
  const relogio = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`;
  const bot = (textContent, f, p = {}) => el('button', { type: 'button', textContent, onclick: e => { f(); if (e.detail) e.currentTarget.blur(); }, ...p });
  const grupo = (nome, ...f) => { const g = el('div', { className: 'seg', role: 'group' }, ...f); g.ariaLabel = nome; return g; };
  const hora = el('input', { type: 'range', id: 'fxhora', min: 0, max: 24, step: .1 }), sai = el('output', { id: 'fxrelogio' }), ciclo = bot('Tempo passa', () => { salvo.ciclo = F.ciclo = !F.ciclo; guarda(); mostra(); }, { id: 'fxciclo' }), chuva = bot('Chuva', () => { F.chuva = F.chuva ? 0 : 1; mostra(); }, { id: 'fxchuva' });
  const muda = x => { F.poeQualidade(x); salvo.predef = F.predef; if (F.predef === 'personalizada') salvo.q = { ...F.q }; else delete salvo.q; guarda(); };
  const pre = Object.keys(PREDEF).map(k => bot(NOMES[k], () => muda(k), { value: k })), qual = el('output', { id: 'fxqual' }), opcoes = [];
  const linha = (nome, k, l) => el('div', { className: 'fxo' }, el('span', { textContent: nome }), grupo(nome, ...l.map(([t, v]) => { const b = bot(t, () => muda({ [k]: v })); opcoes.push([b, k, v]); return b; })));
  const chave = (id, nome, f) => { const b = bot('', f, { id, className: 'fxc', role: 'switch' }); b.append(el('span', { textContent: nome }), el('i')); return b; }, tres = ['Baixa', 'Média', 'Alta'].map((t, i) => [t, i]);
  const auto = chave('fxauto', 'Resolução automática', () => muda({ auto: !F.q.auto })), mede = chave('fxmede', 'Mostrar FPS', () => { salvo.fps = !salvo.fps; limpaMedidas(); guarda(); pinta(); }); auto.title = 'Baixa a resolução sozinha quando o desenho fica lento';
  // Independente da resolução e da predefinição. A troca só recria os alvos afetados.
  const movel = chave('fxmovel', 'Otimizar para celular', () => {
    salvo.movel = F.movel = !F.movel;
    for (const k of ['ceu', 'pos']) if (F.modulos[k]) chama(k, F.modulos[k], 'nivel', F.nivel);
    limpaMedidas(); recomeca(1500); sombra(); S.sujo = true; guarda(); pinta();
  });
  movel.title = 'Usa FXAA sem MSAA extra, mapas de sombra menores e reaproveita o reflexo do piso';
  const ajustes = el('fieldset', { id: 'fxopcoes' }, linha('Resolução', 'resolucao', [['50%', .5], ['75%', .75], ['100%', 1]]), auto, movel, linha('Sombras', 'sombra', tres), linha('Vegetação', 'vegetacao', tres), linha('Pós-processamento', 'pos', [['Desligado', 0], ['Simples', 1], ['Completo', 2]]), linha('Partículas e vida', 'vida', tres), linha('Reflexos', 'reflexos', [['Desligado', 0], ['Simples', 1], ['Completo', 2]])); ajustes.ariaLabel = 'Opções de qualidade';
  const abre = el('button', { type: 'button', id: 'fxabre', textContent: 'Visual' }), caixa = el('section', { id: 'fxpainel', hidden: true }, el('div', { className: 'cab' }, el('h2', { textContent: 'Visual' }), bot('Fechar', () => mostraPainel(false), { id: 'fxfecha' })),
    el('label', { htmlFor: 'fxhora' }, 'Hora do dia ', sai), hora, el('div', { className: 'fxl' }, ciclo, chuva), el('div', { className: 'cab fxq' }, el('h3', { textContent: 'Qualidade gráfica' }), qual), grupo('Predefinição de qualidade', ...pre), ajustes, mede);
  caixa.ariaLabel = 'Visual'; abre.setAttribute('aria-controls', 'fxpainel'); abre.ariaExpanded = 'false'; qual.setAttribute('aria-live', 'polite');
  function mostra() { if (document.activeElement !== hora) hora.value = F.hora; sai.textContent = relogio(F.hora); ciclo.ariaPressed = String(F.ciclo); chuva.ariaPressed = String(F.chuva > 0); const b = $('jnoite'); if (b) b.textContent = S.noite ? 'Dia' : 'Noite'; }
  function pinta() { qual.textContent = NOMES[F.predef]; for (const b of pre) b.ariaPressed = String(b.value === F.predef); for (const [b, k, v] of opcoes) b.ariaPressed = String(F.q[k] === v); auto.ariaChecked = String(F.q.auto); movel.ariaChecked = String(F.movel); mede.ariaChecked = String(salvo.fps); ajustes.disabled = !F.nivel; ajustes.title = F.nivel ? '' : 'Escolha outra predefinição para ajustar'; fps.hidden = !salvo.fps; }
  function mostraPainel(v, teclado) { const dentro = caixa.contains(document.activeElement); caixa.hidden = !v; abre.ariaExpanded = String(v); if (v && teclado) hora.focus(); else if (!v && dentro) (S.jogo ? S.canvas : abre).focus({ preventScroll: true }); }
  abre.onclick = e => { mostraPainel(caixa.hidden, !e.detail); if (e.detail) abre.blur(); };
  let arrasta = false; hora.onpointerdown = () => { arrasta = true; }; hora.oninput = () => { F.hora = +hora.value % 24; mostra(); }; hora.onchange = () => { if (arrasta) hora.blur(); arrasta = false; };
  // O jogo usa Espaço e as letras: aqui o Espaço aperta o botão, e as letras saem da barra de hora
  caixa.onkeydown = abre.onkeydown = e => { if (e.code === 'Space' || e.code === 'Enter') e.stopPropagation(); else if (e.target === hora && /^Key/.test(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.stopPropagation(); hora.blur(); S.canvas.dispatchEvent(new KeyboardEvent('keydown', { code: e.code, key: e.key, bubbles: true })); } };
  addEventListener('keydown', e => { if (e.key === 'Escape' && !caixa.hidden && !$('quarteirao').hidden) { e.stopImmediatePropagation(); mostraPainel(false); } }, true);
  document.querySelector('#quarteirao .qcam').append(abre); $('qarea').append(caixa, fps);
  for (const k in F.modulos) { chama(k, F.modulos[k], 'refez'); await respira(); }
  pronto = true; F.poeQualidade(inicial === 'personalizada' ? salvo.q : inicial); if (paralelo && !so) adianta().catch(x => { if (x !== FALTA) console.warn('efeito adianta', x); }); return F;
}

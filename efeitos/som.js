// Paisagem sonora sintetizada. O contexto pertence ao módulo e os laços ao jogo atual.
import { som } from '../acoes.js';

export function cria(F) {
  const Contexto = window.AudioContext || window.webkitAudioContext;
  if (!Contexto) return {};
  let ac, saida, ruido, ambiente, proximo = 0, motor = 0, gesto = false;
  const vozes = new Set(), sorte = () => .9 + Math.random() * .2;
  const ativo = () => gesto && F.nivel && som.ligado && F.jogo();
  function acorda(e) {
    if (!e.isTrusted) return;
    gesto = true;
    if (ac?.state === 'suspended') ac.resume().catch(() => {});
  }
  for (const nome of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(nome, acorda, true);
  function desliga() {
    if (!saida) return;
    for (const v of vozes) { v.stop(); v.disconnect(); }
    vozes.clear(); saida.disconnect(); ambiente = saida = null; som.laco.delete(desliga);
  }
  function fonte(freq, tipo, destino) {
    const s = tipo ? ac.createOscillator() : ac.createBufferSource();
    if (tipo) { s.type = tipo; s.frequency.value = freq; s.connect(destino); }
    else {
      const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = .75;
      s.buffer = ruido; s.loop = true; s.connect(f).connect(destino);
    }
    vozes.add(s); s.onended = () => { s.disconnect(); vozes.delete(s); }; return s;
  }
  function inicia() {
    if (!ac) {
      try { ac = new Contexto(); } catch { return false; }
      ruido = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const d = ruido.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
    saida = ac.createGain(); saida.gain.value = .23; saida.connect(ac.destination);
    ambiente = [360, 105, 3100, 640].map(freq => {
      const q = ac.createGain(); q.gain.value = 0; q.connect(saida);
      fonte(freq, null, q).start(0, Math.random() * 3); return q.gain;
    });
    proximo = ac.currentTime + 1; motor = 0; som.laco.set(desliga, desliga); return true;
  }
  function evento(nome, d = {}) {
    const j = ativo(); if (!j || !saida || vozes.size >= 28) return;
    const t = ac.currentTime, carro = nome === 'carro';
    if (carro && t < motor) return;
    const pos = d.pos || d, x = pos.x ?? j.pos.x, y = pos.y ?? j.pos.y, z = pos.z ?? j.pos.z;
    const pan = ac.createPanner(), tom = sorte(); pan.refDistance = 2; pan.rolloffFactor = .75;
    pan.positionX.value = x; pan.positionY.value = y; pan.positionZ.value = z; pan.connect(saida);
    function toca(freq, dur, vol, tipo, fim = freq, atraso = 0, ataque = .007) {
      if (vozes.size >= 28) return;
      const a = t + atraso, q = ac.createGain(), s = fonte(freq * tom, tipo, q);
      q.connect(pan); q.gain.setValueAtTime(0, a); q.gain.linearRampToValueAtTime(vol, a + ataque); q.gain.exponentialRampToValueAtTime(.0001, a + dur);
      if (tipo) s.frequency.exponentialRampToValueAtTime(fim * tom, a + dur);
      s.start(a, tipo ? 0 : Math.random() * 2); s.stop(a + dur + .01);
    }
    switch (nome) {
      case 'passo': {
        const piso = d.piso || d.superficie, casa = d.casa || j.sala || piso === 'dentro';
        const grama = !casa && (piso === 'grama' || d.grama || F.Q.gramados?.some(([a, b, c, f]) => x > a && x < c && -z > b && -z < f));
        toca(casa ? 170 : 115, .11, grama ? .013 : .036, 'sine', 62);
        toca(grama ? 3200 : casa ? 680 : 1700, grama ? .18 : .09, grama ? .056 : .028);
        if (!casa && (d.molhado || piso === 'molhado' || F.u.uMolhado.value > .25)) toca(4100, .16, .049, null, 0, .03);
        break;
      }
      case 'respingo': toca(960, .38, .14); toca(3800, .25, .09, null, 0, .055); break;
      case 'porta': toca(260, .24, .16); toca(480, .27, .032, 'triangle', 290, .035); break;
      case 'bola': toca(168, .22, .19, 'sine', 54); toca(930, .07, .13); break;
      case 'uso': toca(650, .075, .046, 'triangle', 320); toca(2100, .06, .04); break;
      case 'carro': {
        const f = 48 + Math.min(35, Math.abs(d.vel || 0)) * 3; motor = t + .8;
        const dx = j.pos.x - x, dz = j.pos.z - z, l = Math.hypot(dx, dz) || 1;
        pan.positionX.linearRampToValueAtTime(x + dx / l * (d.vel || 6) * 1.6, t + 1.6);
        pan.positionZ.linearRampToValueAtTime(z + dz / l * (d.vel || 6) * 1.6, t + 1.6);
        toca(f, 1.6, .105, 'triangle', f * .76, 0, .54); toca(570, 1.5, .23, null, 0, .51); break;
      }
      case 'passaros': for (let i = 0; i < 5; i++) toca(740 * sorte(), .16, .14, null, 0, i * .115, .035); break;
      case 'canto': for (let i = 0; i < 3; i++) toca(2100 * sorte(), .13, d.vol, 'sine', 3300, i * .16); break;
      case 'grilo': for (let i = 0; i < 5; i++) toca(4200, .049, d.vol, 'sine', 4450, i * .064); break;
    }
  }
  function passo() {
    const j = ativo(); if (!j) return desliga();
    if (!saida && !inicia()) return;
    const { x, y, z } = j.pos, l = ac.listener, az = F.S.az, t = ac.currentTime;
    l.positionX.value = x; l.positionY.value = y; l.positionZ.value = z;
    l.forwardX.value = -Math.sin(az); l.forwardZ.value = -Math.cos(az);
    const chuva = F.u.uChuva.value, noite = F.u.uNoite.value, fora = j.sala ? .16 : 1;
    const niveis = [(.047 + .017 * Math.sin(t * .65)) * fora, .085 * fora, chuva * fora * .081, chuva * .074];
    ambiente.forEach((q, i) => q.setTargetAtTime(niveis[i], t, .32));
    if (t > proximo) {
      const grilo = Math.random() < noite, a = Math.random() * 6.28;
      evento(grilo ? 'grilo' : 'canto', { x: x + 7 * Math.cos(a), y: y + 2, z: z + 7 * Math.sin(a), vol: .034 * fora * (1 - .84 * chuva) * (grilo ? noite : 1 - noite) });
      proximo = t + (grilo ? .6 : 2.5) * (1 + Math.random() * 2);
    }
  }
  return { passo, evento, nivel(n) { if (!n) desliga(); } };
}

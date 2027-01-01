// Synthesized soundscape. The module owns the audio context, and the active game owns the loops.
import { som as sound } from '../../game/interactions.js';

export function cria(F) {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return {};
  let ac,
    output,
    noise,
    ambience,
    nextCall = 0,
    nextEngineSound = 0,
    userGesture = false;
  const voices = new Set(),
    pitchVariation = () => 0.9 + Math.random() * 0.2;
  const activeGame = () => userGesture && F.nivel && sound.ligado && F.jogo();
  function handleGesture(e) {
    if (!e.isTrusted) return;
    userGesture = true;
    if (ac?.state === 'suspended' || ac?.state === 'interrupted') ac.resume().catch(() => {});
  }
  for (const name of ['pointerdown', 'keydown', 'touchend'])
    window.addEventListener(name, handleGesture, true);
  function stopAmbience() {
    if (!output) return;
    for (const v of voices) {
      v.stop();
      v.disconnect();
    }
    voices.clear();
    output.disconnect();
    ambience = output = null;
    sound.laco.delete(stopAmbience);
  }
  function createSource(freq, waveform, destination) {
    const s = waveform ? ac.createOscillator() : ac.createBufferSource();
    if (waveform) {
      s.type = waveform;
      s.frequency.value = freq;
      s.connect(destination);
    } else {
      const f = ac.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = freq;
      f.Q.value = 0.75;
      s.buffer = noise;
      s.loop = true;
      s.connect(f).connect(destination);
    }
    voices.add(s);
    s.onended = () => {
      s.disconnect();
      voices.delete(s);
    };
    return s;
  }
  function startAmbience() {
    if (!ac) {
      try {
        ac = new AudioContextClass();
      } catch {
        return false;
      }
      noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended' || ac.state === 'interrupted') ac.resume().catch(() => {});
    output = ac.createGain();
    output.gain.value = 0.23;
    output.connect(ac.destination);
    ambience = [360, 105, 3100, 640].map((freq) => {
      const q = ac.createGain();
      q.gain.value = 0;
      q.connect(output);
      createSource(freq, null, q).start(0, Math.random() * 3);
      return q.gain;
    });
    nextCall = ac.currentTime + 1;
    nextEngineSound = 0;
    sound.laco.set(stopAmbience, stopAmbience);
    return true;
  }
  function handleEvent(name, d = {}) {
    const j = activeGame();
    if (!j || !output || voices.size >= 28) return;
    const t = ac.currentTime,
      isCar = name === 'carro';
    if (isCar && t < nextEngineSound) return;
    const pos = d.pos || d,
      x = pos.x ?? j.pos.x,
      y = pos.y ?? j.pos.y,
      z = pos.z ?? j.pos.z;
    const pan = ac.createPanner(),
      pitch = pitchVariation();
    pan.refDistance = 2;
    pan.rolloffFactor = 0.75;
    pan.positionX.value = x;
    pan.positionY.value = y;
    pan.positionZ.value = z;
    pan.connect(output);
    function playTone(freq, dur, vol, waveform, endFrequency = freq, delay = 0, attack = 0.007) {
      if (voices.size >= 28) return;
      const a = t + delay,
        q = ac.createGain(),
        s = createSource(freq * pitch, waveform, q);
      q.connect(pan);
      q.gain.setValueAtTime(0, a);
      q.gain.linearRampToValueAtTime(vol, a + attack);
      q.gain.exponentialRampToValueAtTime(0.0001, a + dur);
      if (waveform) s.frequency.exponentialRampToValueAtTime(endFrequency * pitch, a + dur);
      s.start(a, waveform ? 0 : Math.random() * 2);
      s.stop(a + dur + 0.01);
    }
    switch (name) {
      case 'passo': {
        const surface = d.piso || d.superficie,
          indoors = d.casa || j.sala || surface === 'dentro';
        const onGrass =
          !indoors &&
          (surface === 'grama' ||
            d.grama ||
            F.Q.gramados?.some(([a, b, c, f]) => x > a && x < c && -z > b && -z < f));
        playTone(indoors ? 170 : 115, 0.11, onGrass ? 0.013 : 0.036, 'sine', 62);
        playTone(
          onGrass ? 3200 : indoors ? 680 : 1700,
          onGrass ? 0.18 : 0.09,
          onGrass ? 0.056 : 0.028,
        );
        if (!indoors && (d.molhado || surface === 'molhado' || F.u.uMolhado.value > 0.25))
          playTone(4100, 0.16, 0.049, null, 0, 0.03);
        break;
      }
      case 'respingo':
        playTone(960, 0.38, 0.14);
        playTone(3800, 0.25, 0.09, null, 0, 0.055);
        break;
      case 'porta':
        playTone(260, 0.24, 0.16);
        playTone(480, 0.27, 0.032, 'triangle', 290, 0.035);
        break;
      case 'bola':
        playTone(168, 0.22, 0.19, 'sine', 54);
        playTone(930, 0.07, 0.13);
        break;
      case 'uso':
        playTone(650, 0.075, 0.046, 'triangle', 320);
        playTone(2100, 0.06, 0.04);
        break;
      case 'carro': {
        const f = 48 + Math.min(35, Math.abs(d.vel || 0)) * 3;
        nextEngineSound = t + 0.8;
        const dx = j.pos.x - x,
          dz = j.pos.z - z,
          l = Math.hypot(dx, dz) || 1;
        pan.positionX.linearRampToValueAtTime(x + (dx / l) * (d.vel || 6) * 1.6, t + 1.6);
        pan.positionZ.linearRampToValueAtTime(z + (dz / l) * (d.vel || 6) * 1.6, t + 1.6);
        playTone(f, 1.6, 0.105, 'triangle', f * 0.76, 0, 0.54);
        playTone(570, 1.5, 0.23, null, 0, 0.51);
        break;
      }
      case 'passaros':
        for (let i = 0; i < 5; i++)
          playTone(740 * pitchVariation(), 0.16, 0.14, null, 0, i * 0.115, 0.035);
        break;
      case 'canto':
        for (let i = 0; i < 3; i++)
          playTone(2100 * pitchVariation(), 0.13, d.vol, 'sine', 3300, i * 0.16);
        break;
      case 'grilo':
        for (let i = 0; i < 5; i++) playTone(4200, 0.049, d.vol, 'sine', 4450, i * 0.064);
        break;
    }
  }
  function updateAudio() {
    const j = activeGame();
    if (!j) return stopAmbience();
    if (!output && !startAmbience()) return;
    const { x, y, z } = j.pos,
      l = ac.listener,
      az = F.S.az,
      t = ac.currentTime;
    l.positionX.value = x;
    l.positionY.value = y;
    l.positionZ.value = z;
    l.forwardX.value = -Math.sin(az);
    l.forwardZ.value = -Math.cos(az);
    const rain = F.u.uChuva.value,
      night = F.u.uNoite.value,
      outdoorGain = j.sala ? 0.16 : 1;
    const levels = [
      (0.047 + 0.017 * Math.sin(t * 0.65)) * outdoorGain,
      0.085 * outdoorGain,
      rain * outdoorGain * 0.081,
      rain * 0.074,
    ];
    ambience.forEach((q, i) => q.setTargetAtTime(levels[i], t, 0.32));
    if (t > nextCall) {
      const isCricket = Math.random() < night,
        a = Math.random() * 6.28;
      handleEvent(isCricket ? 'grilo' : 'canto', {
        x: x + 7 * Math.cos(a),
        y: y + 2,
        z: z + 7 * Math.sin(a),
        vol: 0.034 * outdoorGain * (1 - 0.84 * rain) * (isCricket ? night : 1 - night),
      });
      nextCall = t + (isCricket ? 0.6 : 2.5) * (1 + Math.random() * 2);
    }
  }
  return {
    passo: updateAudio,
    evento: handleEvent,
    nivel(n) {
      if (!n) stopAmbience();
    },
  };
}

let context = null,
  output = null,
  noiseBuffer = null;
export const sound = { ligado: true, laco: new Map() };
function getAudioContext() {
  if (!sound.ligado) return null;
  if (!context) {
    try {
      context = new AudioContext();
    } catch {
      sound.ligado = false;
      return null;
    }
    output = context.createGain();
    output.gain.value = 0.5;
    output.connect(context.destination);
    noiseBuffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const d = noiseBuffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (context.state === 'suspended' || context.state === 'interrupted')
    context.resume().catch(() => {});
  return context;
}
// Warm up the audio context while idle and suspend it until the first sound.
export const warmAudio = () => {
  if (!context) getAudioContext()?.suspend();
};
export function playTone(f, delay = 0, duration = 0.35, volume = 0.16, waveform = 'triangle') {
  const a = getAudioContext();
  if (!a) return;
  const o = a.createOscillator(),
    q = a.createGain(),
    t = a.currentTime + delay;
  o.type = waveform;
  o.frequency.value = f;
  q.gain.setValueAtTime(0, t);
  q.gain.linearRampToValueAtTime(volume, t + 0.012);
  q.gain.exponentialRampToValueAtTime(0.0008, t + duration);
  o.connect(q).connect(output);
  o.start(t);
  o.stop(t + duration + 0.03);
}
export function playNoise(duration = 0.08, freq = 900, volume = 0.1, delay = 0) {
  const a = getAudioContext();
  if (!a) return;
  const s = a.createBufferSource(),
    f = a.createBiquadFilter(),
    q = a.createGain(),
    t = a.currentTime + delay;
  s.buffer = noiseBuffer;
  s.loop = true;
  f.type = 'bandpass';
  f.frequency.value = freq;
  f.Q.value = 0.8;
  q.gain.setValueAtTime(volume, t);
  q.gain.exponentialRampToValueAtTime(0.0008, t + duration);
  s.connect(f).connect(q).connect(output);
  s.start(t, Math.random() * 0.5);
  s.stop(t + duration + 0.02);
}
// Return a cleanup callback for a looping sound.
export function loopNoise(freq, volume = 0.05, filterType = 'bandpass') {
  const a = getAudioContext();
  if (!a) return () => {};
  const s = a.createBufferSource(),
    f = a.createBiquadFilter(),
    q = a.createGain();
  s.buffer = noiseBuffer;
  s.loop = true;
  f.type = filterType;
  f.frequency.value = freq;
  q.gain.value = volume;
  s.connect(f).connect(q).connect(output);
  s.start();
  return () => {
    try {
      q.gain.linearRampToValueAtTime(0, a.currentTime + 0.2);
      s.stop(a.currentTime + 0.25);
    } catch {}
  };
}
export function setMuted(v) {
  sound.ligado = !v;
  if (context) output.gain.value = v ? 0 : 0.5;
}
const SCALE = [261.6, 293.7, 329.6, 392, 440, 523.3, 587.3, 659.3],
  pickRandom = (l) => l[Math.floor(Math.random() * l.length)];
export const playMelody = (waveform = 'triangle', n = 10, spacing = 0.24, volume = 0.13) => {
  let i = 2;
  for (let k = 0; k < n; k++) {
    i = Math.max(0, Math.min(7, i + pickRandom([-2, -1, 1, 1, 2])));
    playTone(SCALE[i], k * spacing, 0.5, volume, waveform);
    if (k % 4 === 0) playTone(SCALE[i % 5] / 2, k * spacing, 0.9, volume * 0.7, waveform);
  }
};

import * as T from 'three';
import { ESTILOS } from '../../assets/styles.js';

const cachesByStyle = new Map();
let currentStyle;
let materialCache;

export function setStyle(id) {
  currentStyle = ESTILOS[id] || ESTILOS.atlas;
  if (!cachesByStyle.has(currentStyle)) cachesByStyle.set(currentStyle, {});
  materialCache = cachesByStyle.get(currentStyle);
}

setStyle('atlas');

export const getStyle = () => currentStyle;

function createWoodTexture(m) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = m.cor;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = m.veio;
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) {
    g.globalAlpha = 0.08 + rnd() * 0.22;
    g.fillRect(rnd() * 256, 0, 1 + rnd() * 5, 256);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function createStoneTexture(m) {
  // Marble with fine veins or speckled granite
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = m.cor;
  g.fillRect(0, 0, 256, 256);
  let s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  if (m.grao)
    for (let i = 0; i < 900; i++) {
      g.globalAlpha = 0.15 + rnd() * 0.4;
      g.fillStyle = i % 3 ? m.grao : '#2e3134';
      g.fillRect(rnd() * 256, rnd() * 256, 1 + rnd() * 2, 1 + rnd() * 2);
    }
  else {
    g.strokeStyle = m.pedra;
    for (let i = 0; i < 9; i++) {
      g.globalAlpha = 0.18 + rnd() * 0.3;
      g.lineWidth = 0.6 + rnd() * 2;
      let x = rnd() * 256,
        y = -10;
      g.beginPath();
      g.moveTo(x, y);
      while (y < 266) {
        x += (rnd() - 0.35) * 34;
        y += 12 + rnd() * 24;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
// Use real-scale texture coordinates with the grain along the longest axis.
export function mapGrainUVs(geo) {
  geo.computeBoundingBox();
  const t = geo.boundingBox.getSize(new T.Vector3()).toArray(),
    longAxis = t.indexOf(Math.max(...t)),
    p = geo.attributes.position,
    n = geo.attributes.normal,
    uv = geo.attributes.uv;
  if (!uv) return geo;
  const v = new T.Vector3(),
    w = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    w.fromBufferAttribute(n, i);
    const a = w.toArray().map(Math.abs),
      f = a.indexOf(Math.max(...a)),
      l = f === longAxis ? (longAxis + 1) % 3 : longAxis,
      o = 3 - f - l,
      q = v.toArray();
    uv.setXY(i, q[o] / 0.6 + (f + 1) * 0.37, q[l] / 0.6);
  }
  return geo;
}
export function material(id) {
  if (materialCache[id]) return materialCache[id];
  const m = currentStyle.materiais[id] || currentStyle.materiais.grafite;
  const r = new T.MeshStandardMaterial({
    color: m.veio || m.pedra || m.grao ? '#ffffff' : m.cor,
    roughness: m.r,
    metalness: m.m || 0,
  });
  if (m.veio) r.map = createWoodTexture(m);
  if (m.pedra || m.grao) r.map = createStoneTexture(m);
  if (m.op) {
    r.transparent = true;
    r.opacity = m.op;
    r.depthWrite = false;
  }
  if (m.luz) {
    r.emissive.set(m.luz);
    r.emissiveIntensity = 0.75;
  }
  if (id === 'folha') r.side = T.DoubleSide;
  r.name = m.nome;
  return (materialCache[id] = r);
}

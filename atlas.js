// Móveis do Atlas, versão 86. As malhas vêm de atlas-malhas.json; o catálogo, a cena e as cores, de atlas.json.
// Medidas do catálogo em centímetros. Origem: centro da base, frente para +z.
import * as T from 'three';
let dados, buf, ceu;
const de64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function carregar(aviso = () => { }) {
  const le = async (u, n) => { const r = await fetch(u); if (!r.ok) throw Error(n + ' ' + r.status); return r.json(); };
  dados = await le('./atlas.json', 'catálogo'); aviso('Baixando os móveis do Atlas');
  const m = await le('./atlas-malhas.json', 'malhas'); aviso('Montando os móveis');
  buf = await new Response(new Blob([de64(m.malhas)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const i = new Image(); i.src = 'data:image/jpeg;base64,' + m.ceu; await i.decode();
  ceu = new T.Texture(i); ceu.colorSpace = T.SRGBColorSpace; ceu.flipY = false; ceu.needsUpdate = true;
  return dados;
}
const geos = new Map(), mats = new Map();
function veio(cor) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = cor; g.fillRect(0, 0, 256, 256);
  let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647; g.fillStyle = '#000'; for (let i = 0; i < 60; i++) { g.globalAlpha = .03 + r() * .09; g.fillRect(0, r() * 256, 256, 1 + r() * 4); }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; return t;
}
export const acabamentos = () => dados.acabamentos;
export function materialAtlas(k, acab) {
  const m = dados.materiais[k], cor = m.alvo ? dados.acabamentos[acab || m.padrao].cor : m.cor, ch = k + (m.alvo ? acab || m.padrao : '');
  if (mats.has(ch)) return mats.get(ch);
  const r = new T.MeshStandardMaterial({ color: cor, roughness: Math.max(.12, m.r), metalness: Math.min(m.m, .6), side: T.DoubleSide });
  if (m.luz) { r.emissive.set(cor); r.emissiveIntensity = Math.min(1.1, .4 + m.luz * .3); }
  if (m.tela) { r.color.set('#000'); r.emissive.set('#fff'); r.emissiveMap = ceu; r.emissiveIntensity = .9; }
  if (m.vidro) { r.transparent = true; r.opacity = m.vidro; r.depthWrite = false; }
  r.name = m.alvo ? dados.acabamentos[acab || m.padrao].nome : 'atlas_' + k; mats.set(ch, r); return r;
}
function geometrias(c) {
  if (geos.has(c.id)) return geos.get(c.id);
  const l = c.grupos.map(g => {
    const b = new T.BufferGeometry(), q = new Int16Array(buf, g.p, g.v * 4), p = new Float32Array(g.v * 3), n = new Float32Array(g.v * 3), a = new Int8Array(buf, g.N, g.v * 4);
    for (let i = 0; i < g.v; i++) for (let j = 0; j < 3; j++) { p[i * 3 + j] = q[i * 4 + j] * g.e; n[i * 3 + j] = a[i * 4 + j] / 127; }
    b.setAttribute('position', new T.BufferAttribute(p, 3)); b.setAttribute('normal', new T.BufferAttribute(n, 3));
    if (g.uv !== undefined) b.setAttribute('uv', new T.BufferAttribute(new Uint16Array(buf, g.uv, g.v * 2).slice(), 2, true));
    b.setIndex(new T.BufferAttribute(g.v < 65536 ? new Uint16Array(buf, g.i, g.n).slice() : new Uint32Array(buf, g.i, g.n).slice(), 1)); b.userData.fixa = true; return b;
  });
  geos.set(c.id, l); return l;
}
export function criarAtlas(c, escolhas = {}) {
  const g = new T.Group(); geometrias(c).forEach((b, i) => {
    const k = c.grupos[i].k, m = dados.materiais[k], o = new T.Mesh(b, materialAtlas(k, m.alvo && escolhas['a' + k])); o.castShadow = !m.vidro && !m.luz; o.receiveShadow = !m.vidro; o.name = o.material.name; g.add(o);
  }); return g;
}

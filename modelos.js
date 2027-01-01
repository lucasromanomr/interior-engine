// Modelos 3D prontos (.glb) usados como móveis. Ficam em modelos/ e são listados em modelos/catalogo.json.
// Para acrescentar modelos não é preciso mexer aqui: veja ADICIONAR-ASSETS.md.
// modelos-leves/ tem cópias compactadas, feitas por ferramentas/otimizar-modelos.mjs. Quando existe cópia, é ela que vale; se faltar ou falhar, vale o original.
import * as T from 'three';
import { MODULOS } from './modulos.js';
import { AMBIENTES } from './moveis.js';

const LUGARES = ['piso', 'superficie', 'parede', 'teto'];
const regs = new Map(), num = (v, a, b, p) => Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : p;
let avisa = () => { }, vindo = 0;
export const faltam = () => vindo;                              // arquivos a caminho
export const aoCarregar = f => { avisa = f; };

/* ---------- Leitura do arquivo ---------- */
// O leitor de GLB só é baixado quando existe algum modelo para abrir
let leitor; const pegaLeitor = () => leitor ||= Promise.all([import('./vendor/GLTFLoader.js'), import('./vendor/meshopt_decoder.module.js')]).then(([{ GLTFLoader }, { MeshoptDecoder }]) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).register(imagens));
let leves = {};                     // originais que têm cópia compactada
// As imagens de dentro do arquivo são abertas direto da memória, sem passar por fetch. Os modelos repetem as mesmas poucas texturas (13 em 1.618):
// a igual já aberta é reaproveitada, e a placa de vídeo guarda uma cópia só.
const abertas = new Map(), digital = b => { let h = 2166136261, g = 5381; for (let i = 0; i < b.length; i++) { h = Math.imul(h ^ b[i], 16777619); g = Math.imul(g, 33) + b[i] | 0; } return b.length + '/' + (h >>> 0) + '/' + (g >>> 0); };
function imagens(p) {
  const ja = [];
  p.loadImageSource = i => ja[i] ? ja[i].then(t => t.clone()) : ja[i] = (async () => {
    const d = p.json.images[i]; let b;
    if (d.bufferView !== undefined) b = await p.getDependency('bufferView', d.bufferView);
    else if (d.uri?.startsWith('data:')) b = Uint8Array.from(atob(d.uri.slice(d.uri.indexOf(',') + 1)), c => c.charCodeAt(0));
    else if (/^\.\.\/texturas\/[\w-]+\.(png|jpg)$/.test(d.uri)) { const u = './modelos-leves/' + d.uri.slice(3); if (!abertas.has(u)) { const f = fetch(u).then(r => { if (!r.ok) throw Error('textura não encontrada'); return r.arrayBuffer(); }); f.catch(() => abertas.delete(u)); abertas.set(u, f); } b = await abertas.get(u); }
    else throw Error('externo');
    b = new Uint8Array(b); const k = digital(b); if (!abertas.has(k)) { const f = createImageBitmap(new Blob([b], { type: d.mimeType || 'image/png' }), { colorSpaceConversion: 'none' }).then(i => { const t = new T.Texture(i); t.needsUpdate = true; return t; }); f.catch(() => abertas.delete(k)); abertas.set(k, f); } return (await abertas.get(k)).clone();
  })();
  return { name: 'imagens_da_memoria' };
}
// Acabamentos iguais em modelos diferentes viram um só, para o andar inteiro ser juntado em menos malhas
const acabamentos = new Map();
function unico(m) {
  if (m.type !== 'MeshStandardMaterial') return m; const k = ['color', 'emissive'].map(c => m[c].getHex()).concat(['roughness', 'metalness', 'opacity', 'transparent', 'side', 'alphaTest', 'depthWrite', 'vertexColors', 'flatShading', 'emissiveIntensity', 'aoMapIntensity', 'envMapIntensity'].map(c => m[c]), m.normalScale.toArray());
  for (const c in m) { const t = m[c]; if (t?.isTexture) k.push(c, t.source.uuid, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.channel, t.flipY, t.rotation, ...t.repeat, ...t.offset, ...t.center); }
  const c = k.join(); if (!acabamentos.has(c)) acabamentos.set(c, m); return acabamentos.get(c);
}
// Junta a cena toda em uma malha por material, na pose e nas posições do arquivo
async function ler(bytes) {
  const cena = (await (await pegaLeitor()).parseAsync(bytes, '')).scene, por = new Map(), v = new T.Vector3(), nm = new T.Matrix3(), mt = new T.Matrix4(), mi = new T.Matrix4(), mats = new Map(); cena.updateMatrixWorld(true);
  cena.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position) return; const a = o.geometry, A = a.attributes, n = A.position.count, inv = !!A.tangent, km = o.material.uuid + inv;
    if (!mats.has(km)) {
      const m = o.material.clone(), canal = m.map?.channel || 0; m.userData = {};
      if (inv && m.normalScale) m.normalScale.y *= -1;                // as tangentes não são guardadas
      if (m.transmission > 0) { m.transmission = 0; m.transparent = true; m.opacity = Math.min(m.opacity, .35); m.depthWrite = false; }
      for (const k in m) if (m[k]?.isTexture) { if (m[k].channel === canal) m[k].channel = 0; else m[k] = null; }
      mats.set(km, [m, canal]);
    }
    const [mat, canal] = mats.get(km), uv = A[canal ? 'uv' + canal : 'uv'], cor = mat.vertexColors && A.color, pele = o.isSkinnedMesh || a.morphAttributes.position; if (!A.normal || pele) a.computeVertexNormals();
    const ch = km + !!cor; if (!por.has(ch)) por.set(ch, { mat, P: [], N: [], U: [], K: cor ? [] : null, I: [] }); const g = por.get(ch);
    for (let c = 0; c < (o.isInstancedMesh ? o.count : 1); c++) {
      mt.copy(o.matrixWorld); if (o.isInstancedMesh) { o.getMatrixAt(c, mi); mt.multiply(mi); } nm.getNormalMatrix(mt); const vira = mt.determinant() < 0, b = g.P.length / 3;
      for (let i = 0; i < n; i++) {
        (pele ? o.getVertexPosition(i, v) : v.fromBufferAttribute(A.position, i)).applyMatrix4(mt); g.P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(a.attributes.normal, i).applyMatrix3(nm).normalize(); g.N.push(v.x, v.y, v.z); g.U.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0); if (cor) g.K.push(cor.getX(i), cor.getY(i), cor.getZ(i));
      }
      const q = a.index ? a.index.count : n; for (let i = 0; i + 2 < q; i += 3) for (const j of vira ? [0, 2, 1] : [0, 1, 2]) g.I.push(b + (a.index ? a.index.getX(i + j) : i + j));
    }
  });
  const l = [...por.values()].filter(g => g.I.length).map(g => {
    const b = new T.BufferGeometry(); for (const [k, x, t] of [['position', g.P, 3], ['normal', g.N, 3], ['uv', g.U, 2], ['color', g.K, 3]]) if (x) b.setAttribute(k, new T.BufferAttribute(new Float32Array(x), t));
    b.setIndex(g.I.length && g.P.length / 3 > 65535 ? new T.BufferAttribute(new Uint32Array(g.I), 1) : new T.BufferAttribute(new Uint16Array(g.I), 1)); b.userData.fixa = true; return { geo: b, mat: unico(g.mat) };
  });
  if (!l.length) throw Error('vazio'); return l;
}
// Vira o modelo e põe a origem no centro da base. Devolve as malhas e o tamanho, na unidade do arquivo.
function orienta(malhas, { giro = 0, tomba = 0 }) {
  const r = new T.Matrix4().makeRotationY(giro * Math.PI / 180).multiply(new T.Matrix4().makeRotationX(-tomba * Math.PI / 180)), cx = new T.Box3();
  const l = malhas.map(({ geo, mat }) => { const g = geo.clone().applyMatrix4(r); g.userData.fixa = true; g.computeBoundingBox(); cx.union(g.boundingBox); return { geo: g, mat }; });
  const c = cx.getCenter(new T.Vector3()), t = cx.getSize(new T.Vector3()); for (const m of l) m.geo.translate(-c.x, -cx.min.y, -c.z);
  return { malhas: l, tam: [t.x, t.z, t.y].map(v => Math.max(v, 1e-6)) };
}
/* ---------- Catálogo ---------- */
function limpa(f) {
  const [a, b, c] = f.medidas_cm;
  return {
    nome: String(f.nome).slice(0, 60), grupo: AMBIENTES.includes(f.ambiente) ? f.ambiente : 'Decoração', apoio: LUGARES.includes(f.apoio) ? f.apoio : 'piso',
    medidas: [num(a, 1, 1500, 50), num(b, 1, 1500, 50), num(c, 1, 600, 50)], giro: +f.giro || 0, tomba: +f.tomba || 0, superficie: !!f.apoia_objetos, elevacao: num(f.altura_do_chao_cm, 1, 300, 0),
    papel: Array.isArray(f.papel) ? f.papel.map(String) : [], estilo: f.estilo, topo: Array.isArray(f.topo_cm) && f.topo_cm.length === 5 && f.topo_cm.every(Number.isFinite) ? f.topo_cm : null
  };
}
function desenha(id, g, d) {
  const p = regs.get(id).pronto;
  if (!p) {                                                         // caixa provisória até o arquivo chegar
    const m = new T.Mesh(new T.BoxGeometry(d.largura / 100, d.altura / 100, d.profundidade / 100), provisorio); m.position.y = d.altura / 200; g.add(m); carrega(id).catch(() => { }); return;
  }
  for (const { geo, mat } of p.malhas) { const m = new T.Mesh(geo, mat); m.scale.set(d.largura / 100 / p.tam[0], d.altura / 100 / p.tam[2], d.profundidade / 100 / p.tam[1]); m.castShadow = m.receiveShadow = !mat.transparent; g.add(m); }
}
const provisorio = new T.MeshStandardMaterial({ color: '#8deff0', transparent: true, opacity: .3, depthWrite: false });
function registra(f) {
  const id = 'modelo-' + f.id, q = limpa(f), [largura, profundidade, altura] = q.medidas; regs.set(id, { arquivo: f.arquivo, ficha: q });
  const alvo = Object.hasOwn(MODULOS, f.substitui) && MODULOS[f.substitui];   // usa o modelo no lugar de um móvel que já existe, com as medidas dele
  if (alvo) { alvo.arquivo = id; alvo.materiais = {}; alvo.criar = (g, d) => desenha(id, g, d); return; }
  const lim = m => [Math.max(1, Math.round(m * .3)), Math.max(2, Math.round(m * 3))];
  MODULOS[id] = {
    nome: q.nome, grupo: q.grupo, arquivo: id, apoio: q.apoio, medidas: { largura, profundidade, altura }, limites: { largura: lim(largura), profundidade: lim(profundidade), altura: lim(altura) }, materiais: {}, papel: q.papel, estilo: q.estilo,
    superficie: q.superficie, ...(q.superficie && q.topo && { superficies: d => { const [a, b, c, e, z] = q.topo, x = d.largura / largura, y = d.profundidade / profundidade; return [[a * x, b * x, c * y, e * y, z * d.altura / altura]]; } }), livre: q.apoio === 'piso' && altura < 3, ...(q.apoio === 'parede' && { elevacao: q.elevacao || Math.round(Math.max(1, Math.min(120, 200 - altura))) }), criar: (g, d) => desenha(id, g, d)
  };
}
function carrega(id) {
  const r = regs.get(id); if (r.pronto) return Promise.resolve();
  return r.vindo ||= (async () => {
    vindo++; try {
      const le = async pasta => { const q = await fetch(pasta + r.arquivo.split('/').map(encodeURIComponent).join('/')); if (!q.ok) throw Error('arquivo não encontrado'); return orienta(await ler(await q.arrayBuffer()), r.ficha); };
      r.pronto = await (Object.hasOwn(leves, r.arquivo) ? le('./modelos-leves/').catch(() => le('./modelos/')) : le('./modelos/')); vindo--; avisa(id);
    } catch (x) { vindo--; console.error('modelos/' + r.arquivo, x); avisa(id, r.ficha.nome); throw x; }
  })();
}
// Espera chegarem os arquivos dos módulos citados. Usado antes de exportar e de fotografar.
export const garante = modulos => Promise.all([...new Set(modulos.map(m => MODULOS[m]?.arquivo))].filter(Boolean).map(carrega));
// Espera o que der: sem internet, o modelo que não chega aparece como caixa provisória, e o resto da casa abre
export const tenta = modulos => garante(modulos).catch(() => Promise.allSettled([...new Set(modulos.map(m => MODULOS[m]?.arquivo))].filter(Boolean).map(carrega)));
export async function iniciar() {
  const lista = fetch('./modelos-leves/lista.json', { cache: 'no-cache' }).then(q => q.ok ? q.json() : {}).catch(() => ({}));
  try { const q = await fetch('./modelos/catalogo.json', { cache: 'no-cache' }); if (q.ok) for (const f of await q.json()) try { registra(f); } catch (x) { console.error('modelos/catalogo.json', f, x); } } catch (x) { console.error('modelos/catalogo.json', x); }
  leves = await lista || {};
}

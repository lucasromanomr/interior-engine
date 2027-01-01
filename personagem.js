// Personagem do jogo: modelo, esqueleto e animações vêm de personagem.glb, feito no Blender por ferramentas/personagem.py.
// Aqui fica o que depende do jogo: qual animação toca e com que peso, roupas, olhar, piscar e pés no desnível. Metros, pés na origem, olhando para +z.
import * as T from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';

const PI = Math.PI, limita = (x, a, b) => Math.max(a, Math.min(b, x)), suave = x => T.MathUtils.smoothstep(x, 0, 1), eixo = new T.Vector3(0, 1, 0), EX = new T.Vector3(1, 0, 0);
// corte: a peça de camisa que aparece
export const ROUPAS = [
  { nome: 'camiseta amarela e jeans', camisa: '#e8b23c', calca: '#3f5f86', sapato: '#f3f1ec', corte: 'camiseta' },
  { nome: 'camisa verde e calça bege', camisa: '#4f8a6b', calca: '#c9b48f', sapato: '#6d4630', corte: 'longa' },
  { nome: 'moletom vermelho e calça preta', camisa: '#b9443d', calca: '#4d5563', sapato: '#e8e6e0', corte: 'moletom' },
  { nome: 'roupa de treino', camisa: '#2f9fb0', calca: '#48515e', sapato: '#ff8a4c', corte: 'camiseta' },
  { nome: 'camisa social', camisa: '#f1eee6', calca: '#3f5070', sapato: '#3a2a20', corte: 'social' },
  { nome: 'pijama', camisa: '#9fb4dc', calca: '#9fb4dc', sapato: '#d98f8f', corte: 'longa' }
];
const CORTES = ['camiseta', 'longa', 'moletom', 'social'], VARIACOES = ['olhar', 'troca', 'cocar', 'alongar'];
const PASSADA = { andar: 2 * .375 / .52, correr: 2 * .33 / .27 };      // metros por ciclo: as mesmas medidas de passada() no script do Blender
let arquivo;
export class Personagem {
  static async cria() {
    arquivo ||= fetch(new URL('./personagem.glb', import.meta.url)).then(r => { if (!r.ok) throw Error('personagem.glb: ' + r.status); return r.arrayBuffer(); }); arquivo.catch(() => { arquivo = null; });
    return new Personagem(await new GLTFLoader().parseAsync(await arquivo, ''));
  }
  constructor({ scene, animations }) {
    this.g = new T.Group(); this.corpo = new T.Group(); this.g.add(this.corpo); this.corpo.add(scene); this.g.name = 'personagem'; this.mats = {}; this.fase = 0; this.t = 0; this.pose = 'parado'; this.vel = 0; this.roupa = 0; this.molas = {}; this.ocioso = 0; this.pisca = 2.8; this.vez = 0;
    // contorno que aparece quando algo tapa o personagem
    this.fantasma = new T.MeshBasicMaterial({ color: '#58b9cf', depthFunc: T.GreaterDepth, depthWrite: false, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -15000 });
    const malhas = []; this.cortes = {}; scene.traverse(o => { if (o.isSkinnedMesh) malhas.push(o); });
    for (const o of malhas) {
      o.material = this.mats[o.material.name] ||= o.material; o.frustumCulled = false; o.receiveShadow = true; o.renderOrder = 3;
      const f = new T.SkinnedMesh(o.geometry, this.fantasma); f.frustumCulled = false; f.renderOrder = 2; f.bind(o.skeleton, o.bindMatrix); o.parent.add(f); const c = CORTES.find(c => o.name.startsWith(c) || o.parent.name === c); if (c) (this.cortes[c] ||= []).push(o, f);
    }
    const no = n => scene.getObjectByName(n), lado = (s, l) => ({ s, ...Object.fromEntries(l.map(([k, n]) => [k, no(n + (s < 0 ? 'E' : 'D'))])) });
    this.quadril = no('quadril'); this.tronco = no('tronco'); this.cabeca = no('cabeca'); this.frente = no('frente'); this.br = [-1, 1].map(s => lado(s, [['o', 'braco'], ['c', 'cotovelo'], ['mao', 'mao']])); this.pe = [-1, 1].map(s => lado(s, [['o', 'perna'], ['j', 'joelho'], ['a', 'pe']])); this.olhos = [-1, 1].map(s => lado(s, [['o', 'olho'], ['i', 'iris']]));
    this.palma = new T.Group(); this.palma.position.set(.018, -.045, .012); this.br[1].mao.add(this.palma);
    this.mistura = new T.AnimationMixer(scene); this.clipes = {}; for (const a of animations) { const c = this.clipes[a.name] = this.mistura.clipAction(a); c.setEffectiveWeight(+(a.name === 'parado')).play(); if (PASSADA[a.name]) c.timeScale = 0; }
    this.mexidos = [this.quadril, this.tronco, this.cabeca, this.br[1].o, this.br[1].c, ...this.pe.flatMap(e => [e.o, e.j, e.a])].map(o => ({ o, q: o.quaternion.clone(), p: o.position.clone() }));
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), d = x.createRadialGradient(32, 32, 4, 32, 32, 31); d.addColorStop(0, 'rgba(20,24,34,.55)'); d.addColorStop(1, 'rgba(20,24,34,0)'); x.fillStyle = d; x.fillRect(0, 0, 64, 64);
    this.chao = new T.Mesh(new T.PlaneGeometry(.74, .91), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetUnits: -400 })); this.chao.rotation.x = -PI / 2; this.chao.position.y = .015; this.g.add(this.chao);
    this.veste(0); this.passo(.001, 0);
  }
  veste(i) { this.roupa = (i + ROUPAS.length) % ROUPAS.length; const r = ROUPAS[this.roupa]; for (const k of ['camisa', 'calca', 'sapato']) this.mats[k].color.set(r[k]); for (const c in this.cortes) for (const o of this.cortes[c]) o.visible = c === r.corte; return r.nome; }
  segura(o) { if (this.item) { this.palma.remove(this.item); this.item.traverse(x => x.geometry?.dispose()); } this.item = o || null; if (o) this.palma.add(o); }
  deita(v) { this.deitado = v; this.corpo.rotation.x = v ? -PI / 2 : 0; this.chao.visible = !v; }
  olhaPara(v) { this.alvo = v; }
  // Mola criticamente amortecida, solução exata mesmo em quadros longos.
  mola(nome, fim, w, dt) {
    const m = this.molas[nome] ||= { x: 0, v: 0 }, d = m.x - fim, b = m.v + w * d, e = Math.exp(-w * dt);
    m.v = (m.v - w * b * dt) * e; return m.x = fim + (d + b * dt) * e;
  }
  // dt em segundos; vel em m/s
  passo(dt, vel) {
    this.t += dt; const t = this.t, p = this.clipes[this.pose] && !PASSADA[this.pose] ? this.pose : 'parado', az = this.g.rotation.y, delta = az - (this.az ?? az); this.az = az;
    const curva = this.mola('curva', limita(Math.atan2(Math.sin(delta), Math.cos(delta)) / Math.max(.001, dt), -5, 5), 13, dt);
    this.vel += (vel - this.vel) * (1 - Math.exp(-14 * dt)); const v = this.vel, livre = p === 'parado' || p === 'segura', anda = livre ? suave(v / 1.1) : 0, corre = suave((v - 2.6) / 2);
    // passadas: o ciclo acompanha a distância percorrida, para o pé não escorregar
    if (anda > .001) { this.fase += dt * v / T.MathUtils.lerp(PASSADA.andar, PASSADA.correr, corre); const l = Math.floor(this.fase * 2); if (l !== this.lado && vel > .15) { this.lado = l; this.pisou?.(corre); } } else this.fase = 0;
    for (const n in PASSADA) this.clipes[n].time = this.fase % 1 * this.clipes[n].getClip().duration;
    // parado por um tempo: olha em volta, troca o peso, coça a cabeça, alonga
    let atual = p; this.ocioso = p === 'parado' && !this.item && !this.alvo && v < .08 ? this.ocioso + dt : 0; if (this.ocioso > 5) { const n = VARIACOES[this.vez % 4], c = this.clipes[n]; if (!this.varia) { this.varia = true; c.time = 0; } atual = n; if (this.ocioso - 5 > c.getClip().duration - .3) { this.ocioso = 0; this.vez++; } } if (atual === p) this.varia = false;
    if (atual !== this.antes) { this.antes = atual; if (!livre) this.clipes[atual].time = 0; }
    const k = 1 - Math.exp(-dt * 11), pesos = this.pesos ||= { parado: 1 }; pesos[atual] ??= 0; let soma = 0; for (const n in pesos) { pesos[n] += ((n === atual) - pesos[n]) * k; if (pesos[n] < .002 && n !== atual) { delete pesos[n]; this.clipes[n].setEffectiveWeight(0); } else soma += pesos[n]; }
    for (const n in pesos) this.clipes[n].setEffectiveWeight(pesos[n] / soma * (1 - anda)); this.clipes.andar.setEffectiveWeight(anda * (1 - corre)); this.clipes.correr.setEffectiveWeight(anda * corre);
    for (const { o, q, p } of this.mexidos) { o.quaternion.copy(q); o.position.copy(p); }      // desfaz os ajustes do quadro anterior: o misturador só escreve o que mudou
    this.mistura.update(dt); for (const m of this.mexidos) { m.q.copy(m.o.quaternion); m.p.copy(m.o.position); }

    let olhar = 0, vertical = 0; if (this.alvo && !this.deitado) { const d = this.alvo.clone().sub(this.g.position).applyAxisAngle(eixo, -az); olhar = limita(Math.atan2(d.x, d.z), -1.2, 1.2); vertical = limita(Math.atan2(1.61 - d.y, Math.hypot(d.x, d.z)), -.45, .5); }
    olhar = this.mola('olhar', olhar, 11, dt); vertical = this.mola('vertical', vertical, 13, dt); const e = new T.Euler(), q = new T.Quaternion(), mais = (o, x, y, z) => o.quaternion.multiply(q.setFromEuler(e.set(x, y, z)));
    const freio = livre ? this.mola('freio', limita((vel - v) / 5, -1, 1), 16, dt) : 0; mais(this.tronco, freio * .2, olhar * .24, -curva * anda * .045); mais(this.cabeca, vertical, olhar * .62, curva * anda * .02);
    if (this.item && livre) { const [, { o, c }] = this.br; o.quaternion.slerp(q.setFromAxisAngle(EX, -.56), anda); c.quaternion.slerp(q.setFromAxisAngle(EX, -1.54), anda); }
    this.frente.rotation.x = this.mola('cabelo', -freio * .3 - anda * .12 * Math.sin(this.fase * 4 * PI), 15, dt);
    if (t > this.pisca + .13) this.pisca = t + 2.6 + Math.abs(Math.sin(t * 7.3)) * 2.6; const fecha = p === 'deitado' ? 1 : suave(1 - Math.abs(t - this.pisca) / .11), vaga = Math.sin(t * .9) > .6 ? .0018 : 0;      // na cama, dorme
    for (const { o, i } of this.olhos) { o.scale.y = 1 - .93 * fecha; i.position.set(limita(olhar * .004 + vaga * (1 - anda), -.0045, .0045), -vertical * .004, 0); }
    if (livre) this.pes(dt); this.fantasma.polygonOffsetUnits = ['parado', 'nada'].includes(this.pose) ? -15000 : -23000;      // sentado ou deitado, o próprio móvel não conta como coisa na frente
  }
  // Pés em degrau e meio-fio: sobe ou desce cada pé até o chão de verdade e dobra o joelho para alcançar
  pes(dt) {
    const pos = this.g.position, az = this.g.rotation.y, q = this.quadril, l = this.pe; let baixo = 0, alto = 0; this.corpo.updateMatrixWorld(true);
    for (const e of l) { const v = e.ponto ||= new T.Vector3(); this.corpo.worldToLocal(e.a.getWorldPosition(v)); const m = v.clone().applyAxisAngle(eixo, az); e.h = this.mola('pe' + e.s, this.altura ? limita((this.altura(pos.x + m.x, pos.z + m.z) ?? pos.y) - pos.y, -.3, .3) : 0, 22, dt); baixo = Math.min(baixo, e.h); alto = Math.max(alto, v.y - .05); }
    this.chao.position.y = .015 + baixo; this.chao.scale.setScalar(1 - Math.min(alto, .3) * .4); if (l.every(e => Math.abs(e.h) < .003)) return;
    q.position.y += baixo; const Q = q.quaternion, w = new T.Quaternion(), z = new T.Quaternion(), pe = new T.Quaternion(), quadril = new T.Vector3();
    for (const e of l) {
      pe.copy(Q).multiply(e.o.quaternion).multiply(e.j.quaternion).multiply(e.a.quaternion); quadril.copy(e.o.position).applyQuaternion(Q).add(q.position); const v = e.ponto; v.y += e.h; v.sub(quadril);
      const dobra = Math.acos(limita(v.length() / .77, 0, 1)); w.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.atan2(v.x, -v.y)).multiply(z.setFromAxisAngle(EX, -Math.atan2(v.z, Math.hypot(v.x, v.y)) - dobra));
      e.o.quaternion.copy(z.copy(Q).invert()).multiply(w); e.j.quaternion.setFromAxisAngle(EX, 2 * dobra); e.a.quaternion.copy(w.multiply(e.j.quaternion).invert()).multiply(pe);
    }
  }
}

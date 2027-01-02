// The character model, skeleton, and animation clips come from the Blender-authored GLB.
// The game blends those clips and applies clothing, gaze, and terrain adjustments. Units are meters, with the feet at the origin and +Z forward.
import * as T from 'three';
import { GLTFLoader } from '../../vendor/GLTFLoader.js';
import { SHADOWS } from '../rendering/feature-flags.js';
import { adjustFeet, clamp, UP_AXIS, X_AXIS } from './character/foot-placement.js';

const PI = Math.PI,
  smooth = (x) => T.MathUtils.smoothstep(x, 0, 1);
// The legacy corte key selects the shirt mesh.
const OUTFITS = [
  {
    nome: 'camiseta amarela e jeans',
    camisa: '#e8b23c',
    calca: '#3f5f86',
    sapato: '#f3f1ec',
    corte: 'camiseta',
  },
  {
    nome: 'camisa verde e calça bege',
    camisa: '#4f8a6b',
    calca: '#c9b48f',
    sapato: '#6d4630',
    corte: 'longa',
  },
  {
    nome: 'moletom vermelho e calça preta',
    camisa: '#b9443d',
    calca: '#4d5563',
    sapato: '#e8e6e0',
    corte: 'moletom',
  },
  {
    nome: 'roupa de treino',
    camisa: '#2f9fb0',
    calca: '#48515e',
    sapato: '#ff8a4c',
    corte: 'camiseta',
  },
  {
    nome: 'camisa social',
    camisa: '#f1eee6',
    calca: '#3f5070',
    sapato: '#3a2a20',
    corte: 'social',
  },
  { nome: 'pijama', camisa: '#9fb4dc', calca: '#9fb4dc', sapato: '#d98f8f', corte: 'longa' },
];
const SHIRT_MESHES = ['camiseta', 'longa', 'moletom', 'social'],
  IDLE_VARIANTS = ['olhar', 'troca', 'cocar', 'alongar'];
const STRIDE_LENGTH = { andar: (2 * 0.375) / 0.52, correr: (2 * 0.33) / 0.27 }; // Meters per cycle, matching the stride in the Blender script.
let modelBytes;
class Character {
  #resources = new Set();

  static async cria() {
    modelBytes ||= fetch(new URL('../../data/character.glb', import.meta.url)).then((r) => {
      if (!r.ok) throw Error('personagem.glb: ' + r.status);
      return r.arrayBuffer();
    });
    modelBytes.catch(() => {
      modelBytes = null;
    });
    return new Character(await new GLTFLoader().parseAsync(await modelBytes, ''));
  }
  constructor({ scene, animations }) {
    this.g = new T.Group();
    this.corpo = new T.Group();
    this.g.add(this.corpo);
    this.corpo.add(scene);
    this.g.name = 'personagem';
    this.mats = {};
    this.stridePhase = 0;
    this.previousRoot = new T.Vector3();
    this.t = 0;
    this.pose = 'parado';
    this.vel = 0;
    this.roupa = 0;
    this.springs = {};
    this.idleTime = 0;
    this.blinkTime = 2.8;
    this.idleVariantIndex = 0;
    // Silhouette used when the character is occluded.
    this.fantasma = new T.MeshBasicMaterial({
      color: '#58b9cf',
      depthFunc: T.GreaterDepth,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: -15000,
    });
    const skinnedMeshes = [];
    this.shirtMeshes = {};
    // Record ownership before material deduplication and before gameplay can attach props.
    this.#resources.add(this.fantasma);
    scene.traverse((o) => {
      if (o.geometry) this.#resources.add(o.geometry);
      if (o.material) {
        for (const material of Array.isArray(o.material) ? o.material : [o.material]) {
          this.#resources.add(material);
          for (const value of Object.values(material))
            if (value?.isTexture) this.#resources.add(value);
        }
      }
      if (o.isSkinnedMesh) {
        skinnedMeshes.push(o);
        this.#resources.add(o.skeleton);
      }
    });
    for (const o of skinnedMeshes) {
      o.material = this.mats[o.material.name] ||= o.material;
      o.frustumCulled = false;
      o.receiveShadow = true;
      o.renderOrder = 3;
      const f = new T.SkinnedMesh(o.geometry, this.fantasma);
      f.frustumCulled = false;
      f.renderOrder = 2;
      f.bind(o.skeleton, o.bindMatrix);
      o.parent.add(f);
      const c = SHIRT_MESHES.find((c) => o.name.startsWith(c) || o.parent.name === c);
      if (c) (this.shirtMeshes[c] ||= []).push(o, f);
    }
    const getNode = (n) => scene.getObjectByName(n),
      getSide = (s, l) => ({
        s,
        ...Object.fromEntries(l.map(([k, n]) => [k, getNode(n + (s < 0 ? 'E' : 'D'))])),
      });
    this.hips = getNode('quadril');
    this.spine = getNode('tronco');
    this.head = getNode('cabeca');
    this.hair = getNode('frente');
    this.arms = [-1, 1].map((s) =>
      getSide(s, [
        ['o', 'braco'],
        ['c', 'cotovelo'],
        ['mao', 'mao'],
      ]),
    );
    this.legs = [-1, 1].map((s) =>
      getSide(s, [
        ['o', 'perna'],
        ['j', 'joelho'],
        ['a', 'pe'],
      ]),
    );
    this.eyes = [-1, 1].map((s) =>
      getSide(s, [
        ['o', 'olho'],
        ['i', 'iris'],
      ]),
    );
    this.handAnchor = new T.Group();
    this.handAnchor.position.set(0.018, -0.045, 0.012);
    this.arms[1].mao.add(this.handAnchor);
    this.mixer = new T.AnimationMixer(scene);
    this.clips = {};
    for (const a of animations) {
      const c = (this.clips[a.name] = this.mixer.clipAction(a));
      c.setEffectiveWeight(+(a.name === 'parado')).play();
      if (STRIDE_LENGTH[a.name]) c.timeScale = 0;
    }
    this.animatedBones = [
      this.hips,
      this.spine,
      this.head,
      this.arms[1].o,
      this.arms[1].c,
      ...this.legs.flatMap((e) => [e.o, e.j, e.a]),
    ].map((o) => ({ o, q: o.quaternion.clone(), p: o.position.clone() }));
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const x = c.getContext('2d'),
      d = x.createRadialGradient(32, 32, 4, 32, 32, 31);
    d.addColorStop(0, 'rgba(20,24,34,.55)');
    d.addColorStop(1, 'rgba(20,24,34,0)');
    x.fillStyle = d;
    x.fillRect(0, 0, 64, 64);
    this.chao = new T.Mesh(
      new T.PlaneGeometry(0.74, 0.91),
      new T.MeshBasicMaterial({
        map: new T.CanvasTexture(c),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetUnits: -400,
      }),
    );
    this.chao.rotation.x = -PI / 2;
    this.chao.position.y = 0.015;
    this.chao.visible = SHADOWS;
    this.g.add(this.chao);
    this.#resources.add(this.chao.geometry).add(this.chao.material).add(this.chao.material.map);
    this.veste(0);
    this.passo(0.001, 0);
  }
  dispose() {
    const resources = this.#resources;
    if (!resources) return;
    this.#resources = null;
    this.g.removeFromParent();
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot());
    this.clips = {};
    for (const resource of resources) resource.dispose();
  }
  veste(i) {
    this.roupa = (i + OUTFITS.length) % OUTFITS.length;
    const r = OUTFITS[this.roupa];
    for (const k of ['camisa', 'calca', 'sapato']) this.mats[k].color.set(r[k]);
    for (const c in this.shirtMeshes)
      for (const o of this.shirtMeshes[c]) o.visible = c === r.corte;
    return r.nome;
  }
  segura(o) {
    if (this.item) {
      this.handAnchor.remove(this.item);
      this.item.traverse((x) => x.geometry?.dispose());
    }
    this.item = o || null;
    if (o) this.handAnchor.add(o);
  }
  deita(v) {
    this.deitado = v;
    this.corpo.rotation.x = v ? -PI / 2 : 0;
    this.chao.visible = SHADOWS && !v;
  }
  olhaPara(v) {
    this.lookTarget = v;
  }
  // Solve the critically damped spring exactly, including on long frames.
  spring(name, target, w, dt) {
    const m = (this.springs[name] ||= { x: 0, v: 0 }),
      d = m.x - target,
      b = m.v + w * d,
      e = Math.exp(-w * dt);
    m.v = (m.v - w * b * dt) * e;
    return (m.x = target + (d + b * dt) * e);
  }
  // dt is in seconds and speed is in meters per second.
  passo(dt, vel) {
    this.t += dt;
    const t = this.t,
      p = this.clips[this.pose] && !STRIDE_LENGTH[this.pose] ? this.pose : 'parado',
      az = this.g.rotation.y,
      delta = az - (this.az ?? az);
    this.az = az;
    const turnRate = this.spring(
      'curva',
      clamp(Math.atan2(Math.sin(delta), Math.cos(delta)) / Math.max(0.001, dt), -5, 5),
      13,
      dt,
    );
    const root = this.g.position,
      previousRoot = this.previousRoot,
      distance = Math.hypot(root.x - previousRoot.x, root.z - previousRoot.z),
      rootJump =
        distance > Math.max(0.22, vel * dt * 2 + 0.05) || Math.abs(root.y - previousRoot.y) > 0.4,
      canWalk = !this.deitado && (p === 'parado' || p === 'segura'),
      resetContacts = rootJump || !this.wasGroundPose,
      traveled = canWalk && !rootJump && vel > 0 ? distance : 0,
      speed = dt > 0 ? traveled / dt : 0;
    previousRoot.copy(root);
    this.wasGroundPose = canWalk;
    this.vel = rootJump ? 0 : T.MathUtils.damp(this.vel, speed, 14, dt);
    const v = this.vel,
      walkBlend = canWalk ? smooth(v / 1.1) : 0,
      runBlend = smooth((v - 2.6) / 2),
      previousPhase = this.stridePhase;
    // The navigation path drives the gait. Keep phase through a stop while the blend settles.
    this.stridePhase +=
      traveled / T.MathUtils.lerp(STRIDE_LENGTH.andar, STRIDE_LENGTH.correr, runBlend);
    if (speed > 0.15 && Math.floor(this.stridePhase * 2) > Math.floor(previousPhase * 2))
      this.pisou?.(runBlend);
    for (const n in STRIDE_LENGTH)
      this.clips[n].time = (this.stridePhase % 1) * this.clips[n].getClip().duration;
    // After standing still, cycle through looking around, shifting weight, scratching, and stretching.
    let activeClip = p;
    this.idleTime =
      p === 'parado' && !this.item && !this.lookTarget && v < 0.08 ? this.idleTime + dt : 0;
    if (this.idleTime > 5) {
      const n = IDLE_VARIANTS[this.idleVariantIndex % 4],
        c = this.clips[n];
      if (!this.playingIdleVariant) {
        this.playingIdleVariant = true;
        c.time = 0;
      }
      activeClip = n;
      if (this.idleTime - 5 > c.getClip().duration - 0.3) {
        this.idleTime = 0;
        this.idleVariantIndex++;
      }
    }
    if (activeClip === p) this.playingIdleVariant = false;
    if (activeClip !== this.previousClip) {
      this.previousClip = activeClip;
      if (!canWalk) this.clips[activeClip].time = 0;
    }
    const k = 1 - Math.exp(-dt * 11),
      clipWeights = (this.clipWeights ||= { parado: 1 });
    clipWeights[activeClip] ??= 0;
    let totalWeight = 0;
    for (const n in clipWeights) {
      clipWeights[n] += ((n === activeClip) - clipWeights[n]) * k;
      if (clipWeights[n] < 0.002 && n !== activeClip) {
        delete clipWeights[n];
        this.clips[n].setEffectiveWeight(0);
      } else totalWeight += clipWeights[n];
    }
    for (const n in clipWeights)
      this.clips[n].setEffectiveWeight((clipWeights[n] / totalWeight) * (1 - walkBlend));
    this.clips.andar.setEffectiveWeight(walkBlend * (1 - runBlend));
    this.clips.correr.setEffectiveWeight(walkBlend * runBlend);
    for (const { o, q, p } of this.animatedBones) {
      o.quaternion.copy(q);
      o.position.copy(p);
    } // Restore the previous pose because the mixer only writes changed channels.
    this.mixer.update(dt);
    for (const m of this.animatedBones) {
      m.q.copy(m.o.quaternion);
      m.p.copy(m.o.position);
    }

    let yaw = 0,
      pitch = 0;
    if (this.lookTarget && !this.deitado) {
      const d = this.lookTarget.clone().sub(this.g.position).applyAxisAngle(UP_AXIS, -az);
      yaw = clamp(Math.atan2(d.x, d.z), -1.2, 1.2);
      pitch = clamp(Math.atan2(1.61 - d.y, Math.hypot(d.x, d.z)), -0.45, 0.5);
    }
    yaw = this.spring('olhar', yaw, 11, dt);
    pitch = this.spring('vertical', pitch, 13, dt);
    const e = new T.Euler(),
      q = new T.Quaternion(),
      rotateBone = (o, x, y, z) => o.quaternion.multiply(q.setFromEuler(e.set(x, y, z)));
    const braking = this.spring('freio', canWalk ? clamp((speed - v) / 5, -1, 1) : 0, 16, dt),
      turnLean = clamp(turnRate * 0.026, -0.09, 0.09) * walkBlend;
    rotateBone(this.spine, canWalk ? braking * 0.2 : 0, yaw * 0.24, -turnLean);
    rotateBone(this.head, pitch, yaw * 0.62, turnLean * 0.4);
    if (this.item && canWalk) {
      const [, { o, c }] = this.arms;
      o.quaternion.slerp(q.setFromAxisAngle(X_AXIS, -0.56), walkBlend);
      c.quaternion.slerp(q.setFromAxisAngle(X_AXIS, -1.54), walkBlend);
    }
    this.hair.rotation.x = this.spring(
      'cabelo',
      -braking * 0.3 - walkBlend * 0.12 * Math.sin(this.stridePhase * 4 * PI),
      15,
      dt,
    );
    if (t > this.blinkTime + 0.13) this.blinkTime = t + 2.6 + Math.abs(Math.sin(t * 7.3)) * 2.6;
    const blink = p === 'deitado' ? 1 : smooth(1 - Math.abs(t - this.blinkTime) / 0.11),
      eyeDrift = Math.sin(t * 0.9) > 0.6 ? 0.0018 : 0; // Keep the eyes closed while sleeping.
    for (const { o, i } of this.eyes) {
      o.scale.y = 1 - 0.93 * blink;
      i.position.set(
        clamp(yaw * 0.004 + eyeDrift * (1 - walkBlend), -0.0045, 0.0045),
        -pitch * 0.004,
        0,
      );
    }
    if (canWalk) adjustFeet(this, dt, walkBlend, runBlend, resetContacts);
    this.fantasma.polygonOffsetUnits = ['parado', 'nada'].includes(this.pose) ? -15000 : -23000; // Use a larger offset during seated and lying poses so the furniture does not occlude the character silhouette.
  }
}

export { Character as Personagem, OUTFITS as ROUPAS };

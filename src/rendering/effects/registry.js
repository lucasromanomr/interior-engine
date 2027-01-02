const effectPaths = {
  ceu: '../lighting/sky.js',
  agua: './water.js',
  cenario: './scenery.js',
  materiais: './materials.js',
  particulas: './particles.js',
  pos: './postprocessing.js',
  reflexos: './reflections.js',
  som: './audio.js',
  vegetacao: './vegetation.js',
  vida: './wildlife.js',
  visibilidade: './visibility.js',
};
// Effects modules export cria(F). They may implement passo(dt, t) for frame updates
// (in seconds), refez() for scene changes, nivel(n) for quality changes, and
// evento(name, data) for events sent by F.emite. Only pos.js implements desenha().
//
// F.q is a stable object holding the requested settings. F.nivel is 0 when off, 1 when all
// options are at minimum, and 2 otherwise. nivel(n) runs on every quality change,
// even when n is unchanged. With pos disabled, rendering bypasses pos.js.
// Reflection levels: 0 is off, 1 adds the pool and environment reflections, and
// 2 also reflects wet ground and smooth floors. Planar reflections require pos.
// F.poeQualidade accepts a preset name or partial settings. Only the panel saves
// preferences. Changes to level, shadows, vegetation, post or life invalidate
// materials. Reflection changes update uniforms without recompiling them.
//
// F.injeta shares uniform objects by reference. Materials with a custom
// onBeforeCompile must call it. Global chunks must use USE_FOG to avoid affecting
// the interior editor, which shares Three.js and has no fog.
// S.cam can switch between orthographic and perspective cameras at any time.
import * as T from 'three';
import { createFrameMetrics } from './metrics.js';
import {
  hasPreset,
  legacyPresets,
  mountVisualPanel,
  presets,
  qualityOptions,
  readNumber,
  readVisualPreferences,
  validateQuality,
} from './quality.js';

const effectOrder = [
  'ceu',
  'materiais',
  'vegetacao',
  'agua',
  'cenario',
  'particulas',
  'vida',
  'som',
  'reflexos',
  'visibilidade',
  'pos',
];
const recompileOptions = qualityOptions.slice(0, 4);
const slowFrameMs = 20;
const fastFrameMs = 18;
const reductionLevel = { reflections: 1, msaa: 2, gtao: 3, ao: 4 };
const byId = (id) => document.getElementById(id);
const v3 = (x, y, z) => ({ value: new T.Vector3(x, y, z) }),
  color = (value) => ({ value: new T.Color(value) });

export async function inicia({ S, Q, materiais, anoitece, sombra, PISO, mobileUi }) {
  const url = new URLSearchParams(location.search),
    gl = S.render.getContext();
  const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
  const softwareRenderer = /swiftshader|llvmpipe|software|basic render/i.test(
    debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : '',
  );
  const standalone = Boolean(mobileUi);
  const mobilePointer = standalone || matchMedia('(pointer: coarse)').matches;
  const { preferences, initialPreset } = readVisualPreferences(url, softwareRenderer, standalone);
  const F = {
    T,
    S,
    Q,
    PISO,
    materiais,
    sombra,
    mobileUi,
    calmo: matchMedia('(prefers-reduced-motion: reduce)').matches,
    celular: mobilePointer,
    nivel: standalone ? 0 : 2,
    predef: null,
    q: { ...presets.maxima },
    movel: preferences.movel ?? mobilePointer,
    hora: readNumber(url.get('hora'), 0, 24, standalone && S.noite ? 21 : 17),
    ciclo: !url.has('hora') && preferences.ciclo,
    chuva: readNumber(url.get('chuva'), 0, 1, 0),
    escala: 1,
    grupo: new T.Group(),
    modulos: {},
    jogo: () => (S.jogo ? window.jogo : null),
    u: {
      uTempo: { value: 0 },
      uNoite: { value: 0 },
      uSol: v3(0.5, 0.5, 0.5),
      uSolCor: color('#ffd9a8'),
      uCeuCor: color('#9ec4e6'),
      uNevoaCor: color('#d8dfe6'),
      uVento: { value: new T.Vector2(0.8, 0.35) },
      uNuvem: { value: 0.45 },
      uChuva: { value: 0 },
      uMolhado: { value: 0 },
      uEu: v3(0, -99, 0),
      uNivel: { value: 2 },
    },
    injeta(shader) {
      for (const k in F.u) shader.uniforms[k] = F.u[k];
    },
    emite(nome, d = {}) {
      for (const [k, m] of Object.entries(F.modulos)) callEffect(k, m, 'evento', nome, d);
    },
  };
  // Only reflections and post-processing consume the temporary overrides.
  let reduction = 0;
  const renderQuality = Object.create(F.q, {
    reflexos: {
      get: () =>
        reduction >= reductionLevel.reflections && canReduceReflections() ? 0 : F.q.reflexos,
    },
    aa: { get: () => (reduction >= reductionLevel.msaa && canReduceMsaa() ? 1 : F.q.aa) },
    gtao: {
      get() {
        if (reduction >= reductionLevel.ao) return 0;
        return reduction === reductionLevel.gtao ? Math.min(F.q.gtao, 1) : F.q.gtao;
      },
    },
  });
  const reflectionContext = Object.assign(Object.create(F), { q: renderQuality });
  function callEffect(name, effect, method, ...args) {
    if (!effect[method] || effect.quebrou) return;
    try {
      return effect[method](...args);
    } catch (error) {
      effect.quebrou = true;
      console.error('efeito ' + name, error);
    }
  }
  const callAll = (method, ...args) => {
    for (const name in F.modulos) callEffect(name, F.modulos[name], method, ...args);
  };
  const beforeCompile = T.Material.prototype.onBeforeCompile;
  const attachEffects = () => {
    T.Material.prototype.onBeforeCompile = function (shader, renderer) {
      if (renderer === S.render) F.injeta(shader);
      beforeCompile.call(this, shader, renderer);
    };
    F.grupo.name = 'efeitos';
    F.grupo.visible = !standalone;
    S.mundo.add(F.grupo);
  };
  if (!standalone) {
    attachEffects();
    S.fx = window.fx = F;
  }

  // Expose the initial quality before effects construct their resources.
  const initialQuality = initialPreset === 'personalizada' ? preferences.q : presets[initialPreset];
  F.comeca = {
    ...initialQuality,
    nivel:
      initialPreset === 'desligada' ? 0 : qualityOptions.some((key) => initialQuality[key]) ? 2 : 1,
  };
  // Present one precompiled frame without effects while modules initialize.
  const R = S.render,
    parallelCompile = R.extensions.has('KHR_parallel_shader_compile');

  async function compileForView(root, target, localClipping = R.localClippingEnabled) {
    const previousTarget = R.getRenderTarget(),
      previousFace = R.getActiveCubeFace(),
      previousMip = R.getActiveMipmapLevel(),
      previousClipping = R.localClippingEnabled;
    try {
      R.setRenderTarget(target);
      R.localClippingEnabled = localClipping;
      // compileAsync queues the programs synchronously before polling their readiness.
      // Restore the live frame's state as soon as that queue has been submitted.
      return root === S.cena ? R.compileAsync(root, S.cam) : R.compileAsync(root, S.cam, S.cena);
    } finally {
      R.localClippingEnabled = previousClipping;
      R.setRenderTarget(previousTarget, previousFace, previousMip);
    }
  }

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let initialFrame;
  if (!standalone) R.debug.checkShaderErrors = url.has('depura');
  if (parallelCompile && !standalone) {
    const visible = F.grupo.visible;
    F.grupo.visible = false;
    F.desenha = () => false;
    initialFrame = Promise.race([compileForView(S.cena, null), delay(6000)])
      .catch((error) => console.error('efeito aquece', error))
      .then(() => {
        try {
          R.render(S.cena, S.cam);
        } finally {
          F.grupo.visible = visible;
        }
      });
  }
  const selectedEffects = url.get('so')?.split(','); // ?so=ceu,pos loads only the named effects for debugging.
  const [loadedEffects] = await Promise.all([
    Promise.allSettled(
      effectOrder.map((k) =>
        selectedEffects && !selectedEffects.includes(k) ? null : import(effectPaths[k]),
      ),
    ),
    initialFrame,
  ]);
  // Yield between module initializations to keep the page responsive.
  const yieldToPage = () => new Promise((resolve) => setTimeout(resolve));
  let ready = false;
  async function initializeEffects() {
    for (const [index, name] of effectOrder.entries()) {
      const result = loadedEffects[index];
      if (result.status === 'rejected') {
        console.error('efeito ' + name, result.reason);
        continue;
      }
      if (result.value) {
        try {
          const context = name === 'reflexos' ? reflectionContext : F;
          const { cria } = result.value;
          F.modulos[name] = (name === 'pos' ? cria(F, renderQuality) : cria(context)) || {};
        } catch (error) {
          console.error('efeito ' + name, error);
        }
      }
      await yieldToPage();
    }
  }
  if (!standalone) await initializeEffects();
  const baseShadowSize = standalone ? S.sol.shadow.mapSize.clone() : null;
  const baseDpr = mobileUi?.resolucao ?? 2;
  if (standalone)
    F.pixelRatio = (native) => {
      if (!F.nivel) {
        const limit = F.q.auto ? (mobileUi.resolucao ?? baseDpr) : baseDpr;
        return Math.min(limit, native);
      }
      const limit = F.movel || F.q.auto ? Math.min(2, native) : native;
      return limit * F.escala;
    };

  let night = null,
    previousFrame = 0,
    frameCount = 0,
    needsWarmup = false;
  F.refez = () => {
    if (!ready) return;
    callAll('refez');
    restartSampling(2000);
    S.sujo = true;
  };
  F.poeQualidade = (value) => {
    const isPreset = hasPreset(value);
    const quality = isPreset ? presets[value] : validateQuality(value, F.q);
    const previous = { ...F.q, nivel: F.nivel };
    const first = !F.predef;
    F.predef = isPreset
      ? value
      : Object.keys(presets).find(
          (name) =>
            name !== 'desligada' &&
            Object.keys(quality).every((key) => presets[name][key] === quality[key]),
        ) || 'personalizada';
    Object.assign(F.q, quality);
    const level = (F.nivel =
      F.predef === 'desligada' ? 0 : qualityOptions.some((key) => quality[key]) ? 2 : 1);
    const recompile =
      first ||
      previous.nivel !== level ||
      recompileOptions.some((key) => previous[key] !== quality[key]);
    F.escala = quality.resolucao;
    resetAdaptiveQuality();
    F.u.uNivel.value = level;
    F.grupo.visible = level > 0;
    S.render.toneMapping = level && useDirectRender() ? T.NeutralToneMapping : T.NoToneMapping;
    callAll('nivel', level);
    if (standalone && !level) restoreBaseShadowSize();
    if (recompile) {
      night = null;
      if (!level) {
        F.u.uChuva.value = F.u.uMolhado.value = 0;
        anoitece(!!S.noite, standalone);
        S.luz?.();
      }
      S.cena.traverse((object) => {
        for (const material of [object.material].flat()) if (material) material.needsUpdate = true;
      });
      needsWarmup = true;
    }
    restartSampling(2000);
    sombra();
    panel.updateWeather();
    panel.updateQuality();
    panel.updateAutomaticStatus(renderQuality);
  };
  F.poeNivel = (level) => F.poeQualidade(legacyPresets[level]);
  const useDirectRender = () =>
    F.nivel < 2 || !F.q.pos || !F.modulos.pos?.desenha || F.modulos.pos.quebrou;

  function restoreBaseShadowSize() {
    const shadow = S.sol.shadow;
    if (shadow.mapSize.equals(baseShadowSize)) return;
    shadow.map?.dispose();
    shadow.map = null;
    shadow.mapSize.copy(baseShadowSize);
  }

  // Averaging catches dropped refreshes that can leave the median at 16.7 ms.
  const metrics = createFrameMetrics(F, gl);
  const featureCosts = [];
  const retryAt = { resolution: 0, effects: 0, raise: 0 };
  const retryDelay = { resolution: 180000, effects: 180000, raise: 15000 };
  let sampledMs = 0,
    samples = 0,
    sampleAfter = 0,
    slowWindows = 0,
    fastWindows = 0,
    lastRaise = -Infinity,
    trial = null,
    stalls = 0,
    samplingPaused = false,
    lastGame,
    lastBuilding,
    lastFloor,
    lastCamera;

  function restartSampling(ms, now = performance.now()) {
    sampledMs = samples = slowWindows = fastWindows = 0;
    metrics.takeAdaptiveGpuTime();
    sampleAfter = Math.max(sampleAfter, now + ms);
  }

  function nextReduction() {
    if (useDirectRender()) return 0;
    const { reflections, msaa, gtao, ao } = reductionLevel;
    if (reduction < reflections && canReduceReflections()) return reflections;
    if (reduction < msaa && canReduceMsaa()) return msaa;
    if (F.ajustes.ao <= 0) return 0;
    if (reduction < gtao && F.q.gtao === 2) return gtao;
    if (reduction < ao && F.q.gtao > 0) return ao;
    return 0;
  }

  function canReduceReflections() {
    const { reflexos, cityReflection, waterMirror } = F.q;
    const effect = F.modulos.reflexos;
    return (
      effect?.nivel &&
      !effect.quebrou &&
      reflexos &&
      (reflexos > 1 || cityReflection || waterMirror)
    );
  }

  function canReduceMsaa() {
    return F.q.aa === 2 && !F.movel && F.modulos.pos?.msaaAvailable;
  }

  function resetAdaptiveQuality() {
    trial = null;
    reduction = featureCosts.length = 0;
    lastRaise = -Infinity;
    retryAt.resolution = retryAt.effects = retryAt.raise = stalls = 0;
    retryDelay.resolution = retryDelay.effects = 180000;
    retryDelay.raise = 15000;
  }

  function setAdaptiveQuality(scale, detail, now) {
    F.escala = scale;
    if (detail !== reduction) {
      const { reflexos, aa } = renderQuality;
      reduction = detail;
      if (renderQuality.reflexos !== reflexos)
        callEffect('reflexos', F.modulos.reflexos, 'nivel', F.nivel);
      if (renderQuality.aa !== aa) callEffect('pos', F.modulos.pos, 'nivel', F.nivel);
    }
    panel.updateAutomaticStatus(renderQuality);
    restartSampling(1500, now);
  }

  function backOff(kind, now) {
    retryAt[kind] = now + retryDelay[kind];
    retryDelay[kind] = Math.min(600000, retryDelay[kind] * 2);
  }

  function finishTrial(frameMs, gpuMs, now) {
    const { kind, scale, detail, frame, gpu } = trial;
    if (kind === 'raise') {
      if (frameMs > slowFrameMs) {
        setAdaptiveQuality(scale, detail, now);
        backOff(kind, now);
      } else lastRaise = now;
    } else if (frameMs <= slowFrameMs || frameMs <= frame * 0.92) {
      if (kind === 'effects') {
        featureCosts[reduction] = {
          previous: detail,
          frame: Math.max(0, frame - frameMs),
          gpu: gpu && gpuMs ? Math.max(0, gpu - gpuMs) : null,
        };
      }
    } else {
      // Small effect savings can add up. Compare the sequence to its original baseline.
      const next = kind === 'effects' ? nextReduction() : 0;
      if (next) {
        setAdaptiveQuality(scale, next, now);
        return;
      }
      setAdaptiveQuality(scale, detail, now);
      backOff(kind, now);
    }
    trial = null;
  }

  function adaptResolution(ms, now) {
    if (!F.q.auto) {
      if (reduction || F.escala !== F.q.resolucao) {
        trial = null;
        setAdaptiveQuality(F.q.resolucao, 0, now);
      }
      return;
    }
    const paused = Boolean(document.hidden || S.ritmoLimitado || renderHold);
    if (paused || samplingPaused) {
      if (paused !== samplingPaused) restartSampling(1000, now);
      samplingPaused = paused;
      return;
    }
    const inside = S.dentro;
    if (
      S.jogo !== lastGame ||
      inside?.id !== lastBuilding ||
      inside?.k !== lastFloor ||
      S.cam !== lastCamera
    ) {
      lastGame = S.jogo;
      lastBuilding = inside?.id;
      lastFloor = inside?.k;
      lastCamera = S.cam;
      stalls = 0;
      if (trial) {
        setAdaptiveQuality(trial.scale, trial.detail, now);
        trial = null;
      }
      return restartSampling(2000, now);
    }

    // Isolated loading stalls do not describe the steady rendering cost.
    if (ms > 250) {
      if (++stalls < 6) return restartSampling(1000, now);
    } else stalls = 0;
    if (now < sampleAfter || ms <= 0) return;
    if (!samples) metrics.takeAdaptiveGpuTime();
    sampledMs += ms;
    if (++samples < 8 || sampledMs < 1000) return;
    const frame = sampledMs / samples;
    const gpu = metrics.takeAdaptiveGpuTime();
    sampledMs = samples = 0;
    if (trial) return finishTrial(frame, gpu, now);

    const scale = F.escala;
    const maxScale = F.q.resolucao;
    const minScale = Math.round(Math.max(0.35, maxScale * 0.55) * 20) / 20;
    if (frame > slowFrameMs) {
      fastWindows = 0;
      if (++slowWindows < 2) return;
      // A short GPU interval amid missed refreshes points away from a pixel bottleneck.
      if (scale > minScale && now >= retryAt.resolution && (!gpu || gpu >= 14)) {
        const target = Math.min(
          scale - 0.1,
          Math.max(scale - 0.2, scale * Math.sqrt(fastFrameMs / frame)),
        );
        trial = { kind: 'resolution', scale, detail: reduction, frame, gpu };
        setAdaptiveQuality(Math.max(minScale, Math.round(target * 20) / 20), reduction, now);
      } else if (now >= retryAt.effects) {
        const next = nextReduction();
        if (next) {
          trial = { kind: 'effects', scale, detail: reduction, frame, gpu };
          setAdaptiveQuality(scale, next, now);
        }
      }
      if (trial && now - lastRaise < 8000) {
        backOff('raise', now);
        lastRaise = -Infinity;
      }
      return;
    }

    slowWindows = 0;
    if (frame >= fastFrameMs) {
      fastWindows = 0;
      return;
    }
    if ((!reduction && scale >= maxScale) || ++fastWindows < 4 || now < retryAt.raise) return;
    const effects = featureCosts[reduction];
    const nextScale = reduction ? scale : Math.min(maxScale, (Math.round(scale * 20) + 1) / 20);
    const areaIncrease = (nextScale / scale) ** 2 - 1;
    const predicted = gpu
      ? gpu + (effects ? (effects.gpu ?? 2) : gpu * areaIncrease)
      : frame + (effects ? Math.min(3, effects.frame) : frame * areaIncrease * 0.5);
    if (predicted >= (gpu ? fastFrameMs : slowFrameMs)) return;
    trial = { kind: 'raise', scale, detail: reduction, frame, gpu };
    setAdaptiveQuality(nextScale, effects?.previous ?? 0, now);
  }
  const onVisibilityChange = () => {
    previousFrame = 0;
    restartSampling(1000);
  };
  if (!standalone) document.addEventListener('visibilitychange', onVisibilityChange);

  // The game button jumps to dusk or late afternoon.
  F.noite = (enabled) => {
    if (!F.nivel && !standalone) return;
    F.hora = enabled ? 21 : 17;
    night = enabled;
    if (standalone) F.u.uNoite.value = Number(enabled);
    panel.updateWeather();
  };
  F.passo = (now) => {
    if (!ready) return;
    const ms = now - (previousFrame || now - 16);
    previousFrame = now;
    metrics.tick(now);
    if (!F.nivel) return;

    const dt = Math.min(0.05, Math.max(0.001, ms / 1000)),
      uniforms = F.u;
    if (!F.calmo) uniforms.uTempo.value += dt;
    if (F.ciclo && !F.calmo) F.hora = (F.hora + dt / 60) % 24; // A full day takes 24 minutes.
    const smoothstep = (min, max, value) => {
      const t = Math.min(1, Math.max(0, (value - min) / (max - min)));
      return t * t * (3 - 2 * t);
    };
    uniforms.uNoite.value = 1 - smoothstep(5, 6.8, F.hora) + smoothstep(18, 19.6, F.hora);
    uniforms.uChuva.value += (F.chuva - uniforms.uChuva.value) * Math.min(1, dt * 0.8);
    uniforms.uMolhado.value +=
      (F.chuva - uniforms.uMolhado.value) * Math.min(1, dt * (F.chuva ? 0.35 : 0.05));
    const game = F.jogo();
    if (game) uniforms.uEu.value.copy(game.pos);
    else uniforms.uEu.value.y = -99;

    const isNight = uniforms.uNoite.value > 0.5;
    if (isNight !== night) {
      night = isNight;
      anoitece(isNight, true);
    }
    callAll('passo', dt, uniforms.uTempo.value);
    if (needsWarmup) {
      needsWarmup = false;
      F.aquece();
    }
    adaptResolution(ms, now);
    if (++frameCount % 30 === 0) panel.updateWeather();
    S.sujo = true;
  };
  // Keep the last frame visible while shaders compile or vegetation is calculated.
  let renderHold = null,
    warmupTask = null,
    repeatWarmup = false;
  const holds = new Set();
  F.segura = (p) => {
    const q = Promise.race([Promise.resolve(p).catch(() => {}), delay(10000)]).then(() => {
      holds.delete(q);
      if (!holds.size) {
        renderHold = null;
        previousFrame = 0;
        S.sujo = true;
      }
    });
    holds.add(q);
    return (renderHold = q);
  };

  const sceneTarget = () => (useDirectRender() ? null : F.modulos.pos.alvoCena);
  async function warmupScene() {
    F.modulos.vegetacao?.cortes?.();
    const target = sceneTarget();
    await Promise.all([
      compileForView(S.cena, target),
      target && Promise.resolve().then(() => F.modulos.pos?.prepara?.()),
    ]);
  }

  F.aquece = () => {
    if (!F.nivel || !parallelCompile || !ready) return Promise.resolve();
    if (warmupTask) {
      repeatWarmup = true;
      return warmupTask;
    }
    warmupTask = F.segura(
      (async () => {
        do {
          repeatWarmup = false;
          await Promise.race([warmupScene(), delay(6000)]);
        } while (repeatWarmup && F.nivel);
      })()
        .catch((error) => console.error('efeito aquece', error))
        .finally(() => {
          warmupTask = null;
        }),
    );
    return warmupTask;
  };

  // Start compiling immediately so callers can restore temporary clipping before awaiting.
  F.aqueceFora = async (root) => {
    if (!F.nivel || !parallelCompile || !ready) return;
    try {
      if (root === S.cena) {
        // Game entry temporarily clips the live block, then warms the restored scene separately.
        F.modulos.vegetacao?.cortes?.();
        const clipped = new T.Group();
        root.traverse((object) => {
          if (!object.isMesh) return;
          const materials = [object.material].flat().filter((mat) => mat?.clippingPlanes?.length);
          if (materials.length) clipped.add(clippingMesh(object, materials));
        });
        root = clipped;
      }
      await Promise.race([compileForView(root, sceneTarget()), delay(6000)]);
    } catch (error) {
      console.error('efeito aquece', error);
    }
  };

  // Input pauses speculative submissions. Entering the game cancels unfinished work.
  let lastInput = 0,
    speculativeWarmup;
  if (!standalone)
    for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchmove'])
      addEventListener(
        e,
        () => {
          lastInput = performance.now();
        },
        { passive: true, capture: true },
      );
  const waitForIdle = async (signal) => {
    for (;;) {
      signal.throwIfAborted();
      await new Promise((resolve) => (window.requestIdleCallback || setTimeout)(resolve));
      signal.throwIfAborted();
      if (
        ready &&
        F.nivel &&
        !renderHold &&
        !document.hidden &&
        !S.dentro &&
        !byId('quarteirao').hidden &&
        !byId('qjoga')?.disabled &&
        performance.now() - lastInput > 1500
      )
        return;
      await delay(500);
    }
  };

  function clippingMesh(object, material) {
    if (object.isInstancedMesh) {
      const mesh = new T.InstancedMesh(object.geometry, material, 0);
      mesh.instanceColor = object.instanceColor;
      mesh.morphTexture = object.morphTexture;
      return mesh;
    }
    if (object.isSkinnedMesh) return new T.SkinnedMesh(object.geometry, material);
    return new T.Mesh(object.geometry, material);
  }

  async function warmupGame(signal) {
    const privateMaterials = [];
    let character, completed;
    function dispose() {
      character?.dispose();
      character = null;
      for (const material of privateMaterials) material.dispose();
      privateMaterials.length = 0;
    }

    signal.addEventListener('abort', dispose, { once: true });
    try {
      await delay(1500);
      await waitForIdle(signal);
      await import('../../game/session.js');
      await waitForIdle(signal);
      if (navigator.userActivation?.hasBeenActive) {
        const { esquenta } = await import('../../game/interactions.js');
        signal.throwIfAborted();
        esquenta();
      }
      await waitForIdle(signal);
      const { Personagem } = await import('../../game/character.js');
      signal.throwIfAborted();
      character = await Personagem.cria();
      signal.throwIfAborted();
      const { pele } = await import('./materials.js');
      await waitForIdle(signal);
      pele(F, character.mats.pele);
      S.windowLighting.enableMeshes(character.g);
      await compileForView(character.g, sceneTarget());
      signal.throwIfAborted();

      // Hidden effects use no planes. Streets use two planes, towers use one,
      // and merged meshes can use either clipped variant.
      const seen = new Set(),
        variants = [],
        groupsNamed = (name) => F.grupo.children.filter((group) => group.name === name);
      for (const [groups, planeCount] of [
        [[F.grupo], 0],
        [[...S.fixos.slice(1), ...groupsNamed('vegetacao'), ...groupsNamed('fundidos')], 2],
        [[...S.predios.values(), ...groupsNamed('fundidos')], 1],
      ])
        for (const group of groups)
          group.traverse((object) => {
            if (!object.isMesh) return;
            const material = object.userData.inteiro || object.material;
            if (!material?.isMaterial) return;
            const key = [
              material.uuid,
              object.isInstancedMesh,
              object.isSkinnedMesh,
              planeCount,
            ].join();
            if (seen.has(key)) return;
            seen.add(key);
            variants.push([object, material, planeCount]);
          });

      for (let i = 0; i < variants.length; i += 8) {
        await waitForIdle(signal);
        const batch = new T.Group();
        for (const [object, material, planeCount] of variants.slice(i, i + 8)) {
          if (!planeCount && !material.clippingPlanes?.length) {
            batch.add(clippingMesh(object, material));
            continue;
          }
          const variant = material.clone();
          // Window-lighting registration and other compile hooks belong to the source material.
          variant.onBeforeCompile = (shader, renderer) =>
            material.onBeforeCompile(shader, renderer);
          variant.customProgramCacheKey = () => material.customProgramCacheKey();
          variant.clippingPlanes = planeCount
            ? Array.from({ length: planeCount }, () => new T.Plane(new T.Vector3(0, -1, 0), 1e4))
            : null;
          variant.clipIntersection = planeCount > 1;
          variant.clipShadows = planeCount === 1;
          privateMaterials.push(variant);
          batch.add(clippingMesh(object, variant));
        }
        await compileForView(batch, sceneTarget(), true);
      }
      signal.throwIfAborted();
      // Three.js keeps these shared programs cached while their warmup materials live.
      F.adiantado = [character, ...privateMaterials];
      completed = true;
    } finally {
      signal.removeEventListener('abort', dispose);
      if (!completed) dispose();
    }
  }
  // Game entry prepares clipping and the off-screen floor, so switching modes does not recompile the whole block.
  let renderState = '';
  const step = F.passo;
  F.passo = (now) => {
    if (S.jogo) speculativeWarmup?.abort();
    if (ready && F.nivel) {
      const c = [!!S.jogo, !S.jogo && S.dentro?.id, S.cam.id, R.localClippingEnabled].join();
      if (c !== renderState) {
        renderState = c;
        needsWarmup = true;
        callEffect('materiais', F.modulos.materiais || {}, 'passo', 1);
      }
    }
    step(now);
  };
  F.desenha = () => {
    if (!ready || (renderHold && (!standalone || F.nivel))) {
      S.sujo = true;
      return false;
    }
    const measuring = metrics.beginRender();
    try {
      if (!useDirectRender()) {
        if (R.domElement.width < 2 || R.domElement.height < 2) return false;
        callEffect('pos', F.modulos.pos, 'desenha');
        if (!F.modulos.pos.quebrou) return true;
        S.render.setRenderTarget(null);
        S.render.toneMapping = T.NeutralToneMapping;
      }
      S.render.render(S.cena, S.cam);
      return true;
    } finally {
      metrics.endRender(measuring);
    }
  };

  const refreshMobileQuality = () => {
    const restoreReflections = renderQuality.reflexos !== F.q.reflexos;
    if (trial) F.escala = trial.scale;
    resetAdaptiveQuality();
    if (restoreReflections) callEffect('reflexos', F.modulos.reflexos, 'nivel', F.nivel);
    panel.updateAutomaticStatus(renderQuality);
    // Only sky and post-processing recreate targets for the mobile option.
    for (const key of ['ceu', 'pos']) {
      if (F.modulos[key]) callEffect(key, F.modulos[key], 'nivel', F.nivel);
    }
    metrics.clearSamples();
    restartSampling(1500);
    sombra();
    S.sujo = true;
  };
  let panel;
  async function finishInitialization() {
    for (const k in F.modulos) {
      callEffect(k, F.modulos[k], 'refez');
      await yieldToPage();
    }
    ready = true;
    F.poeQualidade(initialPreset === 'personalizada' ? preferences.q : initialPreset);
  }

  if (standalone) {
    // Leave the live renderer on its original path until the panel and modules are ready.
    const { cena, mundo, bairro } = S;
    const { onBeforeRender, onAfterRender } = cena;
    const { autoClear, toneMapping } = R;
    const matrixAutoUpdate = [cena.matrixAutoUpdate, mundo.matrixAutoUpdate];
    const updateWorldMatrix = Object.getOwnPropertyDescriptor(mundo, 'updateMatrixWorld');
    const extras = bairro?.extras;
    const open = byId('fxabre');
    const onOpen = open?.onclick;
    const onOpenKey = open?.onkeydown;
    const controls = open?.getAttribute('aria-controls');
    const expanded = open?.getAttribute('aria-expanded');
    try {
      panel = F.visualPanel = mountVisualPanel(F, preferences, metrics, refreshMobileQuality);
      const openPanel = open.onclick;
      open.onclick = onOpen;
      attachEffects();
      await initializeEffects();
      if (!url.has('hora')) F.hora = S.noite ? 21 : 17;
      await finishInitialization();
      open.onclick = openPanel;
    } catch (error) {
      ready = false;
      F.nivel = 0;
      F.u.uNivel.value = 0;
      callAll('nivel', 0);
      F.grupo.removeFromParent();
      cena.getObjectByName('fim-da-vista')?.removeFromParent();
      T.Material.prototype.onBeforeCompile = beforeCompile;
      Object.assign(cena, { onBeforeRender, onAfterRender });
      [cena.matrixAutoUpdate, mundo.matrixAutoUpdate] = matrixAutoUpdate;
      if (updateWorldMatrix) Object.defineProperty(mundo, 'updateMatrixWorld', updateWorldMatrix);
      else delete mundo.updateMatrixWorld;
      if (bairro) bairro.extras = extras;
      Object.assign(R, { autoClear, toneMapping });
      R.setRenderTarget(null);
      restoreBaseShadowSize();
      if (open) {
        open.onclick = onOpen;
        open.onkeydown = onOpenKey;
        for (const [attribute, value] of [
          ['aria-controls', controls],
          ['aria-expanded', expanded],
        ]) {
          if (value === null) open.removeAttribute(attribute);
          else open.setAttribute(attribute, value);
        }
      }
      byId('fxpainel')?.remove();
      metrics.element.remove();
      metrics.clearSamples();
      anoitece(!!S.noite, true);
      S.luz?.();
      sombra();
      throw error;
    }
    R.debug.checkShaderErrors = url.has('depura');
    document.addEventListener('visibilitychange', onVisibilityChange);
    S.fx = window.fx = F;
  } else {
    panel = F.visualPanel = mountVisualPanel(F, preferences, metrics, refreshMobileQuality);
    await finishInitialization();
  }
  if (!standalone && parallelCompile && !selectedEffects) {
    const controller = (speculativeWarmup = new AbortController());
    const cancelWarmup = () => controller.abort();
    R.domElement.addEventListener('webglcontextlost', cancelWarmup, { once: true });
    warmupGame(controller.signal)
      .catch((error) => {
        if (!controller.signal.aborted) console.warn('efeito adianta', error);
      })
      .finally(() => {
        R.domElement.removeEventListener('webglcontextlost', cancelWarmup);
        speculativeWarmup = null;
      });
  }
  return F;
}

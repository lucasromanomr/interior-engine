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
// F.q is a stable object shared across effects. F.nivel is 0 when off, 1 when all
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
import { cede } from '../../workers/pool.js';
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
    parallelCompile = !!gl.getExtension('KHR_parallel_shader_compile'),
    shaderPending = {},
    compiledPrograms = new WeakSet();
  let initialFrame = null,
    environmentGenerator = null;
  if (!standalone) R.debug.checkShaderErrors = url.has('depura');
  if (parallelCompile && !standalone) {
    skipPendingPrograms();
    environmentGenerator = new T.PMREMGenerator(R);
    preparePrograms(
      collectPrograms(
        () => environmentGenerator.fromScene(new T.Scene(), 0.02, 0.1, 50).dispose(),
        null,
      ),
    ).catch(() => {}); // Warm up the environment shaders the sky needs on its first frame.
    F.desenha = () => {
      initialFrame ||= preparePrograms(collectPrograms(() => R.render(S.cena, S.cam), []))
        .catch(() => {})
        .then(() => {
          const v = F.grupo.visible;
          F.grupo.visible = false;
          R.render(S.cena, S.cam);
          F.grupo.visible = v;
        });
      return false;
    };
  }
  const selectedEffects = url.get('so')?.split(','); // ?so=ceu,pos loads only the named effects for debugging.
  const loadedEffects = await Promise.allSettled(
    effectOrder.map((k) =>
      selectedEffects && !selectedEffects.includes(k) ? null : import(effectPaths[k]),
    ),
  );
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
          F.modulos[name] = result.value.cria(F) || {};
        } catch (error) {
          console.error('efeito ' + name, error);
        }
      }
      await yieldToPage();
    }
  }
  if (!standalone) {
    await initializeEffects();
    await initialFrame;
  }
  const baseShadowSize = standalone ? S.sol.shadow.mapSize.clone() : null;
  const baseDpr = mobileUi?.resolucao ?? 2;
  if (standalone)
    F.pixelRatio = (native) => {
      if (!F.nivel) return Math.min(baseDpr, native);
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
    resetSampling();
    restartSampling(2000);
    sombra();
    panel.updateWeather();
    panel.updateQuality();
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

  // Adaptive resolution uses the median frame interval over one second. Keep the current scale between 18 and 22 ms.
  // Lower the scale after two slow windows and raise it after several fast ones. Double the delay if a raise makes frames slower.
  // Restore sharpness and back off if the lowest scale fails to improve performance.
  const sampleWindow = [];
  let windowStart = 0,
    sampleAfter = 0,
    slowWindows,
    fastWindows,
    windowsToRaise,
    lastRaise;
  let downscaleTrial,
    downscaleLockedUntil,
    lockDuration,
    stalls = 0,
    lastView = [];

  function restartSampling(ms = 0) {
    sampleWindow.length = 0;
    windowStart = 0;
    sampleAfter = Math.max(sampleAfter, performance.now() + ms);
  }

  function resetSampling() {
    slowWindows = fastWindows = downscaleLockedUntil = 0;
    windowsToRaise = 4;
    lastRaise = -1e9;
    downscaleTrial = null;
    lockDuration = 180000;
  }
  resetSampling();

  function setRenderScale(scale, now) {
    F.escala = scale;
    slowWindows = fastWindows = 0;
    sampleAfter = now + 1500;
  }

  function adaptResolution(ms, now) {
    const maxScale = F.q.resolucao;
    const minScale = Math.round(Math.max(0.35, maxScale * 0.55) * 20) / 20;
    if (!F.q.auto) {
      F.escala = maxScale;
      return;
    }
    const inside = S.dentro;
    const view = [S.jogo, inside?.id, inside?.k, S.cam];
    if (view.some((value, index) => value !== lastView[index])) {
      lastView = view;
      resetSampling();
      return restartSampling(2000);
    }
    if (document.hidden) return restartSampling(1000);

    // Ignore isolated loading stalls. Six consecutive stalls indicate a sustained slowdown.
    if (ms > 250) {
      if (++stalls < 6) return restartSampling(1000);
    } else stalls = 0;
    if (now < sampleAfter) return;
    windowStart ||= now;
    sampleWindow.push(ms);
    if (now - windowStart < 1000 || sampleWindow.length < 8) return;

    const median = sampleWindow.sort((a, b) => a - b)[sampleWindow.length >> 1];
    sampleWindow.length = 0;
    windowStart = now;
    if (median > 22) {
      fastWindows = 0;
      if (++slowWindows < 2 || now < downscaleLockedUntil) return;
      if (now - lastRaise < 8000) {
        windowsToRaise = Math.min(60, windowsToRaise * 2);
        lastRaise = -1e9;
      }
      if (F.escala > minScale) {
        downscaleTrial ||= { scale: F.escala, median };
        const target = Math.min(
          F.escala - 0.05,
          Math.max(F.escala - 0.2, F.escala * Math.sqrt(18 / median)),
        );
        setRenderScale(Math.max(minScale, Math.round(target * 20) / 20), now);
      } else if (downscaleTrial) {
        if (median > downscaleTrial.median * 0.9) {
          setRenderScale(downscaleTrial.scale, now);
          downscaleLockedUntil = now + lockDuration;
          lockDuration = Math.min(600000, lockDuration * 2);
        }
        downscaleTrial = null;
      }
    } else {
      slowWindows = 0;
      downscaleTrial = null;
      if (median >= 18) fastWindows = 0;
      else if (F.escala < maxScale && ++fastWindows >= windowsToRaise) {
        if (lastRaise > 0) windowsToRaise = Math.max(4, windowsToRaise / 2);
        lastRaise = now;
        setRenderScale(Math.min(maxScale, Math.round((F.escala + 0.05) * 20) / 20), now);
      }
    }
  }
  const onVisibilityChange = () => {
    previousFrame = 0;
    restartSampling(1000);
  };
  if (!standalone) document.addEventListener('visibilitychange', onVisibilityChange);
  const metrics = createFrameMetrics(F, gl);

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
  const holds = new Set(),
    delay = (ms) => new Promise((f) => setTimeout(f, ms));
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
  // Walk the complete frame, including shadows and post-processing, stopping each object after program creation.
  // The driver compiles in parallel with the required lighting, clipping and render target. Extra entries are off-screen material-object pairs.
  // Return programs that the renderer has not used yet.
  function collectPrograms(draw, extraMeshes) {
    const stopAtProgram = () => {
        throw shaderPending;
      },
      renderBufferDirect = R.renderBufferDirect,
      checkShaderErrors = R.debug.checkShaderErrors,
      shadowNeedsUpdate = R.shadowMap.needsUpdate,
      previousTarget = R.getRenderTarget(),
      lightShadows = [],
      previousUniformReaders = R.info.programs.map((p) => [p, p.getUniforms]),
      glDescriptors = {};
    const replaceGlMethod = (n, f) => {
      glDescriptors[n] = Object.getOwnPropertyDescriptor(gl, n);
      gl[n] = f;
    };
    S.cena.traverse((o) => {
      if (o.isLight && o.shadow) {
        lightShadows.push([o.shadow, o.shadow.needsUpdate]);
        o.shadow.needsUpdate = true;
      }
    });
    try {
      for (const [p] of previousUniformReaders) p.getUniforms = stopAtProgram;
      replaceGlMethod('getProgramInfoLog', stopAtProgram);
      for (const n of [
        'clear',
        'clearBufferfv',
        'clearBufferiv',
        'clearBufferuiv',
        'clearBufferfi',
        'blitFramebuffer',
        'invalidateFramebuffer',
        'drawElements',
        'drawArrays',
        'drawRangeElements',
        'drawElementsInstanced',
        'drawArraysInstanced',
      ])
        replaceGlMethod(n, () => {});
      R.renderBufferDirect = (cam, scene, ...r) => {
        try {
          renderBufferDirect(cam, scene, ...r);
        } catch (x) {
          if (x !== shaderPending) throw x;
        }
        if (extraMeshes && scene === S.cena) {
          const l = extraMeshes;
          extraMeshes = null;
          for (const [m, o] of l) R.renderBufferDirect(cam, scene, o.geometry, m, o, null);
        }
      };
      R.debug.checkShaderErrors = R.shadowMap.needsUpdate = true;
      draw();
    } finally {
      R.renderBufferDirect = renderBufferDirect;
      R.debug.checkShaderErrors = checkShaderErrors;
      for (const [p, f] of previousUniformReaders) p.getUniforms = f;
      for (const n in glDescriptors)
        if (glDescriptors[n]) Object.defineProperty(gl, n, glDescriptors[n]);
        else delete gl[n];
      for (const [l, v] of lightShadows) l.needsUpdate = v;
      R.shadowMap.needsUpdate = shadowNeedsUpdate;
      R.setRenderTarget(previousTarget);
    }
    return R.info.programs.filter((p) => !compiledPrograms.has(p));
  }
  // Wait for driver compilation, then read uniforms and attributes in small batches.
  async function preparePrograms(l) {
    while (!gl.isContextLost() && l.some((p) => p.program && !p.isReady()))
      await new Promise((f) => setTimeout(f, 10));
    if (gl.isContextLost()) return;
    let t = performance.now();
    for (const p of l)
      if (p.program && !compiledPrograms.has(p)) {
        compiledPrograms.add(p);
        p.getUniforms();
        p.getAttributes();
        if (performance.now() - t > 8) {
          await cede();
          t = performance.now();
        }
      }
  }
  // Skip newly visible objects with pending shaders until their programs become ready.
  function skipPendingPrograms() {
    const renderBufferDirect = R.renderBufferDirect,
      getProgramParameter = gl.getProgramParameter;
    let skip = false;
    gl.getProgramParameter = (p, q) => {
      if (skip && q === gl.ACTIVE_UNIFORMS && !getProgramParameter.call(gl, p, 37297))
        throw shaderPending;
      return getProgramParameter.call(gl, p, q);
    }; // 37297: COMPLETION_STATUS_KHR
    R.renderBufferDirect = (cam, scene, ...r) => {
      skip = !scene || scene === S.cena;
      try {
        renderBufferDirect(cam, scene, ...r);
      } catch (x) {
        if (x !== shaderPending) throw x;
        S.sujo = true;
        if (!scene)
          queueMicrotask(() => {
            R.shadowMap.needsUpdate = true;
          });
      } finally {
        skip = false;
      }
    };
  }
  const collectMeshes = (root, f = () => true) => {
    const l = [];
    root.traverse((o) => {
      if (o.isMesh || o.isPoints || o.isLine || o.isSprite)
        for (const m of [o.material].flat()) if (m && f(o, m)) l.push([m, o]);
    });
    return l;
  };
  const collectScenePrograms = (
    extraMeshes = collectMeshes({ traverse: (f) => S.cena.traverseVisible(f) }, (o) =>
      o.layers.test(S.cam.layers),
    ),
  ) => {
    F.modulos.vegetacao?.cortes?.();
    return collectPrograms(() => {
      R.setRenderTarget(null);
      if (useDirectRender()) R.render(S.cena, S.cam);
      else F.modulos.pos.desenha();
    }, extraMeshes);
  };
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
          await preparePrograms(collectScenePrograms());
        } while (repeatWarmup);
      })()
        .catch((x) => console.error('efeito aquece', x))
        .finally(() => {
          warmupTask = null;
        }),
    );
    return warmupTask;
  };
  // Warm up off-screen objects while the scene keeps rendering. The caller reveals them after this resolves.
  F.aqueceFora = async (root) => {
    if (!F.nivel || !parallelCompile || !ready) return;
    try {
      if (root === S.cena)
        return await Promise.race([
          preparePrograms(collectScenePrograms(collectMeshes(root))),
          delay(6000),
        ]);
      // In Three.js r188, compile only the floor using the final frame's clipping, lighting and color space.
      const target = R.getRenderTarget();
      let task;
      try {
        R.setRenderTarget(useDirectRender() ? null : F.modulos.pos.alvoCena);
        task = R.compileAsync(root, S.cam, S.cena);
      } finally {
        R.setRenderTarget(target);
      }
      await Promise.race([task, delay(6000)]);
    } catch (x) {
      console.error('efeito aquece', x);
    }
  };
  // Prepare game modules, character and clipping shaders while the browser is idle.
  // Input delays the next batch and entering the game cancels it. Keep clones alive so Three.js retains their programs.
  let lastInput = 0;
  if (!standalone)
    for (const e of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchmove'])
      addEventListener(
        e,
        () => {
          lastInput = performance.now();
        },
        { passive: true, capture: true },
      );
  const waitForIdle = async () => {
    for (;;) {
      await new Promise((f) => (window.requestIdleCallback || setTimeout)(f));
      if (S.jogo) throw shaderPending;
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
  async function warmupGame() {
    const extra = [];
    await delay(1500);
    await waitForIdle();
    await import('../../game/session.js');
    await waitForIdle();
    if (navigator.userActivation?.hasBeenActive)
      (await import('../../game/interactions.js')).esquenta();
    await waitForIdle();
    const { Personagem } = await import('../../game/character.js'),
      p = await Personagem.cria(),
      { pele } = await import('./materials.js');
    await waitForIdle();
    pele(F, p.mats.pele);
    S.windowLighting.enableMeshes(p.g);
    await preparePrograms(collectScenePrograms(collectMeshes(p.g)));
    extra.push(p);
    // Clipping variants: zero planes for hidden effects, two for streets and walls, one for towers, and both clipped variants for merged meshes.
    const seen = new Set(),
      variants = [],
      groupsNamed = (n) => F.grupo.children.filter((g) => g.name === n),
      towers = [...S.predios.values()];
    for (const [gs, n] of [
      [[F.grupo], 0],
      [[...S.fixos.slice(1), ...groupsNamed('vegetacao'), ...groupsNamed('fundidos')], 2],
      [[...towers, ...groupsNamed('fundidos')], 1],
    ])
      for (const g of gs)
        g.traverse((o) => {
          if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
          const m = o.userData.inteiro || o.material,
            k = m.uuid + o.castShadow + n;
          if (m.isMaterial && !seen.has(k)) {
            seen.add(k);
            variants.push([o, m, n]);
          }
        });
    for (let i = 0; i < variants.length; i += 8) {
      await waitForIdle();
      const l = variants.slice(i, i + 8).map(([o, m, n]) => {
          if (!n) return [m, o, o.material];
          const c = m.clone();
          c.name = m.name;
          c.onBeforeCompile = m.onBeforeCompile;
          c.customProgramCacheKey = m.customProgramCacheKey;
          c.clippingPlanes = Array.from(
            { length: n },
            () => new T.Plane(new T.Vector3(0, -1, 0), 1e4),
          );
          c.clipIntersection = n > 1;
          c.clipShadows = n < 2;
          extra.push(c);
          return [c, o, o.material];
        }),
        local = R.localClippingEnabled;
      let r;
      R.localClippingEnabled = true;
      for (const [c, o] of l) o.material = c;
      try {
        r = collectScenePrograms(l.map(([c, o]) => [c, o]));
      } finally {
        for (const [, o, m] of l) o.material = m;
        R.localClippingEnabled = local;
      }
      await preparePrograms(r);
    }
    F.adiantado = extra;
  }
  // Game entry prepares clipping and the off-screen floor, so switching modes does not recompile the whole block.
  let renderState = '';
  const step = F.passo;
  F.passo = (now) => {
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
    const beforeRender = cena.onBeforeRender;
    const renderShadowMap = R.shadowMap.render;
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
      cena.onBeforeRender = beforeRender;
      [cena.matrixAutoUpdate, mundo.matrixAutoUpdate] = matrixAutoUpdate;
      if (updateWorldMatrix) Object.defineProperty(mundo, 'updateMatrixWorld', updateWorldMatrix);
      else delete mundo.updateMatrixWorld;
      if (bairro) bairro.extras = extras;
      R.shadowMap.render = renderShadowMap;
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
    warmupGame().catch((error) => {
      if (error !== shaderPending) console.warn('efeito adianta', error);
    });
  }
  return F;
}

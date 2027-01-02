export function createFrameMetrics(F, gl) {
  const element = Object.assign(document.createElement('div'), { id: 'fxfps', hidden: true });
  const canvas = F.S.render.domElement;
  element.ariaHidden = 'true';

  let windowStart = 0,
    frameTicks = 0,
    renderedFrames = 0;
  const frameTimes = [];
  let extension,
    query,
    queryStart = 0,
    queryForDisplay = false,
    queryForAuto = false,
    frameStart,
    previousFrame = 0,
    cpuTime = 0,
    cpuSamples = 0;
  let gpuTime = 0,
    gpuSamples = 0,
    adaptiveGpuTime = 0,
    adaptiveGpuSamples = 0,
    pollAfter = 0,
    sampleAfter = 0,
    rendered,
    monitoring = false,
    contextLost = false;

  function takeAdaptiveGpuTime() {
    const average = adaptiveGpuSamples >= 2 ? adaptiveGpuTime / adaptiveGpuSamples : 0;
    adaptiveGpuTime = adaptiveGpuSamples = 0;
    queryForAuto = false;
    return average;
  }

  function resetSamples() {
    if (query && !contextLost && !gl.isContextLost()) gl.deleteQuery(query);
    query = null;
    rendered = false;
    frameTimes.length = 0;
    previousFrame = cpuTime = cpuSamples = gpuTime = gpuSamples = 0;
    sampleAfter = pollAfter = 0;
    takeAdaptiveGpuTime();
  }

  function onVisibilityChange() {
    windowStart = 0;
    resetSamples();
  }

  function onContextLost() {
    contextLost = true;
    extension = undefined;
    onVisibilityChange();
  }

  function onContextRestored() {
    contextLost = false;
    onVisibilityChange();
  }

  function clearSamples() {
    resetSamples();
    if (!monitoring) return;
    monitoring = false;
    extension = undefined;
    document.removeEventListener('visibilitychange', onVisibilityChange);
    canvas.removeEventListener('webglcontextlost', onContextLost);
    canvas.removeEventListener('webglcontextrestored', onContextRestored);
  }

  const autoMeasuring = () => F.predef && F.nivel > 0 && F.q.auto && !F.S.ritmoLimitado;

  // Read results only after the driver marks them available. The hidden panel uses a sparse cadence.
  F.medeInicio = () => {
    if (document.hidden || (element.hidden && !autoMeasuring() && !query)) return;
    if (!monitoring) {
      monitoring = true;
      contextLost = gl.isContextLost();
      document.addEventListener('visibilitychange', onVisibilityChange);
      canvas.addEventListener('webglcontextlost', onContextLost);
      canvas.addEventListener('webglcontextrestored', onContextRestored);
    }
    if (contextLost) return;
    if (extension === undefined) extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (element.hidden && !extension) return;
    const now = performance.now();
    if (query && now >= pollAfter) {
      pollAfter = now + (element.hidden ? 64 : 0);
      const available = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE);
      if (available) {
        if (gl.getParameter(extension.GPU_DISJOINT_EXT)) takeAdaptiveGpuTime();
        else if (queryForDisplay || queryForAuto) {
          const elapsed = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
          if (queryForDisplay) {
            gpuTime += elapsed;
            gpuSamples++;
          }
          if (queryForAuto && autoMeasuring() && elapsed > 0) {
            adaptiveGpuTime += elapsed;
            adaptiveGpuSamples++;
          }
        }
      }
      if (available || now - queryStart > 2000) {
        gl.deleteQuery(query);
        query = null;
      }
    }
    frameStart = element.hidden ? now : performance.now();
    rendered = false;
  };

  F.medeFim = () => {
    if (element.hidden || document.hidden || contextLost || !rendered) return;
    cpuTime += performance.now() - frameStart;
    cpuSamples++;
    if (previousFrame) frameTimes.push({ time: frameStart, ms: frameStart - previousFrame });
    previousFrame = frameStart;
  };

  function beginRender() {
    if (contextLost) return false;
    renderedFrames++;
    rendered = true;
    if (!extension || query) return false;
    const display = !element.hidden && cpuSamples % 6 === 0;
    const automatic = autoMeasuring();
    if (!display && (!automatic || frameStart < sampleAfter)) return false;
    query = gl.createQuery();
    if (!query) return false;
    queryStart = frameStart;
    queryForDisplay = !element.hidden;
    queryForAuto = automatic;
    sampleAfter = frameStart + 250;
    gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
    return true;
  }

  function endRender(measuring) {
    if (measuring && query) gl.endQuery(extension.TIME_ELAPSED_EXT);
  }

  const formatMilliseconds = (value) =>
    value == null ? '—' : value.toFixed(1).replace('.', ',') + ' ms';

  function sampleDetails(now) {
    while (frameTimes.length && now - frameTimes[0].time > 5000) frameTimes.shift();
    const sorted = frameTimes.map((frame) => frame.ms).sort((a, b) => b - a);
    const count = Math.ceil(sorted.length / 100);
    const low =
      sorted.length < 30
        ? '—'
        : Math.round((1000 * count) / sorted.slice(0, count).reduce((a, b) => a + b, 0));
    const cpu = formatMilliseconds(cpuSamples ? cpuTime / cpuSamples : null);
    const gpu = extension
      ? formatMilliseconds(gpuSamples ? gpuTime / gpuSamples : null)
      : 'indisponível';
    cpuTime = cpuSamples = gpuTime = gpuSamples = 0;
    return `1% low ${low} FPS\nCPU ${cpu} · GPU ${gpu}`;
  }

  // Count frames that reached the renderer and publish the result twice per second.
  function tick(now) {
    if (!windowStart || now - windowStart > 2000) {
      windowStart = now;
      frameTicks = renderedFrames = 0;
      return;
    }
    frameTicks++;
    const elapsed = now - windowStart;
    if (elapsed < 500) return;

    F.fps = Math.round((renderedFrames * 1000) / elapsed);
    if (!element.hidden) {
      if (renderedFrames < frameTicks / 2) element.textContent = 'Parado';
      else {
        const frameDuration = (elapsed / renderedFrames).toFixed(1).replace('.', ',');
        const scale =
          F.mobileUi && !F.nivel
            ? F.S.render.getPixelRatio() / Math.min(2, window.devicePixelRatio || 1)
            : F.escala;
        element.textContent = `${F.fps} FPS · ${frameDuration} ms · ${Math.round(scale * 100)}% · ${sampleDetails(now)}`;
      }
    }
    windowStart = now;
    frameTicks = renderedFrames = 0;
  }

  return { element, clearSamples, beginRender, endRender, tick, takeAdaptiveGpuTime };
}

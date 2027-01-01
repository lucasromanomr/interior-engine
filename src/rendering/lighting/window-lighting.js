import * as T from 'three';
import { buildWindowLayout } from './window-layout.js';
import { injectWindowLighting } from './window-shader.js';

const litShaders = new Set(['lambert', 'phong', 'physical', 'toon']);
const lightingByRenderer = new WeakMap();
let installed = false;

export function createWindowLighting(state) {
  const { render, sol } = state;
  const uniforms = {
    windowLayout: { value: null },
    windowGrid: { value: new T.Vector4(0, 0, 0, 0) },
    windowLevel: { value: new T.Vector4(0, 0, 0, 0) },
    windowSun: { value: new T.Vector3(0, 1, 0) },
  };
  const injected = new WeakSet();
  let project, floorHeight;
  let compiling = false;

  // Effect material callbacks call F.injeta without forwarding Three.js's renderer argument.
  // Both render and compile (also used by compileAsync) create programs synchronously.
  for (const method of ['render', 'compile']) {
    const run = render[method];
    render[method] = function (...args) {
      const previous = compiling;
      compiling = true;
      try {
        return run.apply(this, args);
      } finally {
        compiling = previous;
      }
    };
  }

  function inject(shader, renderer) {
    if (renderer === undefined ? !compiling : renderer !== render) return;
    if (!litShaders.has(shader.shaderID) || injected.has(shader)) return;
    injectWindowLighting(shader, uniforms);
    injected.add(shader);
  }

  lightingByRenderer.set(render, inject);
  if (!installed) {
    installed = true;
    const beforeCompile = T.Material.prototype.onBeforeCompile;
    T.Material.prototype.onBeforeCompile = function (shader, renderer) {
      beforeCompile.call(this, shader, renderer);
      lightingByRenderer.get(renderer)?.(shader, renderer);
    };
  }

  function update() {
    const interior = state.dentro;
    const nextProject = interior?.aberto;
    const nextHeight = interior?.h;
    const level = uniforms.windowLevel.value;
    if (project !== nextProject || floorHeight !== nextHeight) {
      uniforms.windowLayout.value?.dispose();
      uniforms.windowLayout.value = null;
      uniforms.windowGrid.value.set(0, 0, 0, 0);
      level.set(0, 0, 0, 0);
      project = nextProject;
      floorHeight = nextHeight;
      if (project) {
        const [x, , , maxY] = interior.caixa;
        const originY = floorHeight + (interior.k ? 0.02 : 0.13);
        const layout = buildWindowLayout(project, x, originY, -maxY);
        if (layout) {
          const texture = new T.DataTexture(
            layout.data,
            layout.width,
            layout.height,
            T.RGBAFormat,
            T.FloatType,
          );
          texture.minFilter = texture.magFilter = T.NearestFilter;
          texture.generateMipmaps = false;
          texture.needsUpdate = true;
          uniforms.windowLayout.value = texture;
          uniforms.windowGrid.value.set(layout.x0, layout.z0, layout.cellSize, layout.gridHeight);
          level.set(layout.baseY, layout.topY, 1, 0);
        }
      }
    }

    const fx = state.fx;
    const astro = fx?.nivel && !fx.modulos.ceu?.quebrou && fx.u.ceuAstro?.value;
    const hasAstro = astro && astro.lengthSq() > 0;
    const sun = uniforms.windowSun.value;
    if (hasAstro) sun.copy(astro).normalize();
    else sun.subVectors(sol.position, sol.target.position).normalize();
    level.w = Number(sun.y > 0 && (hasAstro || !state.noite));
  }

  return { uniforms, inject, update };
}

import * as T from 'three';
import { EXTERIOR_LIGHT } from '../feature-flags.js';
import { buildWindowLayout } from './window-layout.js';
import { injectWindowLighting, installPointLightVisibility } from './window-shader.js';

const litShaders = new Set(['lambert', 'phong', 'physical', 'toon']);
const lightingByRenderer = new WeakMap();
let installed = false;

export function createWindowLighting(state) {
  installPointLightVisibility();
  const { render, sol } = state;
  const uniforms = {
    windowLayout: { value: null },
    windowGrid: { value: new T.Vector4(0, 0, 0, 0) },
    windowLevel: { value: new T.Vector4(0, 0, 0, 0) },
    windowSun: { value: new T.Vector3(0, 1, 0) },
    windowLightMap: { value: null },
    windowLightMapUV: { value: new T.Vector4() },
    windowElectric: { value: 0 },
  };
  const roomMaterials = new WeakMap();
  let project, floorHeight;

  function inject(material, shader) {
    if (!roomMaterials.has(material) || !litShaders.has(shader.shaderID)) return;
    if (!shader.uniforms.windowLayout) injectWindowLighting(shader, uniforms);
  }

  lightingByRenderer.set(render, inject);
  if (!installed) {
    installed = true;
    const beforeCompile = T.Material.prototype.onBeforeCompile;
    T.Material.prototype.onBeforeCompile = function (shader, renderer) {
      beforeCompile.call(this, shader, renderer);
      lightingByRenderer.get(renderer)?.(this, shader);
    };
  }

  function enable(material) {
    if (
      !material?.isMeshStandardMaterial &&
      !material?.isMeshLambertMaterial &&
      !material?.isMeshPhongMaterial &&
      !material?.isMeshToonMaterial
    )
      return;
    const compile = Object.hasOwn(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
    if (roomMaterials.has(material) && roomMaterials.get(material) === compile) return;

    const key = material.customProgramCacheKey;
    const defaultKey = key === T.Material.prototype.customProgramCacheKey;
    // Leave default compile hooks on the prototype so ordinary floor meshes stay mergeable.
    if (compile) {
      material.onBeforeCompile = function (shader, renderer) {
        lightingByRenderer.get(renderer)?.(this, shader);
        compile.call(this, shader, renderer);
      };
    }
    material.customProgramCacheKey = function () {
      const base = defaultKey && compile ? compile.toString() : key.call(this);
      return base + '|window-lighting';
    };
    roomMaterials.set(material, compile ? material.onBeforeCompile : null);
    material.needsUpdate = true;
  }

  function enableMeshes(root) {
    root?.traverse((object) => {
      if (!object.isMesh) return;
      if (Array.isArray(object.material)) object.material.forEach(enable);
      else enable(object.material);
    });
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
    const lightMap = project && state.jogo?.iluminacao;
    uniforms.windowLightMap.value = lightMap?.textura ?? null;
    if (lightMap) uniforms.windowLightMapUV.value.copy(lightMap.uv);
    const night = (astro ? fx.u.uNoite?.value : undefined) ?? Number(!!state.noite);
    uniforms.windowElectric.value = lightMap ? 0.9 + 0.85 * night : 0;

    const hasAstro = astro && astro.lengthSq() > 0;
    const sun = uniforms.windowSun.value;
    if (hasAstro) sun.copy(astro).normalize();
    else sun.subVectors(sol.position, sol.target.position).normalize();
    level.w = Number(EXTERIOR_LIGHT && sun.y > 0 && (hasAstro || !state.noite));
  }

  return { uniforms, enable, enableMeshes, update };
}

import * as THREE from 'three';

export const roofPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
export const foregroundPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
const floorPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1.1);
// In play mode, foreground props are clipped only above the floor line.
export const foregroundAboveFloor = [foregroundPlane, floorPlane];
const planeSets = [roofPlane, foregroundPlane, foregroundAboveFloor];
export const clippedMaterials = new Map();

export function clipGroup(group, planes) {
  const intersection = Array.isArray(planes);
  const previousCount = clippedMaterials.size;
  group.traverse((object) => {
    if (!object.isMesh) return;
    const original = (object.userData.inteiro ||= object.material);
    const key = original.name + planeSets.indexOf(planes);
    if (!clippedMaterials.has(key)) {
      const material = original.clone();
      material.name = original.name;
      // Standalone effects can replace the inherited compile hook after clipping.
      if (Object.hasOwn(original, 'onBeforeCompile'))
        material.onBeforeCompile = original.onBeforeCompile;
      if (Object.hasOwn(original, 'customProgramCacheKey'))
        material.customProgramCacheKey = original.customProgramCacheKey;
      material.clippingPlanes = intersection ? planes : [planes];
      material.clipIntersection = intersection;
      material.clipShadows = planes === roofPlane;
      clippedMaterials.set(key, material);
    }
    object.material = clippedMaterials.get(key);
  });
  return clippedMaterials.size > previousCount;
}

export function restoreGroup(group) {
  group.visible = true;
  group.traverse((object) => {
    if (!object.userData.inteiro) return;
    object.material = object.userData.inteiro;
    delete object.userData.inteiro;
  });
}

export function updateInteriorVisibility(state, toLocalFrame) {
  const interior = state.dentro;
  const [cx, cy] = interior.centro;
  const sin = Math.sin(state.az),
    cos = Math.cos(state.az);
  roofPlane.constant = interior.h - 0.2;
  state.bairro?.abre(interior.id, roofPlane);
  floorPlane.constant = Math.max(1.1, interior.h - 0.2);
  foregroundPlane.normal.set(-sin, 0, -cos);
  foregroundPlane.constant = interior.h < 13 ? sin * cx - cos * cy : 1e4;
  // The building center anchors clipping in play mode, even as the camera turns.
  if (state.jogo) {
    const last = interior.corteTorres;
    if (
      last &&
      last.az === state.az &&
      last.h === interior.h &&
      last.quadro === state.quadro &&
      last.total === state.predios.size
    )
      return;
    interior.corteTorres = {
      az: state.az,
      h: interior.h,
      quadro: state.quadro,
      total: state.predios.size,
    };
  }
  for (const [id, group] of state.predios) {
    if (id === interior.id) {
      group.visible = interior.h > 1;
      continue;
    }
    const [x, y] = toLocalFrame(group.userData.centro);
    const dx = x - cx,
      dz = cy - y;
    const depth = dx * sin + dz * cos,
      side = Math.abs(dx * cos - dz * sin);
    group.visible = !(
      depth > 0 &&
      side < interior.raio + 15 &&
      group.userData.topo - (depth - interior.raio - 14) * 0.7 > interior.h - 2
    );
  }
}

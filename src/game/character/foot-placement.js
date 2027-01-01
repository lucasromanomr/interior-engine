import * as T from 'three';

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const UP_AXIS = new T.Vector3(0, 1, 0);
export const X_AXIS = new T.Vector3(1, 0, 0);

const Z_AXIS = new T.Vector3(0, 0, 1);
const worldToBody = new T.Matrix4();
const ankle = new T.Vector3();
const hips = new T.Vector3();
const thigh = new T.Quaternion();
const rotation = new T.Quaternion();
const footRotation = new T.Quaternion();

function contactWeight(phase, start, end) {
  return (
    T.MathUtils.smoothstep(phase, start, start + 0.065) *
    (1 - T.MathUtils.smoothstep(phase, end - 0.09, end))
  );
}

// Constrain support on the ground plane and use the same leg solve for steps and curbs.
export function adjustFeet(character, dt, walkBlend = 0, runBlend = 0, resetContacts = false) {
  const pos = character.g.position,
    q = character.hips,
    l = character.legs;
  let lowestFoot = 0,
    highestFoot = 0;
  character.corpo.updateWorldMatrix(true, true);
  worldToBody.copy(character.corpo.matrixWorld).invert();
  for (const e of l) {
    const phase = character.stridePhase + (e.s > 0 ? 0.5 : 0);
    const cycle = Math.floor(phase);
    const stance = phase - cycle;
    // Slow-walk contact occupies about 45% of the cycle in Kimodo's root-path sample.
    // Fit that window inside the baked support phase and let the heel and toe roll at its edges.
    const support =
      walkBlend *
      T.MathUtils.lerp(
        contactWeight(stance, 0.035, 0.485),
        contactWeight(stance, 0.02, 0.255),
        runBlend,
      );
    const v = (e.sample ||= new T.Vector3());
    ankle.setFromMatrixPosition(e.a.matrixWorld);
    const anchor = (e.anchor ||= new T.Vector3());
    if (resetContacts || support < 0.001) e.contactCycle = -1;
    let correction = 0;
    if (support >= 0.001) {
      if (e.contactCycle !== cycle) {
        anchor.copy(ankle);
        e.contactCycle = cycle;
      }
      const drift = Math.hypot(ankle.x - anchor.x, ankle.z - anchor.z);
      // Release an overextended contact during sharp turns or changes of gait.
      const weight = support * (1 - T.MathUtils.smoothstep(drift, 0.12, 0.28));
      ankle.x = T.MathUtils.lerp(ankle.x, anchor.x, weight);
      ankle.z = T.MathUtils.lerp(ankle.z, anchor.z, weight);
      correction = drift * weight;
    }
    v.copy(ankle).applyMatrix4(worldToBody);
    const spring = 'pe' + e.s;
    if (resetContacts) character.springs[spring] = { x: 0, v: 0 };
    e.h = character.spring(
      spring,
      clamp((character.altura?.(ankle.x, ankle.z) ?? pos.y) - pos.y, -0.3, 0.3),
      22,
      dt,
    );
    e.needsIK = correction > 0.0005 || Math.abs(e.h) >= 0.003;
    lowestFoot = Math.min(lowestFoot, e.h);
    highestFoot = Math.max(highestFoot, v.y - 0.05);
  }
  character.chao.position.y = 0.015 + lowestFoot;
  character.chao.scale.setScalar(1 - Math.min(highestFoot, 0.3) * 0.4);
  if (l.every((e) => !e.needsIK)) return;
  q.position.y += lowestFoot;
  const Q = q.quaternion;
  for (const e of l) {
    if (!e.needsIK && Math.abs(lowestFoot) < 0.003) continue;
    footRotation.copy(Q).multiply(e.o.quaternion).multiply(e.j.quaternion).multiply(e.a.quaternion);
    hips.copy(e.o.position).applyQuaternion(Q).add(q.position);
    const v = e.sample;
    v.y += e.h;
    v.sub(hips);
    const kneeAngle = Math.acos(clamp(v.length() / 0.77, 0, 1));
    thigh
      .setFromAxisAngle(Z_AXIS, Math.atan2(v.x, -v.y))
      .multiply(
        rotation.setFromAxisAngle(X_AXIS, -Math.atan2(v.z, Math.hypot(v.x, v.y)) - kneeAngle),
      );
    e.o.quaternion.copy(rotation.copy(Q).invert()).multiply(thigh);
    e.j.quaternion.setFromAxisAngle(X_AXIS, 2 * kneeAngle);
    e.a.quaternion.copy(thigh.multiply(e.j.quaternion).invert()).multiply(footRotation);
  }
}

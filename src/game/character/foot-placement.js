import * as T from 'three';

export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
export const UP_AXIS = new T.Vector3(0, 1, 0);
export const X_AXIS = new T.Vector3(1, 0, 0);

// Bend each knee so the foot reaches the sampled ground at steps and curbs.
export function adjustFeet(character, dt) {
  const pos = character.g.position,
    az = character.g.rotation.y,
    q = character.hips,
    l = character.legs;
  let lowestFoot = 0,
    highestFoot = 0;
  character.corpo.updateMatrixWorld(true);
  for (const e of l) {
    const v = (e.sample ||= new T.Vector3());
    character.corpo.worldToLocal(e.a.getWorldPosition(v));
    const m = v.clone().applyAxisAngle(UP_AXIS, az);
    e.h = character.spring(
      'pe' + e.s,
      character.altura
        ? clamp((character.altura(pos.x + m.x, pos.z + m.z) ?? pos.y) - pos.y, -0.3, 0.3)
        : 0,
      22,
      dt,
    );
    lowestFoot = Math.min(lowestFoot, e.h);
    highestFoot = Math.max(highestFoot, v.y - 0.05);
  }
  character.chao.position.y = 0.015 + lowestFoot;
  character.chao.scale.setScalar(1 - Math.min(highestFoot, 0.3) * 0.4);
  if (l.every((e) => Math.abs(e.h) < 0.003)) return;
  q.position.y += lowestFoot;
  const Q = q.quaternion,
    w = new T.Quaternion(),
    z = new T.Quaternion(),
    legs = new T.Quaternion(),
    hips = new T.Vector3();
  for (const e of l) {
    legs.copy(Q).multiply(e.o.quaternion).multiply(e.j.quaternion).multiply(e.a.quaternion);
    hips.copy(e.o.position).applyQuaternion(Q).add(q.position);
    const v = e.sample;
    v.y += e.h;
    v.sub(hips);
    const kneeAngle = Math.acos(clamp(v.length() / 0.77, 0, 1));
    w.setFromAxisAngle(new T.Vector3(0, 0, 1), Math.atan2(v.x, -v.y)).multiply(
      z.setFromAxisAngle(X_AXIS, -Math.atan2(v.z, Math.hypot(v.x, v.y)) - kneeAngle),
    );
    e.o.quaternion.copy(z.copy(Q).invert()).multiply(w);
    e.j.quaternion.setFromAxisAngle(X_AXIS, 2 * kneeAngle);
    e.a.quaternion.copy(w.multiply(e.j.quaternion).invert()).multiply(legs);
  }
}

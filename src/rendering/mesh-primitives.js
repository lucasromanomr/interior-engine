import * as T from 'three';
import { RoundedBoxGeometry } from '../../vendor/RoundedBoxGeometry.js';
import { getStyle, material, mapGrainUVs } from './materials/style-materials.js';

export const toMeters = (v) => v / 100;
export const addMesh = (g, geo, mat, x, y, z) => {
  const o = new T.Mesh(geo, material(mat));
  o.position.set(toMeters(x), toMeters(y), toMeters(z));
  o.castShadow = o.receiveShadow = !o.material.transparent;
  g.add(o);
  return o;
};
// Use the center of the piece in x and z and its base in y.
export function addBox(g, w, h, d, x, y, z, mat, radius = getStyle().raio) {
  const r = Math.min(radius, w / 2.1, h / 2.1, d / 2.1);
  const q =
      r < 0.25
        ? new T.BoxGeometry(toMeters(w), toMeters(h), toMeters(d))
        : new RoundedBoxGeometry(toMeters(w), toMeters(h), toMeters(d), 1, toMeters(r)),
    M = getStyle().materiais[mat];
  return addMesh(g, M?.veio || M?.pedra || M?.grao ? mapGrainUVs(q) : q, mat, x, y + h / 2, z);
}
export const addCylinder = (g, r1, r2, h, x, y, z, mat, n = 16) =>
  addMesh(
    g,
    new T.CylinderGeometry(toMeters(r1), toMeters(r2), toMeters(h), n),
    mat,
    x,
    y + h / 2,
    z,
  );
export function addLeaf(g, length, width, direction, tilt) {
  const p = new T.PlaneGeometry(1, 1, 2, 5),
    a = p.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const t = a.getY(i) + 0.5,
      x = a.getX(i) * width * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)),
      ang = tilt * t;
    a.setXYZ(
      i,
      toMeters(x),
      toMeters(length * t * Math.cos(ang * 0.7)),
      toMeters(length * t * Math.sin(ang) + Math.abs(x) * 0.25),
    );
  }
  p.computeVertexNormals();
  const o = addMesh(g, p, 'folha', 0, 0, 0);
  o.rotation.y = direction;
  return o;
}

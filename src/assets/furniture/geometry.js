import * as T from 'three';

let lowDetail = false;

// Lower floors use fewer segments for furniture geometry.
export function withLowDetail(build) {
  lowDetail = true;
  try {
    return build();
  } finally {
    lowDetail = false;
  }
}

export const segmentCount = (count) => (lowDetail ? Math.max(4, Math.round(count * 0.4)) : count);
export const toMeters = (value) => value / 100;
const PI = Math.PI;

export function createFurnitureKit({ addBox, addMesh, addLeaf, RoundedBoxGeometry }) {
  return (g) => {
    const k = {
      g,
      // Box coordinates use the center in x and z and the base in y.
      box: (w, h, d, x, y, z, mat, r = 0.4) => addBox(g, w, h, d, x, y, z, mat, r),
      // A cushion uses more rounded corners than a box.
      cushion: (w, h, d, x, y, z, mat, r = 5) =>
        addMesh(
          g,
          new RoundedBoxGeometry(
            toMeters(w),
            toMeters(h),
            toMeters(d),
            lowDetail ? 1 : 4,
            toMeters(Math.min(r, w / 2.05, h / 2.05, d / 2.05)),
          ),
          mat,
          x,
          y + h / 2,
          z,
        ),
      cylinder: (r1, r2, h, x, y, z, mat, n = 24) =>
        addMesh(
          g,
          new T.CylinderGeometry(toMeters(r1), toMeters(r2), toMeters(h), segmentCount(n)),
          mat,
          x,
          y + h / 2,
          z,
        ),
      sphere: (r, x, y, z, mat, sx = 1, sy = 1, sz = 1) => {
        const o = addMesh(
          g,
          new T.SphereGeometry(
            toMeters(r),
            segmentCount(r < 3 ? 9 : 22),
            segmentCount(r < 3 ? 6 : 14),
          ),
          mat,
          x,
          y,
          z,
        );
        o.scale.set(sx, sy, sz);
        return o;
      },
      // Lathe profile points are [radius, height] pairs.
      lathe: (profile, x, y, z, mat, n = 28) => {
        if (profile[0][1] > profile.at(-1)[1]) profile = [...profile].reverse();
        return addMesh(
          g,
          new T.LatheGeometry(
            profile.map((p) => new T.Vector2(toMeters(Math.max(p[0], 0.01)), toMeters(p[1]))),
            segmentCount(n),
          ),
          mat,
          x,
          y,
          z,
        );
      },
      // Round rod between two points.
      rod: (a, b, r, mat, r2 = r, n = 10) => {
        const A = new T.Vector3(...a),
          B = new T.Vector3(...b),
          o = addMesh(
            g,
            new T.CylinderGeometry(
              toMeters(r2),
              toMeters(r),
              toMeters(A.distanceTo(B)),
              segmentCount(n),
            ),
            mat,
            (a[0] + b[0]) / 2,
            (a[1] + b[1]) / 2,
            (a[2] + b[2]) / 2,
          );
        o.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), B.sub(A).normalize());
        return o;
      },
      tube: (pts, r, mat, closed = false) =>
        addMesh(
          g,
          new T.TubeGeometry(
            new T.CatmullRomCurve3(
              pts.map((p) => new T.Vector3(toMeters(p[0]), toMeters(p[1]), toMeters(p[2]))),
              closed,
              'catmullrom',
              0.3,
            ),
            pts.length * (lowDetail ? 2 : 6),
            toMeters(r),
            lowDetail ? 4 : 8,
            closed,
          ),
          mat,
          0,
          0,
          0,
        ),
      torus: (R, r, x, y, z, mat, horizontal = true) => {
        const o = addMesh(
          g,
          new T.TorusGeometry(toMeters(R), toMeters(r), lowDetail ? 4 : 8, lowDetail ? 14 : 32),
          mat,
          x,
          y,
          z,
        );
        if (horizontal) o.rotation.x = PI / 2;
        return o;
      },
      disk: (r, h, x, y, z, mat, n = 28) => {
        const o = k.cylinder(r, r, h, x, y - h / 2, z, mat, n);
        o.rotation.x = PI / 2;
        return o;
      }, // Faces forward.
      taperedLegs: (L, P, h, mat, r = 1.6, re = 5, spread = 0, y = 0) => {
        for (const a of [-1, 1])
          for (const b of [-1, 1])
            k.rod(
              [a * (L / 2 - re + spread), y, b * (P / 2 - re + spread)],
              [a * (L / 2 - re), y + h, b * (P / 2 - re)],
              r * 0.7,
              mat,
              r,
            );
      },
      squareLegs: (L, P, h, mat, w = 4, y = 0) => {
        for (const a of [-1, 1])
          for (const b of [-1, 1])
            k.box(w, h, w, (a * (L - w)) / 2, y, (b * (P - w)) / 2, mat, 0.3);
      },
      // Cabinet door or drawer front on the z face, with a handle.
      cabinetFront: (w, h, x, y, z, mat, handle, handlePosition = 'topo') => {
        k.box(w - 0.6, h - 0.6, 1.8, x, y + 0.3, z, mat, 0.5);
        if (!handle) return;
        const q = z + 2;
        if (handlePosition === 'topo')
          k.box(Math.min(20, w * 0.45), 1.1, 1.8, x, y + h - 5, q, handle, 0.4);
        else if (handlePosition === 'esq' || handlePosition === 'dir')
          k.box(
            1.1,
            Math.min(20, h * 0.4),
            1.8,
            x + (handlePosition === 'dir' ? 1 : -1) * (w / 2 - 4),
            y + h * (h > 100 ? 0.42 : 0.55),
            q,
            handle,
            0.4,
          );
        else k.sphere(1.4, x, y + h / 2, q, handle);
      },
      // Each cabinet column is either 'p' (a door) or a drawer count.
      cabinet: (L, P, A, y, body, front, handle, cols, z = 0) => {
        k.box(L, A, P - 2, 0, y, z - 1, body, 0.4);
        const w = (L - 1) / cols.length;
        cols.forEach((c, i) => {
          const x = -L / 2 + 0.5 + w * (i + 0.5);
          if (c === 'p')
            k.cabinetFront(
              w,
              A - 1,
              x,
              y + 0.5,
              z + P / 2 - 1.1,
              front,
              handle,
              i % 2 || cols.length === 1 ? 'esq' : 'dir',
            );
          else
            for (let j = 0; j < c; j++)
              k.cabinetFront(
                w,
                (A - 1) / c,
                x,
                y + 0.5 + ((A - 1) / c) * j,
                z + P / 2 - 1.1,
                front,
                handle,
              );
        });
      },
      // Row of books.
      books: (x0, x1, y, z, p, hm = 24, s = 3) => {
        const cs = [
          'petroleo',
          'marsala',
          'claro',
          'mostarda',
          'grafite',
          'verde',
          'terracota',
          'areia',
          'azul',
        ];
        const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
        R();
        let x = x0;
        while (true) {
          const w = 2 + R() * 2.6,
            h = hm * (0.72 + R() * 0.28);
          if (x + w > x1) break;
          k.box(
            w - 0.2,
            h,
            p * (0.8 + R() * 0.2),
            x + w / 2,
            y,
            z,
            cs[Math.floor(R() * cs.length)],
            0.15,
          );
          x += w;
        }
      },
      plant: (y, n, length, width, spread = 0.3, x = 0, z = 0) => {
        for (let i = 0; i < n; i++) {
          const f = addLeaf(
            g,
            length * (0.75 + ((i * 7) % 9) / 22),
            width,
            i * 2.4,
            spread + (i % 5) * 0.2,
          );
          f.position.set(toMeters(x), toMeters(y), toMeters(z));
        }
      },
      pot: (r, h, x, z, mat, y = 0) => {
        k.lathe(
          [
            [0, 0],
            [r * 0.72, 0],
            [r * 0.78, 1],
            [r, h * 0.86],
            [r * 1.03, h * 0.88],
            [r * 1.03, h],
            [r * 0.9, h],
            [r * 0.88, h * 0.9],
            [0, h * 0.9],
          ],
          x,
          y,
          z,
          mat,
        );
        k.cylinder(r * 0.87, r * 0.87, 0.5, x, y + h * 0.9, z, 'terra');
      },
      faucet: (x, y, z, h, mat) => {
        k.cylinder(1.8, 2.2, 2, x, y, z, mat, 14);
        k.tube(
          [
            [x, y + 1, z],
            [x, y + h * 0.75, z],
            [x, y + h, z + 4],
            [x, y + h * 0.92, z + 11],
            [x, y + h * 0.75, z + 12],
          ],
          1,
          mat,
        );
      },
      // Inset sink bowl viewed from above.
      sinkBowl: (w, d, x, y, z, mat) => {
        k.box(w, 0.6, d, x, y, z, mat, 0.2);
        k.box(w - 3, 0.3, d - 3, x, y + 0.5, z, 'sombra', 0.1);
        k.cylinder(2, 2, 0.3, x, y + 0.75, z, 'aco', 16);
      },
      slats: (L, A, y, z, mat, spacing = 4, w = 2.2, d = 2) => {
        const n = Math.floor(L / spacing);
        for (let i = 0; i < n; i++) k.box(w, A, d, -L / 2 + (L / n) * (i + 0.5), y, z, mat, 0.2);
      },
    };
    return k;
  };
}

const doubleSidedMaterials = new Map();

export function doubleSidedMaterial(material) {
  if (!doubleSidedMaterials.has(material)) {
    const copy = material.clone();
    copy.side = T.DoubleSide;
    doubleSidedMaterials.set(material, copy);
  }
  return doubleSidedMaterials.get(material);
}

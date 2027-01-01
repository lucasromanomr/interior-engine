import {
  MODULOS as catalog,
  CENA_ATLAS as atlasLayout,
  medidasDe as dimensionsOf,
  niveis as supportLevels,
} from '../assets/catalog.js';

export const COLLISION_TOLERANCE = 0.4;
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export function rotate(x, y, rotation) {
  const cosine = Math.round(Math.cos((rotation * Math.PI) / 180));
  const sine = Math.round(Math.sin((rotation * Math.PI) / 180));
  return [x * cosine + y * sine, -x * sine + y * cosine];
}
export const fitInterval = (v, h, a, b) => (h * 2 > b - a ? (a + b) / 2 : clamp(v, a + h, b - h));
export const isWallMounted = (o) => ['parede', 'abertura'].includes(catalog[o.modulo].apoio),
  isSuspended = (o) => isWallMounted(o) || catalog[o.modulo].apoio === 'alto';

export function createPlacement({
  getProject,
  getOpenRooms,
  roomOf,
  findObject,
  childrenOf,
  getVisibleRotations,
  allowsOverlap,
  isGridEnabled,
}) {
  function roomAt(x, y) {
    let r,
      best = 1e9;
    for (const s of getOpenRooms()) {
      const d =
        Math.max(s.x - x, x - s.x - s.largura, 0) + Math.max(s.y - y, y - s.y - s.profundidade, 0);
      if (d < best) {
        best = d;
        r = s;
      }
    }
    return r;
  }
  const assignRoom = (o, s) => {
    if (getProject().salas) o.sala = s.id;
  };
  const supportArea = (o) => supportLevels(findObject(o.sobre))[o.nivel || 0];

  // Atlas furniture can touch or overlap slightly at its original position.
  const atAtlasOrigin = (o) =>
    !getProject().salas &&
    catalog[o.modulo].atlas &&
    atlasLayout.find(
      (c) =>
        c.modulo === o.modulo &&
        Math.abs(c.x - o.x) < 0.06 &&
        Math.abs(c.y - o.y) < 0.06 &&
        c.giro === o.giro &&
        Math.abs((c.elevacao || 0) - (o.elevacao || 0)) < 0.06 &&
        (c.nivel || 0) === (o.nivel || 0) &&
        !c.sobre === !o.sobre &&
        (!c.sobre || findObject(o.sobre)?.modulo === 'atlas-' + c.sobre),
    );
  const inAtlasArrangement = (o) =>
    !!atAtlasOrigin(o) && (!o.sobre || !!atAtlasOrigin(findObject(o.sobre)));
  function worldTransform(o) {
    if (o.sobre) {
      const p = findObject(o.sobre),
        m = worldTransform(p),
        [x, y] = rotate(o.x, o.y, m.giro);
      return { x: m.x + x, y: m.y + y, z: m.z + supportArea(o)[4], giro: (m.giro + o.giro) % 360 };
    }
    const S = roomOf(o);
    return {
      x: S.x + o.x,
      y: S.y + o.y,
      z:
        catalog[o.modulo].apoio === 'teto'
          ? getProject().comodo.altura - dimensionsOf(o).altura
          : o.elevacao || 0,
      giro: o.giro,
    };
  }
  function halfExtents(o, giro = worldTransform(o).giro) {
    const d = dimensionsOf(o);
    return giro % 180 ? [d.profundidade / 2, d.largura / 2] : [d.largura / 2, d.profundidade / 2];
  }
  function collisionBoxes(o) {
    const m = worldTransform(o),
      d = dimensionsOf(o),
      M = catalog[o.modulo];
    const l = M.caixas
      ? M.caixas(d)
      : [[-d.largura / 2, d.largura / 2, 0, d.altura, -d.profundidade / 2, d.profundidade / 2]];
    return l.map(([a, b, c, e, f, g]) => {
      const [x1, y1] = rotate(a, f, m.giro),
        [x2, y2] = rotate(b, g, m.giro);
      return [
        m.x + Math.min(x1, x2),
        m.x + Math.max(x1, x2),
        m.z + c,
        m.z + e,
        m.y + Math.min(y1, y2),
        m.y + Math.max(y1, y2),
      ];
    });
  }
  const intersects = (a, b) =>
    a[0] < b[1] - COLLISION_TOLERANCE &&
    b[0] < a[1] - COLLISION_TOLERANCE &&
    a[2] < b[3] - COLLISION_TOLERANCE &&
    b[2] < a[3] - COLLISION_TOLERANCE &&
    a[4] < b[5] - COLLISION_TOLERANCE &&
    b[4] < a[5] - COLLISION_TOLERANCE;
  const bounds = (o) => {
    const m = worldTransform(o),
      [hx, hy] = halfExtents(o);
    return [m.x - hx, m.x + hx, m.z, m.z + dimensionsOf(o).altura, m.y - hy, m.y + hy];
  };

  // Doors, passages and windows in house coordinates: [rotation, plane, start, end, bottom, top, room ID].
  const openings = () =>
    getProject()
      .objetos.filter((o) => catalog[o.modulo].apoio === 'abertura')
      .map((o) => {
        const m = worldTransform(o),
          S = roomOf(o),
          h = dimensionsOf(o).largura / 2,
          c = m.giro % 180 ? m.y : m.x;
        return [
          m.giro,
          wallPlane(S, m.giro),
          c - h,
          c + h,
          m.z,
          m.z + dimensionsOf(o).altura,
          S.id,
        ];
      });
  const wallPlane = (S, g) =>
    g === 0 ? S.y : g === 90 ? S.x : g === 180 ? S.y + S.profundidade : S.x + S.largura;

  function roomOpenings(S, list = openings()) {
    const r = [];
    for (const [g, p, a, b, c0, c1, id] of list) {
      const gg = id === S.id ? g : (g + 180) % 360;
      if (id !== S.id && Math.abs(Math.abs(wallPlane(S, gg) - p) - 10) > 3) continue;
      if (id !== S.id && (gg === 0 || gg === 90 ? wallPlane(S, gg) < p : wallPlane(S, gg) > p))
        continue;
      const o = gg % 180 ? S.y : S.x,
        max = gg % 180 ? S.profundidade : S.largura;
      if (b - o < 2 || a - o > max - 2) continue;
      r.push([gg, a - o, b - o, c0, c1, id !== S.id]);
    }
    return r;
  }

  // Reserve clearance on the far side of neighboring doors.
  const neighborClearance = (S) =>
    roomOpenings(S)
      .filter((v) => v[5])
      .map(([g, a, b, c0, c1]) => {
        const f = 12;
        return g === 0
          ? [S.x + a, S.x + b, c0, c1, S.y, S.y + f]
          : g === 180
            ? [S.x + a, S.x + b, c0, c1, S.y + S.profundidade - f, S.y + S.profundidade]
            : g === 90
              ? [S.x, S.x + f, c0, c1, S.y + a, S.y + b]
              : [S.x + S.largura - f, S.x + S.largura, c0, c1, S.y + a, S.y + b];
      });
  const describe = (object) => ({
    object,
    limits: bounds(object),
    atlas: inAtlasArrangement(object),
    boxes: null,
  });

  function canPlace(o, roomCache) {
    const project = getProject();
    const room = roomOf(o);
    const height = project.comodo.altura;
    const family = [o, ...childrenOf(o)];
    const ids = new Set(family.map((member) => member.id));
    const opening = catalog[o.modulo].apoio === 'abertura';
    // Reuse broad-phase bounds and opening clearance when checking an entire room.
    const cached = roomCache?.get(room.id) || {};
    roomCache?.set(room.id, cached);
    const clearance =
      project.salas && !opening && !allowsOverlap()
        ? (cached.openings ||= neighborClearance(room))
        : [];
    const candidates = (cached.objects ||= project.objetos
      .filter((object) => !project.salas || roomOf(object) === room)
      .map(describe));
    const tolerance = COLLISION_TOLERANCE;
    for (const member of family) {
      const current =
        candidates.find((candidate) => candidate.object === member) || describe(member);
      const limits = current.limits;
      if (
        limits[0] < room.x - tolerance ||
        limits[1] > room.x + room.largura + tolerance ||
        limits[4] < room.y - tolerance ||
        limits[5] > room.y + room.profundidade + tolerance ||
        limits[3] > height + tolerance
      )
        return false;
      if (member.sobre && !atAtlasOrigin(member)) {
        const [halfX, halfY] = halfExtents(member, member.giro);
        const surface = supportArea(member);
        if (
          member.x - halfX < surface[0] - tolerance ||
          member.x + halfX > surface[1] + tolerance ||
          member.y - halfY < surface[2] - tolerance ||
          member.y + halfY > surface[3] + tolerance
        )
          return false;
      }
      if (allowsOverlap()) continue;
      if (
        !catalog[member.modulo].livre &&
        clearance.some(
          (box) =>
            intersects(box, limits) && collisionBoxes(member).some((part) => intersects(part, box)),
        )
      )
        return false;
      for (const candidate of candidates) {
        const other = candidate.object;
        const sameSupport = member.sobre && other.sobre === member.sobre;
        if (
          other === member ||
          other.id === member.sobre ||
          other.sobre === member.id ||
          (ids.has(other.id) && !sameSupport)
        )
          continue;
        if (catalog[member.modulo].livre || catalog[other.modulo].livre) continue;
        if (
          (current.atlas && candidate.atlas) ||
          (sameSupport && atAtlasOrigin(member) && atAtlasOrigin(other)) ||
          !intersects(limits, candidate.limits)
        )
          continue;
        current.boxes ||= collisionBoxes(member);
        candidate.boxes ||= collisionBoxes(other);
        if (
          candidate.boxes.some(
            (box) => intersects(box, limits) && current.boxes.some((part) => intersects(part, box)),
          )
        )
          return false;
      }
    }
    return true;
  }

  function snapToAtlas(o) {
    if (!catalog[o.modulo].atlas || !isGridEnabled() || getProject().salas) return;
    for (const c of atlasLayout)
      if (
        c.modulo === o.modulo &&
        c.giro === o.giro &&
        !c.sobre === !o.sobre &&
        (c.nivel || 0) === (o.nivel || 0) &&
        (!c.sobre || findObject(o.sobre).modulo === 'atlas-' + c.sobre) &&
        Math.abs((c.elevacao || 0) - (o.elevacao || 0)) < 0.06 &&
        Math.hypot(c.x - o.x, c.y - o.y) < 12
      ) {
        o.x = c.x;
        o.y = c.y;
      }
  }
  const gridStep = (free) => (free || !isGridEnabled() ? 1 : 10);

  // Snap to the grid, room edges, or neighboring objects of the same kind.
  function snapInterval(c, h, max, free, neighbors) {
    if (h * 2 > max) return max / 2;
    if (!free && isGridEnabled()) {
      for (const [a, b] of neighbors) {
        if (Math.abs(c - h - b) < 15) return clamp(b + h, h, max - h);
        if (Math.abs(c + h - a) < 15) return clamp(a - h, h, max - h);
        if (Math.abs(c - h - a) < 8) return clamp(a + h, h, max - h);
      }
      if (c - h < 15) return h;
      if (c + h > max - 15) return max - h;
    }
    const s = gridStep(free);
    return clamp(Math.round((c - h) / s) * s + h, h, max - h);
  }
  function neighbors(o, axis) {
    const [ox, oy] = halfExtents(o),
      m = worldTransform(o),
      r = [],
      S = roomOf(o),
      dx = S.x,
      dy = S.y;
    for (const p of getProject().objetos) {
      if (
        p === o ||
        p.sobre ||
        p.sala !== o.sala ||
        (p.modulo !== o.modulo &&
          (!catalog[p.modulo].grupo ||
            catalog[p.modulo].grupo !== catalog[o.modulo].grupo ||
            catalog[p.modulo].apoio !== catalog[o.modulo].apoio))
      )
        continue;
      const w = worldTransform(p),
        [hx, hy] = halfExtents(p);
      if (isWallMounted(o) && w.giro !== m.giro) continue;
      if (axis === 'x' ? Math.abs(w.y - m.y) < hy + oy + 15 : Math.abs(w.x - m.x) < hx + ox + 15)
        r.push(axis === 'x' ? [w.x - hx - dx, w.x + hx - dx] : [w.y - hy - dy, w.y + hy - dy]);
    }
    return r;
  }
  // x and y are in house coordinates.
  function placeOnFloor(o, x, y, free, C = roomAt(x, y)) {
    assignRoom(o, C);
    x -= C.x;
    y -= C.y;
    const [hx, hy] = halfExtents(o);
    o.x = x;
    o.y = y;
    o.x = snapInterval(x, hx, C.largura, free, neighbors(o, 'x'));
    o.y = snapInterval(y, hy, C.profundidade, free, neighbors(o, 'y'));
  }
  function placeOnWall(o, x, y, free, C = roomAt(x, y), rotations = getVisibleRotations(C)) {
    assignRoom(o, C);
    x -= C.x;
    y -= C.y;
    const dist = { 0: y, 90: x, 180: C.profundidade - y, 270: C.largura - x };
    o.giro = rotations.reduce((a, b) => (dist[b] < dist[a] ? b : a));
    const p = dimensionsOf(o).profundidade / 2;
    o.x = x;
    o.y = y;
    if (o.giro % 180) {
      o.x = o.giro === 90 ? p : C.largura - p;
      o.y = snapInterval(y, halfExtents(o)[1], C.profundidade, free, neighbors(o, 'y'));
    } else {
      o.y = o.giro ? C.profundidade - p : p;
      o.x = snapInterval(x, halfExtents(o)[0], C.largura, free, neighbors(o, 'x'));
    }
  }

  return {
    assignRoom,
    supportArea,
    worldTransform,
    halfExtents,
    collisionBoxes,
    bounds,
    openings,
    roomOpenings,
    canPlace,
    snapToAtlas,
    gridStep,
    placeOnFloor,
    placeOnWall,
  };
}

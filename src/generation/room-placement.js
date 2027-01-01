import { MODULOS as catalog, niveis as getSurfaces } from '../assets/catalog.js';
import { hasWalkablePaths } from './clearance.js';
import {
  PLACEMENT_TOLERANCE,
  WALL_ROTATION,
  boxesOverlap,
  createObject,
  getCollisionBoxes,
  getFootprint,
  isCatalogModel,
  moduleDepth,
  moduleWidth,
  rotateOffset,
  wallPosition,
} from './placement-geometry.js';
import { shuffled } from './random.js';

const REQUIRED_FURNITURE =
  /sinuca|coifa|aereo|prateleira-temperos|cadeira|plafon|gabinete|espelho-banheiro|vaso|papel|geladeira|elevador|escada|cama|berco|guarda|cortina|tapete-banho|lava|tanque|balcao|sofa|televisao/;
const SUBSTITUTIONS = [
  ['poltrona', 'poltrona-concha'],
  ['mesa-centro', 'mesa-centro-redonda'],
  ['luminaria-tripe', 'luminaria-piso'],
  ['monstera', 'cacto', 'palmeira', 'monstera'],
  ['quadros-trio', 'espelho-redondo', 'quadro'],
  ['plafon', 'pendente', 'plafon'],
  ['ventilador-teto', 'lustre', 'pendente-trio', 'plafon'],
  ['urso', 'cavalinho'],
];
const ROLE_ALIASES = {
  'poltrona-concha': 'poltrona',
  'geladeira-duplex': 'geladeira',
  'cama-estofada': 'cama-casal',
  'cama-dossel': 'cama-casal',
  'aereo-vidro': 'aereo-cozinha',
  'luminaria-tripe': 'luminaria-piso',
  'guarda-roupa-espelho': 'guarda-roupa',
  'banco-cama': 'recamier',
};

let modelIndex = { size: -1 };

export function modelIdsForRole(role) {
  const ids = Object.keys(catalog);
  if (modelIndex.size !== ids.length) {
    modelIndex = { size: ids.length, byRole: {} };
    for (const id of ids) {
      for (const entryRole of catalog[id].papel || [])
        (modelIndex.byRole[entryRole] ||= []).push(id);
    }
  }
  return modelIndex.byRole[role] || [];
}

export function matchesRole(object, ...roles) {
  return (
    roles.includes(object.modulo) ||
    roles.some((role) => catalog[object.modulo].papel?.includes(role))
  );
}

export function topSurface(moduleId) {
  return getSurfaces(createObject(moduleId, 0, 0, 0))[0] || [0, 0, 0, 0, 0];
}

export class RoomPlacement {
  constructor(room, height) {
    Object.assign(this, {
      room,
      height,
      width: room.w,
      depth: room.d,
      objects: [],
      collisionBoxes: [],
      doorwayZones: [],
      doors: [],
      failures: [],
    });
  }

  reserveOpening(rotation, offset, width, bottom, top, ownOpening) {
    const span = [offset - width / 2, offset + width / 2];
    if (bottom < 50) {
      const zone =
        rotation === 0
          ? [...span, 0, 70]
          : rotation === 180
            ? [...span, this.depth - 70, this.depth]
            : rotation === 90
              ? [0, 70, ...span]
              : [this.width - 70, this.width, ...span];
      this.doorwayZones.push(zone);
      this.doors.push([(zone[0] + zone[1]) / 2, (zone[2] + zone[3]) / 2]);
    }
    if (!ownOpening) {
      const thickness = 12;
      this.collisionBoxes.push(
        rotation === 0
          ? [...span, bottom, top, 0, thickness]
          : rotation === 180
            ? [...span, bottom, top, this.depth - thickness, this.depth]
            : rotation === 90
              ? [0, thickness, bottom, top, ...span]
              : [this.width - thickness, this.width, bottom, top, ...span],
      );
    }
  }

  tryPlacement(originX, originY, rotation, members) {
    const objects = members.map(
      ([moduleId, x = 0, y, relativeRotation = 0, options = {}, children = []]) => {
        const [dx, dy] = rotateOffset(x, y ?? moduleDepth(moduleId, options) / 2, rotation);
        return [
          createObject(moduleId, originX + dx, originY + dy, rotation + relativeRotation, options),
          children,
        ];
      },
    );
    const newBoxes = [];
    const floorBoxes = [];
    const tolerance = PLACEMENT_TOLERANCE;
    for (const [object, children] of objects) {
      const [minX, maxX, minY, maxY] = getFootprint(object);
      if (
        minX < -tolerance ||
        maxX > this.width + tolerance ||
        minY < -tolerance ||
        maxY > this.depth + tolerance
      ) {
        return false;
      }
      const definition = catalog[object.modulo];
      if (definition.livre && definition.apoio === 'piso') continue;

      const boxes = getCollisionBoxes(object, this.height);
      for (const [moduleId, x, y, relativeRotation = 0, surfaceIndex = 0] of children) {
        const surface = getSurfaces(object)[surfaceIndex];
        if (!surface) continue;
        const [dx, dy] = rotateOffset(x, y, object.giro);
        const child = createObject(
          moduleId,
          object.x + dx,
          object.y + dy,
          object.giro + relativeRotation,
        );
        boxes.push(
          ...getCollisionBoxes(child, this.height).map(([x1, x2, z1, z2, y1, y2]) => [
            x1,
            x2,
            z1 + surface[4],
            z2 + surface[4],
            y1,
            y2,
          ]),
        );
      }
      if (
        boxes.some(
          (box) =>
            box[3] > this.height ||
            this.collisionBoxes.some((existing) => boxesOverlap(existing, box)) ||
            newBoxes.some((existing) => boxesOverlap(existing, box)),
        )
      )
        return false;

      if (definition.apoio === 'piso') {
        if (
          boxes.some(
            (box) =>
              box[2] < 200 &&
              this.doorwayZones.some(
                (zone) =>
                  box[0] < zone[1] && zone[0] < box[1] && box[4] < zone[3] && zone[2] < box[5],
              ),
          )
        )
          return false;
        floorBoxes.push(...boxes.filter((box) => box[2] < 150));
      }
      newBoxes.push(...boxes);
    }
    if (
      floorBoxes.length &&
      !hasWalkablePaths(this.width, this.depth, this.doors, this.floorBoxes, floorBoxes)
    ) {
      return false;
    }
    this.collisionBoxes.push(...newBoxes);
    (this.floorBoxes ||= []).push(...floorBoxes);
    for (const entry of objects) {
      this.objects.push(entry);
      this.usedModels?.add(entry[0].modulo);
    }
    return true;
  }

  varyMembers(members) {
    const [moduleId, x, y, rotation, options = {}, children] = members[0];
    if (!catalog[moduleId] && !modelIdsForRole(moduleId).length) return null;
    if (
      !REQUIRED_FURNITURE.test(moduleId) &&
      this.random() < this.omissionChance &&
      !moduleId.startsWith('mesa-jantar')
    )
      return null;
    if (members.length > 1) return members;
    const variants = SUBSTITUTIONS.find((group) => group.includes(moduleId));
    if (
      !variants ||
      children?.length ||
      options.L ||
      options.P ||
      (moduleId === 'plafon' && this.height < 250)
    )
      return members;
    const variant = variants[Math.floor(this.random() * variants.length)];
    return [[variant, x, y, rotation, variant === moduleId ? options : {}, children]];
  }

  modelOptions(base, fits, count = 4, role = ROLE_ALIASES[base] || base) {
    if (!this.random || !role) return [];
    const styles = this.styles || [];
    return modelIdsForRole(role)
      .filter((id) => !fits || fits(id))
      .map((id) => [
        id,
        this.random() +
          (styles.includes(catalog[id].estilo) ? 0 : 0.35) +
          (this.usedModels?.has(id) ? 0.5 : 0),
      ])
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => id)
      .slice(0, count);
  }

  fitDecorations(moduleId, children = []) {
    const substitute = ([childId, ...placement]) => {
      const [replacement] = placement.length < 5 ? this.modelOptions(childId, null, 1) : [];
      return [replacement || childId, ...placement];
    };
    if (!isCatalogModel(moduleId)) {
      return this.random ? children.map(substitute).filter((child) => catalog[child[0]]) : children;
    }
    const [left, right, front, back] = topSurface(moduleId);
    const placed = [];
    if (right <= left) return [];
    for (const child of children) {
      for (const option of [substitute(child), child].filter(
        (candidate) => catalog[candidate[0]],
      )) {
        const width = moduleWidth(option[0]);
        const depth = moduleDepth(option[0]);
        if (option[4] || width > right - left + 0.5 || depth > back - front + 0.5) continue;
        const x = Math.min(right - width / 2, Math.max(left + width / 2, option[1]));
        const y = Math.min(back - depth / 2, Math.max(front + depth / 2, option[2]));
        if (
          placed.some(
            (item) =>
              Math.abs(item.x - x) < (item.width + width) / 2 + 2 &&
              Math.abs(item.y - y) < (item.depth + depth) / 2 + 2,
          )
        )
          continue;
        placed.push({ x, y, width, depth, child: [option[0], x, y, ...option.slice(3)] });
        break;
      }
    }
    return placed.map((item) => item.child);
  }

  // Try ranked model combinations, then smaller models, then the original furniture.
  withModels(roles, place) {
    const keys = Object.keys(roles);
    const base = Object.fromEntries(keys.map((key) => [key, roles[key][0]]));
    const hasBase = keys.every((key) => catalog[base[key]]);
    if (!this.random) return hasBase && place(base);

    const options = Object.fromEntries(
      keys.map((key) => [key, this.modelOptions(roles[key][0], roles[key][1], 99)]),
    );
    const smallest = Object.fromEntries(
      keys.map((key) => [key, [...options[key]].sort((a, b) => moduleWidth(a) - moduleWidth(b))]),
    );
    const hasOptions = keys.some((key) => options[key].length);
    this.selectionDepth = (this.selectionDepth || 0) + 1;
    try {
      if (
        hasOptions &&
        this.selectionPhase !== 2 &&
        keys.every((key) => options[key].length || catalog[base[key]])
      ) {
        const quiet = this.quiet;
        this.quiet = true;
        try {
          for (let attempt = 0; attempt < 5; attempt++) {
            const selection = Object.fromEntries(
              keys.map((key) => {
                const ids = attempt < 3 ? options[key] : smallest[key];
                const index = (attempt < 3 ? attempt : attempt - 3) % ids.length;
                return [key, ids[index] || base[key]];
              }),
            );
            if (place(selection)) return true;
          }
        } finally {
          this.quiet = quiet;
        }
      }
      return this.selectionPhase !== 1 || !hasOptions ? hasBase && place(base) : false;
    } finally {
      this.selectionDepth--;
    }
  }

  wantsExtra() {
    return !this.random || this.random() >= this.omissionChance;
  }

  placeExtras(count, extras) {
    if (!this.random) return;
    for (const extra of shuffled(extras, this.random).slice(0, count)) {
      if (typeof extra === 'function') extra();
      else
        this.placeAgainstWall(
          extra[1],
          [extra[0], extra[3] || {}, extra[2] || []],
          extra[4] || 'f',
          0,
        );
    }
  }

  withSubstitutions(members, place) {
    const [moduleId, x, y, rotation, options = {}, children] = members[0];
    if (!this.random || members.length > 1 || isCatalogModel(moduleId)) return place(members);
    const fits = options.L
      ? (id) => moduleWidth(id) <= options.L * 1.12 && moduleWidth(id) >= options.L * 0.55
      : null;
    const variants =
      this.selectionPhase === 2
        ? []
        : this.modelOptions(
            moduleId,
            fits,
            4,
            options.papel ?? (ROLE_ALIASES[moduleId] || moduleId),
          );
    if (variants.length) {
      const quiet = this.quiet;
      this.quiet = true;
      try {
        for (const id of variants) {
          if (place([[id, x, y, rotation, {}, this.fitDecorations(id, children)]])) return true;
        }
      } finally {
        this.quiet = quiet;
      }
      if (this.selectionPhase === 1) return false;
    }
    return catalog[moduleId]
      ? place([[moduleId, x, y, rotation, options, this.fitDecorations(moduleId, children)]])
      : false;
  }

  // Wall codes and start/middle/end preference codes are shared with the layout recipes.
  placeAgainstWall(walls, members, preference = 'm', report) {
    if (typeof members[0] === 'string') {
      const [id, options, children] = members;
      members = [
        members.length === 2 && typeof options === 'object' && !Array.isArray(options)
          ? [id, 0, undefined, 0, options]
          : [id, 0, undefined, 0, options || {}, children || []],
      ];
    }
    if (this.random && report === 0 && !this.selectionDepth) {
      members = this.varyMembers(members);
      if (!members) return false;
      walls = shuffled(walls, this.random);
      if (typeof preference === 'string' && this.random() < 0.5) {
        preference = ['i', 'm', 'f'][Math.floor(this.random() * 3)];
      }
    }
    return this.withSubstitutions(members, (group) =>
      this.tryWalls(walls, group, preference, report),
    );
  }

  tryWalls(walls, members, preference, report) {
    for (const wall of walls) {
      const rotation = WALL_ROTATION[wall];
      const span = rotation % 180 ? this.depth : this.width;
      const preferred =
        preference === 'i'
          ? 0
          : preference === 'f'
            ? span
            : preference === 'm'
              ? span / 2
              : preference;
      const offsets = [];
      for (let offset = 0; offset <= span; offset++) offsets.push(offset);
      offsets.sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
      for (const offset of offsets) {
        if (Math.abs(offset - preferred) > 0 && offset % 2) continue;
        const [x, y] = wallPosition(rotation, offset, this.width, this.depth);
        if (
          this.fitsWallSpan(offset, span, members, rotation) &&
          this.tryPlacement(x, y, rotation, members)
        )
          return wall;
      }
    }
    if (report !== 0 && !this.quiet) this.failures.push(report || members[0][0]);
    return false;
  }

  fitsWallSpan(offset, span, members, rotation) {
    return members.every(([id, x = 0, , relativeRotation = 0, options = {}]) => {
      const halfWidth =
        (relativeRotation % 180 ? moduleDepth(id, options) : moduleWidth(id, options)) / 2;
      const center = offset + rotateOffset(x, 0, rotation)[rotation % 180 ? 1 : 0];
      return (
        center - halfWidth >= -PLACEMENT_TOLERANCE &&
        center + halfWidth <= span + PLACEMENT_TOLERANCE
      );
    });
  }

  placeInRoom(members, x = 0.5, y = 0.5, rotations = [0], report) {
    if (typeof members[0] === 'string')
      members = [[members[0], 0, 0, 0, members[1] || {}, members[2] || []]];
    if (this.random && !this.selectionDepth && report !== 'elevador') {
      members = this.varyMembers(members);
      if (!members) return false;
      if (report === 0 && members.length > 1 && members[0][1] === undefined) return false;
    }
    return this.withSubstitutions(members, (group) =>
      this.tryInterior(group, x, y, rotations, report),
    );
  }

  tryInterior(members, preferredX, preferredY, rotations, report) {
    preferredX *= this.width;
    preferredY *= this.depth;
    const grid = [];
    for (let x = 10; x < this.width; x += 10) {
      for (let y = 10; y < this.depth; y += 10) grid.push([x, y]);
    }
    grid.sort(
      (a, b) =>
        Math.hypot(a[0] - preferredX, a[1] - preferredY) -
        Math.hypot(b[0] - preferredX, b[1] - preferredY),
    );
    for (const [x, y] of [[preferredX, preferredY], ...grid]) {
      for (const rotation of rotations) if (this.tryPlacement(x, y, rotation, members)) return true;
    }
    if (report !== 0 && !this.quiet) this.failures.push(report || members[0][0]);
    return false;
  }

  firstFit(...alternatives) {
    this.selectionDepth = (this.selectionDepth || 0) + 1;
    const phase = this.selectionPhase;
    const quiet = this.quiet;
    try {
      if (this.random && modelIndex.size && !phase) {
        this.selectionPhase = 1;
        this.quiet = true;
        for (const place of alternatives) if (place()) return true;
        this.selectionPhase = 2;
        this.quiet = quiet;
      }
      for (const place of alternatives) if (place()) return true;
      return false;
    } finally {
      this.selectionDepth--;
      this.selectionPhase = phase;
      this.quiet = quiet;
    }
  }
}

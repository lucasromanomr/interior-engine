// Circuit records retain the room and fixture fields exposed by the game session.
const lightModes = new Set(['manual', 'auto', 'always']);

export function isLightMode(mode) {
  return lightModes.has(mode);
}

/** @param {{ mode?: string, occupiedRoomId?: string, onLevelChange?: (circuit: object) => void }} [options] */
export function createLightingCircuits(floor, floorKey, levels, modules, options = {}) {
  let { mode = 'manual' } = options;
  const { occupiedRoomId, onLevelChange } = options;

  function effectiveLevel(manualLevel, occupied) {
    if (mode === 'always') return 1;
    if (mode === 'auto') return Number(occupied);
    return manualLevel;
  }

  const litRooms = new Set();
  const rooms = new Map(
    floor.salas.map((room) => {
      const key = floorKey + '/' + room.id;
      const manualLevel = levels.get(key) ?? (room.ap === 0 ? 0.5 : 0);
      const occupied = room.id === occupiedRoomId;
      const circuit = {
        sala: room,
        teto: [],
        janelas: [],
        chave: key,
        manualLevel,
        get mode() {
          return mode;
        },
        occupied,
        nivel: effectiveLevel(manualLevel, occupied),
      };
      if (circuit.nivel) litRooms.add(circuit);
      return [room.id, circuit];
    }),
  );
  let occupiedCircuit = rooms.get(occupiedRoomId);

  for (const item of floor.infos) {
    const circuit = rooms.get(item.o.sala);
    if (!circuit) continue;
    if (modules[item.o.modulo].apoio === 'teto' && item.acao === 'luz') circuit.teto.push(item);
    if (/^(janela|porta-vidro)/.test(item.o.modulo)) circuit.janelas.push(item);
  }

  for (const { sala: room, teto: fixtures } of rooms.values()) {
    if (fixtures.length) continue;
    // Older floors and rooms without a free ceiling use a recessed fixture.
    const [left, near, right, far] = room.r;
    fixtures.push({ X: (left + right) / 2, Z: (near + far) / 2, Y: floor.y + 2.5, H: 0.1 });
  }

  function updateLevel(circuit) {
    const level = effectiveLevel(circuit.manualLevel, circuit.occupied);
    if (circuit.nivel === level) return false;
    circuit.nivel = level;
    if (level) litRooms.add(circuit);
    else litRooms.delete(circuit);
    onLevelChange?.(circuit);
    return true;
  }

  function setLevel(circuit, level) {
    levels.set(circuit.chave, level);
    circuit.manualLevel = level;
    return mode === 'manual' ? updateLevel(circuit) : setMode('manual');
  }

  function setMode(nextMode) {
    if (mode === nextMode || !isLightMode(nextMode)) return false;
    mode = nextMode;
    let changed = false;
    for (const circuit of rooms.values()) {
      if (updateLevel(circuit)) changed = true;
    }
    return changed;
  }

  function setOccupied(roomId) {
    const previous = occupiedCircuit;
    const next = rooms.get(roomId);
    if (next === previous) return false;
    occupiedCircuit = next;
    if (previous) previous.occupied = false;
    if (next) next.occupied = true;
    if (mode !== 'auto') return false;
    const previousChanged = previous && updateLevel(previous);
    const nextChanged = next && updateLevel(next);
    return !!(previousChanged || nextChanged);
  }

  return { rooms, litRooms, setLevel, setMode, setOccupied };
}

export function apartmentCircuits(rooms, currentCircuit) {
  return [...rooms.values()].filter((circuit) => circuit.sala.ap === currentCircuit.sala.ap);
}

// Circuit records retain the room and fixture fields exposed by the game session.
export function createLightingCircuits(floor, floorKey, levels, modules, modes = new Map()) {
  const rooms = new Map(
    floor.salas.map((room) => {
      const key = floorKey + '/' + room.id;
      const manualLevel = levels.get(key) ?? (room.ap === 0 ? 0.5 : 0);
      const mode = modes.get(key) ?? 'manual';
      return [
        room.id,
        {
          sala: room,
          teto: [],
          janelas: [],
          chave: key,
          manualLevel,
          mode,
          occupied: false,
          nivel: mode === 'always' ? 1 : manualLevel,
        },
      ];
    }),
  );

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
    const level =
      circuit.mode === 'always' || (circuit.mode === 'auto' && circuit.occupied)
        ? 1
        : circuit.manualLevel;
    if (circuit.nivel === level) return false;
    circuit.nivel = level;
    return true;
  }

  function setLevel(circuit, level) {
    levels.set(circuit.chave, level);
    modes.delete(circuit.chave);
    circuit.manualLevel = level;
    circuit.mode = 'manual';
    return updateLevel(circuit);
  }

  function setMode(circuit, mode) {
    if (mode === 'manual') modes.delete(circuit.chave);
    else if (mode === 'auto' || mode === 'always') modes.set(circuit.chave, mode);
    else return false;
    circuit.mode = mode;
    return updateLevel(circuit);
  }

  function setOccupied(circuit, occupied) {
    circuit.occupied = occupied;
    return updateLevel(circuit);
  }

  return { rooms, setLevel, setMode, setOccupied };
}

export function apartmentCircuits(rooms, currentCircuit) {
  return [...rooms.values()].filter((circuit) => circuit.sala.ap === currentCircuit.sala.ap);
}

// Circuit records retain the room and fixture fields exposed by the game session.
export function createLightingCircuits(floor, floorKey, levels, modules) {
  const rooms = new Map(
    floor.salas.map((room) => {
      const key = floorKey + '/' + room.id;
      return [
        room.id,
        {
          sala: room,
          teto: [],
          janelas: [],
          chave: key,
          nivel: levels.get(key) ?? (room.ap === 0 ? 0.5 : 0),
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

  function setLevel(circuit, level) {
    levels.set(circuit.chave, level);
    circuit.nivel = level;
  }

  return { rooms, setLevel };
}

export function apartmentCircuits(rooms, currentCircuit) {
  return [...rooms.values()].filter((circuit) => circuit.sala.ap === currentCircuit.sala.ap);
}

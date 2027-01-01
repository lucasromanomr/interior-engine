// Keep the furnishing generator's room and opening formats at this boundary.
export function createRoom(
  id,
  name,
  x,
  y,
  width,
  depth,
  type,
  flooring,
  wall,
  openings = [],
  options = {},
) {
  return {
    id,
    nome: name,
    x,
    y,
    w: width,
    d: depth,
    tipo: type,
    piso: flooring,
    parede: wall,
    ab: openings,
    t: options,
  };
}

export function mapOpenings(openings, transform) {
  return openings.map((opening) => {
    const [wall, position, ...details] = opening.split(':');
    const [nextWall, nextPosition] = transform(wall, +position);
    return [nextWall, nextPosition, ...details].join(':');
  });
}

export function mirrorX(rooms) {
  const width = Math.max(...rooms.map((room) => room.x + room.w));
  return rooms.map((room) => ({
    ...room,
    x: width - room.x - room.w,
    ab: mapOpenings(room.ab, (wall, position) =>
      wall === 'o' ? ['l', position] : wall === 'l' ? ['o', position] : [wall, room.w - position],
    ),
  }));
}

export function mirrorY(rooms) {
  const depth = Math.max(...rooms.map((room) => room.y + room.d));
  return rooms.map((room) => ({
    ...room,
    y: depth - room.y - room.d,
    ab: mapOpenings(room.ab, (wall, position) =>
      wall === 'n' ? ['s', position] : wall === 's' ? ['n', position] : [wall, room.d - position],
    ),
  }));
}

export function transposeLayout(rooms) {
  return rooms.map((room) => ({
    ...room,
    x: room.y,
    y: room.x,
    w: room.d,
    d: room.w,
    ab: mapOpenings(room.ab, (wall, position) => [
      { n: 'o', o: 'n', s: 'l', l: 's' }[wall],
      position,
    ]),
  }));
}

export function moveToOrigin(rooms) {
  const x = Math.min(...rooms.map((room) => room.x));
  const y = Math.min(...rooms.map((room) => room.y));
  return rooms.map((room) => ({ ...room, x: room.x - x, y: room.y - y }));
}

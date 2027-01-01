export const BLOCK_FRAME = { x: 0, y: 0, a: 0 };

// Plan coordinates are in meters. Plan Y points along negative scene Z.
export function toLocalFrame([x, y], frame) {
  const cos = Math.cos(frame.a),
    sin = Math.sin(frame.a);
  const dx = x - frame.x,
    dy = y - frame.y;
  return [dx * cos + dy * sin, dy * cos - dx * sin];
}

export function fromLocalFrame([x, y], frame) {
  const cos = Math.cos(frame.a),
    sin = Math.sin(frame.a);
  return [frame.x + x * cos - y * sin, frame.y + x * sin + y * cos];
}

export function floorViewBounds(interior) {
  const { caixa: bounds, foco: apartment, aberto: floor } = interior;
  const rooms = apartment && floor?.salas.filter((room) => room.ap === apartment);
  if (!rooms?.length) return bounds;
  const x = (value) => bounds[0] + value / 100;
  const y = (value) => bounds[3] - value / 100;
  return [
    x(Math.min(...rooms.map((room) => room.x))),
    y(Math.max(...rooms.map((room) => room.y + room.profundidade))),
    x(Math.max(...rooms.map((room) => room.x + room.largura))),
    y(Math.min(...rooms.map((room) => room.y))),
  ];
}

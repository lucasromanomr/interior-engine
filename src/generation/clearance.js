// Flood-fill the walkable grid from the first doorway after reserving clearance around furniture.
export function hasWalkablePaths(width, depth, doors, floorBoxes, candidateBoxes) {
  const cellSize = 10;
  const columns = Math.ceil(width / cellSize);
  const rows = Math.ceil(depth / cellSize);
  const cells = new Uint8Array(columns * rows);
  const radius = 22;

  for (const [minX, maxX, , , minY, maxY] of [...(floorBoxes || []), ...candidateBoxes]) {
    const firstColumn = Math.max(0, Math.floor((minX - radius) / cellSize));
    const lastColumn = Math.min(columns, Math.ceil((maxX + radius) / cellSize));
    const firstRow = Math.max(0, Math.floor((minY - radius) / cellSize));
    const lastRow = Math.min(rows, Math.ceil((maxY + radius) / cellSize));
    for (let column = firstColumn; column < lastColumn; column++) {
      for (let row = firstRow; row < lastRow; row++) {
        const x = (column + 0.5) * cellSize;
        const y = (row + 0.5) * cellSize;
        if (x > minX - radius && x < maxX + radius && y > minY - radius && y < maxY + radius) {
          cells[column + row * columns] = 1;
        }
      }
    }
  }

  if (!doors.length) return true;
  const cellAt = ([x, y]) =>
    Math.min(columns - 1, Math.floor(x / cellSize)) +
    Math.min(rows - 1, Math.floor(y / cellSize)) * columns;
  const start = cellAt(doors[0]);
  if (cells[start]) return false;
  const pending = [start];
  cells[start] = 2;
  let reached = 0;
  while (pending.length) {
    const cell = pending.pop();
    const column = cell % columns;
    const row = (cell - column) / columns;
    reached++;
    for (const [x, y] of [
      [column + 1, row],
      [column - 1, row],
      [column, row + 1],
      [column, row - 1],
    ]) {
      if (x >= 0 && y >= 0 && x < columns && y < rows && !cells[x + y * columns]) {
        cells[x + y * columns] = 2;
        pending.push(x + y * columns);
      }
    }
  }
  if (!doors.every((door) => cells[cellAt(door)] === 2)) return false;
  const openCells = cells.reduce((sum, value) => sum + Number(value !== 1), 0);
  return reached >= openCells * 0.8;
}

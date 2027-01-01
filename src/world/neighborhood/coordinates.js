import * as T from 'three';

export const DEGREES_TO_RADIANS = Math.PI / 180;

export function counterclockwise(polygon) {
  const area = T.ShapeUtils.area(polygon.map((point) => new T.Vector2(...point)));
  return area > 0 ? polygon : polygon.slice().reverse();
}

export function pointInPolygon(x, y, polygon) {
  let inside = false;
  for (let i = 0, previous = polygon.length - 1; i < polygon.length; previous = i++) {
    const [ax, ay] = polygon[i];
    const [bx, by] = polygon[previous];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      inside = !inside;
    }
  }
  return inside;
}

export function transformPolygon(x, y, angle, polygon) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  return polygon.map(([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos]);
}

export const centeredRectangle = (width, depth) => [
  [-width / 2, -depth / 2],
  [width / 2, -depth / 2],
  [width / 2, depth / 2],
  [-width / 2, depth / 2],
];

export const polygonBounds = (polygon) => [
  Math.min(...polygon.map((point) => point[0])),
  Math.min(...polygon.map((point) => point[1])),
  Math.max(...polygon.map((point) => point[0])),
  Math.max(...polygon.map((point) => point[1])),
];

export const distanceToBounds = (x, y, [minX, minY, maxX, maxY]) =>
  Math.hypot(Math.max(minX - x, 0, x - maxX), Math.max(minY - y, 0, y - maxY));

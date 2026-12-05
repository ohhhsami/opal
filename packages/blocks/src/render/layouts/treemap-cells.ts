// Recursively bisect a convex cell by spending share. An oblique cut keeps the
// area encoding of a binary treemap while giving adjacent pieces a shared edge.
type Point = { x: number; y: number };
export type Cell = { points: Point[]; index: number };
function area(points: Point[]) {
  let twice = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    twice += a.x * b.y - a.y * b.x;
  }
  return Math.abs(twice) / 2;
}

function half(points: Point[], axis: Point, cut: number, sign: number) {
  const result: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i]!, b = points[(i + 1) % points.length]!;
    const da = sign * (a.x * axis.x + a.y * axis.y - cut);
    const db = sign * (b.x * axis.x + b.y * axis.y - cut);
    if (da <= 0) result.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      result.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
    }
  }
  return result;
}

export function treemapCells(values: number[], width: number, height: number): Cell[] {
  const cells: Cell[] = [];
  function divide(points: Point[], start: number, end: number, depth: number) {
    if (end - start === 1) { cells.push({ points, index: start }); return; }
    const total = values.slice(start, end).reduce((sum, n) => sum + n, 0);
    let split = start + 1, first = values[start]!;
    while (split < end - 1 && Math.abs(first + values[split]! - total / 2) < Math.abs(first - total / 2)) first += values[split++]!;
    const slope = depth % 2 ? -.24 : .32;
    const target = area(points) * first / total;
    function bisect(axis: Point) {
      const dots = points.map(p => axis.x * p.x + axis.y * p.y);
      let lo = Math.min(...dots), hi = Math.max(...dots);
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (area(half(points, axis, mid, 1)) < target) lo = mid;
        else hi = mid;
      }
      return [half(points, axis, (lo+hi)/2, 1), half(points, axis, (lo+hi)/2, -1)] as const;
    }
    // Prefer compact children so a small category still has room for its name.
    function compactness(cell: Point[]) {
      const perimeter = cell.reduce((sum, p, i) => {
        const q = cell[(i+1) % cell.length]!;
        return sum + Math.hypot(p.x-q.x, p.y-q.y);
      }, 0);
      return perimeter * perimeter / Math.max(Number.EPSILON, area(cell));
    }
    const candidates = [bisect({ x: 1, y: slope }), bisect({ x: slope, y: 1 })];
    const [left, right] = candidates.sort((a,b) => Math.max(...a.map(compactness))-Math.max(...b.map(compactness)))[0]!;
    divide(left, start, split, depth + 1);
    divide(right, split, end, depth + 1);
  }
  if (values.length && width > 0 && height > 0) divide([{x:0,y:0},{x:width,y:0},{x:width,y:height},{x:0,y:height}], 0, values.length, 0);
  return cells;
}

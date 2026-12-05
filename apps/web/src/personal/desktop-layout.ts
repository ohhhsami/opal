// New icons occupy two loose groups near the edges. Owners can use every pixel between them.
export const iconWidth = 108, iconHeight = 102;
export type Point = { x: number; y: number };
const spots = [
  [0.025, 12], [0.96, 58], [0.12, 225], [0.78, 295],
  [0.21, 87], [0.95, 440], [0.04, 405], [0.81, 146],
] as const;

export function arrangeDesktop(items: { ref: string }[], positions: Record<string, Point>, width: number) {
  const span = Math.max(0, width - iconWidth - 8);
  const compact = width < 650;
  const place = (index: number): Point => {
    if (compact) return { x: Math.round(span * (index % 2 ? 0.96 : 0.04)), y: 8 + index * (width < 245 ? 115 : 88) };
    const [fraction, y] = spots[index % spots.length]!;
    return { x: Math.round(span * fraction), y: y + Math.floor(index / spots.length) * 574 };
  };
  const occupied = items.flatMap(i => positions[i.ref] ? [positions[i.ref]!] : []);
  const layout = new Map<string, Point>();
  let next = 0;
  for (const item of items) {
    let point = positions[item.ref];
    if (!point) {
      point = place(next++);
      while (occupied.some(p => Math.abs(p.x - point!.x) < iconWidth + 3 && Math.abs(p.y - point!.y) < iconHeight + 3)) point = place(next++);
      occupied.push(point);
    } else next++;
    layout.set(item.ref, point);
  }
  return layout;
}

// The outline of each shape, as one path inside a box of w by h, drawn `s` in from its edge.
import type { BoardShape } from "@egg/schema";

const n = (v: number) => Math.round(v * 10) / 10;
const poly = (points: [number, number][]) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join("L")}Z`;
const rounded = (x: number, y: number, w: number, h: number, r: number) =>
  `M${n(x + r)} ${n(y)}H${n(x + w - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w)} ${n(y + r)}V${n(y + h - r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + w - r)} ${n(y + h)}H${n(x + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x)} ${n(y + h - r)}V${n(y + r)}A${n(r)} ${n(r)} 0 0 1 ${n(x + r)} ${n(y)}Z`;

export function shapePath(shape: BoardShape | undefined, w: number, h: number, s = 1.5): string {
  const iw = Math.max(1, w - 2 * s), ih = Math.max(1, h - 2 * s), cx = w / 2, cy = h / 2;
  switch (shape) {
    case "pill": return rounded(s, s, iw, ih, Math.min(iw, ih) / 2);
    case "ellipse": return `M${n(s)} ${n(cy)}A${n(iw / 2)} ${n(ih / 2)} 0 1 0 ${n(w - s)} ${n(cy)}A${n(iw / 2)} ${n(ih / 2)} 0 1 0 ${n(s)} ${n(cy)}Z`;
    case "diamond": return poly([[cx, s], [w - s, cy], [cx, h - s], [s, cy]]);
    case "triangle": return poly([[cx, s], [w - s, h - s], [s, h - s]]);
    case "hexagon": { const d = Math.min(iw * 0.25, ih * 0.5); return poly([[s + d, s], [w - s - d, s], [w - s, cy], [w - s - d, h - s], [s + d, h - s], [s, cy]]); }
    case "star": return poly(Array.from({ length: 10 }, (_, i): [number, number] => { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.44 : 1; return [cx + (iw / 2) * r * Math.cos(a), cy + (ih / 2) * r * Math.sin(a) * 1.05 + ih * 0.025]; }));
    case "bubble": {
      // A rounded box with a tail at its lower left.
      const tail = Math.min(18, ih * 0.22), bh = ih - tail, r = Math.min(14, iw / 6, bh / 3), tx = s + r + Math.min(10, iw * 0.08), tw = Math.min(20, iw * 0.2);
      return `M${n(s + r)} ${n(s)}H${n(s + iw - r)}A${n(r)} ${n(r)} 0 0 1 ${n(s + iw)} ${n(s + r)}V${n(s + bh - r)}A${n(r)} ${n(r)} 0 0 1 ${n(s + iw - r)} ${n(s + bh)}H${n(tx + tw)}L${n(tx)} ${n(h - s)}L${n(tx + tw * 0.3)} ${n(s + bh)}H${n(s + r)}A${n(r)} ${n(r)} 0 0 1 ${n(s)} ${n(s + bh - r)}V${n(s + r)}A${n(r)} ${n(r)} 0 0 1 ${n(s + r)} ${n(s)}Z`;
    }
    default: return rounded(s, s, iw, ih, Math.min(14, iw / 6, ih / 6));
  }
}

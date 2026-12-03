import { decodeQR } from "qr/decode.js";
import { describe, expect, it } from "vitest";
import { QR_STROKE, qrShape } from "../src/views/published/Qr.tsx";

const ADDRESS = "https://egg.example.workers.dev/s/abcdefghijklmnop";

/** Paints the shape the way the page draws it (round-ended runs, ringed eyes), so the test reads what a camera would. */
function paint(text: string, scale = 12, pad = 2): { width: number; height: number; data: Uint8ClampedArray } {
  const { size, runs, eyes } = qrShape(text);
  const side = (size + pad * 2) * scale;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  const rounded = (px: number, py: number, x: number, y: number, w: number, rx: number): boolean => {
    const dx = Math.max(x + rx - px, 0, px - (x + w - rx));
    const dy = Math.max(y + rx - py, 0, py - (y + w - rx));
    return px >= x && px <= x + w && py >= y && py <= y + w && dx * dx + dy * dy <= rx * rx;
  };
  for (let j = 0; j < side; j += 1) {
    for (let i = 0; i < side; i += 1) {
      const x = (i + 0.5) / scale - pad;
      const y = (j + 0.5) / scale - pad;
      const inRun = runs.some(([ry, rx, length]) => Math.hypot(x - Math.min(Math.max(x, rx + 0.5), rx + length - 0.5), y - (ry + 0.5)) <= QR_STROKE / 2);
      const inEye = eyes.some(([ex, ey]) => (rounded(x, y, ex, ey, 7, 2.2) && !rounded(x, y, ex + 1, ey + 1, 5, 1.2)) || rounded(x, y, ex + 2, ey + 2, 3, 0.95));
      if (inRun || inEye) data.fill(0, (j * side + i) * 4, (j * side + i) * 4 + 3);
    }
  }
  return { width: side, height: side, data };
}

describe("the code for an address", () => {
  it("keeps the three eyes apart from the runs, and every run inside the code", () => {
    const { size, runs, eyes } = qrShape(ADDRESS);
    expect(eyes).toEqual([[0, 0], [size - 7, 0], [0, size - 7]]);
    expect(runs.length).toBeGreaterThan(50);
    for (const [y, x, length] of runs) {
      expect(x >= 0 && y >= 0 && y < size && x + length <= size).toBe(true);
      expect(eyes.some(([ex, ey]) => y >= ey && y < ey + 7 && x + length > ex && x < ex + 7)).toBe(false);
    }
  });

  it("drawn Egg's way, still reads as the address", () => {
    expect(decodeQR(paint(ADDRESS))).toBe(ADDRESS);
    const long = `${ADDRESS}#room=sh_abcdefghijklmnopqrstuvwx`;
    expect(decodeQR(paint(long))).toBe(long);
  });
});

import { describe, expect, it } from "vitest";
import { SKINS, giantPoints, toScene } from "../src/genesis/figure.ts";
import { skinOf } from "../src/genesis/surface.ts";
import type { Skin } from "../src/genesis/surface.ts";

function finish(g: Generator<undefined, Skin, undefined>): { skin: Skin; steps: number } {
  let steps = 0;
  for (;;) {
    const r = g.next();
    if (r.done) return { skin: r.value, steps };
    steps++;
  }
}

/** Of a skin's triangles, the share whose face looks the way `out` says it should at their middle. */
function facing(skin: Skin, out: (x: number, y: number, z: number) => [number, number, number]): number {
  const p = skin.position;
  let good = 0;
  for (let i = 0; i < skin.index.length; i += 3) {
    const a = skin.index[i]! * 3, b = skin.index[i + 1]! * 3, c = skin.index[i + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const o = out((p[a]! + p[b]! + p[c]!) / 3, (p[a + 1]! + p[b + 1]! + p[c + 1]!) / 3, (p[a + 2]! + p[b + 2]! + p[c + 2]!) / 3);
    if (n[0]! * o[0] + n[1]! * o[1] + n[2]! * o[2] > 0) good++;
  }
  return good / (skin.index.length / 3);
}

describe("the skin of a shape", () => {
  it("wraps a ball: every corner on it, every triangle and normal facing out, made a layer at a time", () => {
    const ball = (x: number, y: number, z: number): number => Math.hypot(x, y, z) - 1;
    const { skin, steps } = finish(skinOf(ball, [-1.3, -1.3, -1.3], [26, 26, 26], 0.1));
    expect(steps).toBe(26);
    expect(skin.index.length).toBeGreaterThan(3000);
    for (let i = 0; i < skin.position.length; i += 3) {
      const r = Math.hypot(skin.position[i]!, skin.position[i + 1]!, skin.position[i + 2]!);
      expect(Math.abs(r - 1)).toBeLessThan(0.06);
      const along = (skin.position[i]! * skin.normal[i]! + skin.position[i + 1]! * skin.normal[i + 1]! + skin.position[i + 2]! * skin.normal[i + 2]!) / r;
      expect(along).toBeGreaterThan(0.9);
    }
    expect(facing(skin, (x, y, z) => [x, y, z])).toBe(1);
    // Closed: every edge is used by two triangles, once each way.
    const edges = new Map<number, number>();
    const n = skin.position.length / 3;
    for (let i = 0; i < skin.index.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        const a = skin.index[i + e]!, b = skin.index[i + ((e + 1) % 3)]!;
        edges.set(a * n + b, (edges.get(a * n + b) ?? 0) + 1);
      }
    }
    for (const [key, times] of edges) {
      expect(times).toBe(1);
      const a = Math.floor(key / n), b = key % n;
      expect(edges.get(b * n + a)).toBe(1);
    }
  });
});

describe("the giant", () => {
  it("has a skin in two pieces, body and hand, that faces out", () => {
    for (const piece of SKINS) {
      const { skin } = finish(skinOf(piece.field, piece.lo, piece.cells, piece.cell));
      expect(skin.index.length / 3).toBeGreaterThan(8000);
      const e = piece.cell * 0.5;
      const out = (x: number, y: number, z: number): [number, number, number] => [
        piece.field(x + e, y, z) - piece.field(x - e, y, z),
        piece.field(x, y + e, z) - piece.field(x, y - e, z),
        piece.field(x, y, z + e) - piece.field(x, y, z - e),
      ];
      expect(facing(skin, out)).toBeGreaterThan(0.985);
    }
  });

  it("holds its hand under Opal, which nothing of it touches", () => {
    const hand = SKINS[1]!;
    const { skin } = finish(skinOf(hand.field, hand.lo, hand.cells, hand.cell));
    let nearest = Infinity, under = false;
    for (let i = 0; i < skin.position.length; i += 3) {
      const p = toScene(skin.position[i]!, skin.position[i + 1]!, skin.position[i + 2]!);
      nearest = Math.min(nearest, Math.hypot(...p));
      if (Math.hypot(p[0], p[2]) < 0.6 && p[1] < -1) under = true;
    }
    expect(nearest).toBeGreaterThan(1.15);
    expect(nearest).toBeLessThan(3);
    expect(under).toBe(true);
  });

  it("is filled with points, a few milliseconds at a time", () => {
    const points = giantPoints(4000);
    let turns = 0;
    while (!points.more(2)) expect(++turns).toBeLessThan(4000);
    expect(points.filled).toBe(4000);
    let far = 0;
    for (let i = 0; i < 4000; i++) far = Math.max(far, Math.hypot(points.data[i * 4]!, points.data[i * 4 + 1]!, points.data[i * 4 + 2]!));
    expect(far).toBeGreaterThan(12);
    expect(far).toBeLessThan(40);
  });
});

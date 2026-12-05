import { expect, it } from "vitest";
import { treemapCells } from "../src/render/layouts/treemap-cells.ts";

it("allocates each category its share of the pane at different aspect ratios", () => {
  for (const [width, height] of [[320, 160], [120, 280]] as const) {
    for (const weights of [[7], [310, 204, 139, 114, 46], [1000, 1, 1, .01]]) {
      const cells = treemapCells(weights, width, height);
      const total = weights.reduce((a, b) => a + b);
      expect(cells).toHaveLength(weights.length);
      for (const { points, index } of cells) {
        const area = Math.abs(points.reduce((sum, p, i) => {
          const next = points[(i + 1) % points.length]!;
          return sum + p.x * next.y - p.y * next.x;
        }, 0)) / 2;
        expect(area / (width * height)).toBeCloseTo(weights[index]! / total, 8);
      }
    }
  }
});

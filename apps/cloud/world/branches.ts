// Only the open topic has connectors. Its cards share one quiet, curved stroke per card,
// batched into one draw. Reading an artifact clears the strokes from behind its text.
import * as THREE from "three";
import { clamp } from "./config.ts";
import type { Ctx } from "./ctx.ts";

export type Leaf = { base: THREE.Vector3; elevation: number };

export function createBranches(ctx: Ctx) {
  let lines: THREE.LineSegments | null = null;
  let hushed = false;
  return {
    hush(on: boolean) {
      hushed = on;
      if (lines) lines.visible = !on;
    },
    fan(from: THREE.Vector3 | null, leaves: Leaf[]) {
      if (lines) ctx.drop(lines);
      lines = null;
      if (!from || leaves.length === 0) return;
      const points: THREE.Vector3[] = [];
      for (const leaf of leaves) {
        const end = leaf.base.clone().setY(leaf.base.y + leaf.elevation * 0.16);
        const middle = from.clone().lerp(end, 0.5);
        middle.y = Math.min(from.y, end.y) - clamp(from.distanceTo(end) * 0.12, 1.6, 6);
        const arc = new THREE.QuadraticBezierCurve3(from, middle, end).getPoints(12);
        for (let i = 1; i < arc.length; i++) points.push(arc[i - 1]!, arc[i]!);
      }
      lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: 0x928db1, transparent: true, opacity: 0.21, depthWrite: false }));
      lines.visible = !hushed;
      ctx.layers.lines.add(lines);
    },
  };
}

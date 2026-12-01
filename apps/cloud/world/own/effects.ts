// Sparkles and trails on a thing (plan/36-own-worlds.md). Sparkles are a few small lacquer beads that circle the
// thing and rise; a trail is the same beads left where the thing has just been. Both are small, loop for ever, and
// take no pointer.
import * as THREE from "three";
import type { Effect } from "@egg/schema/own-world";
import { mats, shared } from "../stuff.ts";
import type { V3 } from "./model.ts";
import type { Look } from "./things.ts";

const DOTS = 18;
const TRAIL_MS = 45;
export type Anchor = { at: THREE.Vector3; size: V3 };
type Live = { effect: Effect; points: THREE.InstancedMesh; places: Float32Array; since: number; filled: boolean };
const BEAD = shared(new THREE.SphereGeometry(1, 12, 8));
const place = new THREE.Object3D();

export function createEffects(root: THREE.Object3D, anchorOf: (id: string) => Anchor | null) {
  let live: Live[] = [];
  let drawn = "";
  // The bead's shape and its lacquer are shared: only the beads themselves go.
  const free = (): void => { for (const one of live) { one.points.parent?.remove(one.points); one.points.dispose(); } live = []; };

  return {
    sync(effects: readonly Effect[], look: Look): void {
      const on = effects.filter((e) => { const v = look.shared.get(`fx:${e.id}`); return e.target && (typeof v === "boolean" ? v : e.on); });
      const next = JSON.stringify(on);
      if (next === drawn) return;
      drawn = next;
      free();
      for (const effect of on) {
        const places = new Float32Array(DOTS * 3);
        const points = new THREE.InstancedMesh(BEAD, mats.tile(effect.color), DOTS);
        points.frustumCulled = false;
        points.renderOrder = 3;
        root.add(points);
        live.push({ effect, points, places, since: 0, filled: false });
      }
    },
    frame(_dt: number, t: number): void {
      for (const one of live) {
        const anchor = anchorOf(one.effect.target);
        one.points.visible = anchor !== null;
        if (!anchor) continue;
        const { at, size } = anchor;
        const p = one.places;
        if (one.effect.effect === "sparkles") {
          const wide = Math.max(size.x, size.z) / 2 + 0.4;
          for (let i = 0; i < DOTS; i += 1) {
            const speed = 0.6 + (i % 7) * 0.08, phase = 0.72 * i;
            const up = (t * speed + phase) % 1, round = 1.2 * t * speed + phase, r = wide * (0.7 + (i % 5) * 0.1);
            p[i * 3] = at.x + Math.cos(round) * r;
            p[i * 3 + 1] = at.y + (up * 1.3 - 0.5) * size.y;
            p[i * 3 + 2] = at.z + Math.sin(round) * r;
          }
        } else {
          // The newest place first; every so often each dot takes the place of the one before it.
          const now = t * 1000;
          if (!one.filled) { for (let i = 0; i < DOTS; i += 1) p.set([at.x, at.y, at.z], i * 3); one.filled = true; one.since = now; }
          if (now - one.since >= TRAIL_MS) { p.copyWithin(3, 0, (DOTS - 1) * 3); one.since = now; }
          p.set([at.x, at.y, at.z], 0);
        }
        // The beads of a trail shrink toward its end; sparkles are all one size.
        for (let i = 0; i < DOTS; i += 1) {
          place.position.set(p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!);
          place.scale.setScalar(one.effect.effect === "trail" ? 0.42 * (1 - i / DOTS) + 0.04 : 0.22 + (i % 3) * 0.06);
          place.updateMatrix();
          one.points.setMatrixAt(i, place.matrix);
        }
        one.points.instanceMatrix.needsUpdate = true;
      }
    },
    free(): void { free(); drawn = ""; },
  };
}

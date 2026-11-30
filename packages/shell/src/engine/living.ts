import type { Vector3 } from "three";
import { Vector3 as V3 } from "three";
import { Life } from "../life/life.ts";
import type { RoomCall, RoomObject } from "../types.ts";
import { TAN_HALF_FOV } from "./constants.ts";
import { BACK_ROW } from "./stations.ts";

/** How far to either side the floor is clear at the back of the room, where the nest and the board stand. */
export function reachFor(aspect: number): number {
  return BACK_ROW * TAN_HALF_FOV * aspect * 0.62;
}

/**
 * The hatchlings as the engine knows them: who roams, where each one is this frame, and which one is
 * pointed at. The life itself is in `life/`; this keeps the engine's map of places in step with it.
 */
export class Living {
  readonly life = new Life();
  readonly roamers = new Set<string>();
  /** Those just brought by the stork: each stays where its egg fell until it has hatched. */
  readonly held = new Map<string, { x: number; z: number }>();
  /** The hatchling under the pointer, and the one a line on the board is about. */
  hover: string | null = null;
  point: string | null = null;

  get furnished(): boolean {
    return this.roamers.size > 0;
  }

  /** True for an object whose name shows: one that stands still, or the hatchling pointed at. */
  named(id: string): boolean {
    return !this.roamers.has(id) || id === this.hover || id === this.point;
  }

  /** What each one in a phone booth is writing, by room object: the booth's sign and bubble. */
  readonly calls = new Map<string, RoomCall>();

  sync(objects: RoomObject[], at: Map<string, Vector3>): void {
    this.roamers.clear();
    this.calls.clear();
    for (const o of objects) if (o.kind === "hatchling" && o.call) this.calls.set(o.id, o.call);
    for (const o of objects) if (o.kind === "hatchling") this.roamers.add(o.id);
    this.life.sync(
      objects.filter((o) => o.kind === "hatchling").map((o) => ({
        id: o.id,
        // Writing through a channel puts it in a phone booth; its computer in the cloud at work, at a TV; work here, at the board.
        want: o.call ? "call" : o.computer ? "game" : o.busy ? "work" : o.resting ? "sleep" : "play",
        flies: o.stage === "flying" || o.stage === "soaring",
        egg: o.stage === "egg",
      })),
    );
    this.place(at);
  }

  step(dt: number, reduced: boolean, at: Map<string, Vector3>): void {
    if (!this.furnished) return;
    if (reduced) this.life.settle();
    else this.life.step(dt);
    for (const [id, at] of this.held) this.keep(id, at);
    this.place(at);
  }

  /** One just brought stands still where it landed, facing you, while the others make room round it. */
  private keep(id: string, at: { x: number; z: number }): void {
    const b = this.life.bodies.get(id);
    if (!b) return;
    Object.assign(b, { x: at.x, z: at.z, tx: at.x, tz: at.z, y: 0, pace: 0, heading: 0, asleep: 0, aloft: false, working: false, seated: false, talking: false, gaming: false, calling: false });
  }

  /** Hatched: it goes about its life from where it stands, to its duty if it has one. */
  letGo(id: string): void {
    const b = this.life.bodies.get(id);
    this.held.delete(id);
    if (!b) return;
    if (b.mode === "nap" || b.mode === "work" || b.mode === "meet" || b.mode === "game" || b.mode === "call") b.there = false;
    else this.life.free(b, 0.6);
  }

  private place(at: Map<string, Vector3>): void {
    for (const id of this.roamers) {
      const p = this.life.pose(id);
      if (!p) continue;
      const v = at.get(id) ?? new V3();
      at.set(id, v.set(p.x, 0, p.z));
    }
  }
}

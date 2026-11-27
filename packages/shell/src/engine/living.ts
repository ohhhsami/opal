import type { Vector3 } from "three";
import { Vector3 as V3 } from "three";
import { Life } from "../life/life.ts";
import type { RoomObject } from "../types.ts";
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
  /** One just brought by the stork: it stays where its egg fell until it has hatched. */
  hold: string | null = null;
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

  sync(objects: RoomObject[], at: Map<string, Vector3>): void {
    this.roamers.clear();
    for (const o of objects) if (o.kind === "hatchling") this.roamers.add(o.id);
    this.life.sync(
      objects.filter((o) => o.kind === "hatchling").map((o) => ({
        id: o.id,
        // Its computer in the cloud at work puts it at a TV; work here, at the board.
        want: o.computer ? "game" : o.busy ? "work" : o.resting ? "sleep" : "play",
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
    if (this.hold) this.keep(this.hold);
    this.place(at);
  }

  /** Where the stork lets go of an egg: the middle of the pen, a little toward you. */
  landing(): { x: number; z: number } {
    const p = this.life.areas.pen;
    return { x: p.x, z: p.z + 0.15 };
  }

  /** The one just brought stands still where it landed, facing you, while the others make room round it. */
  private keep(id: string): void {
    const b = this.life.bodies.get(id);
    if (!b) return;
    const at = this.landing();
    Object.assign(b, { x: at.x, z: at.z, tx: at.x, tz: at.z, y: 0, pace: 0, heading: 0, asleep: 0, aloft: false, working: false, seated: false, talking: false, gaming: false });
  }

  /** Hatched: it goes about its life from where it stands, to its duty if it has one. */
  letGo(): void {
    const b = this.hold ? this.life.bodies.get(this.hold) : undefined;
    this.hold = null;
    if (!b) return;
    if (b.mode === "nap" || b.mode === "work" || b.mode === "meet" || b.mode === "game") b.there = false;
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

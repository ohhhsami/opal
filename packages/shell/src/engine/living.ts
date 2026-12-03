import type { Vector3 } from "three";
import { Vector3 as V3 } from "three";
import { inPen } from "../life/areas.ts";
import type { Areas } from "../life/areas.ts";
import { RUN, turn } from "../life/body.ts";
import type { Body, Mode } from "../life/body.ts";
import { Life } from "../life/life.ts";
import { around } from "../life/steer.ts";
import type { RoomCall, RoomObject } from "../types.ts";
import { rowOf, wayIn } from "./back-row.ts";
import { TAN_HALF_FOV } from "./constants.ts";
import { BACK_ROW } from "./stations.ts";

/** How far to either side the floor is clear at the back of the room, where the bean bags and the board stand. */
export function reachFor(aspect: number): number {
  return BACK_ROW * TAN_HALF_FOV * aspect * 0.62;
}

/** One aboard the bus: where the bus has it this frame, which way it faces, and how its own feet have taken it. */
export type Hold = { x: number; z: number; heading?: number; pace?: number; walked?: number };
/** One on its way in from the bus: where it is, the places still to walk through, and what they were worked out for. */
type Lead = { x: number; z: number; heading: number; pace: number; walked: number; path: { x: number; z: number }[]; goal: string; pen: { x: number; z: number } | null; areas: Areas | null };

const DUTIES: ReadonlySet<Mode> = new Set(["nap", "work", "meet", "game", "call"]);
/** How fast a newcomer walks in: it goes straight to what it has to do. */
const BRISK = RUN * 1.1;

/**
 * The hatchlings as the engine knows them: who roams, where each one is this frame, and which one is
 * pointed at. The life itself is in `life/`; this keeps the engine's map of places in step with it, and has
 * the newcomers while the bus brings them and until they have walked in from it.
 */
export class Living {
  readonly life = new Life();
  readonly roamers = new Set<string>();
  /** Those the bus is bringing: each is where the bus has it until it has stepped off. */
  readonly held = new Map<string, Hold>();
  /** Those just off the bus, walking in round the back row to what they have to do. */
  readonly led = new Map<string, Lead>();
  /** How far each one held has gone on its own feet: what its body has walked in all, and how much of the bus's count that is. */
  private strode = new Map<string, { all: number; seen: number }>();
  /** How high each one's body is drawn off the floor: on the wing, hanging, on a step. The scene says, as it draws them. */
  readonly lift = new Map<string, number>();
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
    for (const id of [...this.led.keys()]) if (!this.roamers.has(id)) this.led.delete(id);
    for (const id of [...this.strode.keys()]) if (!this.held.has(id)) this.strode.delete(id);
    for (const id of [...this.lift.keys()]) if (!this.roamers.has(id)) this.lift.delete(id);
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
    if (reduced) {
      // Nobody walks in: each is simply at its place.
      for (const id of [...this.led.keys()]) this.arrived(id);
      this.life.settle();
    } else this.life.step(dt);
    for (const [id, at] of this.held) this.keep(id, at);
    for (const [id, l] of this.led) this.lead(id, l, Math.min(0.1, Math.max(0, dt)));
    this.place(at);
  }

  /** With nothing it has to do, one on the bus or walking in is no part of the pen's games until it is there. */
  private aside(b: Body): void {
    if (DUTIES.has(b.mode) || b.mode === "led") return;
    this.life.free(b, 0);
    b.mode = "led";
  }

  /** One the bus has is where the bus has it, whatever the life would do with it. */
  private keep(id: string, at: Hold): void {
    const b = this.life.bodies.get(id);
    if (!b) return;
    this.aside(b);
    const feet = this.strode.get(id) ?? { all: b.walked, seen: at.walked ?? 0 };
    this.strode.set(id, feet);
    feet.all += Math.max(0, (at.walked ?? 0) - feet.seen);
    feet.seen = at.walked ?? 0;
    // Where it is going stays the life's to say: the step at the board waits there for it.
    if (b.mode === "led") Object.assign(b, { tx: at.x, tz: at.z });
    Object.assign(b, { x: at.x, z: at.z, y: 0, pace: at.pace ?? 0, heading: at.heading ?? 0, walked: feet.all, there: false, asleep: 0, aloft: false, working: false, seated: false, talking: false, gaming: false, calling: false });
  }

  /** Off the bus: from where it stands it walks to what it has to do, round the back row, or to the pen. */
  letGo(id: string): void {
    const at = this.held.get(id);
    this.held.delete(id);
    const b = this.life.bodies.get(id);
    if (b && at) this.keep(id, at);
    this.strode.delete(id);
    if (!b) return;
    this.led.set(id, { x: b.x, z: b.z, heading: b.heading, pace: b.pace, walked: b.walked, path: [], goal: "", pen: null, areas: null });
  }

  /** It is through the back row, or in the pen: the life has it from here, on its way to its duty if it has one. */
  private arrived(id: string): void {
    this.led.delete(id);
    const b = this.life.bodies.get(id);
    if (!b) return;
    if (DUTIES.has(b.mode)) b.there = false;
    else this.life.free(b, 0.6);
  }

  /** One step of the walk in. What it has to do may change on the way, and the room with it: then the way is found again. */
  private lead(id: string, l: Lead, dt: number): void {
    const b = this.life.bodies.get(id);
    if (!b) return void this.led.delete(id);
    this.aside(b);
    const life = this.life;
    const row = rowOf(life.layout);
    const duty = b.mode !== "led";
    if (!duty && (!l.pen || l.areas !== life.areas)) {
      // A place in the pen of its own, a little way in from where it comes through the row.
      let h = 2166136261;
      for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
      const u = ((h >>> 8) % 1000) / 1000;
      const v = ((h >>> 18) % 1000) / 1000;
      l.areas = life.areas;
      l.pen = inPen(life.areas, l.x + (u - 0.5) * 1.6, row.front + 0.7 + v * 0.8, 0.4);
    }
    const to = duty ? { x: b.tx, z: b.tz } : l.pen!;
    const goal = `${b.mode}:${Math.round(to.x * 4)}:${Math.round(to.z * 4)}:${row.back.toFixed(1)}:${row.blocks.length}`;
    if (goal !== l.goal) {
      l.goal = goal;
      l.path = wayIn(l, to, row);
      if (!duty) l.path.push(to);
    }
    let left = BRISK * dt;
    let moved = 0;
    let want = l.heading;
    while (left > 1e-6 && l.path.length) {
      const p = l.path[0]!;
      const dx = p.x - l.x;
      const dz = p.z - l.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.03) { l.path.shift(); continue; }
      // Round whoever stands in the way, as anyone walking does.
      b.x = l.x;
      b.z = l.z;
      const [ux, uz] = around(life.bodies.values(), b, dx / d, dz / d, d);
      const by = Math.min(d, left);
      l.x += ux * by;
      l.z += uz * by;
      moved += by;
      left -= by;
      want = Math.atan2(ux, uz);
    }
    l.heading = turn(l.heading, want, dt * 10);
    l.pace += ((moved > 0 ? 1 : 0) - l.pace) * (1 - Math.exp(-dt * 10));
    Object.assign(b, { x: l.x, z: l.z, y: 0, heading: l.heading, pace: l.pace, walked: (l.walked += moved), there: false, asleep: 0, aloft: false, working: false, seated: false, talking: false, gaming: false, calling: false });
    if (!l.path.length) this.arrived(id);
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

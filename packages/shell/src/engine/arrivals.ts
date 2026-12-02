// The bus's visits as the engine keeps them: who is on which, and where the bus and each newcomer are now. However
// many newcomers are asked for together, they ride one bus and step off in turn; only once it is pulling away does
// another mean another visit. The timeline itself is in arrival.ts.
import { busAt, joins, riderAt, visitS } from "./arrival.ts";
import type { BusFrame, RiderFrame, Visit } from "./arrival.ts";
import type { Living } from "./living.ts";

/** A visit on the clock: when it starts (seconds), and who steps off, in order. `off` counts those already let go. */
type Running = Visit & { t0: number; who: string[]; off: number };

export class Arrivals {
  private visits: Running[] = [];
  /** The time everything was last moved to, so the bus and its riders are drawn at one and the same moment. */
  private now = 0;

  get busy(): boolean {
    return this.visits.length > 0;
  }

  /**
   * A newcomer is asked for at `now`: it gets off the bus that is here or on its way, or, once that one is pulling
   * away, the next. `place` says where a new visit's bus stops. One already coming is left to come.
   */
  ask(object: string, key: string, now: number, place: () => Pick<Visit, "stop" | "from" | "to">): void {
    if (this.visits.some((v) => v.who.includes(object))) return;
    const last = this.visits[this.visits.length - 1];
    if (last && joins(last.asks, now - last.t0)) {
      last.asks.push(Math.max(0, now - last.t0));
      last.who.push(object);
    } else this.visits.push({ key, ...place(), asks: [0], t0: last ? Math.max(now, last.t0 + visitS(last.asks)) : now, who: [object], off: 0 });
    this.now = now;
  }

  /** Moves to `now`: those aboard go where the bus has them, each is let go as it lands, and a visit that is over goes. */
  step(now: number, living: Living): void {
    this.now = now;
    for (const v of this.visits) {
      v.who.forEach((object, k) => {
        if (k < v.off) return;
        const f = riderAt(now - v.t0, v, k);
        if (f.landed && k === v.off) {
          v.off++;
          living.held.set(object, f);
          living.letGo(object);
        } else living.held.set(object, f);
      });
    }
    this.visits = this.visits.filter((v) => now - v.t0 < visitS(v.asks));
  }

  /** The bus that is here now, if one is. */
  bus(): { key: string; frame: BusFrame } | null {
    const v = this.visits[0];
    if (!v || this.now < v.t0) return null;
    return { key: v.key, frame: busAt(this.now - v.t0, v) };
  }

  /** Where one newcomer is, while it is still the bus's. One waiting for the next bus is not there yet. */
  of(object: string): RiderFrame | null {
    for (const v of this.visits) {
      const k = v.who.indexOf(object);
      if (k >= v.off) return riderAt(this.now - v.t0, v, k);
    }
    return null;
  }
}

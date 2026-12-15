// The bus's visits as the engine keeps them: who is on which, and where the bus and each newcomer are now. However
// many newcomers are asked for together, they ride one bus and step off in turn; only once it is pulling away does
// another mean another visit. The timeline itself is in arrival.ts.
import { busAt, FIRST_BEATS, joins, riderAt, visitS } from "./arrival.ts";
import type { BusFrame, RiderFrame, Visit } from "./arrival.ts";
import { FIRST_BUS_GROUP, guestAt, type GuestFrame } from "./bus-guests.ts";
import type { Living } from "./living.ts";

/** A visit on the clock: when it starts (seconds), and who steps off, in order. `off` counts those already let go. */
type Running = Visit & { t0: number; who: (string | null)[]; off: number; shot: boolean; guestsBoarded?: boolean };

export class Arrivals {
  private visits: Running[] = [];
  /** The spatial room sets these while it prepares the bus and its first cast. */
  busReady = true;
  firstBusReady = true;
  /** The time everything was last moved to, so the bus and its riders are drawn at one and the same moment. */
  private now = 0;

  get busy(): boolean {
    return this.visits.length > 0;
  }

  get waitingForAssets(): boolean {
    return this.busy && (!this.busReady || this.waitingForFirstCast);
  }

  get waitingForFirstCast(): boolean {
    return !this.firstBusReady && !!this.visits[0]?.shot;
  }

  /**
   * A newcomer is asked for at `now`: it gets off the bus that is here or on its way, or, once that one is pulling
   * away, the next. `place` says where a new visit's bus stops. One already coming is left to come.
   */
  ask(object: string, key: string, now: number, place: () => Pick<Visit, "stop" | "from" | "to" | "firstBus">): void {
    if (this.visits.some((v) => v.who.includes(object))) return;
    this.advance(now);
    const last = this.visits[this.visits.length - 1];
    if (last && joins(last.asks, now - last.t0, last.firstBus)) {
      last.asks.push(Math.max(0, now - last.t0));
      last.who.push(object);
    } else {
      const route = place();
      const t0 = last ? Math.max(now, last.t0 + visitS(last.asks, last.firstBus)) : now;
      this.visits.push({ key, ...route, asks: [0], t0, who: [object], off: 0, shot: !!route.firstBus });
    }
  }

  /** Shader compilation on a bare room can take seconds. Keep the first ride on screen
   * through a slow frame, including the door and the step down. */
  private advance(now: number): void {
    const maxStep = 0.1;
    const first = this.visits[0];
    if (first && (this.waitingForAssets || first.shot)) {
      const lost = this.waitingForAssets ? Math.max(0, now - first.t0) : Math.max(0, now - this.now - maxStep);
      for (const v of this.visits) v.t0 += lost;
    }
    this.now = now;
  }

  /** Moves to `now`: those aboard go where the bus has them, each is let go as it lands, and a visit that is over goes. */
  step(now: number, living: Living, reduced = false): void {
    if (reduced && this.busy) {
      for (const v of this.visits) for (const id of v.who.slice(v.off)) if (id !== null) living.letGo(id);
      this.visits = [];
    }
    this.advance(now);
    for (const v of this.visits) {
      const seconds = now - v.t0;
      // After the initial group has boarded, fill the aisle before the first bus comes into view.
      if (v.firstBus && !v.guestsBoarded && seconds >= FIRST_BEATS.lead) {
        v.guestsBoarded = true;
        while (v.who.length < FIRST_BUS_GROUP) {
          v.who.push(null);
          v.asks.push(0);
        }
      }
      v.who.forEach((object, k) => {
        if (k < v.off) return;
        const f = riderAt(seconds, v, k);
        if (f.landed && k === v.off) v.off++;
        if (object === null) return;
        living.held.set(object, f);
        if (k < v.off) living.letGo(object);
      });
    }
    this.visits = this.visits.filter((v) => now - v.t0 < visitS(v.asks, v.firstBus));
  }

  /** Only the first group gets a close-up. Travelling away gives the camera back for good. */
  firstBus() {
    const v = this.visits[0];
    if (!v?.shot || this.waitingForAssets) return null;
    return { visit: v, seconds: this.now - v.t0 };
  }

  leaveShot(): void {
    const v = this.visits[0];
    if (v) v.shot = false;
  }

  /** The bus that is here now, if one is. */
  bus(): { key: string; firstBus: boolean; frame: BusFrame } | null {
    const v = this.visits[0];
    if (!v || this.now < v.t0 || this.waitingForAssets) return null;
    return { key: v.key, firstBus: !!v.firstBus, frame: busAt(this.now - v.t0, v) };
  }

  guests(): { key: string; frames: GuestFrame[] } | null {
    const v = this.visits[0];
    if (!v?.guestsBoarded) return null;
    const frames: GuestFrame[] = [];
    for (const [slot, id] of v.who.entries()) {
      if (id === null) frames.push(guestAt(this.now - v.t0, v, slot, frames.length));
    }
    return frames.length ? { key: v.key, frames } : null;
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

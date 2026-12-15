import { BEATS, offs, riderAt, type RiderFrame, type Visit } from "./arrival.ts";

export const FIRST_BUS_GROUP = 5;
export type GuestFrame = RiderFrame & { opacity: number };

/** Guests use the same door as the helpers, then turn out to either side of the shot. */
export function guestAt(seconds: number, visit: Visit, slot: number, guest: number): GuestFrame {
  const landed = offs(visit.asks, true)[slot]! + BEATS.step;
  const rider = riderAt(Math.min(seconds, landed), visit, slot);
  const time = Math.max(0, seconds - landed);
  const side = guest % 2 === 0 ? -1 : 1;
  const turn = 1 - Math.exp(-time / 0.3);
  const dx = 4.9 * (time - 0.3 * turn);
  const dz = 1.45 * (1 - Math.exp(-time));
  const opacity = 1 - Math.max(0, Math.min(1, (time - 1.7) / 0.65));
  return {
    ...rider, opacity,
    x: rider.x + side * dx,
    z: rider.z + dz,
    heading: time > 0 ? Math.atan2(side * 4.9 * turn, 1.45 * Math.exp(-time)) : rider.heading,
    pace: rider.landed ? 0.85 : rider.pace,
    walked: rider.walked + Math.hypot(dx, dz),
  };
}

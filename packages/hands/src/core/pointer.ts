// Maps a fingertip in camera space to a steady pointer in viewport px.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { Point, View } from "../types.ts";
import { createMedian3, createOneEuro } from "./filters.ts";

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Camera space (0..1) to viewport px: mirror, then stretch about the centre. */
export function toView(n: Point, view: View, mirror: boolean, gain = HANDS.reachGain): Point {
  const x = mirror ? 1 - n.x : n.x;
  return {
    x: clamp01(0.5 + (x - 0.5) * gain) * view.width,
    y: clamp01(0.5 + (n.y - 0.5) * gain) * view.height,
  };
}

/** Inverse of `toView`, for synthesising tracks that land on a viewport point. */
export function fromView(p: Point, view: View, mirror: boolean, gain = HANDS.reachGain): Point {
  const x = 0.5 + (p.x / view.width - 0.5) / gain;
  return { x: mirror ? 1 - x : x, y: 0.5 + (p.y / view.height - 0.5) / gain };
}

export type PointerMapper = {
  map(tip: Point, tMs: number, view: View, mirror: boolean): Point;
  reset(): void;
};

export function createPointerMapper(c: HandsConstants = HANDS): PointerMapper {
  const medX = createMedian3();
  const medY = createMedian3();
  const euroX = createOneEuro(c.pointerFilter);
  const euroY = createOneEuro(c.pointerFilter);
  let lastRaw: Point | null = null;
  let out: Point | null = null;

  function reset() {
    medX.reset();
    medY.reset();
    euroX.reset();
    euroY.reset();
    lastRaw = null;
    out = null;
  }

  return {
    map(tip, tMs, view, mirror) {
      const raw = toView(tip, view, mirror, c.reachGain);
      // A jump is a new hand or a re-detect: go there at once, without a smoothed trail.
      if (lastRaw && Math.hypot(raw.x - lastRaw.x, raw.y - lastRaw.y) > c.jumpFraction * view.width) reset();
      lastRaw = raw;
      const x = euroX.filter(medX.push(raw.x), tMs);
      const y = euroY.filter(medY.push(raw.y), tMs);
      if (!out) {
        out = { x, y };
        return out;
      }
      // Dead zone as a leash: the pointer only moves once the hand pulls past it.
      const dx = x - out.x;
      const dy = y - out.y;
      const d = Math.hypot(dx, dy);
      if (d > c.deadZonePx + 1e-6) {
        const k = (d - c.deadZonePx) / d;
        out = { x: out.x + dx * k, y: out.y + dy * k };
      }
      return out;
    },
    reset,
  };
}

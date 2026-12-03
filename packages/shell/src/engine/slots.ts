import { Quaternion, Vector3 } from "three";
import type { Level, Slot } from "../types.ts";
import { BLUR_BACK, BLUR_SIDE, D_FOCUS, D_PEEK, D_STAGE, FAR_STEP, SIDE_ANGLE, SIDE_GAP, TAN_HALF_FOV } from "./constants.ts";
import type { Pose } from "./pose.ts";
import type { View } from "./sizing.ts";
import type { Station } from "./stations.ts";

export type SlotContext = {
  station: Station;
  view: View;
  level: Level;
  /** A panel is lifted in front, so focus panels step back. */
  peeking: boolean;
  /** Width in CSS px of the widest focus panel. Side panels clear it. */
  focusWidth: number;
  /** Width in CSS px of a panel beside the focus panel, or 0. The focus panel moves over for it. */
  besideWidth: number;
  /** Where panels rest is moved by this many CSS px. */
  offsetY: number;
  /** Position among panels sharing this slot. */
  index: number;
};

/** A resting place. `facing` panels are square to the camera at 1:1, at `left`/`top` CSS px. */
export type Target = { pose: Pose; facing: boolean; left: number; top: number };

const Y = new Vector3(0, 1, 0);
const right = new Vector3();
const up = new Vector3();
const fwd = new Vector3();
const turn = new Quaternion();

/** World units per CSS px on the camera-facing plane at distance d. */
export const unitsPerPx = (d: number, viewH: number): number => (2 * d * TAN_HALF_FOV) / Math.max(1, viewH);

export function slotTarget(out: Target, slot: Slot, w: number, h: number, c: SlotContext): Target {
  const { station, view } = c;
  right.set(1, 0, 0).applyQuaternion(station.quat);
  up.set(0, 1, 0).applyQuaternion(station.quat);
  fwd.set(0, 0, -1).applyQuaternion(station.quat);
  const p = out.pose;
  p.quat.copy(station.quat);
  p.opacity = 1;
  p.dim = 0;
  p.blur = 0;
  out.facing = false;

  if (slot === "hidden") {
    p.pos.copy(station.origin);
    p.scale = unitsPerPx(D_FOCUS, view.h) * 0.3;
    p.opacity = 0;
    return out;
  }

  if (slot === "left" || slot === "right" || slot === "far-left" || slot === "far-right") {
    const sign = slot === "left" || slot === "far-left" ? -1 : 1;
    // Past the side panel, one more step along the row, and unseen.
    const far = slot === "far-left" || slot === "far-right" ? FAR_STEP : 0;
    const s = unitsPerPx(D_FOCUS, view.h);
    const half = (w * s) / 2;
    const x = sign * ((c.focusWidth * s) / 2 + SIDE_GAP + half * Math.cos(SIDE_ANGLE) + c.index * 0.9 + far);
    const back = 0.3 + half * Math.sin(SIDE_ANGLE) + c.index * 0.8 + far * 0.4;
    p.pos.copy(station.pos).addScaledVector(fwd, D_FOCUS + back).addScaledVector(right, x);
    p.quat.multiply(turn.setFromAxisAngle(Y, -sign * SIDE_ANGLE));
    p.scale = s;
    p.dim = c.level === "module" ? 0.18 : 0.5;
    // Out of focus, more than a panel that only steps back: it is further off and turned away.
    p.blur = BLUR_SIDE;
    if (far) p.opacity = 0;
    return out;
  }

  const stepBack = slot === "focus" && c.peeking;
  const d = slot === "peek" ? D_PEEK : slot === "stage" ? D_STAGE : D_FOCUS + (stepBack ? 0.7 : 0);
  // A panel that steps back keeps its size in the room, so it reads as further away.
  const s = unitsPerPx(stepBack ? D_FOCUS : d, view.h);
  const BESIDE_GAP = 24;
  const shift = c.besideWidth && c.level !== "room" ? (c.besideWidth + BESIDE_GAP) / 2 : 0;
  const cx = slot === "beside" ? view.w / 2 + (c.level === "room" ? view.w / 2 - 32 - w / 2 : (c.focusWidth + BESIDE_GAP) / 2) : slot === "focus" || slot === "peek" ? view.w / 2 - shift : view.w / 2;
  const cy = (slot === "focus" && c.level === "room" ? view.h - 40 - h / 2 : view.h / 2) + c.offsetY;
  // Land the panel's edges on whole device pixels so texture and screen line up.
  out.left = Math.round((cx - w / 2) * view.dpr) / view.dpr;
  out.top = Math.round((cy - h / 2) * view.dpr) / view.dpr;
  const dx = out.left + w / 2 - view.w / 2;
  const dy = view.h / 2 - (out.top + h / 2);
  p.pos.copy(station.pos).addScaledVector(fwd, d).addScaledVector(right, dx * s).addScaledVector(up, dy * s);
  p.scale = s;
  p.dim = stepBack ? 0.3 : 0;
  p.blur = stepBack ? BLUR_BACK : 0;
  out.facing = !stepBack;
  return out;
}

import { Vector3 } from "three";
import { D_FOCUS } from "./constants.ts";
import type { PanelEntry } from "./panels.ts";
import { copyPose } from "./pose.ts";
import type { Pose } from "./pose.ts";
import { slotTarget, unitsPerPx } from "./slots.ts";
import type { SlotContext } from "./slots.ts";
import type { Slot } from "../types.ts";

const right = new Vector3();

/**
 * Where a new panel starts, before it glides to its slot.
 * - Told a side (`from`): past that side's panel, unseen, so the row moves along by one.
 * - Beside the focus panel: a little further right, unseen, so it slides out from the right.
 * - Over the focus panel: just behind where it will land.
 * - Otherwise folded, where the station's panels fold to.
 */
export function placeFresh(p: PanelEntry, slot: Slot, c: SlotContext): void {
  const from = slot === "hidden" ? undefined : p.props.from;
  const start: Slot = from ? `far-${from}` : slot === "beside" ? "beside" : slot === "peek" ? "focus" : "hidden";
  slotTarget(p.target, start, p.w, p.h, c);
  copyPose(p.cur, p.target.pose);
  if (start === "beside") {
    right.set(1, 0, 0).applyQuaternion(c.station.quat);
    p.cur.pos.addScaledVector(right, p.w * p.cur.scale * 0.3);
    p.cur.opacity = 0;
  }
  if (slot === "peek") {
    p.cur.opacity = 0;
    p.cur.scale = unitsPerPx(D_FOCUS, c.view.h) * 0.94;
  }
  copyPose(p.from, p.cur);
}

/** A panel that has just been taken away: the element it was drawn in, the slot it had and where it was. */
export type Left = { slot: Slot; pose: Pose };

/**
 * An element that lost one panel and gets another in the same slot at once (a record, then another record)
 * is the same sheet with new content: it stays where it was. True when it did.
 */
export function takeOver(p: PanelEntry, slot: Slot, left: Left | undefined): boolean {
  if (!left || left.slot !== slot) return false;
  copyPose(p.cur, left.pose);
  copyPose(p.from, p.cur);
  p.fresh = false;
  return true;
}

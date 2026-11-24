import type { PanelProps } from "../core.ts";
import type { Slot } from "../types.ts";
import { PANEL_MARGIN } from "./constants.ts";

export type View = { w: number; h: number; dpr: number };

export function defaultWidth(slot: Slot, view: View): number {
  const room = Math.max(240, view.w - PANEL_MARGIN * 2);
  const want = slot === "beside" ? 440 : slot === "stage" ? 1100 : slot === "focus" ? 720 : slot === "peek" ? 560 : 520;
  return Math.round(Math.min(want, room));
}

/**
 * Sizes a panel's element. Width: the prop, else a default for its slot. Height: the prop, else
 * the content's. Both are kept inside the room with a margin; taller content scrolls.
 */
export function applyPanelSize(el: HTMLElement, props: PanelProps, view: View): void {
  const maxW = Math.max(160, view.w - PANEL_MARGIN * 2);
  const maxH = Math.max(120, view.h - PANEL_MARGIN * 2);
  const width = Math.min(props.width ?? defaultWidth(props.slot, view), maxW);
  el.style.width = `${Math.round(width)}px`;
  el.style.height = props.height ? `${Math.round(Math.min(props.height, maxH))}px` : "";
  el.style.maxHeight = `${Math.round(maxH)}px`;
}

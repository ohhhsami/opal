import type { PanelProps } from "../core.ts";
import type { Slot } from "../types.ts";
import { makePose } from "./pose.ts";
import type { Pose } from "./pose.ts";
import type { Target } from "./slots.ts";

/** One mounted panel: its DOM element, where it is now and where it is going. */
export type PanelEntry = {
  id: string;
  el: HTMLElement;
  props: PanelProps;
  /** Measured border box, CSS px. */
  w: number;
  h: number;
  cur: Pose;
  from: Pose;
  target: Target;
  t0: number;
  dur: number;
  moving: boolean;
  /** Not yet drawn, so it may still be given a new starting place. */
  fresh: boolean;
  /** Square to the camera, still, 1:1. */
  atRest: boolean;
  lastTransform: string;
  /** The slot it last left, and when. Tells a sibling move which way to slide. */
  cameFrom: { slot: Slot; at: number } | null;
};

export function makeEntry(id: string, el: HTMLElement, props: PanelProps): PanelEntry {
  return {
    id,
    el,
    props,
    w: el.offsetWidth || props.width || 1,
    h: el.offsetHeight || props.height || 1,
    cur: makePose(),
    from: makePose(),
    target: { pose: makePose(), facing: false, left: 0, top: 0 },
    t0: 0,
    dur: 0,
    moving: false,
    fresh: true,
    atRest: false,
    lastTransform: "",
    cameFrom: null,
  };
}

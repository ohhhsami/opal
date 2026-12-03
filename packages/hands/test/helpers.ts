// Shared test fixtures: a small page of stops as plain data, and an event log.
import { HANDS } from "../src/constants.ts";
import { createEngine, type Engine } from "../src/core/engine.ts";
import type { Gesture, Point, TargetRect, View } from "../src/types.ts";

export const view: View = { width: 1600, height: 900 };
/** The fist travel that makes one step. */
export const STEP = HANDS.stepFraction * view.width;

const stop = (ref: string, kind: string, label: string, left: number, top: number, width: number, height: number): TargetRect => ({ ref, kind, label, left, top, width, height });
const field = (name: string, label: string, top: number) => stop(`page:orders/view:main/record:r_1/field:${name}`, "field", label, 400, top, 220, 40);

/** A bar of three buttons, a column of fields 8 px apart with a wide one beside it, and a card far away. */
export const page: TargetRect[] = [
  stop("ui:back", "button", "Back", 100, 40, 120, 40),
  stop("ui:search", "input", "Search", 700, 40, 200, 40),
  stop("ui:settings", "button", "Settings", 1380, 40, 120, 40),
  field("name", "Name", 200),
  field("status", "Status", 248),
  field("total", "Total", 296),
  stop("page:orders/view:main/record:r_1/field:notes", "field", "Notes", 700, 200, 300, 136),
  stop("page:orders/view:main/record:r_2", "card", "Order 2", 1000, 500, 300, 200),
];

export const centre = (t: TargetRect): Point => ({ x: t.left + t.width / 2, y: t.top + t.height / 2 });
export const byLabel = (label: string): TargetRect => page.find((t) => t.label === label)!;
/** A point `right` and `down` steps of travel away. */
export const steps = (from: Point, right: number, down = 0): Point => ({ x: from.x + right * STEP, y: from.y + down * STEP });

export type Log = {
  pointer: { x: number; y: number; visible: boolean }[];
  attach: (string | null)[];
  target: (string | null)[];
  lean: Point[];
  gesture: Gesture[];
  /** What was lit each time the dragging fist closed. */
  grab: (string | null)[];
  pan: Point[];
  release: number;
  holding: number[];
  hold: string[];
  zoom: { factor: number; cx: number; cy: number }[];
  hand: boolean[];
};

export function loggedEngine(targets: TargetRect[] | (() => TargetRect[]) = page): { engine: Engine; log: Log } {
  const log: Log = { pointer: [], attach: [], target: [], lean: [], gesture: [], grab: [], pan: [], release: 0, holding: [], hold: [], zoom: [], hand: [] };
  const engine = createEngine<TargetRect>({
    view: () => view,
    targets: typeof targets === "function" ? targets : () => targets,
    events: {
      onPointer: (p) => log.pointer.push({ ...p }),
      onAttach: (t) => log.attach.push(t ? t.label : null),
      onTarget: (t) => log.target.push(t ? t.label : null),
      onLean: (x, y) => log.lean.push({ x, y }),
      onGesture: (g) => log.gesture.push(g),
      onGrab: (t) => log.grab.push(t ? t.label : null),
      onPan: (dx, dy) => log.pan.push({ x: dx, y: dy }),
      onRelease: () => { log.release++; },
      onHolding: (share) => log.holding.push(share),
      onHold: (t) => log.hold.push(t.label),
      onZoom: (factor, cx, cy) => log.zoom.push({ factor, cx, cy }),
      onHand: (present) => log.hand.push(present),
    },
  });
  return { engine, log };
}

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const product = (values: number[]) => values.reduce((a, b) => a * b, 1);

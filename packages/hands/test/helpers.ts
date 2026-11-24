// Shared test fixtures: a small page of targets as plain data, and an event log.
import { createEngine, type Engine } from "../src/core/engine.ts";
import type { Gesture, Point, TargetRect, View } from "../src/types.ts";

export const view: View = { width: 1600, height: 900 };

const field = (ref: string, label: string, left: number, top: number): TargetRect => ({
  ref,
  kind: "field",
  label,
  left,
  top,
  width: 220,
  height: 40,
});

/** A card with a column of fields 8 px apart, and one more card far away. */
export const page: TargetRect[] = [
  { ref: "page:orders/view:main/record:r_1", kind: "card", label: "Order 1", left: 360, top: 160, width: 300, height: 260 },
  field("page:orders/view:main/record:r_1/field:name", "Name", 400, 200),
  field("page:orders/view:main/record:r_1/field:status", "Status", 400, 248),
  field("page:orders/view:main/record:r_1/field:total", "Total", 400, 296),
  { ref: "page:orders/view:main/record:r_2", kind: "card", label: "Order 2", left: 1000, top: 500, width: 300, height: 200 },
];

export const centre = (t: TargetRect): Point => ({ x: t.left + t.width / 2, y: t.top + t.height / 2 });
export const byLabel = (label: string): TargetRect => page.find((t) => t.label === label)!;

export type Log = {
  pointer: { x: number; y: number; visible: boolean }[];
  attach: (string | null)[];
  target: (string | null)[];
  dwell: string[];
  gesture: Gesture[];
  pan: Point[];
  zoom: { factor: number; cx: number; cy: number }[];
  hand: boolean[];
};

export function loggedEngine(targets: TargetRect[] = page, speechActive?: () => boolean): { engine: Engine; log: Log } {
  const log: Log = { pointer: [], attach: [], target: [], dwell: [], gesture: [], pan: [], zoom: [], hand: [] };
  const engine = createEngine<TargetRect>({
    view: () => view,
    targets: () => targets,
    speechActive,
    events: {
      onPointer: (p) => log.pointer.push({ ...p }),
      onAttach: (t) => log.attach.push(t ? t.label : null),
      onTarget: (t) => log.target.push(t ? t.label : null),
      onDwell: (t) => log.dwell.push(t.label),
      onGesture: (g) => log.gesture.push(g),
      onPan: (dx, dy) => log.pan.push({ x: dx, y: dy }),
      onZoom: (factor, cx, cy) => log.zoom.push({ factor, cx, cy }),
      onHand: (present) => log.hand.push(present),
    },
  });
  return { engine, log };
}

export const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
export const product = (values: number[]) => values.reduce((a, b) => a * b, 1);

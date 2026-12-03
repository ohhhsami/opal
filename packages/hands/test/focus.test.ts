import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { createFocus, createStepper } from "../src/core/focus.ts";
import type { Point, TargetRect } from "../src/types.ts";
import { byLabel, centre, page, STEP, view } from "./helpers.ts";

const JUMP = HANDS.jumpFraction * view.width;

describe("travel into steps", () => {
  const at = (x: number, y = 0): Point => ({ x, y });

  it("makes one step each time the hand has travelled a step, and none before", () => {
    const s = createStepper();
    expect(s.update(at(500), STEP, JUMP)).toEqual([]);
    expect(s.update(at(500 + STEP - 1), STEP, JUMP)).toEqual([]);
    expect(s.update(at(500 + STEP), STEP, JUMP)).toEqual(["right"]);
    expect(s.update(at(500 + STEP * 1.9), STEP, JUMP)).toEqual([]);
    expect(s.update(at(500 + STEP * 2), STEP, JUMP)).toEqual(["right"]);
  });

  it("does not step for a hand that shakes in place", () => {
    const s = createStepper();
    let made = 0;
    for (let i = 0; i < 300; i++) made += s.update({ x: 500 + Math.sin(i * 1.7) * 30, y: 300 + Math.cos(i * 2.3) * 30 }, STEP, JUMP).length;
    expect(made).toBe(0);
  });

  it("needs a whole step back to go back", () => {
    const s = createStepper();
    s.update(at(500), STEP, JUMP);
    expect(s.update(at(500 + STEP + 4), STEP, JUMP)).toEqual(["right"]);
    expect(s.update(at(500 + STEP - 20), STEP, JUMP)).toEqual([]);
    expect(s.update(at(500 - 1), STEP, JUMP)).toEqual(["left"]);
  });

  it("goes the way the hand mostly goes: a slanted move makes no step sideways", () => {
    const s = createStepper();
    const made: string[] = [];
    for (let k = 0; k <= 40; k++) made.push(...s.update({ x: 500 + k * 10, y: 300 + k * 6 }, STEP, JUMP));
    expect(made).toEqual(["right", "right", "right", "right"]);
  });

  it("reads up and down the same way", () => {
    const s = createStepper();
    s.update(at(500, 300), STEP, JUMP);
    expect(s.update(at(505, 300 - STEP - 1), STEP, JUMP)).toEqual(["up"]);
    expect(s.update(at(505, 300 + 2), STEP, JUMP)).toEqual(["down"]);
  });

  it("makes several steps for one fast move", () => {
    const s = createStepper();
    s.update(at(500), STEP, JUMP);
    expect(s.update(at(500 + STEP * 2.5), STEP, JUMP)).toEqual(["right", "right"]);
    expect(s.update(at(500 + STEP * 5.6), STEP, JUMP)).toEqual(["right", "right", "right"]);
  });

  it("starts afresh after the hand rests, and after a jump", () => {
    const s = createStepper();
    s.update(at(500), STEP, JUMP);
    s.update(null, STEP, JUMP);
    expect(s.update(at(900), STEP, JUMP)).toEqual([]);
    expect(s.update(at(900 + JUMP + 10), STEP, JUMP)).toEqual([]);
    expect(s.update(at(900 + JUMP + 10 + STEP), STEP, JUMP)).toEqual(["right"]);
  });

  it("leans towards the next step", () => {
    const s = createStepper();
    s.update(at(500, 300), STEP, JUMP);
    s.update(at(500 + STEP / 2, 300 - STEP / 4), STEP, JUMP);
    expect(s.lean().x).toBeCloseTo(0.5, 6);
    expect(s.lean().y).toBeCloseTo(-0.25, 6);
    s.update(null, STEP, JUMP);
    expect(s.lean()).toEqual({ x: 0, y: 0 });
  });
});

describe("the highlight", () => {
  const on = (label: string) => centre(byLabel(label));

  it("starts on the stop nearest the hand, then moves a stop per step", () => {
    const focus = createFocus<TargetRect>();
    const start = on("Name");
    expect(focus.update(true, start, page, view, 0).attached?.label).toBe("Name");
    expect(focus.update(true, { x: start.x, y: start.y + STEP * 0.9 }, page, view, 33).attached?.label).toBe("Name");
    expect(focus.update(true, { x: start.x, y: start.y + STEP * 1.1 }, page, view, 66).attached?.label).toBe("Status");
    expect(focus.update(true, { x: start.x, y: start.y + STEP * 2.1 }, page, view, 99).attached?.label).toBe("Total");
  });

  it("stays where it is while the hand rests, and when the hand comes back somewhere else", () => {
    const focus = createFocus<TargetRect>();
    focus.update(true, on("Status"), page, view, 0);
    expect(focus.update(true, null, page, view, 33).attached?.label).toBe("Status");
    // The hand closes again far from where it opened: no step, and none owed.
    expect(focus.update(true, on("Back"), page, view, 66).attached?.label).toBe("Status");
    const again = { x: on("Back").x + STEP + 1, y: on("Back").y };
    expect(focus.update(true, again, page, view, 99).attached?.label).toBe("Notes");
  });

  it("stays at the edge, and turns back at once", () => {
    const focus = createFocus<TargetRect>();
    const start = on("Back");
    focus.update(true, start, page, view, 0);
    expect(focus.update(true, { x: start.x - STEP * 2.5, y: start.y }, page, view, 33).attached?.label).toBe("Back");
    expect(focus.update(true, { x: start.x - STEP * 0.9, y: start.y }, page, view, 66).attached?.label).toBe("Search");
  });

  it("goes to the nearest stop when the lit one goes away", () => {
    const focus = createFocus<TargetRect>();
    focus.update(true, on("Status"), page, view, 0);
    const without = page.filter((t) => t.label !== "Status");
    // The hand is far off by now. What counts is where the highlight was.
    const r = focus.update(true, null, without, view, 33);
    expect(["Name", "Total"]).toContain(r.attached?.label);
    expect(r.attachedChanged).toBe(true);
  });

  it("keeps its place while every stop is gone for a moment, as when a page changes", () => {
    const focus = createFocus<TargetRect>();
    focus.update(true, on("Status"), page, view, 0);
    expect(focus.update(true, null, [], view, 33).attached).toBeNull();
    expect(focus.update(true, null, [], view, 66).attached).toBeNull();
    // The hand rests all the while. The stops come back: the one that was lit is lit again.
    expect(focus.update(true, null, page, view, 99).attached?.label).toBe("Status");
  });

  it("forgets its place once the highlight is put away", () => {
    const focus = createFocus<TargetRect>();
    focus.update(true, on("Status"), page, view, 0);
    focus.update(false, null, [], view, 33);
    expect(focus.update(true, on("Back"), page, view, 66).attached?.label).toBe("Back");
  });

  it("follows a stop whose rect moves", () => {
    const focus = createFocus<TargetRect>();
    focus.update(true, on("Status"), page, view, 0);
    const moved = { ...byLabel("Status"), left: 900 };
    const r = focus.update(true, null, [...page.filter((t) => t.label !== "Status"), moved], view, 33);
    expect(r.attached).toBe(moved);
    expect(r.attachedChanged).toBe(false);
  });

  it("lets go when it is turned off, and starts from the hand next time", () => {
    const focus = createFocus<TargetRect>();
    focus.update(true, on("Status"), page, view, 0);
    expect(focus.update(false, null, [], view, 33).attached).toBeNull();
    expect(focus.update(true, on("Order 2"), page, view, 66).attached?.label).toBe("Order 2");
  });

  it("lights nothing when there is nothing to light", () => {
    const focus = createFocus<TargetRect>();
    expect(focus.update(true, on("Status"), [], view, 0).attached).toBeNull();
  });
});

describe("stability delay", () => {
  const p = centre(byLabel("Name"));

  it("reports a stop only after 250 ms lit", () => {
    const focus = createFocus<TargetRect>();
    const first = focus.update(true, p, page, view, 1000);
    expect(first.attachedChanged).toBe(true);
    expect(first.stableChanged).toBe(false);
    expect(first.stable).toBeNull();
    expect(focus.update(true, p, page, view, 1249).stableChanged).toBe(false);
    const done = focus.update(true, p, page, view, 1250);
    expect(done.stableChanged).toBe(true);
    expect(done.stable?.label).toBe("Name");
    expect(focus.update(true, p, page, view, 1300).stableChanged).toBe(false);
  });

  it("does not report a stop the highlight only passes over", () => {
    const focus = createFocus<TargetRect>();
    const stable: (string | null)[] = [];
    const feed = (y: number, t: number) => {
      const r = focus.update(true, { x: p.x, y }, page, view, t);
      if (r.stableChanged) stable.push(r.stable ? r.stable.label : null);
    };
    feed(p.y, 0);
    feed(p.y + STEP * 1.1, 100); // Status, for 100 ms
    for (let t = 200; t <= 900; t += 33) feed(p.y + STEP * 2.2, t); // then Total
    expect(stable).toEqual(["Total"]);
  });

  it("reports letting go after the same delay", () => {
    const focus = createFocus<TargetRect>();
    focus.update(true, p, page, view, 0);
    focus.update(true, p, page, view, 300);
    expect(focus.update(false, null, [], view, 400).stable?.label).toBe("Name");
    const gone = focus.update(false, null, [], view, 650);
    expect(gone.stableChanged).toBe(true);
    expect(gone.stable).toBeNull();
  });
});

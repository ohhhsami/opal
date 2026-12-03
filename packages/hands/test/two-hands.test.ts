// Each hand has a job: one fist points, the other drags. Closed together, the two zoom.
import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { runTrack } from "../src/fake/play.ts";
import { synth, synthGrab, type SynthHand } from "../src/fake/synth.ts";
import type { Point } from "../src/types.ts";
import { byLabel, centre, loggedEngine, steps, sum, view } from "./helpers.ts";

const on = (label: string) => centre(byLabel(label));
const right = (at: Point, pose: "fist" | "palm" = "fist"): SynthHand => ({ at, pose, side: "Right", anchor: "palm" });
const left = (at: Point, pose: "fist" | "palm" = "fist"): SynthHand => ({ at, pose, side: "Left", anchor: "palm" });
const from = { x: 1200, y: 600 };
const to = { x: 900, y: 480 };

describe("the dragging fist", () => {
  it("drags by the distance it travels, with nothing lit, and lets go when it opens", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthGrab({ view }, from, to));
    expect(log.gesture).toEqual(["grab", "palm"]);
    expect(log.grab).toEqual([null]);
    expect(sum(log.pan.map((p) => p.x))).toBeCloseTo(to.x - from.x, 0);
    expect(sum(log.pan.map((p) => p.y))).toBeCloseTo(to.y - from.y, 0);
    expect(log.release).toBe(1);
    // It does not point: nothing is lit, and nothing is zoomed.
    expect(log.attach).toEqual([]);
    expect(log.zoom).toEqual([]);
  });

  it("lets go when the hand leaves", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synth({ view }).show([left(from)]).hold(500).hide(500).track());
    expect(log.grab).toEqual([null]);
    expect(log.release).toBe(1);
  });

  it("carries what the other fist has lit, which stays lit for the whole drag", () => {
    const { engine, log } = loggedEngine();
    const card = on("Order 2");
    const track = synth({ view })
      .show([right(card)])
      .hold(1000)
      // The left fist closes long after the right: the two do not zoom.
      .show([right(card), left(from, "palm")])
      .hold(200)
      .to([right(card), left(from)], 150)
      .hold(300)
      .to([right(card), left(to)], 2000)
      .hold(300)
      .track();
    runTrack(engine.feed, track);
    expect(log.grab).toEqual(["Order 2"]);
    expect(log.gesture).toEqual(["fist", "grab"]);
    expect(sum(log.pan.map((p) => p.x))).toBeCloseTo(to.x - from.x, 0);
    expect(log.attach).toEqual(["Order 2"]);
    expect(log.zoom).toEqual([]);
    expect(log.pointer[log.pointer.length - 1].visible).toBe(true);
  });

  it("keeps the highlight still while it drags, even if the pointing fist moves", () => {
    const { engine, log } = loggedEngine();
    const start = on("Name");
    const track = synth({ view })
      .show([right(start)])
      .hold(1000)
      .show([right(start), left(from, "palm")])
      .to([right(start), left(from)], 150)
      .hold(300)
      .to([right(steps(start, 0, 2.5)), left(to)], 600)
      .hold(300)
      .track();
    runTrack(engine.feed, track);
    expect(log.attach).toEqual(["Name"]);
    expect(log.grab).toEqual(["Name"]);
  });

  it("carries what is still lit just after the pointing hand opened", () => {
    const { engine, log } = loggedEngine();
    const card = on("Order 2");
    const track = synth({ view })
      .show([right(card), left(from, "palm")])
      .hold(800)
      .to([right(card, "palm"), left(from, "palm")], 150)
      .to([right(card, "palm"), left(from)], 150)
      .hold(300)
      .to([right(card, "palm"), left(to)], 1500)
      .hold(200)
      .track();
    runTrack(engine.feed, track);
    expect(log.grab).toEqual(["Order 2"]);
    // Longer than the linger, and still lit: the drag holds it.
    expect(log.attach).toEqual(["Order 2"]);
  });

  it("hands the highlight back to the pointing fist when it lets go", () => {
    const { engine, log } = loggedEngine();
    const start = on("Name");
    const track = synth({ view })
      .show([right(start)])
      .hold(1000)
      .show([right(start), left(from, "palm")])
      .to([right(start), left(from)], 150)
      .hold(400)
      .to([right(start), left(from, "palm")], 150)
      .hold(300)
      .to([right(steps(start, 0, 1.5)), left(from, "palm")], 300)
      .hold(200)
      .track();
    runTrack(engine.feed, track);
    expect(log.release).toBe(1);
    expect(log.attach).toEqual(["Name", "Status"]);
  });
});

describe("two fists", () => {
  it("zoom when they close together", () => {
    const { engine, log } = loggedEngine();
    const track = synth({ view })
      .show([left({ x: 600, y: 450 }, "palm"), right({ x: 1000, y: 450 }, "palm")])
      .hold(300)
      .to([left({ x: 600, y: 450 }), right({ x: 1000, y: 450 })], 150)
      .hold(300)
      .to([left({ x: 400, y: 450 }), right({ x: 1200, y: 450 })], 500)
      .hold(200)
      .track();
    runTrack(engine.feed, track);
    expect(log.gesture).toEqual(["palm", "two-fists"]);
    expect(log.zoom.length).toBeGreaterThan(0);
    expect(log.grab).toEqual([]);
    expect(log.pan).toEqual([]);
    expect(log.attach).toEqual([]);
  });

  it("do not zoom when one closed well after the other", () => {
    const { engine, log } = loggedEngine();
    const track = synth({ view })
      .show([left({ x: 600, y: 450 }, "palm"), right(on("Name"))])
      .hold(HANDS.zoomTogetherMs + 400)
      .to([left({ x: 600, y: 450 }), right(on("Name"))], 150)
      .hold(300)
      .to([left({ x: 400, y: 450 }), right(on("Name"))], 500)
      .track();
    runTrack(engine.feed, track);
    expect(log.zoom).toEqual([]);
    expect(log.grab).toEqual(["Name"]);
  });
});

describe("swapping the hands' jobs", () => {
  it("makes the left fist point and the right fist drag", () => {
    const { engine, log } = loggedEngine();
    engine.setPointHand("Left");
    const start = on("Name");
    runTrack(engine.feed, synth({ view }).show([left(start)]).hold(400).to([left(steps(start, 0, 1.5))], 300).hold(200).hide(1500).track());
    expect(log.attach).toEqual(["Name", "Status", null]);
    expect(log.grab).toEqual([]);
    runTrack(engine.feed, synthGrab({ view }, from, to, 600, "Right"), 5000);
    expect(log.grab).toEqual([null]);
    expect(sum(log.pan.map((p) => p.x))).toBeCloseTo(to.x - from.x, 0);
    expect(log.attach).toEqual(["Name", "Status", null]);
  });

  it("is the right hand that points unless told otherwise", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synth({ view }).show([left(on("Name"))]).hold(600).track());
    expect(log.attach).toEqual([]);
    expect(log.gesture).toEqual(["grab"]);
  });
});

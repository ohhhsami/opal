// One hand does it all: open it moves the highlight, closed it acts on what is lit. The other hand's fist only points.
// Closed together, the two zoom.
import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { runTrack } from "../src/fake/play.ts";
import { createDwell } from "../src/core/dwell.ts";
import { synth, synthGrab, type SynthHand } from "../src/fake/synth.ts";
import type { Point } from "../src/types.ts";
import { byLabel, centre, loggedEngine, page, STEP, steps, sum, view } from "./helpers.ts";

const on = (label: string) => centre(byLabel(label));
const right = (at: Point, pose: "fist" | "palm" = "fist"): SynthHand => ({ at, pose, side: "Right", anchor: "palm" });
const left = (at: Point, pose: "fist" | "palm" = "fist"): SynthHand => ({ at, pose, side: "Left", anchor: "palm" });
const from = { x: 1200, y: 600 };
const to = { x: 900, y: 480 };

describe("the acting hand, open", () => {
  it("moves the highlight a step at a time, as the pointing fist does", () => {
    const { engine, log } = loggedEngine();
    const start = on("Name");
    runTrack(engine.feed, synth({ view }).show([left(start, "palm")]).hold(400).to([left(steps(start, 0, 1.5), "palm")], 300).hold(200).track());
    expect(log.gesture).toEqual(["hover"]);
    expect(log.attach).toEqual(["Name", "Status"]);
    expect(log.grab).toEqual([]);
  });

  it("lights what its fist then acts on, and closing the fist does not step the highlight", () => {
    const { engine, log } = loggedEngine();
    const stop = on("Back");
    runTrack(engine.feed, synth({ view }).show([left(stop, "palm")]).hold(500).to([left(stop)], 150).hold(HANDS.dwellMs + 400).to([left(stop, "palm")], 150).hold(200).track());
    expect(log.gesture).toEqual(["hover", "grab", "hover"]);
    expect(log.attach).toEqual(["Back"]);
    expect(log.grab).toEqual(["Back"]);
    expect(log.hold).toEqual(["Back"]);
    expect(log.release).toBe(1);
  });

  it("carries what it lit: the fist's travel is a drag, and the highlight stays", () => {
    const { engine, log } = loggedEngine();
    const card = on("Order 2");
    runTrack(engine.feed, synth({ view }).show([left(card, "palm")]).hold(500).to([left(card)], 150).hold(200).to([left(steps(card, -3, -1))], 600).hold(HANDS.dwellMs).track());
    expect(log.attach).toEqual(["Order 2"]);
    expect(log.grab).toEqual(["Order 2"]);
    expect(sum(log.pan.map((p) => p.x))).toBeCloseTo(-3 * STEP, 0);
    expect(log.hold).toEqual([]);
  });

  it("gives way to the pointing fist while that is closed", () => {
    const { engine, log } = loggedEngine();
    const start = on("Name");
    const track = synth({ view })
      .show([right(start), left(from, "palm")])
      .hold(400)
      .to([right(start), left(steps(from, 4, 0), "palm")], 500)
      .hold(200)
      .track();
    runTrack(engine.feed, track);
    expect(log.gesture).toEqual(["fist"]);
    expect(log.attach).toEqual(["Name"]);
  });

  it("is one hand only: the pointing hand, open, moves nothing", () => {
    const { engine, log } = loggedEngine();
    const start = on("Name");
    runTrack(engine.feed, synth({ view }).show([right(start, "palm")]).hold(400).to([right(steps(start, 0, 2), "palm")], 300).hold(200).track());
    expect(log.gesture).toEqual(["palm"]);
    expect(log.attach).toEqual([]);
  });
});

describe("the acting fist", () => {
  it("drags by the distance it travels, with nothing lit, and lets go when it opens", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthGrab({ view }, from, to));
    expect(log.gesture).toEqual(["grab", "hover"]);
    expect(log.grab).toEqual([null]);
    expect(sum(log.pan.map((p) => p.x))).toBeCloseTo(to.x - from.x, 0);
    expect(sum(log.pan.map((p) => p.y))).toBeCloseTo(to.y - from.y, 0);
    expect(log.release).toBe(1);
    // A fist that was never open has lit nothing. Once it opens, it points.
    expect(log.attach).toEqual(["Order 2"]);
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

describe("a hold", () => {
  const p = { x: 150, y: 120 };
  const ms = HANDS.dwellMs;

  it("is done once, after the fist has stayed closed and still", () => {
    const dwell = createDwell();
    const done: number[] = [];
    for (let t = 0; t <= ms * 3; t += 20) if (dwell.update(true, "a", p, t)) done.push(t);
    expect(done).toEqual([ms]);
  });

  it("says how far it has got, and clears once done", () => {
    const dwell = createDwell();
    dwell.update(true, "a", p, 0);
    dwell.update(true, "a", p, ms / 2);
    expect(dwell.share()).toBeCloseTo(0.5, 6);
    dwell.update(true, "a", p, ms);
    expect(dwell.share()).toBe(0);
  });

  it("is called off for good once the fist travels: that is a drag", () => {
    const dwell = createDwell();
    let done = false;
    dwell.update(true, "a", p, 0);
    dwell.update(true, "a", { x: p.x + HANDS.dwellRadiusPx + 1, y: p.y }, 100);
    for (let t = 120; t <= ms * 4; t += 20) done ||= dwell.update(true, "a", { x: p.x + HANDS.dwellRadiusPx + 1, y: p.y }, t);
    expect(done).toBe(false);
    expect(dwell.share()).toBe(0);
  });

  it("starts again when the fist has opened and closed", () => {
    const dwell = createDwell();
    const done: number[] = [];
    for (let t = 0; t <= ms + 100; t += 20) if (dwell.update(true, "a", p, t)) done.push(t);
    dwell.update(false, null, p, ms + 120);
    for (let t = ms + 140; t <= ms * 2 + 400; t += 20) if (dwell.update(true, "a", p, t)) done.push(t);
    expect(done).toEqual([ms, ms * 2 + 140]);
  });

  it("is called off when what was lit goes, and does not start over when something is lit again", () => {
    const dwell = createDwell();
    let done = false;
    dwell.update(true, "a", p, 0);
    dwell.update(true, null, p, 100);
    for (let t = 120; t <= ms * 4; t += 20) done ||= dwell.update(true, "b", p, t);
    expect(done).toBe(false);
  });

  it("does nothing when the fist closed with nothing lit, even if something is lit after", () => {
    const dwell = createDwell();
    let done = false;
    dwell.update(true, null, p, 0);
    for (let t = 20; t <= ms * 3; t += 20) done ||= dwell.update(true, "a", p, t);
    expect(done).toBe(false);
  });

  it("presses what the other fist has lit, once, with the hold seen filling", () => {
    const { engine, log } = loggedEngine();
    const stop = on("Back");
    const track = synth({ view })
      .show([right(stop)])
      .hold(1000)
      .show([right(stop), left(from, "palm")])
      .to([right(stop), left(from)], 150)
      .hold(HANDS.dwellMs + 1200)
      .track();
    runTrack(engine.feed, track);
    expect(log.hold).toEqual(["Back"]);
    const top = log.holding.indexOf(Math.max(...log.holding));
    expect(log.holding[top]).toBeGreaterThan(0.9);
    expect(log.holding.slice(0, top + 1)).toEqual([...log.holding.slice(0, top + 1)].sort((x, y) => x - y));
    expect(log.holding[log.holding.length - 1]).toBe(0);
  });

  it("presses once however long the fist stays closed, also when the page changes under it", () => {
    let t = 0;
    let pressedAt = Infinity;
    // For 300 ms after the press no stop is to be seen, as while one page gives way to the next.
    const { engine, log } = loggedEngine(() => (t >= pressedAt && t < pressedAt + 300 ? [] : page));
    const stop = on("Back");
    const track = synth({ view })
      .show([right(stop)])
      .hold(1000)
      .show([right(stop), left(from, "palm")])
      .to([right(stop), left(from)], 150)
      .hold(HANDS.dwellMs * 5)
      .track();
    for (const frame of track.frames) {
      t = frame.t;
      engine.feed(frame);
      if (log.hold.length > 0 && pressedAt === Infinity) pressedAt = t;
    }
    expect(log.hold).toEqual(["Back"]);
    expect(log.attach).toEqual(["Back", null, "Back"]);
  });

  it("presses nothing when the fist drags instead", () => {
    const { engine, log } = loggedEngine();
    const stop = on("Back");
    const track = synth({ view })
      .show([right(stop)])
      .hold(1000)
      .show([right(stop), left(from, "palm")])
      .to([right(stop), left(from)], 150)
      .hold(200)
      .to([right(stop), left(to)], 400)
      .hold(HANDS.dwellMs + 800)
      .track();
    runTrack(engine.feed, track);
    expect(log.hold).toEqual([]);
    expect(log.pan.length).toBeGreaterThan(0);
  });

  it("presses nothing when nothing is lit, and nothing by the pointing fist however long it rests", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synth({ view }).show([left(from)]).hold(HANDS.dwellMs + 1000).track());
    expect(log.hold).toEqual([]);
    runTrack(engine.feed, synth({ view }).show([right(on("Back"))]).hold(5000).track(), 10000);
    expect(log.attach).toEqual(["Back"]);
    expect(log.hold).toEqual([]);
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
    expect(log.gesture).toEqual(["hover", "two-fists"]);
    expect(log.zoom.length).toBeGreaterThan(0);
    expect(log.grab).toEqual([]);
    expect(log.pan).toEqual([]);
    // What the open hand lit does not step while the two zoom. It goes after the linger.
    expect(log.attach).toEqual(["Total", null]);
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
  it("makes the left fist point and the right hand act", () => {
    const { engine, log } = loggedEngine();
    engine.setPointHand("Left");
    const start = on("Name");
    runTrack(engine.feed, synth({ view }).show([left(start)]).hold(400).to([left(steps(start, 0, 1.5))], 300).hold(200).hide(1500).track());
    expect(log.attach).toEqual(["Name", "Status", null]);
    expect(log.grab).toEqual([]);
    runTrack(engine.feed, synthGrab({ view }, from, to, 600, "Right"), 5000);
    expect(log.grab).toEqual([null]);
    expect(sum(log.pan.map((p) => p.x))).toBeCloseTo(to.x - from.x, 0);
    // The right hand, open again, is the one that points now.
    expect(log.attach).toEqual(["Name", "Status", null, "Order 2"]);
    expect(log.gesture[log.gesture.length - 1]).toBe("hover");
  });

  it("is the right hand that points unless told otherwise", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synth({ view }).show([left(on("Name"))]).hold(600).track());
    expect(log.attach).toEqual([]);
    expect(log.gesture).toEqual(["grab"]);
  });
});

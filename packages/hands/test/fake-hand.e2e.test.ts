// Phase 5, criterion 4: gesture tests pass with the fake-hand driver.
// A synthesised hand goes through the whole pipeline; only the camera is missing.
import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { runTrack } from "../src/fake/play.ts";
import { concatTracks, synth, synthPoint } from "../src/fake/synth.ts";
import { byLabel, centre, loggedEngine, page, view } from "./helpers.ts";

const start = { x: 1100, y: 760 };
const noisy = { view, jitter: 0.0015, seed: 7 };

describe("pointing with the fake hand", () => {
  it("lands on the field the finger points at", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthPoint({ view }, start, centre(byLabel("Status"))));
    expect(log.target[log.target.length - 1]).toBe("Status");
    const last = log.pointer[log.pointer.length - 1];
    expect(last.visible).toBe(true);
    expect(Math.hypot(last.x - centre(byLabel("Status")).x, last.y - centre(byLabel("Status")).y)).toBeLessThan(6);
  });

  it("finds every field in a column of close neighbours, with a shaky hand", () => {
    for (const label of ["Name", "Status", "Total"]) {
      const { engine, log } = loggedEngine();
      runTrack(engine.feed, synthPoint(noisy, start, centre(byLabel(label))));
      expect(log.target[log.target.length - 1]).toBe(label);
    }
  });

  it("does not flicker between neighbours when a shaky hand rests on their border", () => {
    const { engine, log } = loggedEngine();
    // Rest in the 8 px gap between Status and Total, for three seconds.
    const status = byLabel("Status");
    const aim = { x: centre(status).x, y: status.top + status.height + 4 };
    const track = synthPoint({ view, jitter: 0.003, seed: 3 }, start, aim, 600, 3000);
    const end = track.frames[track.frames.length - 1].t;
    let settled = -1;
    for (const frame of track.frames) {
      engine.feed(frame);
      if (settled < 0 && frame.t >= end - 2500) settled = log.attach.length;
    }
    expect(["Status", "Total"]).toContain(log.attach[log.attach.length - 1]);
    expect(log.attach.length).toBe(settled);
    expect(log.target.filter((t) => t !== null)).toHaveLength(1);
  });

  it("reports the target only after 250 ms, and the gesture only after 140 ms", () => {
    const { engine, log } = loggedEngine();
    const times = { gesture: -1, attach: -1, target: -1 };
    const track = synth({ view }).show([{ at: centre(byLabel("Total")), pose: "point" }]).hold(1000).track();
    for (const frame of track.frames) {
      engine.feed(frame);
      if (times.gesture < 0 && log.gesture.includes("point")) times.gesture = frame.t;
      if (times.attach < 0 && log.attach.includes("Total")) times.attach = frame.t;
      if (times.target < 0 && log.target.includes("Total")) times.target = frame.t;
    }
    expect(times.gesture).toBeGreaterThanOrEqual(HANDS.holdOnMs);
    expect(times.gesture).toBeLessThan(HANDS.holdOnMs + 40);
    expect(times.attach).toBe(times.gesture);
    expect(times.target - times.attach).toBeGreaterThanOrEqual(HANDS.stabilityMs);
    expect(times.target - times.attach).toBeLessThan(HANDS.stabilityMs + 40);
  });

  it("moves from one target to another, telling the voice once per target", () => {
    const { engine, log } = loggedEngine();
    const track = synth({ view })
      .show([{ at: centre(byLabel("Name")), pose: "point" }])
      .hold(700)
      .to([{ at: centre(byLabel("Order 2")), pose: "point" }], 500)
      .hold(700)
      .track();
    runTrack(engine.feed, track);
    expect(log.target.filter((t) => t !== null)).toEqual(["Name", "Order 2"]);
  });

  it("selects by dwell after about 600 ms, once", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthPoint({ view }, start, centre(byLabel("Name")), 400, 2500));
    expect(log.dwell).toEqual(["Name"]);
  });

  it("does not dwell while speech is active", () => {
    const { engine, log } = loggedEngine(page, () => true);
    runTrack(engine.feed, synthPoint({ view }, start, centre(byLabel("Name")), 400, 2500));
    expect(log.target[log.target.length - 1]).toBe("Name");
    expect(log.dwell).toEqual([]);
  });

  it("keeps the target for a moment when the hand relaxes, then lets go", () => {
    const { engine, log } = loggedEngine();
    const at = centre(byLabel("Status"));
    const track = synth({ view })
      .show([{ at, pose: "point" }])
      .hold(700)
      .to([{ at, pose: "rest" }], 150)
      .hold(500)
      .track();
    runTrack(engine.feed, track);
    expect(log.target).toEqual(["Status"]);
    runTrack(engine.feed, synth({ view }).show([{ at, pose: "rest" }]).hold(1200).track(), 2000);
    expect(log.target).toEqual(["Status", null]);
    expect(log.pointer[log.pointer.length - 1].visible).toBe(false);
  });

  it("hides the pointer and drops the target when the hand leaves", () => {
    const { engine, log } = loggedEngine();
    const track = synth({ view }).show([{ at: centre(byLabel("Status")), pose: "point" }]).hold(700).hide(800).track();
    runTrack(engine.feed, track);
    expect(log.target).toEqual(["Status", null]);
    expect(log.gesture).toEqual(["point", "none"]);
    expect(log.hand).toEqual([true, false]);
    expect(log.pointer[log.pointer.length - 1].visible).toBe(false);
  });

  it("survives a dropout shorter than the 200 ms grace period", () => {
    const { engine, log } = loggedEngine();
    const hand = [{ at: centre(byLabel("Status")), pose: "point" as const }];
    runTrack(engine.feed, synth({ view }).show(hand).hold(700).hide(130).show(hand).hold(500).track());
    expect(log.target).toEqual(["Status"]);
    expect(log.gesture).toEqual(["point"]);
    expect(log.hand).toEqual([true]);
  });

  it("jumps straight to a hand that reappears far away", () => {
    const { engine, log } = loggedEngine();
    const track = concatTracks([
      synth({ view }).show([{ at: centre(byLabel("Name")), pose: "point" }]).hold(700).track(),
      synth({ view }).show([{ at: centre(byLabel("Order 2")), pose: "point" }]).hold(700).track(),
    ]);
    runTrack(engine.feed, track);
    const shown = log.pointer.filter((p) => p.visible);
    const far = centre(byLabel("Order 2"));
    const firstFar = shown.find((p) => p.x > 900)!;
    // No smoothed trail across the screen: the first far position is already there.
    expect(Math.hypot(firstFar.x - far.x, firstFar.y - far.y)).toBeLessThan(6);
    expect(log.target.filter((t) => t !== null)).toEqual(["Name", "Order 2"]);
  });

  it("respects an unmirrored camera profile", () => {
    const { engine, log } = loggedEngine();
    engine.setProfile({ mirror: false, swapHands: false });
    const aim = centre(byLabel("Status"));
    // The synthetic hand assumes a mirrored view, so aim at the mirror image.
    runTrack(engine.feed, synthPoint({ view }, start, { x: view.width - aim.x, y: aim.y }));
    expect(log.target[log.target.length - 1]).toBe("Status");
  });
});

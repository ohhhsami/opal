// Phase 5, criterion 4: gesture tests pass with the fake-hand driver.
// A synthesised hand goes through the whole pipeline; only the camera is missing.
import { describe, expect, it } from "vitest";
import { HANDS } from "../src/constants.ts";
import { runTrack } from "../src/fake/play.ts";
import { synth, synthFist, type SynthHand } from "../src/fake/synth.ts";
import type { Point } from "../src/types.ts";
import { byLabel, centre, loggedEngine, page, steps, view } from "./helpers.ts";

const on = (label: string) => centre(byLabel(label));
const fist = (at: Point): SynthHand[] => [{ at, pose: "fist", anchor: "palm" }];
const open = (at: Point, pose: "palm" | "rest" = "palm"): SynthHand[] => [{ at, pose, anchor: "palm" }];
/** What was lit, in order, without the times nothing was. */
const lit = (attach: (string | null)[]) => attach.filter((a) => a !== null);

describe("the highlight with the fake hand", () => {
  it("lights the stop nearest the fist when it closes", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synth({ view }).show(fist(on("Status"))).hold(700).track());
    expect(log.attach).toEqual(["Status"]);
    expect(log.target).toEqual(["Status"]);
    // The highlight sits on the stop, not on the hand.
    const last = log.pointer[log.pointer.length - 1];
    expect(last).toEqual({ ...on("Status"), visible: true });
  });

  it("starts on the nearest stop even when the fist is over none", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synth({ view }).show(fist({ x: 1150, y: 860 })).hold(700).track());
    expect(log.attach).toEqual(["Order 2"]);
  });

  it("moves one stop for each step of travel, down a column of close neighbours", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthFist({ view }, on("Name"), steps(on("Name"), 0, 2.5), 600, 100));
    expect(log.attach).toEqual(["Name", "Status", "Total"]);
  });

  it("moves along a row whatever the gaps, and stays at its end", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthFist({ view }, on("Back"), steps(on("Back"), 3.6), 900, 100));
    expect(log.attach).toEqual(["Back", "Search", "Settings"]);
  });

  it("makes the same steps with a shaky hand", () => {
    for (const seed of [3, 7, 11]) {
      const { engine, log } = loggedEngine();
      runTrack(engine.feed, synthFist({ view, jitter: 0.0015, seed }, on("Name"), steps(on("Name"), 0, 2.5), 600, 100));
      expect(log.attach).toEqual(["Name", "Status", "Total"]);
    }
  });

  it("does not move while a shaky hand rests, for three seconds", () => {
    const { engine, log } = loggedEngine(page, () => true);
    runTrack(engine.feed, synth({ view, jitter: 0.003, seed: 3 }).show(fist(on("Status"))).hold(3000).track());
    expect(log.attach).toEqual(["Status"]);
    expect(log.target).toEqual(["Status"]);
  });

  it("does not step sideways on a slanted move", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthFist({ view }, on("Back"), steps(on("Back"), 2.5, 1.2), 600, 100));
    expect(log.attach).toEqual(["Back", "Search", "Settings"]);
  });

  it("lets the hand come back between moves: opening it keeps the highlight, closing it starts from there", () => {
    const { engine, log } = loggedEngine();
    const a = on("Back");
    const b = steps(a, 1.5);
    const track = synth({ view })
      .show(fist(a))
      .hold(400)
      .to(fist(b), 300)
      .hold(100)
      .to(open(b), 120)
      .to(open(a), 200)
      .to(fist(a), 120)
      .hold(300)
      .to(fist(b), 300)
      .hold(100)
      .track();
    runTrack(engine.feed, track);
    expect(log.attach).toEqual(["Back", "Search", "Settings"]);
  });

  it("leans towards the next step, and straightens when the fist opens", () => {
    const { engine, log } = loggedEngine(page, () => true);
    const a = on("Name");
    runTrack(engine.feed, synth({ view }).show(fist(a)).hold(400).to(fist(steps(a, 0.6)), 300).hold(600).to(open(steps(a, 0.6)), 150).hold(300).track());
    expect(log.attach).toEqual(["Name"]);
    const most = Math.max(...log.lean.map((l) => l.x));
    expect(most).toBeGreaterThan(0.45);
    expect(most).toBeLessThan(0.75);
    expect(log.lean[log.lean.length - 1]).toEqual({ x: 0, y: 0 });
  });

  it("reports the target only after 250 ms, and the gesture only after 140 ms", () => {
    const { engine, log } = loggedEngine();
    const times = { gesture: -1, attach: -1, target: -1 };
    const track = synth({ view }).show(fist(on("Total"))).hold(1000).track();
    for (const frame of track.frames) {
      engine.feed(frame);
      if (times.gesture < 0 && log.gesture.includes("fist")) times.gesture = frame.t;
      if (times.attach < 0 && log.attach.includes("Total")) times.attach = frame.t;
      if (times.target < 0 && log.target.includes("Total")) times.target = frame.t;
    }
    expect(times.gesture).toBeGreaterThanOrEqual(HANDS.holdOnMs);
    expect(times.gesture).toBeLessThan(HANDS.holdOnMs + 40);
    expect(times.attach).toBe(times.gesture);
    expect(times.target - times.attach).toBeGreaterThanOrEqual(HANDS.stabilityMs);
    expect(times.target - times.attach).toBeLessThan(HANDS.stabilityMs + 40);
  });

  it("tells the voice once per stop it rests on, and not the ones it passes", () => {
    const { engine, log } = loggedEngine();
    const a = on("Name");
    runTrack(engine.feed, synth({ view }).show(fist(a)).hold(700).to(fist(steps(a, 0, 2.5)), 300).hold(700).track());
    expect(log.attach).toEqual(["Name", "Status", "Total"]);
    expect(log.target).toEqual(["Name", "Total"]);
  });

  it("chooses by holding still, once, and shows the hold filling", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synth({ view }).show(fist(on("Name"))).hold(HANDS.dwellMs + 1500).track());
    expect(log.dwell).toEqual(["Name"]);
    const top = log.dwelling.indexOf(Math.max(...log.dwelling));
    expect(log.dwelling[top]).toBeGreaterThan(0.9);
    expect(log.dwelling.slice(0, top + 1)).toEqual([...log.dwelling.slice(0, top + 1)].sort((x, y) => x - y));
    expect(log.dwelling[log.dwelling.length - 1]).toBe(0);
  });

  it("does not choose a stop the highlight is only passing", () => {
    const { engine, log } = loggedEngine();
    const a = on("Name");
    // Each stop is lit for less than the hold.
    runTrack(engine.feed, synth({ view }).show(fist(a)).hold(500).to(fist(steps(a, 0, 1.3)), 200).hold(500).to(fist(steps(a, 0, 2.6)), 200).hold(300).track());
    expect(log.attach).toEqual(["Name", "Status", "Total"]);
    expect(log.dwell).toEqual([]);
  });

  it("does not choose while speech is active", () => {
    const { engine, log } = loggedEngine(page, () => true);
    runTrack(engine.feed, synth({ view }).show(fist(on("Name"))).hold(HANDS.dwellMs + 1500).track());
    expect(log.target).toEqual(["Name"]);
    expect(log.dwell).toEqual([]);
  });

  it("keeps the highlight for a moment when the fist opens, then lets go", () => {
    const { engine, log } = loggedEngine(page, () => true);
    const at = on("Status");
    runTrack(engine.feed, synth({ view }).show(fist(at)).hold(700).to(open(at, "rest"), 150).hold(400).track());
    expect(log.target).toEqual(["Status"]);
    runTrack(engine.feed, synth({ view }).show(open(at, "rest")).hold(1200).track(), 2000);
    expect(log.target).toEqual(["Status", null]);
    expect(log.pointer[log.pointer.length - 1].visible).toBe(false);
  });

  it("does nothing for a pointing finger or an open hand", () => {
    const { engine, log } = loggedEngine();
    const a = on("Name");
    const track = synth({ view })
      .show([{ at: a, pose: "point" }])
      .hold(500)
      .to([{ at: steps(a, 3), pose: "point" }], 400)
      .to([{ at: steps(a, 3), pose: "palm" }], 150)
      .to([{ at: a, pose: "palm" }], 400)
      .track();
    runTrack(engine.feed, track);
    expect(log.attach).toEqual([]);
    expect(log.pointer).toEqual([]);
  });

  it("hides the highlight and drops the target when the hand leaves", () => {
    const { engine, log } = loggedEngine(page, () => true);
    runTrack(engine.feed, synth({ view }).show(fist(on("Status"))).hold(700).hide(800).track());
    expect(log.target).toEqual(["Status", null]);
    expect(log.gesture).toEqual(["fist", "none"]);
    expect(log.hand).toEqual([true, false]);
    expect(log.pointer[log.pointer.length - 1].visible).toBe(false);
  });

  it("survives a dropout shorter than the 200 ms grace period", () => {
    const { engine, log } = loggedEngine(page, () => true);
    const hand = fist(on("Status"));
    runTrack(engine.feed, synth({ view }).show(hand).hold(700).hide(130).show(hand).hold(500).track());
    expect(log.target).toEqual(["Status"]);
    expect(log.gesture).toEqual(["fist"]);
    expect(log.hand).toEqual([true]);
  });

  it("goes to the nearest stop when the lit one leaves the page", () => {
    let shown = page;
    const { engine, log } = loggedEngine(() => shown, () => true);
    const hand = fist(on("Status"));
    runTrack(engine.feed, synth({ view }).show(hand).hold(500).track());
    shown = page.filter((t) => t.label !== "Status");
    runTrack(engine.feed, synth({ view }).show(hand).hold(500).track(), 600);
    expect(lit(log.attach)).toHaveLength(2);
    expect(["Name", "Total"]).toContain(log.attach[1]);
  });

  it("respects an unmirrored camera profile", () => {
    const { engine, log } = loggedEngine();
    engine.setProfile({ mirror: false, swapHands: false });
    // The synthetic hand assumes a mirrored view. Search is in the middle, so it starts there either way,
    // and a move drawn to the right reads as a move to the left.
    runTrack(engine.feed, synthFist({ view }, on("Search"), steps(on("Search"), 1.5), 400, 100));
    expect(log.attach).toEqual(["Search", "Back"]);
  });
});

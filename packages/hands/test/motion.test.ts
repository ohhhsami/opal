import { describe, expect, it } from "vitest";
import { createPan, createZoom } from "../src/core/motion.ts";
import { runTrack } from "../src/fake/play.ts";
import { synth, synthTwoFists } from "../src/fake/synth.ts";
import { byLabel, centre as middle, loggedEngine, product, steps, view } from "./helpers.ts";

describe("pan", () => {
  it("reports moves since the last report, starting from where the fist closed", () => {
    const pan = createPan();
    expect(pan.update({ x: 100, y: 100 })).toBeNull();
    expect(pan.update({ x: 110, y: 95 })).toEqual({ dx: 10, dy: -5 });
    expect(pan.update({ x: 110.4, y: 95 })).toBeNull();
    expect(pan.update({ x: 111.4, y: 95 })?.dx).toBeCloseTo(1.4, 6);
  });

  it("starts fresh after the fist opens", () => {
    const pan = createPan();
    pan.update({ x: 100, y: 100 });
    pan.update(null);
    expect(pan.update({ x: 500, y: 500 })).toBeNull();
    expect(pan.update({ x: 520, y: 500 })).toEqual({ dx: 20, dy: 0 });
  });
});

describe("zoom", () => {
  it("reports the change in gap as a factor about the midpoint", () => {
    const zoom = createZoom();
    expect(zoom.update({ x: 400, y: 300 }, { x: 600, y: 300 })).toBeNull();
    expect(zoom.update({ x: 350, y: 300 }, { x: 650, y: 300 })).toEqual({ factor: 1.5, cx: 500, cy: 300 });
    expect(zoom.update({ x: 400, y: 300 }, { x: 600, y: 300 })?.factor).toBeCloseTo(1 / 1.5, 6);
  });

  it("ignores tiny changes and resets when a fist opens", () => {
    const zoom = createZoom();
    zoom.update({ x: 400, y: 300 }, { x: 600, y: 300 });
    expect(zoom.update({ x: 400, y: 300 }, { x: 600.2, y: 300 })).toBeNull();
    zoom.update(null, null);
    expect(zoom.update({ x: 100, y: 300 }, { x: 900, y: 300 })).toBeNull();
  });
});

describe("one fist through the engine", () => {
  it("holds through a short tracking dropout, and ends after the grace period", () => {
    const { engine, log } = loggedEngine([]);
    const fist = [{ at: { x: 600, y: 500 }, pose: "fist" as const }];
    const track = synth({ view }).show(fist).hold(400).hide(130).show(fist).hold(300).hide(400).track();
    runTrack(engine.feed, track);
    expect(log.gesture).toEqual(["fist", "none"]);
    expect(log.hand).toEqual([true, false]);
  });

  it("shows where the fist is when there is nothing on screen to light", () => {
    const { engine, log } = loggedEngine([]);
    const at = { x: 600, y: 500 };
    runTrack(engine.feed, synth({ view }).show([{ at, pose: "fist", anchor: "palm" }]).hold(600).track());
    expect(log.attach).toEqual([]);
    const last = log.pointer[log.pointer.length - 1];
    expect(last.visible).toBe(true);
    expect(Math.hypot(last.x - at.x, last.y - at.y)).toBeLessThan(6);
  });
});

describe("two-fist zoom through the engine", () => {
  const centre = { x: 800, y: 450 };

  it("zooms in by the ratio of the gaps, about the midpoint", () => {
    const { engine, log } = loggedEngine([]);
    runTrack(engine.feed, synthTwoFists({ view }, centre, 300, 600));
    expect(log.gesture).toEqual(["two-fists"]);
    expect(product(log.zoom.map((z) => z.factor))).toBeCloseTo(2, 1);
    for (const z of log.zoom) {
      expect(z.cx).toBeCloseTo(centre.x, 0);
      expect(z.cy).toBeCloseTo(centre.y, 0);
    }
  });

  it("zooms out when the fists come together", () => {
    const { engine, log } = loggedEngine([]);
    runTrack(engine.feed, synthTwoFists({ view }, centre, 600, 300));
    expect(product(log.zoom.map((z) => z.factor))).toBeCloseTo(0.5, 1);
  });

  it("does not move the highlight while two fists zoom", () => {
    const { engine, log } = loggedEngine();
    runTrack(engine.feed, synthTwoFists({ view }, centre, 300, 900));
    expect(log.attach).toEqual([]);
  });

  it("does not drive the highlight with the fist left closed when the other opens", () => {
    const { engine, log } = loggedEngine();
    const right = middle(byLabel("Back"));
    const pair = (leftPose: "fist" | "palm", at: { x: number; y: number }) => [
      { at: { x: 1200, y: 450 }, pose: leftPose, side: "Left" as const, anchor: "palm" as const },
      { at, pose: "fist" as const, side: "Right" as const, anchor: "palm" as const },
    ];
    const track = synth({ view })
      .show(pair("fist", right))
      .hold(400)
      .to(pair("palm", right), 150)
      .hold(300)
      .to(pair("palm", steps(right, 3)), 400)
      .track();
    runTrack(engine.feed, track);
    expect(log.gesture).toEqual(["two-fists", "palm"]);
    expect(log.attach).toEqual([]);
  });
});

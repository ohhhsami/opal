import { describe, expect, it } from "vitest";
import { createPan, createZoom } from "../src/core/motion.ts";
import { runTrack } from "../src/fake/play.ts";
import { synth, synthFistDrag, synthTwoFists } from "../src/fake/synth.ts";
import { loggedEngine, product, sum, view } from "./helpers.ts";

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

describe("fist pan through the engine", () => {
  const from = { x: 600, y: 500 };
  const to = { x: 900, y: 380 };

  it("pans by the distance the fist travels, and stops when the palm opens", () => {
    const { engine, log } = loggedEngine([]);
    runTrack(engine.feed, synthFistDrag({ view }, from, to));
    expect(log.gesture).toEqual(["point", "fist", "palm"]);
    expect(sum(log.pan.map((p) => p.x))).toBeCloseTo(to.x - from.x, 0);
    expect(sum(log.pan.map((p) => p.y))).toBeCloseTo(to.y - from.y, 0);
    expect(log.zoom).toEqual([]);
  });

  it("does not move the pointer while the fist drags", () => {
    const { engine, log } = loggedEngine([]);
    const gestures: string[] = [];
    let atFist: { x: number; y: number } | null = null;
    const track = synthFistDrag({ view }, from, to);
    for (const frame of track.frames) {
      engine.feed(frame);
      const g = log.gesture[log.gesture.length - 1];
      if (g !== gestures[gestures.length - 1]) gestures.push(g);
      if (g === "fist" && !atFist) atFist = { ...log.pointer[log.pointer.length - 1] };
      if (g === "fist") {
        const now = log.pointer[log.pointer.length - 1];
        expect(now.x).toBe(atFist!.x);
        expect(now.y).toBe(atFist!.y);
        expect(now.visible).toBe(true);
      }
    }
    expect(Math.hypot(atFist!.x - from.x, atFist!.y - from.y)).toBeLessThan(30);
  });

  it("does not pan for a pointing or open hand", () => {
    const { engine, log } = loggedEngine([]);
    const track = synth({ view })
      .show([{ at: from, pose: "point" }])
      .hold(300)
      .to([{ at: to, pose: "point" }], 400)
      .to([{ at: to, pose: "palm" }], 150)
      .to([{ at: from, pose: "palm" }], 400)
      .track();
    runTrack(engine.feed, track);
    expect(log.pan).toEqual([]);
  });

  it("holds through a short tracking dropout, and ends after the grace period", () => {
    const { engine, log } = loggedEngine([]);
    const fist = [{ at: from, pose: "fist" as const }];
    const track = synth({ view }).show(fist).hold(400).hide(130).show(fist).hold(300).hide(400).track();
    runTrack(engine.feed, track);
    expect(log.gesture).toEqual(["fist", "none"]);
    expect(log.hand).toEqual([true, false]);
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
    expect(log.pan).toEqual([]);
  });

  it("zooms out when the fists come together", () => {
    const { engine, log } = loggedEngine([]);
    runTrack(engine.feed, synthTwoFists({ view }, centre, 600, 300));
    expect(product(log.zoom.map((z) => z.factor))).toBeCloseTo(0.5, 1);
  });

  it("does not turn into a pan when one fist opens before the other", () => {
    const { engine, log } = loggedEngine([]);
    const pair = (leftPose: "fist" | "palm", rightX: number) => [
      { at: { x: 600, y: 450 }, pose: leftPose, side: "Left" as const, anchor: "palm" as const },
      { at: { x: rightX, y: 450 }, pose: "fist" as const, side: "Right" as const, anchor: "palm" as const },
    ];
    const track = synth({ view })
      .show(pair("fist", 1000))
      .hold(400)
      .to(pair("palm", 1000), 150)
      .hold(300)
      .to(pair("palm", 1200), 400)
      .track();
    runTrack(engine.feed, track);
    expect(log.gesture).toEqual(["two-fists", "palm"]);
    expect(log.pan).toEqual([]);
  });
});

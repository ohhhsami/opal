import { describe, expect, it } from "vitest";
import { DEFAULT_ASPECT, HANDS } from "../src/constants.ts";
import { createHandednessLatch } from "../src/core/handedness.ts";
import { createHold } from "../src/core/hold.ts";
import { createPoseReader, fingerStraightness, FINGERS } from "../src/core/pose.ts";
import { createHandTracker } from "../src/core/tracker.ts";
import { handLandmarks, POSE_CURLS, type Curls } from "../src/fake/hand-shape.ts";
import type { HandObservation, Pose } from "../src/types.ts";

const A = DEFAULT_ASPECT;
const hand = (curls: Curls, x = 0.5, y = 0.5) => handLandmarks({ aim: { x, y }, curls }, A);
const obs = (curls: Curls, x = 0.5, y = 0.5): HandObservation => ({
  landmarks: hand(curls, x, y),
  handedness: "Right",
  score: 0.95,
});
const indexStraightness = (curl: number) => fingerStraightness(hand([curl, 1, 1, 1]), FINGERS[0], A);

describe("index straightness", () => {
  it("is 1 for a straight finger and low for a curled one", () => {
    expect(indexStraightness(0)).toBeCloseTo(1, 5);
    expect(indexStraightness(1)).toBeLessThan(0.5);
  });

  it("does not depend on the camera's aspect ratio or on the hand's place", () => {
    const wide = handLandmarks({ aim: { x: 0.2, y: 0.8 }, curls: [0.3, 1, 1, 1] }, 2);
    const square = handLandmarks({ aim: { x: 0.7, y: 0.3 }, curls: [0.3, 1, 1, 1] }, 1);
    expect(fingerStraightness(wide, FINGERS[0], 2)).toBeCloseTo(fingerStraightness(square, FINGERS[0], 1), 6);
  });
});

describe("pose from landmarks", () => {
  const read = (curls: Curls) => createPoseReader().read(hand(curls), A);

  it("reads point, fist and palm", () => {
    expect(read(POSE_CURLS.point)).toBe("point");
    expect(read(POSE_CURLS.fist)).toBe("fist");
    expect(read(POSE_CURLS.palm)).toBe("palm");
  });

  it("reads a half-open hand as nothing", () => {
    expect(read(POSE_CURLS.rest)).toBe("none");
  });

  it("still points with one more finger out", () => {
    expect(read([0, 0, 1, 1])).toBe("point");
  });

  it("turns pointing on at 0.9 and off at 0.82", () => {
    // Find curls that sit between the two thresholds, and just outside them.
    const curlFor = (s: number) => {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 40; i++) {
        const mid = (lo + hi) / 2;
        if (indexStraightness(mid) > s) lo = mid;
        else hi = mid;
      }
      return lo;
    };
    const between = curlFor((HANDS.straightOn + HANDS.straightOff) / 2);
    const reader = createPoseReader();
    const at = (curl: number) => reader.read(hand([curl, 1, 1, 1]), A);

    expect(at(between)).not.toBe("point"); // 0.86 is not enough to start
    expect(at(curlFor(HANDS.straightOn + 0.01))).toBe("point");
    expect(at(between)).toBe("point"); // but it is enough to keep going
    expect(at(curlFor(HANDS.straightOff - 0.01))).not.toBe("point");
    expect(at(between)).not.toBe("point");
  });

  it("lets the model's label settle an unclear fist or palm", () => {
    const unclearFist: Curls = [0.7, 0.55, 0.55, 0.55];
    const reader = () => createPoseReader();
    expect(reader().read(hand(unclearFist), A)).toBe("none");
    expect(reader().read(hand(unclearFist), A, { name: "Closed_Fist", score: 0.9 })).toBe("fist");
    expect(reader().read(hand(unclearFist), A, { name: "Closed_Fist", score: 0.3 })).toBe("none");
    expect(reader().read(hand([0, 0, 0, 0.4]), A, { name: "Open_Palm", score: 0.9 })).toBe("palm");
  });
});

describe("hold timers", () => {
  const make = () => createHold<Pose>("none", HANDS.holdOnMs, HANDS.holdOffMs);

  it("turns on after 140 ms", () => {
    const h = make();
    expect(h.update("fist", 0)).toBe("none");
    expect(h.update("fist", 139)).toBe("none");
    expect(h.update("fist", 140)).toBe("fist");
  });

  it("turns off after 120 ms", () => {
    const h = make();
    h.update("point", 0);
    h.update("point", 200);
    expect(h.update("none", 300)).toBe("point");
    expect(h.update("none", 419)).toBe("point");
    expect(h.update("none", 420)).toBe("none");
  });

  it("ignores a short blip", () => {
    const h = make();
    h.update("point", 0);
    h.update("point", 200);
    expect(h.update("fist", 233)).toBe("point");
    expect(h.update("point", 266)).toBe("point");
    // The blip does not count towards a later change.
    expect(h.update("fist", 300)).toBe("point");
    expect(h.update("fist", 430)).toBe("point");
    expect(h.update("fist", 440)).toBe("fist");
  });
});

describe("handedness", () => {
  it("flips only after 15 confident frames in a row", () => {
    const latch = createHandednessLatch(HANDS.handednessFlipFrames, HANDS.handednessMinScore);
    expect(latch.update("Right", 0.9)).toBe("Right");
    for (let i = 0; i < 14; i++) expect(latch.update("Left", 0.95)).toBe("Right");
    expect(latch.update("Right", 0.9)).toBe("Right"); // the run is broken
    for (let i = 0; i < 14; i++) expect(latch.update("Left", 0.95)).toBe("Right");
    expect(latch.update("Left", 0.95)).toBe("Left");
  });

  it("does not count unsure frames", () => {
    const latch = createHandednessLatch(HANDS.handednessFlipFrames, HANDS.handednessMinScore);
    latch.update("Right", 0.9);
    for (let i = 0; i < 40; i++) expect(latch.update("Left", 0.6)).toBe("Right");
  });
});

describe("hand tracker", () => {
  it("applies the hold timer to a new hand's pose", () => {
    const tracker = createHandTracker();
    const poses: Pose[] = [];
    for (let t = 0; t <= 200; t += 20) {
      poses.push(tracker.update({ t, hands: [obs(POSE_CURLS.point)] }, A, false)[0].pose);
    }
    expect(poses[0]).toBe("none");
    expect(poses[6]).toBe("none"); // 120 ms
    expect(poses[7]).toBe("point"); // 140 ms
  });

  it("keeps a lost hand for 200 ms, then lets it go", () => {
    const tracker = createHandTracker();
    for (let t = 0; t <= 300; t += 20) tracker.update({ t, hands: [obs(POSE_CURLS.point)] }, A, false);
    const during = tracker.update({ t: 480, hands: [] }, A, false);
    expect(during).toHaveLength(1);
    expect(during[0].seen).toBe(false);
    expect(during[0].pose).toBe("point");
    expect(tracker.update({ t: 500, hands: [] }, A, false)).toHaveLength(1);
    expect(tracker.update({ t: 520, hands: [] }, A, false)).toHaveLength(0);
  });

  it("keeps each hand's identity when the model swaps their order", () => {
    const tracker = createHandTracker();
    const left = obs(POSE_CURLS.fist, 0.3);
    const right = obs(POSE_CURLS.point, 0.7);
    const first = tracker.update({ t: 0, hands: [left, right] }, A, false);
    const ids = first.map((h) => h.id);
    const again = tracker.update({ t: 33, hands: [right, left] }, A, false);
    expect(again.map((h) => h.id)).toEqual(ids);
    expect(again[0].landmarks[0].x).toBeCloseTo(first[0].landmarks[0].x, 3);
  });

  it("swaps handedness when the camera profile says so", () => {
    const plain = createHandTracker().update({ t: 0, hands: [obs(POSE_CURLS.point)] }, A, false);
    const swapped = createHandTracker().update({ t: 0, hands: [obs(POSE_CURLS.point)] }, A, true);
    expect(plain[0].handedness).toBe("Right");
    expect(swapped[0].handedness).toBe("Left");
  });
});

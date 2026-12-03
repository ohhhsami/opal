import { describe, expect, it } from "vitest";
import { createCalibration, type CalibrationStep } from "../src/calibration.ts";
import { DEFAULT_ASPECT } from "../src/constants.ts";
import { handLandmarks, POSE_CURLS } from "../src/fake/hand-shape.ts";
import { createRecorder, runTrack } from "../src/fake/play.ts";
import { synthFist } from "../src/fake/synth.ts";
import { defaultProfile, loadProfile, saveProfile } from "../src/profile.ts";
import type { CameraProfile, Handedness, LandmarkFrame } from "../src/types.ts";
import { loggedEngine, view } from "./helpers.ts";

function memoryStore() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

describe("camera profile", () => {
  it("defaults to mirrored, hands not swapped", () => {
    expect(defaultProfile()).toEqual({ mirror: true, swapHands: false });
  });

  it("is stored per camera label", () => {
    const store = memoryStore();
    expect(loadProfile("FaceTime HD Camera", store)).toBeNull();
    saveProfile("FaceTime HD Camera", { mirror: false, swapHands: true }, store);
    saveProfile("USB Camera", { mirror: true, swapHands: true }, store);
    expect(loadProfile("FaceTime HD Camera", store)).toEqual({ mirror: false, swapHands: true });
    expect(loadProfile("USB Camera", store)).toEqual({ mirror: true, swapHands: true });
    expect(loadProfile("Other", store)).toBeNull();
  });

  it("survives broken storage", () => {
    const broken = { getItem: () => "{not json", setItem: () => void 0 };
    expect(loadProfile("x", broken)).toBeNull();
    const throwing = {
      getItem: (): string | null => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("full");
      },
    };
    expect(loadProfile("x", throwing)).toBeNull();
    expect(() => saveProfile("x", defaultProfile(), throwing)).not.toThrow();
  });
});

describe("calibration", () => {
  const frame = (t: number, x: number, handedness: Handedness, score = 0.95): LandmarkFrame => ({
    t,
    hands: [{ landmarks: handLandmarks({ aim: { x, y: 0.5 }, curls: POSE_CURLS.palm }, DEFAULT_ASPECT), handedness, score }],
  });

  function calibrate(label: Handedness, moveBy: number) {
    const steps: CalibrationStep[] = [];
    let result: { profile: CameraProfile; skipped: boolean } | null = null;
    const cal = createCalibration({
      onStep: (s) => steps.push(s),
      onDone: (profile, skipped) => (result = { profile, skipped }),
    });
    let t = 0;
    for (let i = 0; i < 25; i++) cal.feed(frame((t += 33), 0.5, label));
    for (let i = 1; i <= 20; i++) cal.feed(frame((t += 33), 0.5 + (moveBy * i) / 20, label));
    return { steps, result: result as { profile: CameraProfile; skipped: boolean } | null, cal };
  }

  it("finds a plain camera: mirror on, no swap", () => {
    const { steps, result } = calibrate("Right", -0.2);
    expect(steps).toEqual(["move-right", "done"]);
    expect(result).toEqual({ profile: { mirror: true, swapHands: false }, skipped: false });
  });

  it("finds a camera that already mirrors and reports the other hand", () => {
    const { result } = calibrate("Left", 0.2);
    expect(result?.profile).toEqual({ mirror: false, swapHands: true });
  });

  it("waits for a confident, single hand", () => {
    const cal = createCalibration({ onDone: () => void 0 });
    for (let i = 0; i < 60; i++) cal.feed(frame(i * 33, 0.5, "Right", 0.5));
    for (let i = 0; i < 60; i++) cal.feed({ t: 2000 + i * 33, hands: [] });
    expect(cal.step()).toBe("raise-right");
  });

  it("can be skipped, once", () => {
    const done: boolean[] = [];
    const cal = createCalibration({ onDone: (_p, skipped) => done.push(skipped) });
    cal.skip();
    cal.skip();
    expect(done).toEqual([true]);
    expect(cal.step()).toBe("done");
  });
});

describe("recorder", () => {
  it("records frames into a track that replays to the same result", () => {
    const original = synthFist({ view }, { x: 510, y: 220 }, { x: 510, y: 220 + 1.5 * 0.06 * view.width });
    const recorder = createRecorder(original.aspect);
    runTrack(recorder.onFrame, original, 5000);
    const copy = recorder.track();
    expect(copy.frames[0].t).toBe(0);
    expect(copy.frames).toHaveLength(original.frames.length);

    const a = loggedEngine();
    const b = loggedEngine();
    runTrack(a.engine.feed, original);
    runTrack(b.engine.feed, JSON.parse(JSON.stringify(copy)));
    expect(b.log.target).toEqual(a.log.target);
    expect(b.log.target[b.log.target.length - 1]).toBe("Status");
  });
});

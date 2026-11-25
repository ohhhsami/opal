// startHands with the fake-hand driver, against a stand-in for the DOM.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handsAssetUrls, HANDS_ASSET_BASE } from "../src/assets.ts";
import { collectTargets } from "../src/dom/targets.ts";
import { synth, synthFistDrag, synthPoint } from "../src/fake/synth.ts";
import { handsDriverFromUrl } from "../src/flags.ts";
import { startHands } from "../src/start.ts";
import type { HandsStatus, HandTarget, TargetRect } from "../src/types.ts";
import { byLabel, centre, page, view } from "./helpers.ts";

/** Just enough of an element for target collection. */
function fakeElement(t: TargetRect): Element {
  const attrs: Record<string, string> = { "data-egg-ref": t.ref, "data-egg-kind": t.kind, "data-egg-label": t.label };
  return {
    getAttribute: (name: string) => attrs[name] ?? null,
    getBoundingClientRect: () => ({
      left: t.left,
      top: t.top,
      width: t.width,
      height: t.height,
      right: t.left + t.width,
      bottom: t.top + t.height,
    }),
  } as unknown as Element;
}

function fakeRoot(targets: TargetRect[]): ParentNode {
  const elements = targets.map(fakeElement);
  return { querySelectorAll: () => elements } as unknown as ParentNode;
}

describe("target collection", () => {
  it("reads ref, kind, label and rect from data-egg attributes", () => {
    const found = collectTargets(fakeRoot(page), view);
    expect(found).toHaveLength(page.length);
    expect(found[1]).toMatchObject({ ref: page[1].ref, kind: "field", label: "Name", left: 400, top: 200 });
    expect(found[1].element.getAttribute("data-egg-ref")).toBe(page[1].ref);
  });

  it("skips targets with no size or outside the view", () => {
    const hidden = { ...page[1], ref: "hidden", width: 0 };
    const offscreen = { ...page[1], ref: "off", top: view.height + 50 };
    expect(collectTargets(fakeRoot([hidden, offscreen, page[2]]), view).map((t) => t.ref)).toEqual([page[2].ref]);
  });

  it("skips targets set aside, faded out or covered by something else", () => {
    const [a, b, c, d] = page.map(fakeElement);
    const topAt = new Map<Element, Element>([[a, a], [b, b], [c, c], [d, {} as Element]]);
    const live = (el: Element, over: Partial<Record<"inert" | "faded", boolean>> = {}) => Object.assign(el, {
      closest: () => (over.inert ? el : null),
      checkVisibility: () => !over.faded,
      contains: (other: Element) => other === el,
      ownerDocument: { elementFromPoint: () => topAt.get(el) },
    });
    live(a); live(b, { inert: true }); live(c, { faded: true }); live(d);
    const root = { querySelectorAll: () => [a, b, c, d] } as unknown as ParentNode;
    expect(collectTargets(root, view).map((t) => t.ref)).toEqual([page[0].ref]);
  });
});

describe("URL flag", () => {
  it("selects the fake driver with ?hands=fake", () => {
    expect(handsDriverFromUrl("?hands=fake")).toBe("fake");
    expect(handsDriverFromUrl("?a=1&hands=fake")).toBe("fake");
    expect(handsDriverFromUrl("?hands=camera")).toBe("camera");
    expect(handsDriverFromUrl("")).toBe("camera");
  });
});

describe("asset URLs", () => {
  it("are local to the app, under /hands/ by default", () => {
    expect(HANDS_ASSET_BASE).toBe("/hands/");
    expect(handsAssetUrls(undefined, "http://localhost:5173/app/")).toEqual({
      wasm: "http://localhost:5173/hands/wasm",
      model: "http://localhost:5173/hands/gesture_recognizer.task",
    });
    expect(handsAssetUrls("assets/hands", "http://localhost:5173/app/").wasm).toBe(
      "http://localhost:5173/app/assets/hands/wasm",
    );
  });
});

describe("startHands with the fake-hand driver", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function run(track: ReturnType<typeof synthPoint>, ms: number) {
    const seen = {
      status: [] as HandsStatus[],
      targets: [] as (HandTarget | null)[],
      attach: [] as (string | null)[],
      dwell: [] as string[],
      gesture: [] as string[],
      pan: { x: 0, y: 0 },
      pointer: { x: 0, y: 0, visible: false },
      frames: 0,
    };
    const hands = startHands({
      driver: "fake",
      fakeTrack: track,
      loop: false,
      root: fakeRoot(page),
      view: () => view,
      onStatus: (s) => seen.status.push(s),
      onTarget: (t) => seen.targets.push(t),
      onAttach: (t) => seen.attach.push(t ? t.label : null),
      onDwell: (t) => seen.dwell.push(t.label),
      onGesture: (g) => seen.gesture.push(g),
      onPan: (dx, dy) => {
        seen.pan.x += dx;
        seen.pan.y += dy;
      },
      onPointer: (p) => {
        seen.pointer = p;
      },
      onFrame: () => {
        seen.frames++;
      },
    });
    vi.advanceTimersByTime(ms);
    return { hands, seen };
  }

  it("points at a field and reports that field, with its element", () => {
    const status = byLabel("Status");
    const { hands, seen } = run(synthPoint({ view }, { x: 1100, y: 760 }, centre(status)), 5000);
    const target = seen.targets[seen.targets.length - 1]!;
    expect(target.ref).toBe(status.ref);
    expect(target.kind).toBe("field");
    expect(target.label).toBe("Status");
    expect(target.element.getAttribute("data-egg-ref")).toBe(status.ref);
    expect(seen.dwell).toEqual(["Status"]);
    expect(seen.status).toEqual(["starting", "on"]);
    expect(seen.pointer.visible).toBe(true);
    hands.stop();
  });

  it("replays in real time", () => {
    const track = synthPoint({ view }, { x: 1100, y: 760 }, centre(byLabel("Status")));
    const { hands, seen } = run(track, 500);
    expect(seen.frames).toBeGreaterThan(10);
    expect(seen.frames).toBeLessThan(20);
    vi.advanceTimersByTime(5000);
    expect(seen.frames).toBe(track.frames.length);
    hands.stop();
  });

  it("pans with a fist", () => {
    const { hands, seen } = run(synthFistDrag({ view }, { x: 600, y: 500 }, { x: 900, y: 380 }), 5000);
    expect(seen.gesture).toEqual(["point", "fist", "palm"]);
    expect(seen.pan.x).toBeCloseTo(300, 0);
    expect(seen.pan.y).toBeCloseTo(-120, 0);
    hands.stop();
  });

  it("stop() lets go of everything and ends in 'off'", () => {
    const { hands, seen } = run(synthPoint({ view }, { x: 1100, y: 760 }, centre(byLabel("Name"))), 1800);
    expect(seen.targets[seen.targets.length - 1]?.label).toBe("Name");
    hands.stop();
    expect(seen.targets[seen.targets.length - 1]).toBeNull();
    expect(seen.attach[seen.attach.length - 1]).toBeNull();
    expect(seen.gesture[seen.gesture.length - 1]).toBe("none");
    expect(seen.pointer.visible).toBe(false);
    expect(seen.status[seen.status.length - 1]).toBe("off");
    const frames = seen.frames;
    vi.advanceTimersByTime(3000);
    expect(seen.frames).toBe(frames);
    hands.stop();
    expect(seen.status.filter((s) => s === "off")).toHaveLength(1);
  });

  it("reports 'lost' when the hand leaves and 'on' when it returns", () => {
    const hand = [{ at: centre(byLabel("Name")), pose: "point" as const }];
    const track = synth({ view }).show(hand).hold(500).hide(600).show(hand).hold(500).track();
    const { hands, seen } = run(track, 5000);
    expect(seen.status).toEqual(["starting", "on", "lost", "on"]);
    hands.stop();
  });

  it("loops the track by default", () => {
    const seen: string[] = [];
    const hand = [{ at: centre(byLabel("Name")), pose: "point" as const }];
    const hands = startHands({
      driver: "fake",
      fakeTrack: synth({ view }).show(hand).hold(600).track(),
      root: fakeRoot(page),
      view: () => view,
      onTarget: (t) => seen.push(t ? t.label : "-"),
    });
    vi.advanceTimersByTime(6000);
    hands.stop();
    expect(seen.filter((s) => s === "Name").length).toBeGreaterThanOrEqual(3);
  });

  it("falls back to a built-in demo track", () => {
    const gestures = new Set<string>();
    const hands = startHands({
      driver: "fake",
      loop: false,
      root: fakeRoot(page),
      view: () => view,
      onGesture: (g) => gestures.add(g),
    });
    vi.advanceTimersByTime(20000);
    hands.stop();
    expect([...gestures].sort()).toEqual(["fist", "none", "palm", "point", "two-fists"]);
  });
});

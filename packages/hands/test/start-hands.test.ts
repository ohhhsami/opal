// startHands with the fake-hand driver, against a stand-in for the DOM.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handsAssetUrls, HANDS_ASSET_BASE } from "../src/assets.ts";
import { ADDRESS_SELECTOR, collectTargets, toHandTarget } from "../src/dom/targets.ts";
import { synth, synthFist, synthGrab } from "../src/fake/synth.ts";
import { handsDriverFromUrl } from "../src/flags.ts";
import { startHands } from "../src/start.ts";
import type { HandsStatus, HandTarget, TargetRect } from "../src/types.ts";
import { byLabel, centre, page, steps, view } from "./helpers.ts";

/** Just enough of an element for target collection. A stop keyed `ui:` is a plain control, with no address. */
function fakeElement(t: TargetRect, parent: Element | null = null): Element {
  const plain = t.ref.startsWith("ui:");
  const attrs: Record<string, string> = plain ? { "aria-label": t.label } : { "data-egg-ref": t.ref, "data-egg-kind": t.kind, "data-egg-label": t.label };
  const self = {
    tagName: plain ? (t.kind === "input" ? "INPUT" : "BUTTON") : "DIV",
    parentElement: parent,
    hasAttribute: (name: string) => name in attrs,
    // Every fake is a stop. Only those with a ref are addressed. None is set aside.
    closest(selector: string): Element | null {
      if (selector.startsWith("[inert]")) return null;
      for (let at: Element | null = self as unknown as Element; at; at = at.parentElement) {
        if (selector !== ADDRESS_SELECTOR || at.getAttribute("data-egg-ref")) return at;
      }
      return null;
    },
    getAttribute: (name: string) => attrs[name] ?? null,
    getBoundingClientRect: () => ({
      left: t.left,
      top: t.top,
      width: t.width,
      height: t.height,
      right: t.left + t.width,
      bottom: t.top + t.height,
    }),
  };
  return self as unknown as Element;
}

function fakeRoot(targets: TargetRect[]): ParentNode {
  const elements = targets.map((t) => fakeElement(t));
  return { querySelectorAll: () => elements } as unknown as ParentNode;
}

describe("target collection", () => {
  const name = byLabel("Name");
  const at = (ref: string, kind: string, label: string, left = 0, top = 0, width = 100, height = 40): TargetRect => ({ ref, kind, label, left, top, width, height });
  const rooted = (...elements: Element[]) => ({ querySelectorAll: () => elements }) as unknown as ParentNode;

  it("reads ref, kind, label and rect from data-egg attributes", () => {
    const found = collectTargets(fakeRoot(page), view);
    expect(found).toHaveLength(page.length);
    expect(found[3]).toMatchObject({ ref: name.ref, kind: "field", label: "Name", left: 400, top: 200, addressed: true });
    expect(found[3].element.getAttribute("data-egg-ref")).toBe(name.ref);
  });

  it("takes plain buttons and inputs too, named by their label and keyed by the element", () => {
    const root = fakeRoot(page);
    const found = collectTargets(root, view);
    expect(found[0]).toMatchObject({ kind: "button", label: "Back", addressed: false });
    expect(found[1]).toMatchObject({ kind: "input", label: "Search", addressed: false });
    expect(found[0].ref).not.toBe(found[2].ref);
    // The same element keeps its key, so the highlight stays on it from one look to the next.
    expect(collectTargets(root, view)[0].ref).toBe(found[0].ref);
  });

  it("skips targets with no size or outside the view", () => {
    const hidden = { ...name, ref: "hidden", width: 0 };
    const offscreen = { ...name, ref: "off", top: view.height + 50 };
    expect(collectTargets(fakeRoot([hidden, offscreen, byLabel("Status")]), view).map((t) => t.ref)).toEqual([byLabel("Status").ref]);
  });

  it("stops at the innermost: a card that holds buttons is not a stop, its buttons are", () => {
    const card = fakeElement(at("card:c1", "card", "Trip", 0, 0, 400, 300));
    const open = fakeElement(at("ui:open", "button", "Open", 20, 240), card);
    const share = fakeElement(at("ui:share", "button", "Share", 140, 240), card);
    const found = collectTargets(rooted(card, open, share), view);
    expect(found.map((t) => t.label)).toEqual(["Open", "Share"]);
    // A button inside a card speaks for the card: that is what the voice hears.
    expect(toHandTarget(found[0])).toMatchObject({ ref: "card:c1", kind: "card", label: "Trip", addressed: true, element: open });
  });

  it("lets a field stand for its one input, and a card for its one button", () => {
    const record = fakeElement(at("page:p/record:r", "record", "Order", 0, 0, 400, 300));
    const field = fakeElement(at("page:p/record:r/field:f", "field", "Total", 20, 20, 300, 40), record);
    const input = fakeElement(at("ui:in", "input", "", 120, 24, 190, 32), field);
    const bare = fakeElement(at("page:p/record:r/field:g", "field", "Status", 20, 80, 300, 40), record);
    const found = collectTargets(rooted(record, field, input, bare), view);
    expect(found.map((t) => t.label)).toEqual(["Total", "Status"]);
    expect(found[0]).toMatchObject({ ref: "page:p/record:r/field:f", width: 300, addressed: true });
  });

  it("says a plain button outside any card has no address", () => {
    const found = collectTargets(fakeRoot([byLabel("Back")]), view);
    expect(toHandTarget(found[0])).toMatchObject({ kind: "button", label: "Back", addressed: false });
  });

  it("skips targets set aside, faded out or covered by something else", () => {
    const [a, b, c, d] = page.slice(3, 7).map((t) => fakeElement(t));
    const topAt = new Map<Element, Element>([[a, a], [b, b], [c, c], [d, {} as Element]]);
    const live = (el: Element, over: Partial<Record<"inert" | "faded", boolean>> = {}) => Object.assign(el, {
      closest: () => (over.inert ? el : null),
      checkVisibility: () => !over.faded,
      contains: (other: Element) => other === el,
      ownerDocument: { elementFromPoint: () => topAt.get(el) },
    });
    live(a); live(b, { inert: true }); live(c, { faded: true }); live(d);
    const root = { querySelectorAll: () => [a, b, c, d] } as unknown as ParentNode;
    expect(collectTargets(root, view).map((t) => t.ref)).toEqual([page[3].ref]);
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

  function run(track: ReturnType<typeof synthFist>, ms: number) {
    const seen = {
      status: [] as HandsStatus[],
      targets: [] as (HandTarget | null)[],
      attach: [] as (string | null)[],
      gesture: [] as string[],
      lean: 0,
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
      onGesture: (g) => seen.gesture.push(g),
      onLean: () => {
        seen.lean++;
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

  it("steps to a field and reports that field, with its element", () => {
    const status = byLabel("Status");
    const { hands, seen } = run(synthFist({ view }, centre(byLabel("Name")), steps(centre(byLabel("Name")), 0, 1.5)), 5000);
    const target = seen.targets[seen.targets.length - 1]!;
    expect(target.ref).toBe(status.ref);
    expect(target.kind).toBe("field");
    expect(target.label).toBe("Status");
    expect(target.addressed).toBe(true);
    expect(target.element.getAttribute("data-egg-ref")).toBe(status.ref);
    expect(seen.attach).toEqual(["Name", "Status"]);
    expect(seen.lean).toBeGreaterThan(0);
    expect(seen.status).toEqual(["starting", "on"]);
    expect(seen.pointer).toEqual({ ...centre(status), visible: true });
    hands.stop();
  });

  it("replays in real time", () => {
    const track = synthFist({ view }, centre(byLabel("Name")), centre(byLabel("Status")));
    const { hands, seen } = run(track, 500);
    expect(seen.frames).toBeGreaterThan(10);
    expect(seen.frames).toBeLessThan(20);
    vi.advanceTimersByTime(5000);
    expect(seen.frames).toBe(track.frames.length);
    hands.stop();
  });

  it("stop() lets go of everything and ends in 'off'", () => {
    const { hands, seen } = run(synthFist({ view }, centre(byLabel("Name")), centre(byLabel("Name"))), 1000);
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

  it("passes the dragging fist on: what it took, how far it went, and letting go", () => {
    const took: (string | null)[] = [];
    const moved = { x: 0, y: 0 };
    let released = 0;
    const start = (track: ReturnType<typeof synthGrab>) => startHands({
      driver: "fake",
      fakeTrack: track,
      loop: false,
      root: fakeRoot(page),
      view: () => view,
      onGrab: (t) => took.push(t ? t.label : null),
      onPan: (dx, dy) => { moved.x += dx; moved.y += dy; },
      onRelease: () => { released++; },
    });
    const whole = start(synthGrab({ view }, { x: 1200, y: 600 }, { x: 900, y: 480 }));
    vi.advanceTimersByTime(5000);
    whole.stop();
    expect(took).toEqual([null]);
    expect(moved.x).toBeCloseTo(-300, 0);
    expect(moved.y).toBeCloseTo(-120, 0);
    expect(released).toBe(1);
    // Stopped mid-drag, it lets go.
    const cut = start(synthGrab({ view }, { x: 1200, y: 600 }, { x: 900, y: 480 }));
    vi.advanceTimersByTime(700);
    cut.stop();
    expect(released).toBe(2);
  });

  it("reports 'lost' when the hand leaves and 'on' when it returns", () => {
    const hand = [{ at: centre(byLabel("Name")), pose: "fist" as const }];
    const track = synth({ view }).show(hand).hold(500).hide(600).show(hand).hold(500).track();
    const { hands, seen } = run(track, 5000);
    expect(seen.status).toEqual(["starting", "on", "lost", "on"]);
    hands.stop();
  });

  it("loops the track by default", () => {
    const seen: string[] = [];
    const hand = [{ at: centre(byLabel("Name")), pose: "fist" as const, anchor: "palm" as const }];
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
    expect([...gestures].sort()).toEqual(["fist", "grab", "hover", "none", "two-fists"]);
  });
});

import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { FOV } from "../src/engine/constants.ts";
import { placeFresh, takeOver } from "../src/engine/fresh.ts";
import { layoutObjects } from "../src/engine/layout.ts";
import { makeEntry } from "../src/engine/panels.ts";
import { makePose } from "../src/engine/pose.ts";
import { panelMatrix } from "../src/engine/project.ts";
import { slotTarget } from "../src/engine/slots.ts";
import type { SlotContext, Target } from "../src/engine/slots.ts";
import { Stations } from "../src/engine/stations.ts";
import type { RoomObject, Slot } from "../src/types.ts";

const view = { w: 1280, h: 800, dpr: 2 };
const objects: RoomObject[] = [
  { id: "egg", kind: "egg", label: "Egg" },
  { id: "a", kind: "module", label: "A" },
  { id: "b", kind: "module", label: "B" },
  { id: "c", kind: "hatchling", label: "C" },
];

function settle(slot: Slot, w: number, h: number, level: SlotContext["level"] = "module") {
  const at = layoutObjects(objects);
  const station = new Stations().resolve(level, "a", (id) => at.get(id), 1);
  const camera = new PerspectiveCamera(FOV, view.w / view.h, 0.1, 90);
  camera.position.copy(station.pos);
  camera.quaternion.copy(station.quat);
  camera.updateMatrixWorld();
  const target: Target = { pose: makePose(), facing: false, left: 0, top: 0 };
  slotTarget(target, slot, w, h, { station, view, level, peeking: false, besideWidth: 0, offsetY: 0, focusWidth: 720, index: 0 });
  return { target, m: panelMatrix(target.pose, w, h, camera, view)! };
}

describe("sharp at rest", () => {
  for (const slot of ["focus", "peek", "stage"] as const) {
    it(`${slot} faces the camera at one texture px per screen px`, () => {
      const { target, m } = settle(slot, 641, 333);
      expect(target.facing).toBe(true);
      // Unit scale, no shear, no perspective: a plain translate.
      expect(m[0]).toBeCloseTo(1, 5);
      expect(m[5]).toBeCloseTo(1, 5);
      expect(m[1]).toBeCloseTo(0, 6);
      expect(m[4]).toBeCloseTo(0, 6);
      expect(m[3]).toBeCloseTo(0, 8);
      expect(m[7]).toBeCloseTo(0, 8);
      // And it lands where the shell says, on whole device pixels.
      expect(m[12]).toBeCloseTo(target.left, 3);
      expect(m[13]).toBeCloseTo(target.top, 3);
      expect(Number.isInteger(target.left * view.dpr)).toBe(true);
      expect(Number.isInteger(target.top * view.dpr)).toBe(true);
    });
  }

  it("side panels are in perspective and dimmed", () => {
    const { target, m } = settle("right", 480, 300, "page");
    expect(target.facing).toBe(false);
    expect(Math.abs(m[3]!)).toBeGreaterThan(1e-5);
    expect(target.pose.dim).toBeGreaterThan(0);
  });

  it("a panel past the side is further along the row, and unseen", () => {
    const side = settle("right", 480, 300, "page").target.pose;
    const far = settle("far-right", 480, 300, "page").target.pose;
    expect(far.pos.x).toBeGreaterThan(side.pos.x + 1);
    expect(far.quat.dot(side.quat)).toBeCloseTo(1, 6);
    expect(far.opacity).toBe(0);
    expect(settle("far-left", 480, 300, "page").target.pose.pos.x).toBeLessThan(settle("left", 480, 300, "page").target.pose.pos.x - 1);
  });

  it("the room's focus panel sits at the bottom", () => {
    const { target } = settle("focus", 460, 68, "room");
    expect(target.top + 68).toBeCloseTo(view.h - 40, 0);
  });
});

describe("space model", () => {
  it("nothing stands behind the egg", () => {
    const at = layoutObjects(objects);
    expect(at.get("egg")!.x).toBe(0);
    // A hatchling is not placed here: it moves about, and the room's life says where it is.
    expect(at.has("c")).toBe(false);
    for (const id of ["a", "b"]) expect(Math.abs(at.get(id)!.x)).toBeGreaterThan(0.8);
  });

  it("deeper levels are further into the room, siblings are side by side", () => {
    const at = layoutObjects(objects);
    const s = new Stations();
    const room = s.resolve("room", "", () => undefined, 0).pos.clone();
    const mod = s.resolve("module", "a", (id) => at.get(id), 0).pos.clone();
    const page = s.resolve("page", "p1", () => undefined, 1).pos.clone();
    const next = s.resolve("page", "p2", () => undefined, 1).pos.clone();
    const record = s.resolve("record", "r", () => undefined, 0).pos.clone();
    expect(mod.z).toBeLessThan(room.z);
    expect(page.z).toBeLessThan(mod.z);
    expect(next.x).toBeGreaterThan(page.x);
    expect(next.z).toBeCloseTo(page.z);
    // Peeking a record leaves the camera where it is.
    expect(record.distanceTo(next)).toBeCloseTo(0);
    // Going back to a page returns to the same place.
    expect(s.resolve("page", "p1", () => undefined, 1).pos.distanceTo(page)).toBeCloseTo(0);
  });
});

describe("where a new panel starts", () => {
  const at = layoutObjects(objects);
  const station = new Stations().resolve("page", "a", (id) => at.get(id), 1);
  const c: SlotContext = { station, view, level: "page", peeking: false, besideWidth: 0, offsetY: 0, focusWidth: 720, index: 0 };
  const el = { offsetWidth: 480, offsetHeight: 300 } as HTMLElement;
  const rest = (slot: Slot) => slotTarget({ pose: makePose(), facing: false, left: 0, top: 0 }, slot, 480, 300, c).pose;

  it("told a side, it starts past that side's panel, unseen", () => {
    const p = makeEntry("page:b", el, { slot: "right", from: "right" });
    placeFresh(p, "right", c);
    expect(p.cur.pos.distanceTo(rest("far-right").pos)).toBeCloseTo(0, 6);
    expect(p.cur.opacity).toBe(0);
    // The page in front can come in from a side too, when the row jumps.
    const front = makeEntry("page:c", el, { slot: "focus", from: "left" });
    placeFresh(front, "focus", c);
    expect(front.cur.pos.x).toBeLessThan(rest("left").pos.x);
  });

  it("beside the page, it starts a little to the right at the same height, unseen", () => {
    const p = makeEntry("record:r", el, { slot: "beside" });
    placeFresh(p, "beside", c);
    const to = rest("beside");
    expect(p.cur.pos.x).toBeGreaterThan(to.pos.x);
    expect(p.cur.pos.y).toBeCloseTo(to.pos.y, 6);
    expect(p.cur.scale).toBeCloseTo(to.scale, 9);
    expect(p.cur.opacity).toBe(0);
  });

  it("untold, it unfolds from where the station's panels fold to", () => {
    const p = makeEntry("page:a", el, { slot: "focus" });
    placeFresh(p, "focus", c);
    expect(p.cur.pos.distanceTo(station.origin)).toBeCloseTo(0, 6);
  });

  it("an element given another panel in the same slot stays where it was", () => {
    const pose = rest("beside");
    const p = makeEntry("record:s", el, { slot: "beside" });
    expect(takeOver(p, "beside", { slot: "peek", pose })).toBe(false);
    expect(takeOver(p, "beside", undefined)).toBe(false);
    expect(takeOver(p, "beside", { slot: "beside", pose })).toBe(true);
    expect(p.cur.pos.distanceTo(pose.pos)).toBe(0);
    expect(p.cur.opacity).toBe(1);
    expect(p.fresh).toBe(false);
  });
});

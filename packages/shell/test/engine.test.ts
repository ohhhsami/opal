import { PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { FOV } from "../src/engine/constants.ts";
import { layoutObjects } from "../src/engine/layout.ts";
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

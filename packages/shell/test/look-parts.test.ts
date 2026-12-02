import { clampLook } from "@egg/schema/creature-look";
import { describe, expect, it } from "vitest";
import { Vector3 } from "three/webgpu";
import { cardOf } from "../src/scene/objects/looks/card.ts";
import { building, geometryOf } from "../src/scene/objects/looks/build.ts";
import { cubes } from "../src/scene/objects/looks/voxels.ts";

const one = (flat: object) => clampLook({ style: "outline", flats: [flat] }).flats[0]!;

describe("the experimental parts, as meshes", () => {
  it("builds only the outside faces of a picture in cubes, and every corner's way out points to empty space", () => {
    const b = building();
    cubes(b, [1, 1], { layers: [["xx"], ["xx"]] }, "#ff0000", { x: 0, y: 0, z: 0, turn: 0, scale: 1, copy: 0 });
    // A 2 by 1 by 2 block: 4 cubes, 16 outside faces of 24.
    expect(b.index.length / 6).toBe(16);
    const g = geometryOf(b);
    const hull = g.getAttribute("hull");
    const position = g.getAttribute("position");
    for (let i = 0; i < hull.count; i++) {
      const out = new Vector3().fromBufferAttribute(hull, i);
      const at = new Vector3().fromBufferAttribute(position, i);
      expect(out.length()).toBeGreaterThan(0);
      // Out is away from the middle of the block.
      expect(out.dot(at)).toBeGreaterThan(0);
    }
  });

  it("draws every picture of a sprite, each knowing which it is", () => {
    const g = cardOf(one({ shape: "pixels", rows: ["x"], frames: [["xx"], ["x"]], fps: 2 }), new Vector3());
    const frames = new Set(Array.from(g.getAttribute("frame").array as Float32Array));
    expect([...frames].sort()).toEqual([0, 1, 2]);
  });

  it("marks a plain card as shown in every picture", () => {
    const g = cardOf(one({ shape: "disc", marks: [{ shape: "disc" }] }), new Vector3());
    expect(new Set(Array.from(g.getAttribute("frame").array as Float32Array))).toEqual(new Set([-1]));
  });

  it("widens what must be in view for a part that tumbles", () => {
    const still = cardOf(one({ shape: "box", size: [0.4, 0.1] }), new Vector3());
    const tumbling = cardOf(one({ shape: "box", size: [0.4, 0.1], tumble: [0.5, 0, 0] }), new Vector3());
    expect(tumbling.boundingSphere!.radius).toBeGreaterThanOrEqual(still.boundingSphere!.radius);
    expect(tumbling.boundingSphere!.center.length()).toBe(0);
  });
});

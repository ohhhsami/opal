import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { ARRIVAL_S, BEATS, BUS } from "../src/engine/arrival.ts";
import { Engine } from "../src/engine/engine.ts";

function room(aspect = 1.6, reduced = false) {
  const engine = new Engine("canvas", reduced);
  engine.setViewport(800 * aspect, 800, 1);
  engine.setLook([{ id: "pip", kind: "hatchling", label: "Pip" }], "#4666dd", false);
  engine.navigate("room", "room", 0);
  return engine;
}

const arrival = { kind: "arrival", object: "pip", key: "bus1", firstBus: true } as const;

describe("the first helper", () => {
  it.each([1.78, 1.25, 0.7])("frames the bus and the door at aspect %s and glides back to Home", aspect => {
    const e = room(aspect);
    e.startMoment(arrival, 0);
    for (let t = 0; t <= BEATS.in * 1000; t += 20) e.update(t);
    const { x, z } = e.arrivals.bus()!.frame;
    const project = (dx: number, y: number) => new Vector3(x + dx, y, z + BUS.depth / 2).project(e.camera);
    const left = project(-BUS.length / 2, 0);
    const right = project(BUS.length / 2, BUS.height);
    expect(left.x).toBeGreaterThan(-1);
    expect(right.x).toBeLessThan(1);
    expect(right.x - left.x).toBeGreaterThan(1);
    expect(project(BUS.door.x, 0).y).toBeGreaterThan(-0.85);
    expect(right.y).toBeLessThan(0.9);
    expect(e.snapshot.firstBus).toBe(true);
    let previous = e.camera.position.z;
    for (let t = BEATS.in; t < ARRIVAL_S + 0.05; t += 1 / 60) {
      e.update(t * 1000);
      expect(e.camera.position.z).toBeGreaterThanOrEqual(previous - 1e-6);
      expect(e.camera.position.z - previous).toBeLessThan(0.15);
      previous = e.camera.position.z;
    }
    expect(e.snapshot.firstBus).toBe(false);
    expect(e.camera.position.distanceTo(e.station.pos)).toBeLessThan(1e-6);
    expect(e.camera.quaternion.angleTo(e.station.quat)).toBeLessThan(1e-6);
    expect(e.arrivals.busy).toBe(false);
  });

  it("keeps the first rider aboard across a long render stall", () => {
    const e = room();
    e.startMoment(arrival, 0);
    e.update(5000);
    expect(e.arrivals.firstBus()!.seconds).toBeCloseTo(0.1);
    expect(e.arrivalOf("pip")!.aboard).toBe(1);
  });

  it("releases the rider and the camera if reduced motion is switched on mid-ride", () => {
    const e = room();
    e.startMoment(arrival, 0);
    e.update(50);
    expect(e.living.held.has("pip")).toBe(true);
    e.reduced = true;
    e.update(100);
    expect(e.living.held.size).toBe(0);
    expect(e.arrivals.busy).toBe(false);
    expect(e.snapshot.firstBus).toBe(false);
  });

  it("gives navigation the camera immediately and does not resume the close-up", () => {
    const e = room();
    e.startMoment(arrival, 0);
    e.update(1000);
    e.navigate("page", "notes", 1000);
    e.update(1500);
    expect(e.snapshot.firstBus).toBe(false);
    e.navigate("room", "room", 1500);
    e.update(2200);
    expect(e.arrivals.busy).toBe(true);
    expect(e.camera.position.distanceTo(e.station.pos)).toBeLessThan(1e-6);
  });

  it("leaves later rides wide and skips the whole ride with reduced motion", () => {
    for (const reduced of [false, true]) {
      const e = room(1.6, reduced);
      e.startMoment({ ...arrival, firstBus: reduced }, 0);
      e.update(1600);
      expect(e.arrivals.busy).toBe(!reduced);
      expect(e.camera.position.distanceTo(e.station.pos)).toBeLessThan(1e-6);
    }
  });
});

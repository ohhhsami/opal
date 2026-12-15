import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BUS, FIRST_BEATS, offs, visitS } from "../src/engine/arrival.ts";
import { Engine } from "../src/engine/engine.ts";
import { FIRST_BUS_REVEAL } from "../src/engine/first-bus.ts";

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
    e.update(0);
    const start = e.arrivals.bus()!.frame;
    for (const y of [0, BUS.height]) for (const z of [-BUS.depth / 2, BUS.depth / 2]) {
      expect(new Vector3(start.x + BUS.length / 2, y, start.z + z).project(e.camera).x).toBeLessThan(-1);
    }
    const close = e.camera.position.clone();
    for (let t = 20; t < FIRST_BUS_REVEAL * 1000; t += 20) e.update(t);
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
    expect(e.camera.position.distanceTo(close)).toBeLessThan(1e-6);
    expect(e.arrivalOf("pip")).not.toBeNull();
    let previous = e.camera.position.z;
    for (let t = FIRST_BUS_REVEAL; t < visitS([0], true) + 0.05; t += 1 / 60) {
      e.update(t * 1000);
      expect(e.camera.position.z).toBeGreaterThanOrEqual(previous - 1e-6);
      expect(e.camera.position.z - previous).toBeLessThan(0.15);
      previous = e.camera.position.z;
    }
    expect(e.camera.position.distanceTo(e.station.pos)).toBeLessThan(1e-6);
    expect(e.camera.quaternion.angleTo(e.station.quat)).toBeLessThan(1e-6);
    expect(e.snapshot.firstBus).toBe(true);
  });

  it("keeps the first shot through a full group while their exits stay staggered", () => {
    const e = room();
    const riders = ["pip", "robot", "cactus", "fox", "alien"];
    e.setLook(riders.map(id => ({ id, kind: "hatchling", label: id })), "#4666dd", false);
    for (const id of riders) e.startMoment({ ...arrival, object: id }, 0);
    const exits = offs(riders.map(() => 0), true);
    for (let t = 0; t <= exits.at(-1)! + FIRST_BEATS.step + 0.1; t += 0.01) {
      e.update(t * 1000);
      expect(e.snapshot.firstBus).toBe(true);
      expect(e.arrivals.guests()).toBeNull();
      for (const [k, id] of riders.entries()) {
        const land = exits[k]! + FIRST_BEATS.step;
        expect(e.arrivalOf(id) === null).toBe(t >= land);
      }
    }
  });

  it("fills the first bus with four guests that walk both ways and fade off the floor", () => {
    const e = room();
    e.startMoment(arrival, 0);
    const asks = [0, 0, 0, 0, 0];
    const exit = offs(asks, true);
    const landed = exit.at(-1)! + FIRST_BEATS.step;
    for (let t = 0; t < landed + 1; t += 0.01) e.update(t * 1000);
    const guests = e.arrivals.guests()!.frames;
    expect(guests).toHaveLength(4);
    expect(guests.every(guest => guest.landed)).toBe(true);
    expect(guests.map(guest => Math.sign(guest.heading))).toEqual([-1, 1, -1, 1]);
    expect(guests[0]!.opacity).toBe(0);
    expect(guests[3]!.opacity).toBe(1);
    expect([...e.living.life.bodies.keys()]).toEqual(["pip"]);
    for (let t = landed + 1; t <= visitS(asks, true) + 0.05; t += 0.01) e.update(t * 1000);
    expect(e.arrivals.guests()).toBeNull();
    expect(e.snapshot.firstBus).toBe(false);

    e.startMoment({ ...arrival, key: "bus2", firstBus: false }, 9000);
    e.update(9500);
    expect(e.arrivals.guests()).toBeNull();
  });

  it("keeps the first rider aboard across a long render stall", () => {
    const e = room();
    e.startMoment(arrival, 0);
    e.update(5000);
    expect(e.arrivals.firstBus()!.seconds).toBeCloseTo(0.1);
    expect(e.arrivalOf("pip")!.aboard).toBe(1);
  });

  it("holds the bus and its riders offscreen until the renderer is ready", () => {
    const e = room();
    e.arrivals.firstBusReady = false;
    e.startMoment(arrival, 0);
    e.update(4000);
    expect(e.arrivals.waitingForAssets).toBe(true);
    expect(e.arrivals.bus()).toBeNull();
    expect(e.arrivalOf("pip")?.grow).toBe(0);
    expect(e.snapshot.firstBus).toBeFalsy();
    e.markFirstBusReady();
    expect(e.snapshot.firstBusReady).toBe(true);
    e.update(4016);
    expect(e.arrivals.firstBus()?.seconds).toBeCloseTo(0.016);
    expect(e.snapshot.firstBus).toBe(true);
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

  it("keeps the close-up through navigation", () => {
    const e = room();
    e.startMoment(arrival, 0);
    e.update(1000);
    e.navigate("page", "notes", 1000);
    e.update(1500);
    expect(e.snapshot.firstBus).toBe(true);
    e.navigate("room", "room", 1500);
    e.update(2200);
    expect(e.arrivals.busy).toBe(true);
    expect(e.camera.position.distanceTo(e.station.pos)).toBeGreaterThan(1);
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

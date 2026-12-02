import { describe, expect, it } from "vitest";
import { ARRIVAL_S, BEATS, BUS, busAt, doorSpot, joins, leaves, offs, riderAt, ridersFor, visitS } from "../src/engine/arrival.ts";
import type { Visit } from "../src/engine/arrival.ts";
import { Arrivals } from "../src/engine/arrivals.ts";
import { rowOf, stopFor, wayIn } from "../src/engine/back-row.ts";
import { Living } from "../src/engine/living.ts";
import type { RoomObject } from "../src/types.ts";

const visit = (asks: number[]): Visit => ({ key: "v", stop: { x: -0.6, z: -6.5 }, from: 9, to: 10, asks });
const hatchling = (id: string, more: Partial<RoomObject> = {}): RoomObject => ({ id, kind: "hatchling", label: "", ...more });
const CAM = { x: 0, y: 2.15, z: 8.1 };

describe("the bus's arrival", () => {
  it("drives in from out of sight, stops, and drives off out of sight, its wheels turning with the floor covered", () => {
    const v = visit([0]);
    expect(busAt(0, v).x).toBeCloseTo(v.stop.x - v.from, 5);
    expect(busAt(BEATS.in, v).x).toBeCloseTo(v.stop.x, 5);
    expect(busAt(leaves(v.asks), v).x).toBeCloseTo(v.stop.x, 5);
    expect(busAt(visitS(v.asks) - 1e-6, v).x).toBeCloseTo(v.stop.x + v.to, 3);
    expect(busAt(visitS(v.asks), v).shown).toBe(false);
    expect(ARRIVAL_S).toBeGreaterThan(5);
    expect(ARRIVAL_S).toBeLessThanOrEqual(6);
    let last = busAt(0, v);
    for (let s = 0.01; s < visitS(v.asks); s += 0.01) {
      const f = busAt(s, v);
      // It only ever goes forward, and never jumps.
      expect(f.x).toBeGreaterThanOrEqual(last.x - 1e-9);
      expect(f.x - last.x).toBeLessThan(0.12);
      expect(f.spin - last.spin).toBeCloseTo((f.x - last.x) / BUS.wheel, 6);
      // A settle, not a bounce: a small dip of the nose, and nothing else moves it.
      expect(Math.abs(f.pitch)).toBeLessThan(0.02);
      expect(Math.abs(f.pitch - last.pitch)).toBeLessThan(0.004);
      expect(f.z).toBe(v.stop.z);
      last = f;
    }
    // Stopped, it has settled.
    expect(Math.abs(busAt(BEATS.in + 1.2, v).pitch)).toBeLessThan(0.001);
  });

  it("opens its door only when it has stopped, and has shut it before it leaves", () => {
    const v = visit([0]);
    const off = offs(v.asks)[0]!;
    for (let s = 0; s < visitS(v.asks); s += 0.01) {
      const moving = s < BEATS.in || s > leaves(v.asks);
      if (moving) expect(busAt(s, v).door).toBeLessThan(1e-6);
    }
    expect(off).toBeCloseTo(BEATS.in + BEATS.door, 6);
    expect(busAt(off, v).door).toBeCloseTo(1, 5);
    expect(busAt(off + BEATS.step, v).door).toBeCloseTo(1, 5);
  });

  it("has the newcomer aboard at its door, then steps it down onto the floor in front of it, and never jumps it", () => {
    const v = visit([0]);
    const off = offs(v.asks)[0]!;
    const riding = riderAt(1, v, 0);
    expect(riding.x).toBeCloseTo(busAt(1, v).x + BUS.door.x, 6);
    expect(riding.y).toBe(BUS.floor);
    expect(riding.aboard).toBe(1);
    expect(riding.grow).toBe(1);
    expect(riding.landed).toBe(false);
    const down = riderAt(off + BEATS.step, v, 0);
    expect(down.landed).toBe(true);
    expect(down.y).toBeCloseTo(0, 6);
    expect(down.aboard).toBeCloseTo(0, 6);
    expect(down.x).toBeCloseTo(doorSpot(v).x, 6);
    expect(down.z).toBeCloseTo(doorSpot(v).z, 6);
    let last = riderAt(BEATS.in, v, 0);
    for (let s = BEATS.in; s <= off + BEATS.step; s += 0.01) {
      const f = riderAt(s, v, 0);
      expect(Math.hypot(f.x - last.x, f.y - last.y, f.z - last.z)).toBeLessThan(0.05);
      expect(f.walked).toBeGreaterThanOrEqual(last.walked);
      last = f;
    }
  });

  it("brings six at once on one bus: they step off in turn, none overlapping at the door, and it waits for the last", () => {
    const v = visit([0, 0, 0, 0, 0, 0]);
    const all = offs(v.asks);
    expect(all).toHaveLength(6);
    for (let k = 1; k < all.length; k++) expect(all[k]! - all[k - 1]!).toBeGreaterThanOrEqual(BEATS.step);
    expect(leaves(v.asks)).toBeGreaterThan(all[5]! + BEATS.step);
    for (let s = 0; s < visitS(v.asks); s += 0.02) {
      const bus = busAt(s, v);
      // Stopped from the first step down to the last.
      if (s >= all[0]! && s <= all[5]! + BEATS.step) expect(bus.x).toBeCloseTo(v.stop.x, 6);
      const aboard = v.asks.map((_, k) => riderAt(s, v, k)).filter((f) => !f.landed);
      // Open for whoever is in the doorway.
      for (const f of aboard) if (f.aboard < 1) expect(bus.door).toBeGreaterThan(0.9);
      for (const a of aboard) for (const b of aboard) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.4);
      // At most one in the doorway at a time.
      expect(aboard.filter((f) => f.z > v.stop.z + BUS.aisle + 0.01).length).toBeLessThanOrEqual(1);
    }
  });

  it("lets one asked for while it stands there off the same bus, and only one asked for as it pulls away waits for the next", () => {
    const living = new Living();
    const a = new Arrivals();
    const place = () => ({ stop: { x: -0.6, z: -6.5 }, from: 9, to: 10 });
    a.ask("one", "k1", 0, place);
    const first = visitS([0]);
    // While it stands with its door open: the same bus, and it stays for it.
    a.ask("two", "k2", 3, place);
    a.step(3, living);
    expect(a.bus()!.key).toBe("k1");
    expect(joins([0], 3)).toBe(true);
    a.step(first - 0.5, living);
    expect(a.bus()!.frame.x).toBeGreaterThanOrEqual(-0.6);
    expect(a.of("two")).toBeNull();
    // One already coming is not asked for twice.
    a.ask("two", "again", first - 0.5, place);
    // As it pulls away: the next bus, once this one has gone.
    const going = leaves([0, 3]) + 0.3;
    a.ask("three", "k3", going, place);
    a.step(going, living);
    expect(a.bus()!.key).toBe("k1");
    expect(a.of("three")!.grow).toBe(0);
    a.step(visitS([0, 3]) + 0.5, living);
    expect(a.bus()!.key).toBe("k3");
    expect(a.of("three")!.grow).toBe(1);
    a.step(visitS([0, 3]) + visitS([0]) + 0.1, living);
    expect(a.bus()).toBeNull();
    expect(a.busy).toBe(false);
  });

  it("has different riders each visit, the same for the same visit", () => {
    const one = ridersFor("h_prices:1", 5, 120);
    expect(one).toHaveLength(5);
    expect(new Set(one).size).toBe(5);
    for (const i of one) { expect(Number.isInteger(i)).toBe(true); expect(i).toBeGreaterThanOrEqual(0); expect(i).toBeLessThan(120); }
    expect(ridersFor("h_prices:1", 5, 120)).toEqual(one);
    expect(ridersFor("h_prices:2", 5, 120)).not.toEqual(one);
    // A library smaller than the bus fills what it can.
    expect(ridersFor("x", 5, 3).sort()).toEqual([0, 1, 2]);
  });
});

describe("where the bus stops and the way in from it", () => {
  const living = () => {
    const l = new Living();
    l.life.setReach(2.6);
    return l;
  };

  it("stops far behind the back row, never behind a board, with one board and with a full row", () => {
    for (const fill of [{ tv: 0, work: 0 }, { tv: 6, work: 2 }, { tv: 2, work: 5 }]) {
      const l = living();
      const at = new Map();
      l.sync([hatchling("a"), ...Array.from({ length: fill.tv }, (_, i) => hatchling(`t${i}`, { computer: true })), ...Array.from({ length: fill.work }, (_, i) => hatchling(`w${i}`, { busy: true }))], at);
      const layout = l.life.layout;
      const cam = { ...CAM, x: layout.view.cx, z: CAM.z + (layout.view.zoom - 1) * 9 };
      const { stop, from, to } = stopFor(layout, cam, 1.6);
      const row = rowOf(layout);
      expect(stop.z).toBeLessThan(row.back - 3);
      // Seen from the camera, its nose is left of every board's left edge.
      const nose = { x: stop.x + BUS.length / 2, z: stop.z + BUS.depth / 2 };
      for (const b of layout.boards) {
        const edge = b.x - b.w / 2;
        const seen = cam.x + (edge - cam.x) * ((cam.z - nose.z) / (cam.z - b.z));
        expect(nose.x).toBeLessThan(seen);
        expect(nose.x).toBeLessThan(edge);
      }
      expect(from).toBeGreaterThan(BUS.length);
      expect(to).toBeGreaterThan(BUS.length);
    }
  });

  it("walks from the bus door to the board round the furniture, never through it and never jumping", () => {
    for (const fill of [{ tv: 0 }, { tv: 5 }]) {
      const l = living();
      const at = new Map();
      const others = [hatchling("a"), hatchling("b"), ...Array.from({ length: fill.tv }, (_, i) => hatchling(`t${i}`, { computer: true }))];
      l.sync([...others, hatchling("new", { busy: true })], at);
      const { stop } = stopFor(l.life.layout, CAM, 1.6);
      const door = doorSpot({ key: "", stop, from: 9, to: 9, asks: [0] });
      l.held.set("new", door);
      for (let i = 0; i < 30; i++) l.step(1 / 60, false, at);
      const b = l.life.bodies.get("new")!;
      expect(b.x).toBeCloseTo(door.x, 6);
      expect(b.z).toBeCloseTo(door.z, 6);
      l.letGo("new");
      const row = rowOf(l.life.layout);
      let last = { x: b.x, z: b.z };
      let reached = false;
      for (let i = 0; i < 60 * 30 && !reached; i++) {
        l.step(1 / 60, false, at);
        expect(Math.hypot(b.x - last.x, b.z - last.z)).toBeLessThan(0.06);
        // Inside the row it is in a gap, clear of everything that stands there.
        if (l.led.has("new") && b.z > row.back + 0.3 && b.z < row.front - 0.05) for (const block of row.blocks) expect(b.x < block.x0 || b.x > block.x1).toBe(true);
        last = { x: b.x, z: b.z };
        reached = b.working;
      }
      expect(reached).toBe(true);
      expect(l.led.size).toBe(0);
      expect(b.mode).toBe("work");
    }
  });

  it("walks one with nothing to do into the pen and leaves it to the pen's life, without a jump", () => {
    const l = living();
    const at = new Map();
    l.sync([hatchling("a"), hatchling("b"), hatchling("new")], at);
    const { stop } = stopFor(l.life.layout, CAM, 1.6);
    l.held.set("new", doorSpot({ key: "", stop, from: 9, to: 9, asks: [0] }));
    l.step(1 / 60, false, at);
    const b = l.life.bodies.get("new")!;
    expect(b.mode).toBe("led");
    l.letGo("new");
    let last = { x: b.x, z: b.z };
    for (let i = 0; i < 60 * 40; i++) {
      l.step(1 / 60, false, at);
      expect(Math.hypot(b.x - last.x, b.z - last.z)).toBeLessThan(0.3);
      if (l.led.has("new")) expect(Math.hypot(b.x - last.x, b.z - last.z)).toBeLessThan(0.06);
      // Nobody takes it into a game while it is on its way.
      if (l.led.has("new")) expect(b.mode).toBe("led");
      last = { x: b.x, z: b.z };
    }
    expect(l.led.size).toBe(0);
    expect(b.mode).not.toBe("led");
    const pen = l.life.areas.pen;
    expect(Math.abs(b.x - pen.x)).toBeLessThanOrEqual(pen.rx + 0.01);
    expect(Math.abs(b.z - pen.z)).toBeLessThanOrEqual(pen.rz + 0.01);
  });

  it("lets six off one bus, each walking off as it lands, none on top of another", () => {
    const l = living();
    const at = new Map();
    const ids = ["n0", "n1", "n2", "n3", "n4", "n5"];
    l.sync([hatchling("a"), ...ids.map((id, i) => hatchling(id, { busy: i < 3 }))], at);
    const a = new Arrivals();
    for (const id of ids) a.ask(id, "six", 0, () => stopFor(l.life.layout, CAM, 1.6));
    const end = visitS([0, 0, 0, 0, 0, 0]);
    let offBus = 0;
    for (let t = 0; t < end + 12; t += 1 / 60) {
      a.step(t, l);
      l.step(1 / 60, false, at);
      const here = ids.filter((id) => a.of(id) === null);
      offBus = Math.max(offBus, here.length);
      // Those walking in, and those still aboard, each have their own floor.
      const out = ids.filter((id) => l.led.has(id) || l.held.has(id)).map((id) => l.life.bodies.get(id)!);
      for (const p of out) for (const q of out) if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeGreaterThan(0.3);
    }
    expect(offBus).toBe(6);
    expect(a.busy).toBe(false);
    expect(l.led.size).toBe(0);
    expect(l.held.size).toBe(0);
  });

  it("finds the way round: nothing to round in front, through a gap from behind, onto the bean bags from behind", () => {
    const row = { back: -2.3, front: -0.5, blocks: [{ x0: -2.6, x1: -1.2, soft: true }, { x0: -0.4, x1: 0.4 }, { x0: 0.9, x1: 2.6 }] };
    expect(wayIn({ x: 0, z: 0 }, { x: 1, z: 1 }, row)).toEqual([]);
    const way = wayIn({ x: 0.2, z: -5.6 }, { x: 1.2, z: -0.66 }, row);
    expect(way).toHaveLength(2);
    expect(way[0]!.z).toBe(row.back);
    expect(way[1]!.z).toBe(row.front);
    expect(way[0]!.x).toBeGreaterThan(0.4);
    expect(way[0]!.x).toBeLessThan(0.9);
    expect(way[1]!.x).toBe(way[0]!.x);
    expect(wayIn({ x: 0.2, z: -5.6 }, { x: -2, z: -1 }, row)).toEqual([{ x: -2, z: row.back }]);
    // With no gap between, it goes round the end.
    const shut = { ...row, blocks: [{ x0: -3, x1: 2.6 }] };
    expect(wayIn({ x: 0.2, z: -5.6 }, { x: 1.2, z: -0.66 }, shut)[0]!.x).toBeGreaterThan(2.6);
  });
});

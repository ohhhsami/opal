import { describe, expect, it } from "vitest";
import { areasFor, BAG, bagsOf, inPen, penFloor, TILE } from "../src/life/areas.ts";
import { arrange, workSpot } from "../src/life/layout.ts";
import { Life } from "../src/life/life.ts";
import type { Resident } from "../src/life/life.ts";
import { nappers } from "../src/life/naps.ts";
import { SEAT } from "../src/scene/objects/beanBag.ts";
import { apart, BODY } from "../src/life/steer.ts";
import type { Mover } from "../src/life/steer.ts";

const run = (life: Life, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 30; i++) {
    life.step(1 / 30);
    each?.();
  }
};
const four: Resident[] = ["a", "b", "c", "d"].map((id) => ({ id, want: "play" }));
/** On the pen's rectangle of floor, or within `slack` of it. */
const inside = (life: Life, x: number, z: number, slack = 0.05) => Math.abs(x - life.areas.pen.x) <= life.areas.pen.rx + slack && Math.abs(z - life.areas.pen.z) <= life.areas.pen.rz + slack;

describe("the hatchlings' life in the room", () => {
  it("keeps the areas apart and inside what can be seen", () => {
    for (const reach of [1.9, 2.6, 3.6]) {
      const a = areasFor(reach);
      expect(a.nest.x - a.nest.r).toBeGreaterThanOrEqual(-reach - 0.01);
      expect(a.nest.x + a.nest.r).toBeLessThan(a.board.x - a.board.w / 2);
      expect(a.board.x + a.board.w / 2).toBeLessThanOrEqual(reach + 0.01);
      expect(a.pen.rx).toBeGreaterThan(1);
      // The bean bags lie behind the pen, clear of its tiles.
      const floor = penFloor(a);
      for (const bag of bagsOf(a.nest)) expect(bag.z + BAG.r).toBeLessThan(floor.z - floor.d / 2);
    }
  });

  it("lays the pen as a rectangle of whole tiles, and keeps a point inside it by its sides", () => {
    for (const reach of [1.9, 2.2, 2.6, 2.9, 3.6]) {
      const a = areasFor(reach);
      const floor = penFloor(a);
      for (const side of [floor.w, floor.d]) expect(Math.abs(side / TILE - Math.round(side / TILE))).toBeLessThan(1e-6);
      expect(floor.w / 2).toBeGreaterThan(a.pen.rx);
      // The pad lies square on the tiles, inside the pen.
      expect(Math.abs(a.pad.x - a.pen.x) + a.pad.r).toBeLessThan(a.pen.rx);
      expect(Math.abs(a.pad.z - a.pen.z) + a.pad.r).toBeLessThan(a.pen.rz);
    }
    const a = areasFor(2.6);
    // A corner is as much the pen as its middle: a point there stays, and one past two sides comes back to the corner.
    const corner = { x: a.pen.x + a.pen.rx - 0.15, z: a.pen.z + a.pen.rz - 0.15 };
    expect(inPen(a, corner.x, corner.z)).toEqual(corner);
    expect(inPen(a, 9, 9)).toEqual(corner);
    expect(inPen(a, 0.2, -9).x).toBe(0.2);
    expect(inPen(a, 0.2, -9).z).toBeCloseTo(a.pen.z - a.pen.rz + 0.15);
  });

  it("slides one pressed against a side along it, and one in a corner out along a side", () => {
    const a = areasFor(2.6);
    const body = (id: string, x: number, z: number, mode: string): Mover => ({ id, x, z, tx: x, tz: z, asleep: 0, other: null, mode, there: mode !== "wander" });
    // Against the right side, pushed straight at it by one who holds its place.
    const side = body("s", a.pen.x + a.pen.rx - 0.05, a.pen.z + 0.3, "wander");
    const holds = body("h", side.x - 0.3, side.z, "catch");
    apart([holds, side], a);
    expect(side.x).toBeCloseTo(a.pen.x + a.pen.rx - 0.05);
    expect(Math.hypot(side.x - holds.x, side.z - holds.z)).toBeGreaterThan(BODY * 2 - 0.01);
    expect(holds.x).toBe(side.x - 0.3);
    // In the front right corner, pushed into it.
    const cornered = body("c", a.pen.x + a.pen.rx - 0.05, a.pen.z + a.pen.rz - 0.05, "wander");
    const other = body("o", cornered.x - 0.2, cornered.z - 0.2, "catch");
    apart([other, cornered], a);
    expect(Math.hypot(cornered.x - other.x, cornered.z - other.z)).toBeGreaterThan(BODY * 2 - 0.01);
    expect(Math.abs(cornered.x - a.pen.x)).toBeLessThanOrEqual(a.pen.rx - 0.05 + 1e-9);
    expect(Math.abs(cornered.z - a.pen.z)).toBeLessThanOrEqual(a.pen.rz - 0.05 + 1e-9);
  });

  it("plays in the pen: everyone moves, nobody leaves it but to nap, and the ball stays in", () => {
    const life = new Life(3);
    life.sync(four);
    life.play("catch", 1e6);
    const moved = new Map(four.map((r) => [r.id, 0]));
    const last = new Map(four.map((r) => [r.id, { ...life.pose(r.id)! }]));
    let thrown = 0;
    let napped = 0;
    run(life, 240, () => {
      if (life.ball.y > 0.5) thrown++;
      expect(inside(life, life.ball.x, life.ball.z, 0.02) || life.ball.y > 0.2).toBe(true);
      for (const r of four) {
        const p = life.pose(r.id)!;
        const q = last.get(r.id)!;
        moved.set(r.id, moved.get(r.id)! + Math.hypot(p.x - q.x, p.z - q.z));
        last.set(r.id, { ...p });
        expect(Number.isFinite(p.x + p.z + p.y + p.heading)).toBe(true);
        if (p.asleep > 0.9) napped++;
        else if (p.asleep < 0.01 && p.pace < 0.01) expect(inside(life, p.x, p.z, 0.25)).toBe(true);
      }
    });
    for (const r of four) expect(moved.get(r.id)).toBeGreaterThan(8);
    expect(thrown).toBeGreaterThan(20);
    expect(napped).toBeGreaterThan(100);
  });

  it("lets about a third nap of their own accord at once, each on a bean bag of its own, and keeps the rest at play", () => {
    expect([1, 3, 4, 6, 9, 12].map(nappers)).toEqual([1, 1, 1, 2, 3, 4]);
    const few = new Life(11);
    few.sync(four);
    run(few, 300, () => expect(four.filter((r) => few.pose(r.id)!.asleep > 0.9).length).toBeLessThanOrEqual(1));
    const nine: Resident[] = "abcdefghi".split("").map((id) => ({ id, want: "play" }));
    const life = new Life(11);
    life.setReach(2.9);
    life.sync(nine);
    expect(life.areas.nest.bags).toBe(BAG.max);
    let most = 0;
    run(life, 600, () => {
      const asleep = nine.map((r) => life.bodies.get(r.id)!).filter((b) => b.mode === "nap" && !b.up && b.bag >= 0);
      most = Math.max(most, asleep.length);
      expect(asleep.length).toBeLessThanOrEqual(3);
      // Whoever is asleep is on a bag, and no two have the same one.
      const bags = bagsOf(life.areas.nest);
      for (const b of asleep.filter((b) => b.asleep > 0.9)) expect(Math.hypot(b.x - bags[b.bag]!.x, b.z - bags[b.bag]!.z)).toBeLessThan(0.1);
      expect(new Set(asleep.map((b) => b.bag)).size).toBe(asleep.length);
      for (const b of asleep) expect(b.bag).toBeLessThan(bags.length);
    });
    expect(most).toBeGreaterThan(1);
  });

  it("walks to the board when there is work, stays, and comes back to the pen after", () => {
    const life = new Life(5);
    life.sync(four);
    run(life, 10);
    life.sync(four.map((r) => (r.id === "b" ? { ...r, want: "work" } : r)));
    expect(life.pose("b")!.working).toBe(false);
    // On its way there it is bound for its duty, and nobody at play is.
    run(life, 0.5);
    expect(life.bound("b")).toBe(true);
    expect(["a", "c", "d"].some((id) => life.bound(id))).toBe(false);
    run(life, 12);
    const spot = workSpot(life.layout.boards, 0);
    expect(life.pose("b")!.working).toBe(true);
    expect(life.bound("b")).toBe(false);
    expect(Math.hypot(life.pose("b")!.x - spot.x, life.pose("b")!.z - spot.z)).toBeLessThan(0.1);
    run(life, 30);
    expect(life.pose("b")!.working).toBe(true);
    life.sync(four);
    expect(life.bound("b")).toBe(false);
    run(life, 12);
    expect(life.pose("b")!.working).toBe(false);
    expect(inside(life, life.pose("b")!.x, life.pose("b")!.z, 0.3)).toBe(true);
  });

  it("flies in arcs with momentum: no sudden turns or stops, and it still gets where it is going", () => {
    const life = new Life(9);
    const flock: Resident[] = four.map((r, i) => ({ ...r, flies: i < 2 }));
    life.sync(flock);
    let before = { ...life.pose("a")! };
    let swung = 0;
    let jolt = 0;
    let speed = 0;
    run(life, 120, () => {
      const p = life.pose("a")!;
      const v = Math.hypot(p.x - before.x, p.z - before.z) * 30;
      swung = Math.max(swung, Math.abs(((p.heading - before.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * 30);
      // Being moved off someone else is not its own doing, so only its own pace is held to account.
      jolt = Math.max(jolt, Math.abs(p.pace - before.pace) * 30);
      speed = Math.max(speed, v);
      before = { ...p };
    });
    expect(swung).toBeLessThan(6.5);
    expect(jolt).toBeLessThan(4);
    expect(speed).toBeGreaterThan(0.8);
    // It has the air of the whole room, not just the pen, and a height of its own for each flight.
    let out = 0;
    const heights = new Set<number>();
    run(life, 120, () => {
      const p = life.pose("a")!;
      if (p.aloft && !inside(life, p.x, p.z, 0.2)) out++;
      heights.add(p.alt);
      expect(Math.abs(p.x)).toBeLessThanOrEqual(life.areas.reach);
      if (p.aloft) expect(p.x).toBeLessThan(life.areas.board.x - life.areas.board.w / 2);
    });
    expect(out).toBeGreaterThan(200);
    // Two on the wing are hardly ever level with each other.
    let level = 0;
    let both = 0;
    run(life, 240, () => {
      const p = life.pose("a")!;
      const q = life.pose("b")!;
      if (!p.aloft || !q.aloft) return;
      both++;
      if (Math.abs(p.alt - q.alt) < 0.12) level++;
    });
    expect(both).toBeGreaterThan(1000);
    // The air is each one's own: they are not found flying along together.
    let together = 0;
    let flown = 0;
    run(life, 300, () => {
      const p = life.pose("a")!;
      const q = life.pose("b")!;
      if (!p.aloft || !q.aloft || p.pace < 0.3 || q.pace < 0.3) return;
      flown++;
      const same = Math.cos(p.heading - q.heading) > 0.9;
      if (same && Math.hypot(p.x - q.x, p.z - q.z) < 0.9) together++;
    });
    expect(flown).toBeGreaterThan(1500);
    expect(together / flown).toBeLessThan(0.12);
    expect(level / both).toBeLessThan(0.15);
    expect(heights.size).toBeGreaterThan(5);
    life.sync(flock.map((r) => (r.id === "a" ? { ...r, want: "work" } : r)));
    run(life, 14);
    expect(life.pose("a")!.working).toBe(true);
  });

  it("keeps those on the wing well clear of each other, in place or in height", () => {
    const flock: Resident[] = ["a", "b", "c", "d"].map((id) => ({ id, want: "play", flies: true }));
    for (const seed of [2, 7]) {
      const life = new Life(seed);
      life.sync(flock);
      run(life, 20);
      let close = 0;
      let seen = 0;
      let sum = 0;
      run(life, 400, () => {
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
          const p = life.pose(flock[i]!.id)!;
          const q = life.pose(flock[j]!.id)!;
          if (!p.aloft || !q.aloft) continue;
          const d = Math.hypot(p.x - q.x, p.z - q.z);
          seen++;
          sum += d;
          // Near each other on the floor plan and level too: that is what they shy from.
          if (d < 0.8 && Math.abs(p.alt - q.alt) < 0.3) close++;
        }
      });
      expect(seen).toBeGreaterThan(20000);
      expect(close / seen, `seed ${seed}`).toBeLessThan(0.03);
      expect(sum / seen).toBeGreaterThan(1.5);
    }
  });

  it("draws a bean bag's seat just above where its sleeper lies: nobody floats over a bag or stands through it", () => {
    // Pressed, the bag is drawn 0.86 as high (`BeanBags.tsx`).
    const sunk = SEAT * 0.86 - BAG.rest;
    expect(sunk).toBeGreaterThan(0);
    expect(sunk).toBeLessThan(0.06);
  });

  it("starts one that should sleep on a bean bag, asleep and sunk into it, and an egg on another", () => {
    const life = new Life(2);
    life.sync([...four, { id: "s", want: "sleep" }, { id: "e", want: "play", egg: true }]);
    const s = { ...life.pose("s")! };
    const e = life.pose("e")!;
    const bags = bagsOf(life.areas.nest);
    const bagOf = (p: { x: number; z: number }) => bags.findIndex((b) => Math.hypot(p.x - b.x, p.z - b.z) < 0.01);
    expect(s.asleep).toBe(1);
    expect(bagOf(s)).toBeGreaterThanOrEqual(0);
    expect(bagOf(e)).toBeGreaterThanOrEqual(0);
    expect(bagOf(e)).not.toBe(bagOf(s));
    // Lying on it, not on the floor, and lower than the bag stands.
    expect(s.y).toBeGreaterThan(0.05);
    expect(s.y).toBeLessThan(0.2);
    run(life, 120);
    expect(life.pose("s")!.asleep).toBeGreaterThan(0.95);
    expect(bagOf(life.pose("s")!)).toBe(bagOf(s));
    life.sync([...four, { id: "s", want: "play" }]);
    run(life, 15);
    expect(life.pose("s")!.asleep).toBeLessThan(0.05);
    expect(life.pose("e")).toBeUndefined();
  });

  it("has four bean bags at least and one more for each hatchling up to eight, each sleeper on its own, the floor only past the last", () => {
    const sleepers = (n: number): Resident[] => Array.from({ length: n }, (_, i) => ({ id: `s${i}`, want: "sleep" }));
    const count = (n: number, reach = 2.6) => {
      const life = new Life(3);
      life.setReach(reach);
      life.sync(sleepers(n));
      return life;
    };
    expect([1, 4, 5, 7, 8, 12].map((n) => count(n, 2.9).areas.nest.bags)).toEqual([4, 4, 5, 7, 8, 8]);
    // A narrower window has room for fewer.
    expect(count(12, 2.6).areas.nest.bags).toBe(6);
    expect(count(12, 1.9).areas.nest.bags).toBe(BAG.min);
    const life = count(10, 2.9);
    const bags = bagsOf(life.areas.nest);
    for (let i = 0; i < bags.length; i++) for (let j = i + 1; j < bags.length; j++) expect(Math.hypot(bags[i]!.x - bags[j]!.x, bags[i]!.z - bags[j]!.z)).toBeGreaterThan(BODY * 2 + 0.05);
    const all = [...life.bodies.values()];
    const on = all.filter((b) => b.bag < bags.length);
    expect(on).toHaveLength(8);
    expect(new Set(on.map((b) => b.bag)).size).toBe(8);
    for (const b of on) expect(b.y).toBeGreaterThan(0.05);
    for (const b of all.filter((b) => b.bag >= bags.length)) expect(b.y).toBe(0);
    // One on a bag gets up: one from the floor stirs, goes over and takes it.
    const leaver = on[0]!;
    const freed = leaver.bag;
    life.sync(sleepers(10).map((r) => (r.id === leaver.id ? { ...r, want: "play" } : r)));
    run(life, 20);
    const taker = all.find((b) => b.bag === freed)!;
    expect(taker.id).not.toBe(leaver.id);
    expect(Math.hypot(taker.x - bags[freed]!.x, taker.z - bags[freed]!.z)).toBeLessThan(0.1);
    expect(taker.asleep).toBeGreaterThan(0.9);
    expect(all.filter((b) => b.mode === "nap" && b.bag >= bags.length)).toHaveLength(1);
  });

  it("moves the bean bags left for TVs and brings them back when the TVs go", () => {
    const life = new Life(5);
    const who: Resident[] = "abcdef".split("").map((id) => ({ id, want: "play" }));
    life.sync(who);
    const home = { ...life.areas.nest };
    const board = life.layout.boards[0]!.x;
    life.sync(who.map((r, i) => (i < 4 ? { ...r, want: "game" } : r)));
    expect(life.areas.nest.x).toBeLessThan(home.x);
    expect(life.areas.nest.x + life.areas.nest.r).toBeLessThan(life.layout.tvs[0]!.x);
    // Its whole width is in what the camera fits.
    const l = arrange(areasFor(2.6), { tvs: 4, workers: 0, lines: 0, tables: 0, bags: 6 }, 2.6);
    expect(l.nest.x - l.nest.r).toBeGreaterThanOrEqual(l.view.cx - 2.6 * l.view.zoom - 0.01);
    life.sync(who);
    expect(life.areas.nest).toEqual(home);
    expect(life.layout.boards[0]!.x).toBe(board);
  });

  it("never lets two share the floor, whatever they are playing", () => {
    const six: Resident[] = ["a", "b", "c", "d", "e", "f"].map((id, i) => ({ id, want: "play", flies: i > 3 }));
    for (const seed of [1, 4, 8]) {
      const life = new Life(seed);
      life.sync(six);
      run(life, 2);
      let worst = 9;
      let why = "";
      let n = 0;
      run(life, 600, () => {
        if (n++ === 9000) life.sync(six.map((r) => (r.id === "c" || r.id === "e" ? { ...r, want: "work" } : r)));
        for (let i = 0; i < six.length; i++) for (let j = i + 1; j < six.length; j++) {
          const p = life.pose(six[i]!.id)!;
          const q = life.pose(six[j]!.id)!;
          const d = Math.hypot(p.x - q.x, p.z - q.z);
          // One in the air passes over one on the floor.
          if (p.aloft !== q.aloft) continue;
          if (d < worst) { worst = d; why = `${(p as any).mode}/${(p as any).there} ${(q as any).mode}/${(q as any).there} ${life.playing} t=${life.t.toFixed(1)}`; }
        }
      });
      expect(worst, why).toBeGreaterThan(BODY * 2 - 0.03);
    }
  });

  it("takes up a different game every few minutes, and plays each", () => {
    const life = new Life(6);
    life.sync(four);
    const spans: { game: string; from: number }[] = [];
    run(life, 1200, () => { if (spans.at(-1)?.game !== life.playing) spans.push({ game: life.playing, from: life.t }); });
    expect(spans.length).toBeGreaterThanOrEqual(5);
    expect(new Set(spans.map((s) => s.game)).size).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < spans.length; i++) {
      expect(spans[i]!.game).not.toBe(spans[i - 1]!.game);
      expect(spans[i]!.from - spans[i - 1]!.from).toBeGreaterThan(120);
    }
  });

  it("sets a table outside the pen for those who talked, and clears it when the talk is over", () => {
    const life = new Life(4);
    life.sync(four.map((r) => (r.id === "a" ? { ...r, want: "work" } : r)));
    run(life, 20);
    life.meet([{ id: "t1", who: ["a", "b", "c", "nobody"] }]);
    expect(life.tables).toHaveLength(1);
    const table = life.tables[0]!;
    expect(inside(life, table.x, table.z, -0.02)).toBe(false);
    expect(life.pose("a")!.working).toBe(false);
    let worst = 9;
    let spoke = new Set<string>();
    run(life, 25, () => {
      for (const id of ["a", "b", "c"]) if (life.pose(id)!.talking) spoke.add(id);
      for (const p of ["a", "b", "c", "d"]) for (const q of ["a", "b", "c", "d"]) if (p < q) worst = Math.min(worst, Math.hypot(life.pose(p)!.x - life.pose(q)!.x, life.pose(p)!.z - life.pose(q)!.z));
    });
    for (const id of ["a", "b", "c"]) {
      const d = Math.hypot(life.pose(id)!.x - table.x, life.pose(id)!.z - table.z);
      expect(d).toBeGreaterThan(table.r + BODY * 0.7 - 0.01);
      expect(d).toBeLessThan(1.1);
    }
    expect(spoke.size).toBe(3);
    expect(worst).toBeGreaterThan(BODY * 2 - 0.03);
    expect(inside(life, life.pose("d")!.x, life.pose("d")!.z, 0.3)).toBe(true);
    // A second talk gets a table of its own, somewhere else.
    life.meet([{ id: "t1", who: ["a", "b", "c"] }, { id: "t2", who: ["d", "c"] }]);
    expect(life.tables).toHaveLength(1);
    expect(life.tables[0]).toEqual(table);
    life.sync([...four.map((r) => (r.id === "a" ? { ...r, want: "work" as const } : r)), { id: "e", want: "play" }]);
    life.meet([{ id: "t1", who: ["a", "b", "c"] }, { id: "t2", who: ["d", "e"] }]);
    expect(life.tables[0]).toEqual(table);
    expect(Math.hypot(life.tables[1]!.x - table.x, life.tables[1]!.z - table.z)).toBeGreaterThan(1.2);
    life.meet([]);
    expect(life.tables).toHaveLength(0);
    run(life, 12);
    expect(life.pose("a")!.working).toBe(true);
    expect(inside(life, life.pose("b")!.x, life.pose("b")!.z, 0.3)).toBe(true);
  });

  it("lets one alone play by itself", () => {
    const life = new Life(9);
    life.sync([{ id: "a", want: "play" }]);
    let far = 0;
    const from = { ...life.pose("a")! };
    run(life, 90, () => { far = Math.max(far, Math.hypot(life.pose("a")!.x - from.x, life.pose("a")!.z - from.z)); });
    expect(far).toBeGreaterThan(0.6);
  });
});

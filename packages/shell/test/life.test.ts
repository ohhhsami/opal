import { describe, expect, it } from "vitest";
import { areasFor, nestSpot } from "../src/life/areas.ts";
import { workSpot } from "../src/life/layout.ts";
import { Life } from "../src/life/life.ts";
import type { Resident } from "../src/life/life.ts";
import { BODY } from "../src/life/steer.ts";

const run = (life: Life, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds * 30; i++) {
    life.step(1 / 30);
    each?.();
  }
};
const four: Resident[] = ["a", "b", "c", "d"].map((id) => ({ id, want: "play" }));
const inside = (life: Life, x: number, z: number, slack = 0.05) => ((x - life.areas.pen.x) / life.areas.pen.rx) ** 2 + ((z - life.areas.pen.z) / life.areas.pen.rz) ** 2 <= (1 + slack) ** 2;

describe("the hatchlings' life in the room", () => {
  it("keeps the areas apart and inside what can be seen", () => {
    for (const reach of [1.9, 2.6, 3.6]) {
      const a = areasFor(reach);
      expect(a.nest.x - a.nest.r).toBeGreaterThanOrEqual(-reach - 0.01);
      expect(a.board.x + a.board.w / 2).toBeLessThanOrEqual(reach + 0.01);
      expect(a.pen.rx).toBeGreaterThan(1);
    }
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

  it("never has two napping of their own accord at once", () => {
    const life = new Life(11);
    life.sync(four);
    run(life, 300, () => expect(four.filter((r) => life.pose(r.id)!.asleep > 0.9).length).toBeLessThanOrEqual(1));
  });

  it("walks to the board when there is work, stays, and comes back to the pen after", () => {
    const life = new Life(5);
    life.sync(four);
    run(life, 10);
    life.sync(four.map((r) => (r.id === "b" ? { ...r, want: "work" } : r)));
    expect(life.pose("b")!.working).toBe(false);
    run(life, 12);
    const spot = workSpot(life.layout.boards, 0);
    expect(life.pose("b")!.working).toBe(true);
    expect(Math.hypot(life.pose("b")!.x - spot.x, life.pose("b")!.z - spot.z)).toBeLessThan(0.1);
    run(life, 30);
    expect(life.pose("b")!.working).toBe(true);
    life.sync(four);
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

  it("starts one that should sleep in the nest, asleep, and an egg beside it", () => {
    const life = new Life(2);
    life.sync([...four, { id: "s", want: "sleep" }, { id: "e", want: "play", egg: true }]);
    const s = life.pose("s")!;
    const first = nestSpot(life.areas, 0);
    const spots = [first, nestSpot(life.areas, 1)];
    expect(s.asleep).toBe(1);
    expect(spots.some((p) => Math.hypot(s.x - p.x, s.z - p.z) < 0.01)).toBe(true);
    run(life, 120);
    expect(life.pose("s")!.asleep).toBeGreaterThan(0.95);
    life.sync([...four, { id: "s", want: "play" }]);
    run(life, 15);
    expect(life.pose("s")!.asleep).toBeLessThan(0.05);
    expect(life.pose("e")).toBeUndefined();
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

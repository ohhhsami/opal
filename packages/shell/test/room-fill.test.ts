// The room as it fills up: TVs for computers at work, boards to the right, tables to the left, the camera fitting
// it all, and the two new ways of holding still: talking with the hands, and playing with a pad.
import { describe, expect, it } from "vitest";
import { areasFor } from "../src/life/areas.ts";
import { arrange, BOARD_LINES, deal, LIMITS, TV, workSpot, ZOOM_MAX } from "../src/life/layout.ts";
import { Life } from "../src/life/life.ts";
import type { Resident } from "../src/life/life.ts";
import { chat, GAME_ROUND, pad, PHRASE } from "../src/scene/objects/pets/motion.ts";

const a = areasFor(2.6);
const none = { tvs: 0, workers: 0, lines: 0, tables: 0 };
const run = (life: Life, seconds: number) => { for (let i = 0; i < seconds * 30; i++) life.step(1 / 30); };

describe("laying out the room as it fills", () => {
  it("an empty room is as it was: one board, no TVs, the camera where it stands", () => {
    const l = arrange(a, none, 2.6);
    expect(l.boards).toHaveLength(1);
    expect(l.boards[0]!.x).toBeCloseTo(a.board.x);
    expect(l.tvs).toEqual([]);
    expect(l.view).toEqual({ cx: 0, zoom: 1 });
  });

  it("TVs take the middle of the back row, and the nest and the boards make way, never overlapping", () => {
    for (let n = 1; n <= LIMITS.tvs; n++) {
      const l = arrange(a, { ...none, tvs: n }, 2.6);
      const left = l.tvs[0]!.x - TV.w / 2;
      const right = l.tvs[l.tvs.length - 1]!.x + TV.w / 2;
      expect(l.nest.x + l.nest.r).toBeLessThan(left);
      expect(l.boards[0]!.x - l.boards[0]!.w / 2).toBeGreaterThan(right);
      for (let k = 1; k < l.tvs.length; k++) expect(l.tvs[k]!.x - l.tvs[k - 1]!.x).toBeGreaterThanOrEqual(TV.w);
      // Each sits on the pen's back edge in front of its own TV.
      l.tvs.forEach((t) => expect(t.seat.x).toBe(t.x));
    }
  });

  it("a full board brings another to its right, by lines or by those at work", () => {
    const byLines = arrange(a, { ...none, lines: BOARD_LINES + 1 }, 2.6);
    expect(byLines.boards).toHaveLength(2);
    expect(byLines.boards[1]!.x - byLines.boards[1]!.w / 2).toBeGreaterThan(byLines.boards[0]!.x + byLines.boards[0]!.w / 2);
    expect(arrange(a, { ...none, workers: 3 }, 2.6).boards).toHaveLength(2);
  });

  it("tables go left of the pen, each new one further left", () => {
    const l = arrange(a, { ...none, tables: 3 }, 2.6);
    expect(l.tables).toHaveLength(3);
    expect(l.tables[0]!.x).toBeLessThan(-a.pen.rx - 0.5);
    expect(l.tables[1]!.x).toBeLessThan(l.tables[0]!.x - 0.8);
    expect(l.tables[2]!.x).toBeLessThan(l.tables[1]!.x - 0.8);
    // Two in a row stand apart: they alternate nearer the back and nearer you.
    expect(Math.hypot(l.tables[1]!.x - l.tables[0]!.x, l.tables[1]!.z - l.tables[0]!.z)).toBeGreaterThan(1.5);
  });

  it("the camera pans and draws back to fit it all, and no further than it may", () => {
    const more = arrange(a, { tvs: 2, workers: 3, lines: 10, tables: 2 }, 2.6);
    expect(more.view.zoom).toBeGreaterThan(1);
    expect(more.view.zoom).toBeLessThanOrEqual(ZOOM_MAX + 1e-6);
    // The whole is in view: everything within the drawn-back width of where the camera centres.
    const seen = 2.6 * more.view.zoom;
    const last = more.boards[more.boards.length - 1]!;
    expect(last.x + last.w / 2).toBeLessThanOrEqual(more.view.cx + seen + 0.01);
    expect(more.tables[more.tables.length - 1]!.x - 0.85).toBeGreaterThanOrEqual(more.view.cx - seen - 0.01);
  });

  it("past the ceiling it cuts tables first, then boards, then TVs, and keeps one board", () => {
    const most = arrange(a, { tvs: 30, workers: 30, lines: 100, tables: 30 }, 2.6);
    expect(most.view.zoom).toBeLessThanOrEqual(ZOOM_MAX + 1e-6);
    expect(most.boards.length).toBeGreaterThanOrEqual(1);
    expect(most.tvs.length).toBeLessThanOrEqual(LIMITS.tvs);
    expect(most.tables.length).toBeLessThanOrEqual(1);
  });

  it("workers stand under each end of their board; past the last board's steps they wait on the floor", () => {
    const l = arrange(a, { ...none, workers: 2 }, 2.6);
    const b = l.boards[0]!;
    expect(workSpot(l.boards, 0)).toMatchObject({ step: true });
    expect(workSpot(l.boards, 0).x).toBeLessThan(b.x);
    expect(workSpot(l.boards, 1).x).toBeGreaterThan(b.x);
    expect(workSpot(l.boards, 2).step).toBe(false);
  });

  it("deals each board the work of those at it first, then fills in order, with the rest on the last", () => {
    const rows = [
      { id: "n1", who: "a", now: true }, { id: "n2", who: "b", now: true },
      ...Array.from({ length: 12 }, (_, i) => ({ id: `x${i}`, who: "c" })),
    ];
    const boards = deal(rows, 2, (who) => (who === "b" ? 1 : who === "a" ? 0 : null));
    expect(boards[0]![0]!.id).toBe("n1");
    expect(boards[1]![0]!.id).toBe("n2");
    expect(boards[0]).toHaveLength(BOARD_LINES);
    expect(boards[1]!.length).toBe(14 - BOARD_LINES);
  });
});

describe("at the TV", () => {
  it("one whose computer is at work sits at its own TV, back to you, and plays; done, it goes back to the pen", () => {
    const life = new Life(4);
    const who: Resident[] = ["a", "b", "c"].map((id) => ({ id, want: "play" }));
    life.sync(who);
    run(life, 5);
    life.sync(who.map((r) => (r.id === "a" || r.id === "b" ? { ...r, want: "game" } : r)));
    run(life, 15);
    const tvs = life.tvs();
    expect(tvs.map((t) => t.id).sort()).toEqual(["a", "b"]);
    for (const t of tvs) {
      const p = life.pose(t.id)!;
      expect(p.gaming).toBe(true);
      expect(Math.abs(p.x - t.x)).toBeLessThan(0.15);
      expect(Math.cos(p.heading)).toBeLessThan(-0.9);
    }
    life.sync(who);
    run(life, 10);
    expect(life.tvs()).toEqual([]);
    expect(life.pose("a")!.gaming).toBe(false);
  });

  it("with no TV free it goes to a board instead", () => {
    const life = new Life(6);
    const many: Resident[] = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, want: "game" }));
    life.sync(many);
    life.setReach(1.9);
    run(life, 3);
    expect(life.tvs().length).toBeLessThan(12);
    expect(life.boardOf().size + [...life.bodies.values()].filter((b) => b.mode === "work").length).toBeGreaterThan(0);
  });

  it("at two and three tables, everyone gets round the others to a seat", () => {
    for (const n of [2, 3]) for (const seed of [1, 2, 5, 7, 9, 10]) {
      const ids = "abcdefghi".slice(0, n * 3).split("");
      const life = new Life(seed);
      life.sync(ids.map((id) => ({ id, want: "play" })));
      run(life, 10);
      life.meet(Array.from({ length: n }, (_, k) => ({ id: `t${k}`, who: ids.slice(k * 3, k * 3 + 3) })));
      expect(life.tables).toHaveLength(n);
      run(life, 25);
      expect(ids.filter((id) => !life.pose(id)!.seated)).toEqual([]);
    }
  });

  it("talks go to tables left of the pen", () => {
    const life = new Life(8);
    life.sync(["a", "b", "c", "d"].map((id) => ({ id, want: "play" })));
    life.meet([{ id: "t1", who: ["a", "b"] }, { id: "t2", who: ["c", "d"] }]);
    expect(life.tables).toHaveLength(2);
    for (const t of life.tables) expect(t.x).toBeLessThan(-life.areas.pen.rx);
    expect(life.tables[1]!.x).toBeLessThan(life.tables[0]!.x);
  });
});

describe("talking with the hands, and playing with a pad", () => {
  const reach = [1.5, 0.8] as const;
  it("on its turn it gestures, phrase by phrase; listening it keeps its paws low", () => {
    const listening = chat(3, 0, reach);
    expect(Math.max(...listening.arms.map((x) => x.swing))).toBeLessThan(0.3);
    const gestures = new Set<string>();
    let highest = 0;
    for (let p = 0; p < 12; p++) {
      const m = chat(p * PHRASE + PHRASE / 2, 1, reach);
      highest = Math.max(highest, ...m.arms.map((x) => x.swing));
      gestures.add(m.arms.map((x) => x.swing.toFixed(1)).join("/"));
    }
    expect(highest).toBeGreaterThan(0.7);
    expect(gestures.size).toBeGreaterThan(2);
  });

  it("holds the pad in both hands in front of it, thumbs going, and throws its arms up on a win", () => {
    const m = pad(1, reach);
    expect(m.pad).toBe(1);
    for (const arm of m.arms) {
      expect(arm.swing).toBeGreaterThan(0.8);
      expect(arm.out).toBeLessThan(0);
    }
    const win = pad(GAME_ROUND * 0.95, reach);
    expect(win.arms[0]!.swing).toBeGreaterThan(m.arms[0]!.swing + 0.5);
    expect(win.glad).toBe(1);
  });
});

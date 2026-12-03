import { describe, expect, it } from "vitest";
import { actOf } from "../src/wisp/act.ts";
import { BALLS, sample, SHAPES } from "../src/wisp/shapes.ts";
import { SPECIES } from "@egg/shell";
import { wispPet } from "../src/wisp/pets.ts";
import { centre, createSim, step } from "../src/wisp/sim.ts";
import { clusterPlace, clusterSize } from "../src/wisp/cluster.ts";

describe("cursor shapes", () => {
  it("every shape places every ball inside its square, at any moment", () => {
    const out = new Float32Array(BALLS * 2);
    for (const [name, shape] of Object.entries(SHAPES)) {
      for (const t of [0, 0.37, 1.1, 2.9, 7.3, 41.5]) {
        out.fill(Number.NaN);
        sample(shape.strokes(t), BALLS, out);
        for (const v of out) expect(Math.abs(v), `${name} at ${t}`).toBeLessThanOrEqual(1.35);
      }
    }
  });
  it("gives each stroke its fixed share of the balls", () => {
    const out = new Float32Array(BALLS * 2);
    sample([{ pts: [[-1, 0], [1, 0]], w: 2 }, { pts: [[0, 1]], w: 1 }], BALLS, out);
    const onDot = Array.from({ length: BALLS }, (_, i) => out[i * 2 + 1]).filter((y) => y === 1).length;
    expect(onDot).toBe(BALLS / 3);
    expect(out[0]).toBe(-1);
    expect(out[(BALLS * 2 / 3 - 1) * 2]).toBe(1);
  });
});

describe("cursor motion", () => {
  const run = (s: ReturnType<typeof createSim>, seconds: number, goal: Parameters<typeof step>[3], home = { x: 100, y: 100 }) => { for (let i = 0; i < seconds * 60; i++) step(s, 1 / 60, SHAPES.bash, goal, home); };
  it("goes to what it works on and stays inside it", () => {
    const s = createSim(100, 100);
    const goal = { x: 600, y: 300, w: 300, h: 200 };
    run(s, 6, goal);
    const c = centre(s);
    expect(c.x).toBeGreaterThan(goal.x - 30);
    expect(c.x).toBeLessThan(goal.x + goal.w + 30);
    expect(c.y).toBeGreaterThan(goal.y - 30);
    expect(c.y).toBeLessThan(goal.y + goal.h + 30);
  });
  it("comes home when the work is nowhere in particular", () => {
    const s = createSim(900, 500);
    run(s, 4, null);
    const c = centre(s);
    expect(Math.hypot(c.x - 100, c.y - 100)).toBeLessThan(30);
  });
  it("never blows up on a long frame", () => {
    const s = createSim(0, 0);
    for (let i = 0; i < 50; i++) step(s, 3, SHAPES.rest, null, { x: 400, y: 400 });
    for (const v of [...s.x, ...s.y]) expect(Number.isFinite(v)).toBe(true);
  });
});

describe("reading a run", () => {
  it("knows a shell command, and that it has no place", () => {
    expect(actOf({ type: "tool_use", id: "1", name: "Bash", input: { command: "ls" }, label: "" })).toEqual({ shape: "bash", target: null });
  });
  it("finds the page, collection or view a file belongs to", () => {
    const write = (file_path: string) => actOf({ type: "tool_use", id: "1", name: "Write", input: { file_path }, label: "" });
    expect(write("/tmp/w/pages/p_home.json")).toEqual({ shape: "write", target: { page: "p_home" } });
    expect(write("collections/c_orders.json")).toEqual({ shape: "write", target: { collection: "c_orders" } });
    expect(write("views/v_orders.json")).toEqual({ shape: "write", target: { view: "v_orders" } });
    expect(write("RULES.md")).toEqual({ shape: "write", target: null });
  });
  it("points at the data an Egg tool touches", () => {
    const egg = (name: string, input: unknown) => actOf({ type: "tool_use", id: "1", name: `mcp__egg__${name}`, input, label: "" });
    expect(egg("query", { spec: { collection: "c_orders" } })).toEqual({ shape: "read", target: { collection: "c_orders" } });
    expect(egg("ops", { ops: [{ op: "record.update", id: "r_1", set: {} }] })).toEqual({ shape: "data", target: { record: "r_1" } });
    expect(egg("ops", { ops: [{ op: "record.create", collection: "c_orders", data: {} }] })).toEqual({ shape: "data", target: { collection: "c_orders" } });
    expect(egg("bus", { hatchling: {} })).toEqual({ shape: "bus", target: null });
    // A card is pointed at by the call that draws it, from the moment the agent begins to write it, so the cursor
    // goes to that card's own place on the canvas and stays with it as the canvas moves.
    expect(egg("card", { kind: "note" })).toEqual({ shape: "draw", target: { card: "1" } });
    expect(actOf({ type: "tool_start", id: "1", name: "mcp__egg__card" })).toEqual({ shape: "draw", target: { card: "1" } });
    expect(actOf({ type: "tool_start", id: "2", name: "mcp__egg__ops" })).toBeNull();
    expect(egg("ask_user", {})?.shape).toBe("ask");
  });
  it("gives each kind of hatchling its own look at work", () => {
    expect(actOf({ type: "status", status: "running" }, "analyst")?.shape).toBe("bars");
    expect(actOf({ type: "thinking_delta", text: "…" }, "reviewer")?.shape).toBe("eye");
    expect(actOf({ type: "status", status: "running" })?.shape).toBe("think");
  });
  it("marks the end", () => {
    expect(actOf({ type: "status", status: "done" })?.shape).toBe("done");
    expect(actOf({ type: "status", status: "failed" })?.shape).toBe("fail");
    expect(actOf({ type: "usage", tokens: 10 })).toBeNull();
  });
});

describe("the cursor as a creature", () => {
  it("every species gathers all its balls into a body near the middle", () => {
    const out = new Float32Array(BALLS * 3);
    for (const species of SPECIES) {
      const pet = wispPet(species);
      expect(pet.look.paint.length, species).toBe(BALLS * 4);
      for (const t of [0, 1.3, 5.7]) {
        pet.shape.body!(t, out);
        for (let i = 0; i < BALLS; i++) {
          expect(Math.abs(out[i * 3]!), species).toBeLessThan(1);
          expect(Math.abs(out[i * 3 + 1]!), species).toBeLessThan(1.4);
          expect(out[i * 3 + 2]!, species).toBeGreaterThan(0);
        }
      }
    }
  });

  it("is a creature at rest and lets go when it works", () => {
    const sim = createSim(100, 100);
    const home = { x: 100, y: 100 };
    for (let i = 0; i < 90; i++) step(sim, 1 / 60, wispPet("puppy").shape, null, home);
    expect(sim.pet).toBeGreaterThan(0.95);
    // The head is the first ball and the biggest.
    expect(sim.r[0]).toBeGreaterThan(sim.r[2]!);
    for (let i = 0; i < 60; i++) step(sim, 1 / 60, SHAPES.bash, null, home);
    expect(sim.pet).toBeLessThan(0.05);
  });
});

describe("resting together by the line", () => {
  it("is whole alone, half the size as two, and smaller with each one more", () => {
    expect(clusterSize(1)).toBe(1);
    expect(clusterSize(2)).toBeCloseTo(0.5);
    for (let n = 2; n < 6; n++) expect(clusterSize(n + 1)).toBeLessThan(clusterSize(n));
  });
  it("is in the middle alone", () => {
    expect(clusterPlace(1, 0, 3.3)).toEqual({ x: 0, y: 0 });
  });
  it("keeps them all in the one place, apart from each other, at any moment", () => {
    for (let n = 2; n <= 6; n++) for (const t of [0, 0.9, 4.2, 77]) {
      const half = 20 * clusterSize(n);
      const at = Array.from({ length: n }, (_, i) => clusterPlace(n, i, t));
      for (const p of at) expect(Math.hypot(p.x, p.y) + half).toBeLessThanOrEqual(22.001);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) expect(Math.hypot(at[i]!.x - at[j]!.x, at[i]!.y - at[j]!.y)).toBeGreaterThanOrEqual(half * 2 - 0.001);
    }
  });
  it("turns about the middle", () => {
    const a = clusterPlace(2, 0, 0), b = clusterPlace(2, 0, 1);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(1);
    const other = clusterPlace(2, 1, 1);
    expect(other.x).toBeCloseTo(-b.x);
    expect(other.y).toBeCloseTo(-b.y);
  });
});

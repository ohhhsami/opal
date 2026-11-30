// A phone booth for a hatchling writing through a chat channel, or being written to: right of the pen, near you,
// each new one further right, the hatchling inside holding still, the receiver at its ear.
import { describe, expect, it } from "vitest";
import { areasFor } from "../src/life/areas.ts";
import { arrange, BOOTH, LIMITS } from "../src/life/layout.ts";
import { Life } from "../src/life/life.ts";
import type { Resident } from "../src/life/life.ts";
import { phone } from "../src/scene/objects/pets/motion.ts";
import { initials, wrap } from "../src/scene/objects/boothTexture.ts";

const a = areasFor(2.6);
const none = { tvs: 0, workers: 0, lines: 0, tables: 0 };
const run = (life: Life, seconds: number) => { for (let i = 0; i < seconds * 30; i++) life.step(1 / 30); };

describe("phone booths in the room", () => {
  it("stand right of the pen, near you, each further right, and never over the pen or the board", () => {
    const l = arrange(a, { ...none, booths: 3 }, 2.6);
    expect(l.booths).toHaveLength(3);
    for (const b of l.booths) {
      expect(b.x - BOOTH.w / 2).toBeGreaterThan(a.pen.x + a.pen.rx);
      expect(b.z).toBeGreaterThan(a.board.z + 1);
    }
    for (let k = 1; k < 3; k++) expect(l.booths[k]!.x - l.booths[k - 1]!.x).toBeGreaterThanOrEqual(BOOTH.w);
    // The camera draws back to fit them, within its limit.
    const seen = 2.6 * l.view.zoom;
    expect(l.booths[2]!.x + BOOTH.w / 2).toBeLessThanOrEqual(l.view.cx + seen + 0.15);
  });

  it("are as many as are wanted, up to the limit", () => {
    expect(arrange(a, none, 2.6).booths).toEqual([]);
    expect(arrange(a, { ...none, booths: 9 }, 2.6).booths.length).toBeLessThanOrEqual(LIMITS.booths);
  });

  it("a hatchling writing walks into its booth and holds still there, and goes back to play after", () => {
    const life = new Life(3);
    const who: Resident[] = [{ id: "egg", want: "play" }, { id: "h:a", want: "play" }];
    life.sync(who);
    run(life, 2);
    life.sync([{ id: "egg", want: "call" }, { id: "h:a", want: "play" }]);
    expect(life.booths().map((b) => b.id)).toEqual(["egg"]);
    run(life, 12);
    const at = life.pose("egg")!;
    const booth = life.booths()[0]!;
    expect(Math.hypot(at.x - booth.x, at.z - booth.z)).toBeLessThan(0.05);
    expect(at.calling).toBe(true);
    const still = { x: at.x, z: at.z };
    run(life, 3);
    expect(Math.hypot(life.pose("egg")!.x - still.x, life.pose("egg")!.z - still.z)).toBeLessThan(0.01);
    // Nobody else walks through it.
    expect(Math.hypot(life.pose("h:a")!.x - booth.x, life.pose("h:a")!.z - booth.z)).toBeGreaterThan(0.2);
    life.sync([{ id: "egg", want: "play" }, { id: "h:a", want: "play" }]);
    run(life, 1);
    expect(life.booths()).toEqual([]);
    expect(life.pose("egg")!.calling).toBe(false);
  });

  it("holds the receiver up: talking it gestures, listening it nods", () => {
    const talk = phone(1.3, 1, "trot");
    const listen = phone(1.3, 0, "trot");
    expect(talk.phone).toBe(1);
    expect(talk.arms[0].swing).toBeGreaterThan(1.4);
    expect(talk.arms[1].swing).toBeGreaterThan(listen.arms[1].swing);
    expect(phone(0.7, 0, "waddle").arms[0].out).toBeGreaterThan(0.8);
  });
});

describe("the booth's sign and bubble", () => {
  it("shows the first letters of a name with no picture", () => {
    expect(initials("Ana Lopez")).toBe("AL");
    expect(initials("bo")).toBe("BO");
    expect(initials("  ")).toBe("?");
  });

  it("cuts a long line to three lines, ending in an ellipsis", () => {
    const ctx = { measureText: (t: string) => ({ width: t.length * 10 }) } as unknown as CanvasRenderingContext2D;
    expect(wrap(ctx, "short one", 200, 3)).toEqual(["short one"]);
    const lines = wrap(ctx, "one two three four five six seven eight nine ten eleven twelve", 100, 3);
    expect(lines).toHaveLength(3);
    expect(lines[2]!.endsWith("…")).toBe(true);
    for (const l of lines) expect(l.length * 10).toBeLessThanOrEqual(100);
  });
});

import type { BoardItem, InkStroke } from "@egg/schema";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/api.ts", () => ({ post: vi.fn(async () => ({})), del: vi.fn(async () => ({})), get: vi.fn(async () => ({})) }));

const { setState } = await import("../src/state.ts");
const { carried, leaveText, make, nextBadge, reshape } = await import("../src/stage/items.ts");
const { clearSelection, goInside, pick, restyle, select, selection, stepOut, within } = await import("../src/stage/selection.ts");
const { getState } = await import("../src/state.ts");

const board = { tool: "move" as const, colour: "blue" as const, style: { size: "l" as const, shape: "diamond" as const, fill: "solid" as const, stroke: "solid" as const, width: 3, dash: "solid" as const, heads: "end" as const, icon: "star" } };
const item = (id: string, kind: BoardItem["kind"], x: number, y: number, w: number, h: number, more: Partial<BoardItem> = {}): BoardItem => ({ id, kind, x, y, w, h, colour: "ink", ...more });
const line = (id: string, points: number[], group?: string): InkStroke => ({ id, colour: "ink", width: 2, points, ...(group ? { group } : {}) });

beforeEach(() => { setState({ items: [], ink: [], cards: [] }); clearSelection(); });

describe("things put on the canvas by hand", () => {
  it("makes each kind at its click size, or the size dragged, in the chosen look", () => {
    setState({ items: [item("bi_b", "badge", 0, 0, 28, 28, { n: 4 })] });
    expect(make("shape", board, { x: 100, y: 100 }, null)).toMatchObject({ kind: "shape", x: 0, y: 40, w: 200, h: 120, shape: "diamond", fill: "solid", size: "l", colour: "blue" });
    expect(make("section", board, { x: 0, y: 0 }, { x: 10, y: 10, w: 400, h: 300 })).toMatchObject({ kind: "section", x: 10, y: 10, w: 400, h: 300, z: 0 });
    // With black chosen, a section takes the next tone instead of a grey wash.
    expect(make("section", { ...board, colour: "ink" }, { x: 0, y: 0 }, null).colour).toBe("blue");
    // A drag smaller than a section can be was a slip: it is made at its click size.
    expect(make("section", board, { x: 0, y: 0 }, { x: 0, y: 0, w: 50, h: 50 })).toMatchObject({ w: 880, h: 560 });
    expect(make("table", board, { x: 0, y: 0 }, null).cells).toEqual([["", "", "", ""], ["", "", "", ""], ["", "", "", ""]]);
    expect(make("badge", board, { x: 0, y: 0 }, null).n).toBe(5);
    expect(nextBadge([])).toBe(1);
    // A sticky note is a square, yellow unless a colour is chosen.
    expect(make("note", { ...board, colour: "ink" }, { x: 100, y: 100 }, null)).toMatchObject({ kind: "note", x: 0, y: 0, w: 200, h: 200, colour: "yellow" });
    expect(make("note", board, { x: 100, y: 100 }, null).colour).toBe("blue");
  });

  it("keeps what was typed: an empty note goes, a badge left as its number keeps counting", () => {
    setState({ items: [item("bi_n", "note", 0, 0, 200, 200, { text: "" }), item("bi_b", "badge", 0, 0, 28, 28, { n: 4 })] });
    leaveText("bi_n", "  ");
    expect(getState().items.map((i) => i.id)).toEqual(["bi_b"]);
    leaveText("bi_b", "4");
    expect(getState().items[0]!.text ?? "").toBe("");
    leaveText("bi_b", "A12345");
    expect(getState().items[0]!.text).toBe("A12");
  });

  it("restyles only what each part of a look belongs to, and puts a part back when it is given as undefined", () => {
    setState({ items: [item("bi_s", "shape", 0, 0, 100, 100, { stroke: "dashed" }), item("bi_k", "sticker", 0, 0, 72, 72)], ink: [{ id: "ink_a", colour: "ink", width: 3, points: [0, 0, 9, 9], arrow: true }, { id: "ink_m", colour: "ink", width: 18, points: [0, 0, 9, 9] }] });
    select(["bi_s", "bi_k", "ink_a", "ink_m"]);
    restyle({ shape: "star", italic: true, fill: "solid", stroke: undefined }, { width: 8, dash: "dotted", heads: "both" });
    const by = (id: string) => getState().items.find((i) => i.id === id)!;
    expect(by("bi_s")).toMatchObject({ shape: "star", italic: true, fill: "solid" });
    expect(by("bi_s").stroke).toBeUndefined();
    expect(by("bi_k")).toMatchObject({ fill: "solid" });
    expect(by("bi_k").shape).toBeUndefined();
    const ink = getState().ink;
    expect(ink.find((k) => k.id === "ink_a")).toMatchObject({ width: 8, dash: "dotted", heads: "both" });
    // The highlighter keeps its width and has no heads.
    expect(ink.find((k) => k.id === "ink_m")).toMatchObject({ width: 18, dash: "dotted" });
    expect(ink.find((k) => k.id === "ink_m")!.heads).toBeUndefined();
    restyle({}, { dash: "solid", heads: "end" });
    expect(getState().ink.find((k) => k.id === "ink_a")).toEqual({ id: "ink_a", colour: "ink", width: 8, points: [0, 0, 9, 9], arrow: true });
  });

  it("grows and shrinks a table by its last row or column", () => {
    setState({ items: [item("bi_t", "table", 0, 0, 300, 88, { cells: [["a", "b"], ["c", "d"]] })] });
    reshape("bi_t", "col+");
    expect(getState().items[0]).toMatchObject({ cells: [["a", "b", ""], ["c", "d", ""]], w: 450 });
    reshape("bi_t", "row-");
    expect(getState().items[0]).toMatchObject({ cells: [["a", "b", ""]], h: 44 });
  });

  it("a section carries what has its centre inside", () => {
    const section = item("bi_s", "section", 0, 0, 400, 300);
    expect(carried(section, [{ id: "a", box: { x: 350, y: 10, w: 100, h: 20 } }, { id: "b", box: { x: 380, y: 10, w: 100, h: 20 } }])).toEqual(["a"]);
  });

  it("a box drawn inside a section picks what is in it, not the section", () => {
    const items = [item("bi_s", "section", 0, 0, 400, 300), item("bi_x", "text", 50, 50, 100, 30)];
    setState({ items });
    expect(within({ x: 20, y: 20, w: 200, h: 100 }, [])).toEqual(["bi_x"]);
    expect(within({ x: -10, y: -10, w: 500, h: 400 }, [])).toEqual(["bi_s", "bi_x"]);
  });

  it("picks a group whole, goes one level in with a double-click, and comes back out with Escape", () => {
    setState({ ink: [line("ink_a", [0, 0, 5, 5], "g_1"), line("ink_b", [9, 9, 12, 12], "g_1")], items: [item("bi_x", "text", 50, 50, 100, 30, { group: "g_1" })] });
    pick("ink_a", false);
    expect(selection().ids.sort()).toEqual(["bi_x", "ink_a", "ink_b"]);
    expect(goInside("ink_b")).toBe(true);
    expect(selection()).toMatchObject({ ids: ["ink_b"], inside: "g_1" });
    pick("bi_x", false);
    expect(selection()).toMatchObject({ ids: ["bi_x"], inside: "g_1" });
    stepOut();
    expect(selection().ids.sort()).toEqual(["bi_x", "ink_a", "ink_b"]);
    expect(selection().inside).toBeNull();
  });
});

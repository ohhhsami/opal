import type { Component } from "@egg/schema";
import { describe, expect, it } from "vitest";
import "../src/defs/index.ts";
import { place } from "../src/core/structure-place.ts";

const c = (id: string, component: string, children?: string[], more: Record<string, unknown> = {}) => ({ id, component, ...more, ...(children ? { children } : {}) }) as Component;
const kids = (list: Component[], id: string) => list.find((x) => x.id === id)!.children as string[];
const page = (children: string[], ...rest: Component[]) => [c("root", "Page", children), c("a", "LinkCard"), c("b", "LinkCard"), c("t", "CollectionView"), ...rest];

describe("where a dragged block lands", () => {
  it("goes above or below on the top and bottom edges", () => {
    const out = place(page(["a", "b", "t"]), "t", "a", "above")!;
    expect(kids(out.list, "root")).toEqual(["t", "a", "b"]);
    expect(place(page(["a", "b", "t"]), "b", "a", "below")).toBeNull();
  });

  it("makes a line of small blocks on a side edge, and columns when one is wide", () => {
    const line = place(page(["a", "b", "t"]), "b", "a", "right")!.list;
    const row = line.find((x) => x.component === "Columns")!;
    expect(row.children).toEqual(["a", "b"]);
    expect(row.ratio).toBe("fit");
    expect(kids(line, "root")).toEqual([row.id, "t"]);
    const cols = place(page(["a", "b", "t"]), "a", "t", "left")!.list.find((x) => x.component === "Columns")!;
    expect(cols.children).toEqual(["a", "t"]);
    expect(cols.ratio).toBeUndefined();
  });

  it("joins a row as a sibling, and a row left with one block is gone", () => {
    const list = page(["r", "t"], c("r", "Columns", ["a", "b"], { ratio: "fit" }));
    const out = place(list, "b", "t", "below")!.list;
    expect(out.find((x) => x.id === "r")).toBeUndefined();
    expect(kids(out, "root")).toEqual(["a", "t", "b"]);
    expect(kids(place(list, "t", "a", "left")!.list, "r")).toEqual(["t", "a", "b"]);
  });

  it("puts a block above the whole line, and stacks inside a column", () => {
    const line = page(["r", "t"], c("r", "Columns", ["a", "b"], { ratio: "fit" }));
    const above = place(line, "t", "b", "above")!;
    expect(kids(above.list, "root")).toEqual(["t", "r"]);
    expect(above.along).toBe("r");
    const cols = page(["r", "b"], c("r", "Columns", ["a", "t"]));
    const stacked = place(cols, "b", "a", "below")!.list;
    const stack = stacked.find((x) => x.component === "Stack")!;
    expect(stack.children).toEqual(["a", "b"]);
    expect(kids(stacked, "r")).toEqual([stack.id, "t"]);
  });

  it("refuses a full row and a block's own inside", () => {
    const full = [...page(["r", "t"], c("r", "Columns", ["a", "b", "x", "y"])), c("x", "Text"), c("y", "Text")];
    expect(place(full, "t", "a", "left")).toBeNull();
    expect(place(full, "r", "a", "left")).toBeNull();
  });
});

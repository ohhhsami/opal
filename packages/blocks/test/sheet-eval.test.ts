import { describe, expect, it } from "vitest";
import { addressOf, displayOf, evaluateAll, evaluator, expandRanges, moveAddress, parseAddress, withCell } from "../src/render/sheet-eval.ts";

describe("addresses", () => {
  it("names and parses cells", () => {
    expect(addressOf(0, 0)).toBe("A1");
    expect(addressOf(11, 39)).toBe("L40");
    expect(parseAddress("b12")).toEqual({ col: 1, row: 11 });
    expect(parseAddress("M1")).toBeNull();
    expect(parseAddress("A0")).toBeNull();
    expect(parseAddress("sum")).toBeNull();
  });
  it("moves inside the grid only", () => {
    expect(moveAddress("A1", -1, -1, 3, 3)).toBe("A1");
    expect(moveAddress("B2", 1, 1, 3, 3)).toBe("C3");
    expect(moveAddress("C3", 1, 1, 3, 3)).toBe("C3");
  });
});

describe("ranges", () => {
  it("expands a column, a row and a block", () => {
    expect(expandRanges("sum(A1:A3)")).toBe("sum(A1,A2,A3)");
    expect(expandRanges("sum(A1:C1)")).toBe("sum(A1,B1,C1)");
    expect(expandRanges("sum(b2:a1)")).toBe("sum(A1,A2,B1,B2)");
  });
  it("leaves quoted text alone", () => {
    expect(expandRanges('concat("A1:A3", A1)')).toBe('concat("A1:A3", A1)');
  });
});

describe("cells", () => {
  const value = (cells: Record<string, string>, at: string) => evaluator(cells)(at);
  it("reads text and numbers", () => {
    expect(value({ A1: "Rent" }, "A1")).toEqual({ value: "Rent" });
    expect(value({ A1: "1200" }, "A1")).toEqual({ value: 1200 });
    expect(value({ A1: "-3.5" }, "A1")).toEqual({ value: -3.5 });
    expect(value({}, "A1")).toEqual({ value: null });
  });
  it("adds cells", () => {
    expect(value({ A1: "2", B2: "3", C1: "=A1+B2" }, "C1").value).toBe(5);
    expect(value({ A1: "2", C1: "=a1 * 4" }, "C1").value).toBe(8);
  });
  it("treats an empty cell as nothing in a sum", () => {
    expect(value({ A1: "5", C1: "=A1+B1" }, "C1").value).toBe(5);
    expect(value({ A1: "5", C1: "3", D1: "=A1+B1+C1" }, "D1").value).toBe(8);
  });
  it("runs functions over lists and ranges", () => {
    const cells = { A1: "1", A2: "2", A3: "3", A4: "x", B1: "=sum(A1,A2)", B2: "=sum(A1:A4)", B3: "=max(A1:A3)-min(A1:A3)" };
    expect(value(cells, "B1").value).toBe(3);
    expect(value(cells, "B2").value).toBe(6);
    expect(value(cells, "B3").value).toBe(2);
  });
  it("follows formulas through other formulas", () => {
    expect(value({ A1: "2", B1: "=A1*2", C1: "=B1*2", D1: "=sum(A1:C1)" }, "D1").value).toBe(14);
  });
  it("joins text", () => {
    expect(value({ A1: "Egg", B1: '=concat(A1, " ", "A1:A2")' }, "B1").value).toBe("Egg A1:A2");
  });
  it("stops a cycle and marks every cell that depends on it", () => {
    const all = evaluateAll({ A1: "=B1", B1: "=C1+1", C1: "=A1", D1: "=A1+1", E1: "=E1", F1: "7" });
    expect(all.A1!.error).toBe("cycle");
    expect(all.B1!.error).toBe("cycle");
    expect(all.C1!.error).toBe("cycle");
    expect(all.D1!.error).toBe("cycle");
    expect(all.E1!.error).toBe("cycle");
    expect(all.F1).toEqual({ value: 7 });
  });
  it("marks a broken formula and an unknown name", () => {
    expect(value({ A1: "=1+" }, "A1").error).toBe("syntax");
    expect(value({ A1: "=nope(1)" }, "A1").error).toBe("syntax");
    expect(value({ A1: "=total*2" }, "A1").error).toBe("name");
  });
  it("divides by zero quietly", () => {
    expect(displayOf(value({ A1: "=1/0" }, "A1"))).toBe("");
  });
});

describe("display and edits", () => {
  it("shows values at rest", () => {
    expect(displayOf({ value: 0.1 + 0.2 })).toBe("0.3");
    expect(displayOf({ value: "Rent" })).toBe("Rent");
    expect(displayOf({ value: null })).toBe("");
    expect(displayOf({ value: null, error: "cycle" })).toBe("#");
    expect(displayOf({ value: true })).toBe("true");
  });
  it("sets and clears a cell without touching the others", () => {
    const before = { A1: "1" };
    expect(withCell(before, "B1", " =A1 ")).toEqual({ A1: "1", B1: "=A1" });
    expect(withCell(before, "A1", "  ")).toEqual({});
    expect(before).toEqual({ A1: "1" });
  });
});

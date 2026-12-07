import { describe, expect, it } from "vitest";
import { heldPicks } from "../src/stage/Choices.tsx";

describe("holding an option", () => {
  it("sends it alone on a single choice, whatever was picked or typed", () => {
    expect(heldPicks(["A", "B"], ["A"], "mine", "B")).toEqual(["B"]);
  });
  it("sends it with everything ticked and the words typed, in the options' order", () => {
    expect(heldPicks(["A", "B", "C"], ["C"], " mine ", "A", true)).toEqual(["A", "C", "mine"]);
    expect(heldPicks(["A", "B"], ["A"], "", "A", true)).toEqual(["A"]);
  });
});

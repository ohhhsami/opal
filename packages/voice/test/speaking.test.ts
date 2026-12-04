import { describe, expect, it } from "vitest";
import { isEcho, plain, sameWords, sayer } from "../src/speaking.ts";

describe("what is said aloud", () => {
  it("gives out each sentence once it is finished", () => {
    const s = sayer();
    expect(s.push("Here is")).toEqual([]);
    expect(s.push("Here is the plan. First")).toEqual(["Here is the plan."]);
    expect(s.push("Here is the plan. First I add orders. Then")).toEqual(["First I add orders."]);
    expect(s.end()).toEqual(["Then"]);
    expect(s.end()).toEqual([]);
  });

  it("leaves out what is for the canvas and code, while it is written and after", () => {
    const s = sayer();
    expect(s.push("Done. <canv")).toEqual(["Done."]);
    expect(s.push("Done. <canvas>| a | b |\n| 1 | 2 |")).toEqual([]);
    expect(s.push("Done. <canvas>| a | b |\n| 1 | 2 |</canvas> It is on the canvas. ```js\nlet x")).toEqual(["It is on the canvas."]);
    expect(s.end()).toEqual([]);
  });

  it("starts again with a new reply", () => {
    const s = sayer();
    s.push("One. Two. ");
    expect(s.push("Another reply. ")).toEqual(["Another reply."]);
    expect(s.given()).toContain("One. Two. Another reply.");
  });

  it("gives out a whole last sentence when the writing stops for a moment", () => {
    const s = sayer();
    expect(s.push("Building the page now.")).toEqual([]);
    expect(s.settle()).toEqual(["Building the page now."]);
    expect(s.settle()).toEqual([]);
    expect(s.push("Building the page now. It has two")).toEqual([]);
    expect(s.settle()).toEqual([]);
    expect(s.push("Building the page now. It has two views. ")).toEqual(["It has two views."]);
  });

  it("says a long sentence in pieces", () => {
    const s = sayer();
    const long = "In Mesopotamia those tokens were later sealed in clay envelopes and marked on the outside, a habit that grew into cuneiform writing around 3300 BCE, so the first scribes were in effect bookkeepers. ";
    const out = s.push(long);
    expect(out.length).toBeGreaterThan(1);
    expect(out.every((p) => p.split(" ").length <= 20)).toBe(true);
    expect(out.join(" ")).toBe(long.trim());
  });

  it("says words only", () => {
    expect(plain("## The **plan** for `orders`")).toBe("The plan for orders");
    expect(plain("- See [the docs](https://x.y/z) or https://a.b")).toBe("See the docs or");
    expect(plain("| a | b |")).toBe("");
    expect(plain("---")).toBe("");
  });

  it("keeps a full question and a correction that reuse the words of a spoken reply", () => {
    expect(isEcho("Which page am I on?", "I am working on the open page and checking which records need review.")).toBe(false);
    expect(isEcho("Move the review to Monday.", "I will move the review to Friday.")).toBe(false);
    expect(isEcho("move the review to Friday", "I will move the review to Friday.")).toBe(true);
  });

  it("tells its own voice coming back from the user", () => {
    const said = "Bookkeeping began long before writing, when people used clay tokens.";
    expect(isEcho("bookkeeping began long before writing", said)).toBe(true);
    expect(isEcho("people used clay token", said)).toBe(true);
    expect(isEcho("No wait, make it monthly.", said)).toBe(false);
    expect(isEcho("anything", "")).toBe(false);
    expect(sameWords("First, I add orders …", "Here is the plan. First I add orders. Then")).toBe(true);
  });
});

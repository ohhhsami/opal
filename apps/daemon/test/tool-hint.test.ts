import { describe, expect, it } from "vitest";
import { cardHint, isCardTool } from "../src/runs/tool-hint.ts";

describe("a card that is still being written", () => {
  const whole = '{"kind":"note","topic":"Sleep","content":{"title":"Wind-down \\"routine\\"","items":[{"label":"Lights low"}]}}';
  it("gives up its kind, topic and title as each is finished", () => {
    expect(cardHint('{"kind":"no')).toEqual({});
    expect(cardHint('{"kind":"note","topic":"Sle')).toEqual({ kind: "note" });
    expect(cardHint(whole.slice(0, whole.indexOf("items")))).toEqual({ kind: "note", topic: "Sleep", title: 'Wind-down "routine"' });
    expect(cardHint(whole)).toEqual({ kind: "note", topic: "Sleep", title: 'Wind-down "routine"' });
  });
  it("is asked only of the tool that draws cards", () => {
    expect(isCardTool("mcp__egg__card")).toBe(true);
    expect(isCardTool("card")).toBe(true);
    expect(isCardTool("mcp__egg__discard")).toBe(false);
    expect(isCardTool("mcp__egg__ops")).toBe(false);
  });
});

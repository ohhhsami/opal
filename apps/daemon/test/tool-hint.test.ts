import { describe, expect, it } from "vitest";
import { cardHint, fileHint, isCardTool, isWriteTool } from "../src/runs/tool-hint.ts";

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

describe("a file that is still being written", () => {
  const input = JSON.stringify({ file_path: "/tmp/runs/run_1/tree/pages/p_orders.json", content: '{"id":"p_orders","title":"Orders \\ \u00e9"}\n' });
  it("names the file by its place in the definition, once the path is finished", () => {
    expect(fileHint('{"file_path":"/tmp/runs/run_1/tree/pages/p_ord', "Write")).toBeNull();
    expect(fileHint('{"file_path":"/tmp/runs/run_1/tree/pages/p_orders.json"', "Write")).toEqual({ path: "pages/p_orders.json" });
    expect(fileHint('{"file_path":"collections/c_orders.json","old_string":"a"', "Edit")).toEqual({ path: "collections/c_orders.json" });
  });
  it("gives the text so far, and never half an escape", () => {
    const start = input.indexOf('"content"') + 11;
    let last = "";
    for (let n = start; n <= input.length; n++) {
      const hint = fileHint(input.slice(0, n), "Write");
      expect(hint?.path).toBe("pages/p_orders.json");
      const text = hint?.text ?? "";
      expect(text.startsWith(last) || last.startsWith(text)).toBe(true);
      if (text.length > last.length) last = text;
    }
    expect(last).toBe('{"id":"p_orders","title":"Orders \\ \u00e9"}\n');
  });
  it("is told only of pages, collections and views", () => {
    expect(fileHint('{"file_path":"hatchlings/h_first.notes.md","content":"x', "Write")).toBeNull();
    expect(fileHint('{"file_path":"egg.json","content":"x', "Write")).toBeNull();
    expect(isWriteTool("Write")).toBe(true);
    expect(isWriteTool("Read")).toBe(false);
  });
});

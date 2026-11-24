import { describe, expect, it } from "vitest";
import { Card } from "@egg/schema";
import { parseTypedReply } from "../src/typed-reply.ts";

const valid = (reply: ReturnType<typeof parseTypedReply>) => {
  for (const card of reply.cards) expect(Card.safeParse({ id: "card_1", ...card }).success, JSON.stringify(card)).toBe(true);
};

describe("typed replies", () => {
  it("turns short prose into short bubbles", () => {
    const reply = parseTypedReply("Done. I added **three** orders, see [the list](https://example.com/x).");
    expect(reply.bubbles).toEqual(["Done.", "I added three orders, see the list."]);
    expect(reply.cards).toEqual([]);
  });

  it("puts long prose on a note after one lead bubble", () => {
    const text = "Here is what I found. The first supplier is cheaper. The second ships faster. The third has better reviews.\n\nI would pick the second.";
    const reply = parseTypedReply(text);
    expect(reply.bubbles).toEqual(["Here is what I found."]);
    expect(reply.cards).toEqual([{ kind: "note", content: { text: "The first supplier is cheaper. The second ships faster. The third has better reviews.\n\nI would pick the second." } }]);
    valid(reply);
  });

  it("turns a Markdown table into a table card", () => {
    const reply = parseTypedReply("## Suppliers\n\nThree options.\n\n| Name | Price | Note |\n|---|---:|---|\n| Supplier A | 12.5 | **fast** |\n| Supplier B | 9 | |\n");
    expect(reply.bubbles).toEqual(["Three options."]);
    expect(reply.cards).toEqual([{ kind: "table", content: { title: "Suppliers", columns: ["Name", "Price", "Note"], rows: [["Supplier A", 12.5, "fast"], ["Supplier B", 9, null]] } }]);
    valid(reply);
  });

  it("turns a chart block holding a table into a chart card", () => {
    const reply = parseTypedReply("```chart line\nSales by month\n| Month | Sales |\n| --- | --- |\n| Jan | 10 |\n| Feb | 14 |\n```");
    expect(reply.cards).toEqual([{ kind: "chart", content: { title: "Sales by month", chart: "line", columns: ["Month", "Sales"], rows: [["Jan", 10], ["Feb", 14]] } }]);
    expect(parseTypedReply("```chart\n| A | B |\n|---|---|\n| x | 1 |\n```").cards[0]!.content.chart).toBe("bar");
    valid(reply);
  });

  it("turns mermaid into a diagram and html into an embed", () => {
    const reply = parseTypedReply("The flow:\n\n```mermaid\ngraph TD; A-->B;\n```\n\n```html\n<p>Hi</p>\n```\n");
    expect(reply.parts).toEqual([
      { type: "bubble", text: "The flow:" },
      { type: "card", card: { kind: "diagram", content: { mermaid: "graph TD; A-->B;" } } },
      { type: "card", card: { kind: "embed", content: { html: "<p>Hi</p>" } } },
    ]);
    valid(reply);
  });

  it("keeps unknown blocks, and chart blocks with no table, as plain code on a note", () => {
    const reply = parseTypedReply("```python\nprint(1)\n```\n\n```chart\nno table here\n```");
    expect(reply.cards).toEqual([
      { kind: "note", content: { text: "```python\nprint(1)\n```" } },
      { kind: "note", content: { text: "```chart\nno table here\n```" } },
    ]);
    valid(reply);
  });

  it("puts lists on a note and stays inside the card limits", () => {
    const list = parseTypedReply("- one\n- two\n- three");
    expect(list.bubbles).toEqual([]);
    expect(list.cards[0]!.content.text).toBe("- one\n- two\n- three");
    const big = parseTypedReply(`${"word ".repeat(900)}\n\n| ${"c | ".repeat(12)}\n|${"---|".repeat(12)}\n${"| 1 | 2 |\n".repeat(60)}\n\`\`\`js\n${"x".repeat(3000)}`);
    expect(big.cards.length).toBeGreaterThan(3);
    valid(big);
  });
});

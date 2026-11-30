import { describe, expect, it } from "vitest";
import { Card } from "@egg/schema";
import { parseTypedReply } from "../src/typed-reply.ts";

const valid = (reply: ReturnType<typeof parseTypedReply>) => {
  for (const card of reply.cards) expect(Card.safeParse({ id: "card_1", ...card }).success, JSON.stringify(card)).toBe(true);
};

describe("typed replies", () => {
  it("turns short prose into short bubbles", () => {
    const reply = parseTypedReply("Done. I added **three** orders, see [the list](https://example.com/x).");
    expect(reply.bubbles).toEqual(["Done.", "I added three orders, see [the list](https://example.com/x)."]);
    expect(reply.cards).toEqual([]);
  });

  it("keeps links whole in bubbles, and drops pictures", () => {
    const reply = parseTypedReply("It is live at https://egg.example.com/p_kyoto_intro. ![x](https://a.b/c.png) Open [the whole long guide](https://a.b/g_1) to see it.");
    expect(reply.bubbles).toEqual(["It is live at https://egg.example.com/p_kyoto_intro.", "Open [the whole long guide](https://a.b/g_1) to see it."]);
  });

  it("keeps long prose in the conversation, never on a card", () => {
    const text = "Here is what I found. The first supplier is cheaper. The second ships faster. The third has better reviews.\n\nI would pick the second.";
    const reply = parseTypedReply(text);
    expect(reply.bubbles).toEqual(["Here is what I found.", "The first supplier is cheaper. The second ships faster. The third has better reviews.", "I would pick the second."]);
    expect(reply.cards).toEqual([]);
    const long = "Sorry, that was not yours to do: I can add and change pages but have no way to delete one. I tucked the three old pages into an Archive folder instead.";
    expect(parseTypedReply(long)).toMatchObject({ bubbles: [long], cards: [] });
  });

  it("makes a card only from what is inside a canvas tag", () => {
    const table = "| Name | Price |\n|---|---|\n| Supplier A | 12 |";
    expect(parseTypedReply(`Two options.\n\n${table}`)).toMatchObject({ bubbles: ["Two options.", "Name | Price\nSupplier A | 12"], cards: [] });
    expect(parseTypedReply("```mermaid\ngraph TD; A-->B;\n```").cards).toEqual([]);
    const reply = parseTypedReply(`Here it is.\n<canvas>\n${table}\n</canvas>\nSay if it is wrong.`);
    expect(reply.parts.map((p) => p.type)).toEqual(["bubble", "card", "bubble"]);
    expect(parseTypedReply("<canvas>\n## Visa\n\nThe eVisitor is free.").cards).toEqual([{ kind: "note", content: { title: "Visa", text: "The eVisitor is free." } }]);
    valid(reply);
  });

  it("turns a Markdown table into a table card", () => {
    const reply = parseTypedReply("Three options.\n<canvas>\n## Suppliers\n\n| Name | Price | Note |\n|---|---:|---|\n| Supplier A | 12.5 | **fast** |\n| Supplier B | 9 | |\n</canvas>");
    expect(reply.bubbles).toEqual(["Three options."]);
    expect(reply.cards).toEqual([{ kind: "table", content: { title: "Suppliers", columns: ["Name", "Price", "Note"], rows: [["Supplier A", 12.5, "fast"], ["Supplier B", 9, null]] } }]);
    valid(reply);
  });

  it("turns a chart block holding a table into a chart card", () => {
    const reply = parseTypedReply("<canvas>\n```chart line\nSales by month\n| Month | Sales |\n| --- | --- |\n| Jan | 10 |\n| Feb | 14 |\n```\n</canvas>");
    expect(reply.cards).toEqual([{ kind: "chart", content: { title: "Sales by month", chart: "line", columns: ["Month", "Sales"], rows: [["Jan", 10], ["Feb", 14]] } }]);
    expect(parseTypedReply("<canvas>```chart\n| A | B |\n|---|---|\n| x | 1 |\n```</canvas>").cards[0]!.content.chart).toBe("bar");
    valid(reply);
  });

  it("turns mermaid into a diagram and html into an embed", () => {
    const reply = parseTypedReply("The flow:\n\n<canvas>\n```mermaid\ngraph TD; A-->B;\n```\n\n```html\n<p>Hi</p>\n```\n</canvas>");
    expect(reply.parts).toEqual([
      { type: "bubble", text: "The flow:" },
      { type: "card", card: { kind: "diagram", content: { mermaid: "graph TD; A-->B;" } } },
      { type: "card", card: { kind: "embed", content: { html: "<p>Hi</p>" } } },
    ]);
    valid(reply);
  });

  it("keeps unknown blocks, and chart blocks with no table, as plain code on a note", () => {
    const reply = parseTypedReply("<canvas>\n```python\nprint(1)\n```\n\n```chart\nno table here\n```\n</canvas>");
    expect(reply.cards).toEqual([
      { kind: "note", content: { text: "```python\nprint(1)\n```" } },
      { kind: "note", content: { text: "```chart\nno table here\n```" } },
    ]);
    valid(reply);
  });

  it("says a list as one bubble and stays inside the card limits", () => {
    const list = parseTypedReply("- one\n- two\n- three");
    expect(list.bubbles).toEqual(["- one\n- two\n- three"]);
    expect(list.cards).toEqual([]);
    const big = parseTypedReply(`${"word ".repeat(900)}\n\n<canvas>\n| ${"c | ".repeat(12)}\n|${"---|".repeat(12)}\n${"| 1 | 2 |\n".repeat(60)}\n\`\`\`js\n${"x".repeat(3000)}`);
    expect(big.cards).toHaveLength(2);
    expect(big.bubbles).toHaveLength(4);
    valid(big);
  });
});

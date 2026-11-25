import { describe, expect, it } from "vitest";
import { contextPusher, describeChange, estimateTokens, type Snapshot } from "../src/context.ts";

const base: Snapshot = {
  page: "Orders",
  view: "Board",
  focus: { kind: "field", label: "Status", ref: "f_status", source: "keyboard" },
  selection: [],
  cards: [{ id: "card_1", kind: "table", title: "Open orders" }],
};

describe("context summaries", () => {
  it("describes everything the first time", () => {
    expect(describeChange(null, base)).toBe("The page is Orders. The view is Board. The focused field is Status. Cards on the canvas: Open orders (table, card_1).");
  });

  it("states corrections", () => {
    const next: Snapshot = { ...base, focus: { kind: "field", label: "Due date", ref: "f_due", source: "keyboard" } };
    expect(describeChange(base, next)).toBe("The focused field is now Due date. Before it was Status.");
  });

  it("says what the user points at, and when nothing is focused", () => {
    const pointing: Snapshot = { ...base, focus: { kind: "card", label: "Open orders", ref: "card_1", source: "hand" } };
    expect(describeChange(base, pointing)).toBe("The user is now pointing at the card Open orders. Before it was Status.");
    expect(describeChange(base, { ...base, focus: null })).toBe("Nothing is focused now. Before it was Status.");
  });

  it("reports page, selection and card changes", () => {
    const next: Snapshot = { ...base, page: "Home", selection: ["Order 12", "Order 14"], cards: [{ id: "card_2", kind: "chart", title: "Sales" }] };
    expect(describeChange(base, next)).toBe(
      "The page is now Home. Before it was Orders. The selection is now Order 12, Order 14. New on the canvas: Sales (chart, card_2). Gone from the canvas: Open orders (table, card_1).",
    );
  });

  it("returns null when nothing changed", () => {
    expect(describeChange(base, { ...base, cards: [...base.cards!] })).toBeNull();
  });

  it("never sends markup and stays under 300 tokens", () => {
    const cards = Array.from({ length: 80 }, (_, i) => ({ id: `card_${i}`, kind: "note", title: `<b>{"a":[${i}]}</b> a long title that goes on and on and on` }));
    const text = describeChange(null, { ...base, cards })!;
    expect(text).not.toMatch(/[<>{}[\]]/);
    expect(estimateTokens(text)).toBeLessThanOrEqual(300);
    expect(text).toContain("more");
  });
});

describe("context pusher", () => {
  const setup = () => {
    const sent: string[] = [];
    const pusher = contextPusher((text) => sent.push(text));
    return { sent, pusher };
  };

  it("sends nothing until the user takes a turn, then the difference", () => {
    const t = setup();
    t.pusher.update(base);
    expect(t.sent).toHaveLength(0);
    t.pusher.flush();
    expect(t.sent).toHaveLength(1);
    t.pusher.update({ ...base, view: "Table" });
    t.pusher.update({ ...base, view: "Calendar" });
    expect(t.sent).toHaveLength(1);
    t.pusher.flush();
    expect(t.sent[1]).toBe("The view is now Calendar. Before it was Board.");
    t.pusher.flush();
    expect(t.sent).toHaveLength(2);
  });

  it("sends nothing when a change is undone before the turn", () => {
    const t = setup();
    t.pusher.update(base);
    t.pusher.flush();
    t.pusher.update({ ...base, page: "Home" });
    t.pusher.update(base);
    t.pusher.flush();
    expect(t.sent).toHaveLength(1);
  });

  it("skips what the drawer caused, and re-describes after a reset", () => {
    const t = setup();
    t.pusher.update(base);
    t.pusher.flush();
    const cards = [...base.cards!, { id: "card_9", kind: "note", title: "Idea" }];
    t.pusher.seen({ cards });
    t.pusher.update({ ...base, cards });
    t.pusher.flush();
    expect(t.sent).toHaveLength(1);
    t.pusher.reset();
    t.pusher.flush();
    expect(t.sent[1]).toContain("The page is Orders.");
  });
});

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
    let pending: (() => void) | null = null;
    let delay = 0;
    const timers = { set: (fn: () => void, ms: number) => ((pending = fn), (delay = ms), 1), clear: () => (pending = null) };
    const pusher = contextPusher((text) => sent.push(text), { timers });
    return { sent, pusher, fire: () => pending?.(), delay: () => delay, waiting: () => pending !== null };
  };

  it("debounces by one second and sends the difference", () => {
    const t = setup();
    t.pusher.update(base);
    expect(t.delay()).toBe(1000);
    t.fire();
    expect(t.sent).toHaveLength(1);
    t.pusher.update({ ...base, view: "Table" });
    t.pusher.update({ ...base, view: "Calendar" });
    t.fire();
    expect(t.sent[1]).toBe("The view is now Calendar. Before it was Board.");
  });

  it("sends nothing when a change is undone within the delay", () => {
    const t = setup();
    t.pusher.update(base);
    t.fire();
    t.pusher.update({ ...base, page: "Home" });
    t.pusher.update(base);
    t.fire();
    expect(t.sent).toHaveLength(1);
  });

  it("skips what the drawer caused, and re-describes after a reset", () => {
    const t = setup();
    t.pusher.update(base);
    t.fire();
    const cards = [...base.cards!, { id: "card_9", kind: "note", title: "Idea" }];
    t.pusher.seen({ cards });
    t.pusher.update({ ...base, cards });
    t.fire();
    expect(t.sent).toHaveLength(1);
    t.pusher.reset();
    t.pusher.update({ ...base, cards });
    t.pusher.flush();
    expect(t.sent[1]).toContain("The page is Orders.");
    expect(t.waiting()).toBe(false);
  });
});

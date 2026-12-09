import { describe, expect, it } from "vitest";
import { ack, ackedSeq, appendItem, inboxSeq, pull, rejections, type NewItem } from "../src/store/inbox.ts";
import { at, memoryDb } from "./db.ts";

const item = (key: string, extra: Partial<NewItem> = {}): NewItem => ({
  key, run: "run_a", baseCommit: "c1", kind: "finding", risk: "auto",
  payload: { title: "Price up", card: { kind: "note", content: { text: "Up 4%" } } }, why: "Supplier page changed", sources: ["https://example.com/p"], ...extra,
});
const now = at("2026-11-24T08:00:00Z");

describe("inbox", () => {
  it("numbers items one by one from 1", () => {
    const sql = memoryDb();
    expect(appendItem(sql, "h_prices", item("key-one-1"), now)).toEqual({ seq: 1, key: "key-one-1", fresh: true });
    expect(appendItem(sql, "h_prices", item("key-two-2"), now).seq).toBe(2);
    expect(appendItem(sql, "h_prices", item("key-three"), now).seq).toBe(3);
    expect(inboxSeq(sql)).toBe(3);
  });

  it("appends once per key and never reuses a seq", () => {
    const sql = memoryDb();
    appendItem(sql, "h_prices", item("key-one-1"), now);
    expect(appendItem(sql, "h_prices", item("key-one-1", { why: "again" }), now)).toEqual({ seq: 1, key: "key-one-1", fresh: false });
    expect(inboxSeq(sql)).toBe(1);
    // Even if a row were lost, its number is gone for good.
    sql.exec(`DELETE FROM inbox WHERE seq = 1`);
    expect(appendItem(sql, "h_prices", item("key-two-2"), now).seq).toBe(2);
  });

  it("refuses an item that does not fit the shared schema, and spends no seq on it", () => {
    const sql = memoryDb();
    expect(() => appendItem(sql, "h_prices", item("short"), now)).toThrow();
    expect(() => appendItem(sql, "h_prices", item("key-long-1", { sources: ["not a url"] }), now)).toThrow();
    expect(inboxSeq(sql)).toBe(0);
  });

  it("pulls everything after a cursor, in order, with the whole item", () => {
    const sql = memoryDb();
    for (const k of ["key-aaaa1", "key-aaaa2", "key-aaaa3"]) appendItem(sql, "h_prices", item(k), now);
    const first = pull(sql, "h_prices", 0, 2);
    expect(first.items.map((i) => i.seq)).toEqual([1, 2]);
    expect(first.cursor).toBe(2);
    expect(first.items[0]).toMatchObject({ hatchling: "h_prices", run: "run_a", baseCommit: "c1", kind: "finding", sources: ["https://example.com/p"], at: now.toISOString() });
    const rest = pull(sql, "h_prices", first.cursor);
    expect(rest.items.map((i) => i.seq)).toEqual([3]);
    expect(pull(sql, "h_prices", 3)).toEqual({ items: [], cursor: 3 });
    expect(pull(sql, "h_prices", Number.NaN).items).toHaveLength(3);
  });

  it("records acks, keeps rejections to learn from, and never moves the cursor back or past the end", () => {
    const sql = memoryDb();
    for (const k of ["key-aaaa1", "key-aaaa2", "key-aaaa3"]) appendItem(sql, "h_prices", item(k), now);
    const done = ack(sql, { cursor: 2, results: [{ seq: 1, outcome: "applied" }, { seq: 2, outcome: "rejected", note: "outside scope" }, { seq: 99, outcome: "applied" }] }, now);
    expect(done).toEqual({ ackedSeq: 2, recorded: 2 });
    expect(rejections(sql)).toEqual([{ seq: 2, kind: "finding", outcome: "rejected", why: "Supplier page changed", note: "outside scope" }]);
    expect(ack(sql, { cursor: 1, results: [] }, now).ackedSeq).toBe(2);
    expect(ack(sql, { cursor: 50, results: [{ seq: 3, outcome: "stale", note: "definition moved on" }] }, now).ackedSeq).toBe(3);
    expect(ackedSeq(sql)).toBe(3);
    expect(rejections(sql).map((r) => [r.seq, r.outcome])).toEqual([[3, "stale"], [2, "rejected"]]);
  });

  it("lets a later ack replace an earlier one: held, then applied", () => {
    const sql = memoryDb();
    appendItem(sql, "h_prices", item("key-aaaa1"), now);
    ack(sql, { cursor: 1, results: [{ seq: 1, outcome: "held" }] }, now);
    ack(sql, { cursor: 1, results: [{ seq: 1, outcome: "rejected", note: "user said no" }] }, now);
    expect(rejections(sql)).toHaveLength(1);
    // Acks never change what a pull returns.
    expect(pull(sql, "h_prices", 0).items).toHaveLength(1);
  });

  it("gives each item to one Mac: the one in use takes it, the other steps past it", () => {
    const sql = memoryDb();
    const a = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", b = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    for (const k of ["key-aaaa1", "key-aaaa2"]) appendItem(sql, "h_prices", item(k), now);
    // An item done before Macs took items is not done again by a new Mac.
    ack(sql, { cursor: 1, results: [{ seq: 1, outcome: "applied" }] }, now);
    // The Mac not in use stops at what nobody took yet.
    expect(pull(sql, "h_prices", 0, undefined, { mac: b, claims: false }).items).toEqual([{ seq: 1, elsewhere: true }]);
    expect(pull(sql, "h_prices", 1, undefined, { mac: a, claims: true }).items.map((i) => i.seq)).toEqual([2]);
    expect(pull(sql, "h_prices", 1, undefined, { mac: b, claims: true }).items).toEqual([{ seq: 2, elsewhere: true }]);
    expect(pull(sql, "h_prices", 1, undefined, { mac: a, claims: false }).items[0]).toMatchObject({ seq: 2, kind: "finding" });
    // Only the Mac that took it records what became of it.
    expect(ack(sql, { cursor: 2, mac: b, results: [{ seq: 2, outcome: "rejected" }] }, now).recorded).toBe(0);
    expect(ack(sql, { cursor: 2, results: [{ seq: 2, outcome: "rejected" }] }, now).recorded).toBe(0);
    expect(ack(sql, { cursor: 2, mac: a, results: [{ seq: 2, outcome: "applied" }] }, now).recorded).toBe(1);
  });
});

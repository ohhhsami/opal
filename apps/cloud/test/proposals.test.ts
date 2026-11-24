import { InboxItem } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { appendItem } from "../src/store/inbox.ts";
import { checkProposal, deriveKey } from "../src/store/proposals.ts";
import { at, memoryDb, pip } from "./db.ts";

const run = { id: "run_a", baseCommit: "abc123" };
const check = (input: unknown, hatchling = pip) => checkProposal(input, hatchling, run);
const finding = { kind: "finding", payload: { title: "Supplier A raised prices", card: { kind: "note", content: { text: "Up 4% from Monday" } } }, why: "Their price page changed", sources: ["https://example.com/prices"] };
const update = { kind: "data-ops", payload: { ops: [{ op: "record.update", id: "r_1", set: { f_price: 13 } }] }, why: "New price on the supplier page", sources: ["https://example.com/prices"] };

describe("proposals", () => {
  it("turns a valid proposal into an inbox item with why, sources and the run's base commit", async () => {
    const checked = await check(finding);
    expect(checked).toMatchObject({ ok: true, item: { run: "run_a", baseCommit: "abc123", kind: "finding", risk: "auto", why: "Their price page changed", sources: ["https://example.com/prices"] } });
    const sql = memoryDb();
    if (!checked.ok) throw new Error("expected ok");
    const { seq } = appendItem(sql, pip.id, checked.item, at("2026-11-24T07:00:00Z"));
    expect(InboxItem.safeParse({ ...checked.item, seq, hatchling: pip.id, at: "2026-11-24T07:00:00Z" }).success).toBe(true);
  });

  it("rejects what the shared schemas reject, and says where", async () => {
    expect(await check({ ...finding, why: "" })).toMatchObject({ ok: false });
    expect(await check({ ...finding, kind: "command" })).toMatchObject({ ok: false });
    expect(await check({ ...finding, extra: true })).toMatchObject({ ok: false });
    expect(await check({ ...finding, sources: ["not-a-url"] })).toMatchObject({ ok: false });
    const bad = await check({ ...update, payload: { ops: [{ op: "record.update", id: "nope", set: {} }] } });
    expect(bad.ok === false && bad.errors[0]).toMatch(/^payload\.ops\.0\.id/);
    expect(await check({ kind: "question", payload: { question: "Which?", options: ["only one"] }, why: "Need a choice" })).toMatchObject({ ok: false });
    expect(await check({ kind: "file", payload: { name: "a.pdf", key: "a.pdf" }, why: "report" })).toMatchObject({ ok: false });
    expect(await check("propose everything")).toMatchObject({ ok: false });
  });

  it("requires a source for a finding from a hatchling with internet", async () => {
    const none = await check({ ...finding, sources: [] });
    expect(none).toEqual({ ok: false, errors: ["sources: a finding needs at least one source URL"] });
    const offline = { ...pip, scope: { ...pip.scope, internet: false as const } };
    expect((await check({ ...finding, sources: [] }, offline)).ok).toBe(true);
  });

  it("never lets a run mark its own proposal safe", async () => {
    const del = { ...update, payload: { ops: [{ op: "record.delete", id: "r_1" }] } };
    expect(await check(del)).toMatchObject({ ok: true, item: { risk: "ask" } });
    expect(await check({ ...del, risk: "auto" })).toMatchObject({ ok: true, item: { risk: "ask" } });
    expect(await check(update)).toMatchObject({ ok: true, item: { risk: "auto" } });
    expect(await check({ ...update, risk: "ask" })).toMatchObject({ ok: true, item: { risk: "ask" } });
    expect(await check({ kind: "question", payload: { question: "Which supplier?", options: ["Supplier A", "Supplier B"] }, why: "Two match" })).toMatchObject({ ok: true, item: { risk: "ask" } });
  });

  it("stops early on what the scope plainly forbids", async () => {
    const patch = { kind: "definition-patch", payload: { summary: "Add a field", files: [{ path: "collections/c_suppliers.json", content: "{}" }] }, why: "Needed for prices" };
    expect(await check(patch)).toEqual({ ok: false, errors: ["kind: this hatchling may not change the definition"] });
    expect(await check(patch, { ...pip, scope: { ...pip.scope, definition: ["collections"] } })).toMatchObject({ ok: true, item: { risk: "ask" } });
    const create = { ...update, payload: { ops: [{ op: "record.create", collection: "c_payroll", data: {} }] } };
    expect(await check(create)).toEqual({ ok: false, errors: ["payload: c_payroll is outside the write scope"] });
  });

  it("gives the same proposal in one run the same key, whatever the key order, and a new key in the next run", async () => {
    const a = await deriveKey("run_a", "finding", { title: "x", card: { kind: "note" } });
    expect(a).toMatch(/^k_[0-9a-f]{24}$/);
    expect(await deriveKey("run_a", "finding", { card: { kind: "note" }, title: "x" })).toBe(a);
    expect(await deriveKey("run_b", "finding", { title: "x", card: { kind: "note" } })).not.toBe(a);
    const sql = memoryDb();
    const first = await check(update);
    const again = await check(update);
    if (!first.ok || !again.ok) throw new Error("expected ok");
    const now = at("2026-11-24T07:00:00Z");
    expect(appendItem(sql, pip.id, first.item, now).fresh).toBe(true);
    expect(appendItem(sql, pip.id, again.item, now)).toMatchObject({ seq: 1, fresh: false });
    expect(await check({ ...update, key: "my-own-key-1" })).toMatchObject({ ok: true, item: { key: "my-own-key-1" } });
  });
});

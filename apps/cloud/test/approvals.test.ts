import { describe, expect, it } from "vitest";
import {
  MANUAL_WAIT_MS, SCHEDULED_WAIT_MS, decide, expireApprovals, expireForRun, getApproval, listApprovals, requestApproval, waitingFor,
} from "../src/store/approvals.ts";
import { at, memoryDb } from "./db.ts";

const t0 = at("2026-11-24T07:00:00Z");
const later = (ms: number): Date => new Date(t0.getTime() + ms);
const ask = (sql: ReturnType<typeof memoryDb>, action = "sign in to example.com", scheduled = true) =>
  requestApproval(sql, { run: "run_a", action, detail: "to read prices", scheduled }, t0);

describe("approvals", () => {
  it("raises a waiting card that a scheduled run gives up on after 15 minutes", () => {
    const sql = memoryDb();
    const card = ask(sql);
    expect(card).toMatchObject({ status: "waiting", run: "run_a", action: "sign in to example.com", expiresAt: later(SCHEDULED_WAIT_MS).toISOString() });
    expect(waitingFor(sql, "run_a")).toBe(1);
    expect(expireApprovals(sql, later(SCHEDULED_WAIT_MS - 1))).toEqual([]);
    const expired = expireApprovals(sql, later(SCHEDULED_WAIT_MS));
    expect(expired.map((a) => [a.id, a.status])).toEqual([[card.id, "expired"]]);
    expect(getApproval(sql, card.id)?.status).toBe("expired");
    expect(expireApprovals(sql, later(SCHEDULED_WAIT_MS * 2))).toEqual([]);
    expect(waitingFor(sql, "run_a")).toBe(0);
  });

  it("waits longer when the owner started the run", () => {
    const sql = memoryDb();
    expect(ask(sql, "pay", false).expiresAt).toBe(later(MANUAL_WAIT_MS).toISOString());
  });

  it("cannot be answered after it expired, or twice", () => {
    const sql = memoryDb();
    const late = ask(sql);
    expect(decide(sql, late.id, "once", later(SCHEDULED_WAIT_MS + 1))).toEqual({ ok: false, reason: "expired" });
    const card = ask(sql);
    expect(decide(sql, card.id, "deny", t0)).toMatchObject({ ok: true, approval: { status: "deny" } });
    expect(decide(sql, card.id, "once", t0)).toEqual({ ok: false, reason: "answered" });
    expect(decide(sql, "ap_missing", "once", t0)).toEqual({ ok: false, reason: "unknown" });
  });

  it("remembers always for that action only", () => {
    const sql = memoryDb();
    expect(decide(sql, ask(sql).id, "always", t0).ok).toBe(true);
    expect(ask(sql).status).toBe("always");
    expect(ask(sql, "  sign in to example.com ").status).toBe("always");
    expect(ask(sql, "delete the account").status).toBe("waiting");
    // "once" leaves no rule behind.
    const sql2 = memoryDb();
    decide(sql2, ask(sql2).id, "once", t0);
    expect(ask(sql2).status).toBe("waiting");
  });

  it("keeps no rule for a screen to take over: the owner does it each time", () => {
    const sql = memoryDb();
    const over = "Take over screen: a CAPTCHA";
    expect(decide(sql, ask(sql, over).id, "always", t0)).toMatchObject({ ok: true, approval: { status: "once" } });
    expect(ask(sql, over).status).toBe("waiting");
    // A rule from before this was refused is not followed either.
    sql.exec(`INSERT INTO rules (action, at) VALUES (?, ?)`, over, t0.toISOString());
    expect(ask(sql, over).status).toBe("waiting");
  });

  it("closes cards left by a run that ended", () => {
    const sql = memoryDb();
    ask(sql);
    const other = requestApproval(sql, { run: "run_b", action: "post", detail: "", scheduled: true }, t0);
    expireForRun(sql, "run_a");
    expect(listApprovals(sql).map((a) => [a.run, a.status]).sort()).toEqual([["run_a", "expired"], ["run_b", "waiting"]]);
    expect(getApproval(sql, other.id)?.status).toBe("waiting");
  });

  it("keeps what the owner added after the number, for the run to read with the answer", () => {
    const sql = memoryDb();
    const card = ask(sql);
    expect(decide(sql, card.id, "once", t0, "  only the first three  ")).toMatchObject({ ok: true, approval: { status: "once", remark: "only the first three" } });
    expect(getApproval(sql, card.id)).toMatchObject({ status: "once", remark: "only the first three" });
    const plain = ask(sql, "send the report");
    decide(sql, plain.id, "deny", t0);
    expect(getApproval(sql, plain.id)).not.toHaveProperty("remark");
  });
});

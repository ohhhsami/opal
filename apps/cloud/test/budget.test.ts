import { describe, expect, it } from "vitest";
import { cloudState } from "../src/state.ts";
import { requestApproval } from "../src/store/approvals.ts";
import {
  activeRun, addTokens, budgetHitToday, budgetStopText, canStart, endRun, markBudgetHit, markFinishing, setRun, startRun, tokensLeft, usage,
} from "../src/store/runs.ts";
import { at, memoryDb, pip } from "./db.ts";

const budget = { tokensPerRun: 1000, runsPerDay: 2 };
const morning = at("2026-11-24T07:00:00Z");
const begin = (sql: ReturnType<typeof memoryDb>, id: string, when = morning) => startRun(sql, { id, trigger: "schedule", task: null, base_commit: "c1" }, when);
const asleep = { running: false, exists: true, snapshotAt: null, workspaceBackupAt: null };

describe("budget", () => {
  it("allows one run at a time", () => {
    const sql = memoryDb();
    expect(canStart(sql, budget, morning)).toEqual({ ok: true });
    begin(sql, "run_a");
    expect(canStart(sql, budget, morning)).toMatchObject({ ok: false, reason: "busy" });
    markFinishing(sql, "run_a", "done: fine");
    expect(canStart(sql, budget, morning)).toMatchObject({ ok: false, reason: "busy" });
    endRun(sql, "run_a", morning);
    expect(activeRun(sql)).toBeNull();
    expect(canStart(sql, budget, morning)).toEqual({ ok: true });
  });

  it("with no budget, never refuses a routine for its count", () => {
    const sql = memoryDb();
    for (const id of ["run_a", "run_b", "run_c"]) { begin(sql, id); endRun(sql, id, morning); }
    expect(canStart(sql, null, morning, "schedule")).toEqual({ ok: true });
  });

  it("refuses a run past runsPerDay, says so, and allows it again the next day", () => {
    const sql = memoryDb();
    for (const id of ["run_a", "run_b"]) {
      begin(sql, id);
      endRun(sql, id, morning);
    }
    const refused = canStart(sql, budget, at("2026-11-24T23:59:00Z"));
    expect(refused).toMatchObject({ ok: false, reason: "runs-per-day" });
    expect(refused.ok === false && refused.text).toContain("2 of 2 routine runs today");
    expect(canStart(sql, budget, at("2026-11-25T00:00:01Z"))).toEqual({ ok: true });
  });

  it("never refuses what the owner asked for, and does not charge it to the routines' day", () => {
    const sql = memoryDb();
    for (const id of ["run_a", "run_b"]) { begin(sql, id); endRun(sql, id, morning); }
    expect(canStart(sql, budget, morning, "webhook")).toMatchObject({ ok: false, reason: "runs-per-day" });
    expect(canStart(sql, budget, morning, "manual")).toEqual({ ok: true });
    expect(canStart(sql, budget, morning, "chat")).toEqual({ ok: true });
    const fresh = memoryDb();
    for (const id of ["run_a", "run_b"]) { startRun(fresh, { id, trigger: "manual", task: "x", base_commit: null }, morning); endRun(fresh, id, morning); }
    expect(canStart(fresh, budget, morning, "schedule")).toEqual({ ok: true });
  });

  it("stops a run when its tokens reach tokensPerRun", () => {
    const sql = memoryDb();
    begin(sql, "run_a");
    setRun(sql, "run_a", { status: "running" });
    expect(addTokens(sql, "run_a", 400, budget)).toEqual({ tokens: 400, over: false });
    expect(tokensLeft(sql, "run_a", budget)).toBe(600);
    expect(addTokens(sql, "run_a", 600.4, budget)).toEqual({ tokens: 1000, over: true });
    expect(tokensLeft(sql, "run_a", budget)).toBe(0);
    expect(budgetStopText(budget, 1000)).toBe("Budget reached: 1000 of 1000 tokens this run. Stopped.");
    expect(addTokens(sql, "run_a", -5, budget).tokens).toBe(1000);
    expect(tokensLeft(sql, "run_missing", budget)).toBe(0);
  });

  it("does not charge the day for a run whose machine never started", () => {
    const sql = memoryDb();
    begin(sql, "run_a");
    markFinishing(sql, "run_a", "error: the machine did not start");
    endRun(sql, "run_a", morning);
    expect(usage(sql, morning).runsToday).toBe(0);
    expect(canStart(sql, { tokensPerRun: 1000, runsPerDay: 1 }, morning)).toEqual({ ok: true });
    begin(sql, "run_b");
    addTokens(sql, "run_b", 10, budget);
    markFinishing(sql, "run_b", "error: the machine stopped during the run");
    endRun(sql, "run_b", morning);
    expect(usage(sql, morning).runsToday).toBe(1);
  });

  it("counts today's runs and tokens only", () => {
    const sql = memoryDb();
    begin(sql, "run_y", at("2026-11-23T07:00:00Z"));
    addTokens(sql, "run_y", 900, budget);
    endRun(sql, "run_y", at("2026-11-23T07:10:00Z"));
    begin(sql, "run_a");
    addTokens(sql, "run_a", 120, budget);
    expect(usage(sql, morning)).toEqual({ runsToday: 1, tokensToday: 120 });
  });

  it("shows in the state: waking, running, waiting for approval, over budget, error, asleep", () => {
    const sql = memoryDb();
    const state = () => cloudState(sql, pip, asleep, morning, true);
    expect(state().status).toBe("asleep");
    expect(cloudState(sql, pip, { ...asleep, running: true }, morning).status).toBe("idle");
    begin(sql, "run_a");
    expect(state().status).toBe("waking");
    setRun(sql, "run_a", { status: "running" });
    expect(state().status).toBe("running");
    requestApproval(sql, { run: "run_a", action: "sign in", detail: "", scheduled: true }, morning);
    expect(state().status).toBe("waiting-approval");
    addTokens(sql, "run_a", 77, pip.budget);
    markFinishing(sql, "run_a", "error: the machine stopped during the run");
    endRun(sql, "run_a", at("2026-11-24T07:05:00Z"));
    expect(state()).toMatchObject({ status: "error", lastRun: { id: "run_a", outcome: "error: the machine stopped during the run", tokens: 77 }, budget: { runsToday: 1, tokensToday: 77, tokensPerRun: 60000, runsPerDay: 1 } });
    markBudgetHit(sql, morning);
    expect(state().status).toBe("over-budget");
    // With Budget off in Settings, the half is never shown as over budget.
    expect(cloudState(sql, pip, asleep, morning).status).toBe("error");
    expect(budgetHitToday(sql, at("2026-11-25T07:00:00Z"))).toBe(false);
  });
});

describe("a run's last words", () => {
  it("are kept with the run, so the local half can read them after another run starts", async () => {
    const { getRun, setAnswer } = await import("../src/store/runs.ts");
    const { migrate } = await import("../src/store/sql.ts");
    const sql = memoryDb();
    migrate(sql);
    begin(sql, "run_a");
    const answer = "Daily reading. ".repeat(800) + "End of day two.";
    setAnswer(sql, "run_a", answer);
    endRun(sql, "run_a", morning);
    begin(sql, "run_b");
    expect(getRun(sql, "run_a")).toMatchObject({ status: "done", answer });
    expect(getRun(sql, "run_b")!.answer).toBeNull();
  });
});

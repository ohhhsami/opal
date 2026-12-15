import type { Approval, Card, OwnerRequest, Proposal, Suggestion } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { waitingFor, waitingOwner } from "../src/waiting.ts";

const proposal = (id: string, status: Proposal["status"] = "waiting"): Proposal => ({ id, at: "2026-11-25T10:00:00Z", hatchling: "h_first", kind: "data-ops", title: id, why: id, payload: null, status });
const choice: Card = { id: "card_1", kind: "choice", content: { question: "Which?", options: ["A", "B"], askId: "ask_1" } };
const note: Card = { id: "card_2", kind: "note", content: { text: "x" } };
const away = { chat: false, talk: null, to: null, stage: "closed" as const };
const keys = (s: Parameters<typeof waitingFor>[0]) => waitingFor(s).map((w) => w.key);

describe("what gets a toast that stays", () => {
  it("is every waiting proposal and choice card when neither can be seen", () => {
    expect(keys({ proposals: [proposal("pr_1"), proposal("pr_2", "accepted")], cards: [choice, note], dismissed: [], nav: away })).toEqual(["pr_1", "card_1"]);
  });
  it("leaves out what the open thread already lists, and no more", () => {
    const proposals = ["pr_1", "pr_2", "pr_3", "pr_4"].map((id) => proposal(id));
    expect(keys({ proposals, cards: [], dismissed: [], nav: { ...away, chat: true } })).toEqual(["pr_4"]);
    // A helper's conversation lists none of them.
    expect(keys({ proposals, cards: [], dismissed: [], nav: { ...away, chat: true, to: "h_tidy" } })).toHaveLength(4);
  });
  it("keeps setup in the bell after dismissal and while the owner is in Settings or Apps", () => {
    const setup = { id: "b_1", hatchling: "h_notes", title: "Connect Notion?", target: { kind: "app" as const, name: "Notion" }, steps: ["Choose Connect"] };
    const s = { proposals: [], cards: [], setups: [setup], dismissed: [], nav: away };
    expect(keys(s)).toEqual([setup.id]);
    for (const state of [{ ...s, dismissed: [setup.id] }, ...(["settings", "apps"] as const).map(overlay => ({ ...s, nav: { ...away, overlay } }))]) {
      expect(keys(state)).toEqual([]);
      const all = waitingFor(state, Date.now(), true);
      expect(all).toEqual([{ kind: "setup", key: setup.id, setup }]);
      expect(waitingOwner(all[0])).toBe("h_notes");
    }
  });
  it("leaves out a choice while the canvas is open", () => {
    expect(keys({ proposals: [], cards: [choice], dismissed: [], nav: { ...away, stage: "open" } })).toEqual([]);
  });
  it("stays away once put away", () => {
    expect(keys({ proposals: [proposal("pr_1"), proposal("pr_2")], cards: [choice], dismissed: ["pr_1", "card_1"], nav: away })).toEqual(["pr_2"]);
  });
  it("leaves out what the owner already answered, in the bell too", () => {
    const now = Date.parse("2026-11-25T10:05:00Z");
    const approvals = { h_coach: [{ id: "ap_1", at: "2026-11-25T10:00:00Z", run: "r1", action: "Send an email", detail: "", expiresAt: "2026-11-25T10:15:00Z", status: "waiting" as const }] };
    const s = { proposals: [proposal("pr_1")], cards: [choice], approvals, dismissed: [], answered: ["ap_1", "card_1"], nav: away };
    expect(waitingFor(s, now).map((w) => w.key)).toEqual(["pr_1"]);
    expect(waitingFor(s, now, true).map((w) => w.key)).toEqual(["pr_1"]);
  });
  it("shows what a cloud computer asks first, until it runs out of time", () => {
    const now = Date.parse("2026-11-25T10:05:00Z");
    const ask = (id: string, expiresAt: string, status: Approval["status"] = "waiting"): Approval => ({ id, at: "2026-11-25T10:00:00Z", run: "r1", action: "Send an email", detail: "", expiresAt, status });
    const approvals = { h_coach: [ask("ap_1", "2026-11-25T10:15:00Z"), ask("ap_2", "2026-11-25T10:01:00Z"), ask("ap_3", "2026-11-25T10:15:00Z", "once")] };
    expect(waitingFor({ proposals: [proposal("pr_1")], cards: [], approvals, dismissed: [], nav: { ...away, chat: true, stage: "open" } }, now).map((w) => w.key)).toEqual(["ap_1"]);
    expect(waitingFor({ proposals: [proposal("pr_1")], cards: [], approvals, dismissed: [], nav: away }, now).map((w) => w.key)).toEqual(["ap_1", "pr_1"]);
  });
  it("brings back what the owner must answer inside the nudge, in its toast's place, until it is answered", () => {
    const back = (id: string, opens: Suggestion["opens"]): Suggestion => ({ id, at: "2026-11-25T10:00:00Z", kind: "do", title: id, detail: "", hatchlings: ["h_first"], label: "Answer", opens });
    const s = { proposals: [proposal("pr_1"), proposal("pr_2")], cards: [choice], nudges: [back("nd_1", { kind: "proposal", id: "pr_1" }), back("nd_2", { kind: "choice", id: "ask_1" })], dismissed: ["pr_1"], nav: away };
    const shown = waitingFor(s);
    // The proposal put away comes back as the reminder, with its own answers; the choice is only in the reminder.
    expect(shown.map((w) => [w.key, w.kind, w.because?.id])).toEqual([["pr_2", "proposal", undefined], ["nd_1", "proposal", "nd_1"], ["nd_2", "choice", "nd_2"]]);
    // Answered, nothing is left to remind of.
    expect(keys({ ...s, proposals: [proposal("pr_2")], cards: [] })).toEqual(["pr_2"]);
  });
  it("shows what the heartbeat raised last, wherever the owner is, until it is put away", () => {
    const nudge = (id: string): Suggestion => ({ id, at: "2026-11-25T10:00:00Z", kind: "do", title: id, detail: "", hatchlings: ["h_first"], label: "Do it" });
    const s = { proposals: [proposal("pr_1")], cards: [choice], nudges: [nudge("nd_1"), nudge("nd_2")], dismissed: ["nd_2"], nav: away };
    expect(keys(s)).toEqual(["pr_1", "card_1", "nd_1"]);
    expect(keys({ ...s, nav: { ...away, chat: true, stage: "open" } })).toEqual(["nd_1"]);
    expect(waitingFor(s, Date.now(), true).map((w) => w.key)).toEqual(["pr_1", "card_1", "nd_1", "nd_2"]);
  });
  it("shows a source-backed nudge only for a supported provider destination", () => {
    const source = (id: string): Suggestion => ({ id, at: "", kind: "do", title: "Review requested", detail: "Spring", label: "Open GitHub", hatchlings: ["h_first"], opens: { kind: "app", id } });
    const url = "https://github.com/sample/spring/pull/4";
    expect(keys({ nav: away, proposals: [], cards: [], dismissed: [], nudges: [source(url), source("https://example.org")] })).toEqual([url]);
  });
  it("is all collected by the bell, put away or seen elsewhere or not", () => {
    const s = { proposals: [proposal("pr_1"), proposal("pr_2", "declined")], cards: [choice, note], dismissed: ["pr_1", "card_1"], nav: { ...away, chat: true, stage: "open" as const } };
    expect(waitingFor(s)).toEqual([]);
    expect(waitingFor(s, Date.now(), true).map((w) => w.key)).toEqual(["pr_1", "card_1"]);
  });
});

describe("what a helper needs from the owner", () => {
  const task: OwnerRequest = { id: "rq_1", at: "", hatchling: "h_notes", title: "File receipts", text: "File receipts",
    run: "run_1", topic: null, status: "waiting", note: "Waiting for you", goal: false, tries: 1, options: [], said: "Which folder?" };
  const s = { requests: [task], proposals: [], cards: [], dismissed: [], nav: away };
  it("keeps the question in the bell while Work is open, until answered", () => {
    const open = { ...s, watching: task.id };
    expect(keys(open)).toEqual([]);
    const all = waitingFor(open, Date.now(), true);
    expect(all).toMatchObject([{ kind: "work", action: "Answer", detail: "Which folder?" }]);
    expect(waitingOwner(all[0])).toBe(task.hatchling);
    expect(keys({ ...s, requests: [{ ...task, status: "working" }] })).toEqual([]);
  });
  it("keeps other conversations actionable, deduplicates their cards and waits for setup before offering a retry", () => {
    const blocked = { ...task, status: "open" as const, note: "Model access needed" };
    const setup = { id: "login", title: "Sign in", steps: [], hatchling: task.hatchling,
      target: { kind: "helper-model", hatchling: task.hatchling, agent: "codex", access: "subscription" } as const };
    const state = { ...s, requests: [], otherDecisions: [blocked], otherQuestions: [choice] };
    expect(keys({ ...state, setups: [setup] })).toEqual(["card_1", "login"]);
    expect(waitingFor({ ...state, cards: [choice] })).toMatchObject([{ kind: "choice" }, { kind: "work", detail: "Retry after model setup" }]);
    expect(keys({ ...state, otherDecisions: [], nav: { ...away, stage: "open" } })).toEqual(["card_1"]);
    expect(keys({ ...state, otherDecisions: [{ ...blocked, retryAt: 20 }] })).toEqual(["card_1"]);
  });
  it("keeps failed builds and each pending preview reachable, excluding untouched ideas", () => {
    const growth = { h_notes: { subject: "h_notes", subjectKind: "hatchling", paths: [
      { id: "a", status: "suggested", title: "Organise notes" },
      { id: "b", status: "suggested", title: "Tag receipts", issue: "Build failed" },
    ] } } as never;
    const creatureDrafts = ["one", "two"].map(id => ({ id, doc: { name: id } })) as never;
    const state = { ...s, requests: [], growth, creatureDrafts };
    expect(keys(state)).toEqual(["growth:h_notes:b"]);
    expect(waitingFor(state, Date.now(), true).map(w => w.key)).toEqual(["growth:h_notes:b", "draft:one", "draft:two"]);
  });
  it("shows choices and stopped attempts once and leaves automatic retries alone", () => {
    const goal = { ...task, goal: true, note: "Pick another way", options: ["By month", "By shop"] };
    const stuck = { ...task, id: "rq_2", status: "open" as const, goal: true, note: "Same result three times" };
    expect(waitingFor({ ...s, requests: [goal, stuck, { ...stuck, retryAt: Date.now() }] }).map(w => w.kind === "work" && w.action)).toEqual(["Choose goal", "Review"]);
    expect(keys({ ...s, proposals: [{ ...proposal("p"), run: task.run }] })).toEqual(["p"]);
  });
  it("keeps required questions findable without duplicating canvas cards or optional follow-ups", () => {
    const question = { askId: "ask_1", card: choice.id!, question: "Which?", options: ["A", "B"] };
    const requests = [{ ...task, questions: [question] }];
    expect(waitingFor({ ...s, requests })).toMatchObject([{ kind: "work", detail: "Which?" }]);
    expect(keys({ ...s, requests, cards: [choice] })).toEqual(["card_1"]);
    expect(keys({ ...s, requests, answered: ["card_1"] })).toEqual([]);
    expect(keys({ ...s, requests: [{ ...task, questions: [{ ...question, optional: true }] }] })).toEqual([]);
  });
});

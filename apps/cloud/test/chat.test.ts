import { describe, expect, it } from "vitest";
import type { Core } from "../src/core.ts";
import { recoverWork, SAYS_PER_RUN, ackSummary, afterRun, beginChat, chatReply, chatTask, noteTurn, sayNow } from "../src/run/chat.ts";
import type { RunLoop } from "../src/run/loop.ts";
import { recordUse } from "../src/run/app-access.ts";
import { appendItem } from "../src/store/inbox.ts";
import { endRun, getRun, markFinishing, setRun, startRun, type Trigger } from "../src/store/runs.ts";
import { setMeta } from "../src/store/sql.ts";
import { at, memoryDb, pip } from "./db.ts";

const now = at("2026-11-26T10:00:00Z");

/** The parts of a hatchling's object a chat touches: its storage, what it says, and a loop that starts runs. */
function world(options: { budget?: boolean } = {}) {
  const sql = memoryDb();
  const said: string[] = [];
  const tasks: string[] = [];
  let n = 0;
  const core = { sql, say: async (text: string) => { said.push(text); return true; } } as unknown as Core;
  const loop = {
    begin: async (trigger: Trigger, task: string, accepted?: (id: string) => void) => {
      if (options.budget === false) return { run: null, reason: "over-budget" };
      const id = `run_${++n}`;
      startRun(sql, { id, trigger, task, base_commit: null }, now);
      setRun(sql, id, { status: "running" });
      accepted?.(id);
      tasks.push(task);
      return { run: id };
    },
  } as unknown as RunLoop;
  /** Ends a run the way the loop does, with the agent's last words. */
  const finish = (id: string, outcome: string, words?: string) => {
    if (words !== undefined) setMeta(sql, "run.result", { ok: true, text: words, run: id });
    markFinishing(sql, id, outcome);
    endRun(sql, id, now);
    return getRun(sql, id)!;
  };
  const propose = (run: string, kind: "data-ops" | "finding", key: string) =>
    appendItem(sql, pip.id, { key, run, baseCommit: null, kind, risk: "auto", payload: kind === "finding" ? { title: "t", card: {} } : { ops: [] }, why: "asked in chat", sources: [] }, now).seq;
  return { sql, core, loop, said, tasks, finish, propose };
}

describe("a message the cloud half answers", () => {
  it("becomes a run that is told where the message came from and how old its knowledge is", async () => {
    const w = world();
    setMeta(w.sql, "digest.info", { commit: "abc", sentAt: "2026-11-26T06:00:00.000Z", collections: [], dropped: [] });
    expect(await beginChat(w.core, w.loop, "telegram", ["what is due today?"])).toEqual({ ok: true });
    expect(w.tasks[0]).toContain("through telegram");
    expect(w.tasks[0]).toContain("2026-11-26T06:00:00.000Z");
    expect(w.tasks[0]).toContain("New message from the owner\nwhat is due today?");
    expect(w.tasks[0]).toContain("Never say a change is done");
    expect(w.tasks[0]).not.toContain("Earlier in this chat");
  });

  it("says it knows nothing of the records when no digest has come", () => {
    expect(chatTask(memoryDb(), "telegram", ["hi"], now)).toContain("you know nothing about their records");
  });

  it("carries the chat so far into the next run", async () => {
    const w = world();
    await beginChat(w.core, w.loop, "telegram", ["add milk to the list"]);
    await afterRun(w.core, w.loop, w.finish("run_1", "done: ok", "Proposed. Which list?"));
    await beginChat(w.core, w.loop, "telegram", ["groceries"]);
    expect(w.tasks[1]).toContain("Earlier in this chat\nOwner: add milk to the list\nYou: Proposed. Which list?");
    expect(w.tasks[1]).toContain("New message from the owner\ngroceries");
  });

  it("keeps a message that arrives mid-run and answers it when the run ends", async () => {
    const w = world();
    await beginChat(w.core, w.loop, "telegram", ["first"]);
    expect(await beginChat(w.core, w.loop, "telegram", ["second"])).toEqual({ ok: true });
    expect(await beginChat(w.core, w.loop, "telegram", ["third"])).toEqual({ ok: true });
    expect(w.tasks).toHaveLength(1);
    await afterRun(w.core, w.loop, w.finish("run_1", "done: ok", "One."));
    expect(w.said).toEqual(["One."]);
    expect(w.tasks).toHaveLength(2);
    expect(w.tasks[1]).toContain("New message from the owner\nsecond");
    await afterRun(w.core, w.loop, w.finish("run_2", "done", "Two."));
    expect(w.tasks[2]).toContain("New message from the owner\nthird");
  });

  it("refuses when the day's budget is spent", async () => {
    const w = world({ budget: false });
    expect(await beginChat(w.core, w.loop, "telegram", ["hi"])).toEqual({ ok: false, reason: "over-budget" });
  });
});

describe("the reply", () => {
  it("withholds progress and the final reply when a different app account is now connected", async () => {
    const w = world();
    w.core.hub = (() => ({ appAccess: async () => ({ connections: [], logins: [{ site: "mail.google.com", at: "new", domains: [] }] }) })) as unknown as Core["hub"];
    await beginChat(w.core, w.loop, "telegram", ["Read Gmail"]);
    recordUse(w.sql, "run_1", { kind: "site", id: "mail.google.com", at: "old" });
    expect(await sayNow(w.core, "Old mail")).toMatchObject({ ok: false });
    await afterRun(w.core, w.loop, w.finish("run_1", "done", "Old mail"));
    expect(w.said).toEqual([expect.stringContaining("verify the same app connection")]);
    expect(w.sql.exec("SELECT verification FROM work_queue")).toEqual([{ verification: "unverified" }]);
  });

  it("is the run's last words", async () => {
    const w = world();
    await beginChat(w.core, w.loop, "telegram", ["hi"]);
    expect(chatReply(w.sql, w.finish("run_1", "done: Three things are due.", "Three things are due today."))).toBe("Three things are due today.");
  });

  it("says a proposed change is waiting for the Mac, and never counts a finding as one", async () => {
    const w = world();
    await beginChat(w.core, w.loop, "telegram", ["add milk"]);
    w.propose("run_1", "data-ops", "k_change_1");
    w.propose("run_1", "finding", "k_finding_1");
    await afterRun(w.core, w.loop, w.finish("run_1", "done: ok", "Milk is proposed."));
    expect(w.said).toEqual(["Milk is proposed.\n\nWaiting for your Mac: 1."]);
  });

  it("says why when the run did not finish, and is not another run's words", async () => {
    const w = world();
    await beginChat(w.core, w.loop, "telegram", ["hi"]);
    setMeta(w.sql, "run.result", { ok: true, text: "from an older run", run: "run_0" });
    expect(chatReply(w.sql, w.finish("run_1", "error: Nothing to think with"))).toBe("I could not finish. error: Nothing to think with");
    const done = world();
    await beginChat(done.core, done.loop, "telegram", ["hi"]);
    setMeta(done.sql, "run.result", { ok: true, text: "from an older run", run: "run_0" });
    expect(chatReply(done.sql, done.finish("run_1", "done: finished"))).toBe("No answer was returned.");
  });

  it("is not sent for a run that was not a chat", async () => {
    const w = world();
    startRun(w.sql, { id: "run_s", trigger: "schedule", task: null, base_commit: null }, now);
    await afterRun(w.core, w.loop, w.finish("run_s", "done: ok", "Prices checked."));
    expect(w.said).toEqual([]);
  });
});

describe("speaking before the run is done", () => {
  it("is for a chat run only, and only a few times", async () => {
    const w = world();
    expect((await sayNow(w.core, "hello")).ok).toBe(false);
    startRun(w.sql, { id: "run_s", trigger: "schedule", task: null, base_commit: null }, now);
    expect((await sayNow(w.core, "hello")).ok).toBe(false);
    w.finish("run_s", "done");
    await beginChat(w.core, w.loop, "telegram", ["research this"]);
    for (let i = 0; i < SAYS_PER_RUN; i++) expect((await sayNow(w.core, `step ${i}`)).ok).toBe(true);
    expect((await sayNow(w.core, "one more")).ok).toBe(false);
    expect((await sayNow(w.core, "   ")).ok).toBe(false);
    expect(w.said).toHaveLength(SAYS_PER_RUN);
  });
});

describe("when the Mac wakes and reports", () => {
  it("tells the chat what happened to the changes a chat run proposed, in one line", async () => {
    const w = world();
    await beginChat(w.core, w.loop, "telegram", ["do three things"]);
    const a = w.propose("run_1", "data-ops", "k_change_a");
    const b = w.propose("run_1", "data-ops", "k_change_b");
    const c = w.propose("run_1", "data-ops", "k_change_c");
    const f = w.propose("run_1", "finding", "k_finding_f");
    expect(ackSummary(w.sql, [{ seq: a, outcome: "applied" }, { seq: b, outcome: "held" }, { seq: c, outcome: "stale" }, { seq: f, outcome: "applied" }]))
      .toBe("In your workspace now: 1. Waiting for your choice in Opal: 1. Did not fit: 1.");
    expect(ackSummary(w.sql, [{ seq: a, outcome: "applied", note: "Already applied" }])).toBeNull();
  });

  it("says nothing about what a scheduled run proposed", () => {
    const w = world();
    startRun(w.sql, { id: "run_s", trigger: "schedule", task: null, base_commit: null }, now);
    const seq = w.propose("run_s", "data-ops", "k_change_s");
    expect(ackSummary(w.sql, [{ seq, outcome: "applied" }])).toBeNull();
  });
});

describe("the chat log", () => {
  it("keeps the last twenty turns", () => {
    const sql = memoryDb();
    for (let i = 0; i < 25; i++) noteTurn(sql, "owner", `m${i}`, now);
    const task = chatTask(sql, "telegram", ["now"], now);
    expect(task).not.toContain("Owner: m4\n");
    expect(task).toContain("Owner: m5\n");
    expect(task).toContain("Owner: m24");
  });
});

it("recovers eleven interleaved follow-ups without mixing destinations or replaying an accepted operation", async () => {
  const w = world();
  const routes: unknown[][] = [];
  w.core.say = async (...args) => { routes.push(args); return true; };
  const channels = Array.from({length:12}, (_,i) => i % 2 ? "slack" as const : "telegram" as const);
  for (const [i,channel] of channels.entries()) {
    await beginChat(w.core,w.loop,channel,["message " + i], false,"intake-" + i, channel + "-" + i);
  }
  await beginChat(w.core,w.loop,"telegram",["message 0"], false,"intake-0","telegram-0");
  for (let i=0; i<12; i++) {
    expect(w.tasks[i]).not.toContain("Earlier in this chat");
    const final = w.finish("run_" + (i+1), "done", "reply " + i);
    if (i%2) await recoverWork(w.core,w.loop);
    else await afterRun(w.core,w.loop,final);
    await recoverWork(w.core,w.loop);
  }
  expect(routes).toEqual(channels.map((channel,i) => ["reply " + i,true,channel,"intake-" + i,"reply"]));
  expect(w.sql.exec("SELECT id FROM work_queue WHERE delivery='sent'")).toHaveLength(12);
});

it("resumes a verification reply with the same destination and operation after a lost acknowledgement", async () => {
  const w = world();
  const deliveries = new Map<string, string>();
  let attempts = 0;
  w.core.say = async (text, _reply, channel, request, operation) => {
    const key = JSON.stringify([channel,request,operation]);
    deliveries.set(key,text);
    if (++attempts === 1) throw new Error("Lost acknowledgement");
    return true;
  };
  w.sql.exec("INSERT INTO reply_outbox VALUES(?,?,?,?,'pending')","ack:1applied","slack","original","Verified file_reading");
  await recoverWork(w.core,w.loop);
  await recoverWork(w.core,w.loop);
  await recoverWork(w.core,w.loop);
  expect(attempts).toBe(2);
  expect([...deliveries.values()]).toEqual(["Verified file_reading"]);
  expect(w.sql.exec("SELECT state FROM reply_outbox")).toEqual([{state:"sent"}]);
});

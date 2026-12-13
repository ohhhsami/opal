import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadSettings } from "../src/config.ts";
import { Db } from "../src/data/db.ts";
import { editPriorities, ownerProfile, profilePriorities } from "../src/personal/profile.ts";
import { Services } from "../src/services.ts";
import { spokenTurn } from "../src/voice/turn.ts";
import { newEgg } from "./fixture.ts";

const now = new Date("2026-12-13T12:00:00Z");
const date = (daysAgo: number) => new Date(now.getTime() - daysAgo * 86_400_000);
const open: Db[] = [];
function workspace() {
  const db = new Db(":memory:");
  open.push(db);
  return db;
}
function message(db: Db, daysAgo: number, text: string, extra = {}) {
  const id = randomUUID();
  db.run("INSERT INTO stage(id,kind,at,json) VALUES(?,'bubble',?,?)", id, date(daysAgo).toISOString(), JSON.stringify({ who: "user", text, ...extra }));
  return id;
}
afterEach(() => { for (const db of open.splice(0)) db.close(); });

describe("the owner's workspace priorities", () => {
  it("learns a work topic across days from the owner's chat and ranks stronger evidence first", () => {
    const db = workspace();
    for (const day of [1, 2, 3]) message(db, day, "Read my email.");
    for (const day of [1, 2]) message(db, day, "What's on my calendar?");
    message(db, 1, "Review this pull request.");
    message(db, 1, "Review another pull request.");
    message(db, 2, "Review this pull request.", { who: "hatchling" });
    message(db, 3, "Review this pull request.", { source: "approval" });
    message(db, 3, "Review this pull request.", { source: "task" });
    message(db, 3, "Review this pull request.", { mark: "compacted" });
    message(db, 3, "Review this pull request.", { source: "computer" });
    message(db, 3, "Review this pull request.", { channel: { name: "test" } });
    message(db, 4, "Don't review any pull requests.");
    message(db, 4, "Read the following.\nReview this pull request.");
    message(db, 32, "Review my pull requests.");
    expect(ownerProfile(db, now).priorities).toEqual([
      { source: "requests", label: "Email", days: 3 },
      { source: "requests", label: "Calendar", days: 2 },
    ]);
    expect(profilePriorities(workspace(), now)).toEqual([]);
  });

  it("responds to deleted evidence and bounds the recent transcript", () => {
    const db = workspace();
    const removed = message(db, 3, "Read my email.");
    message(db, 2, "Read my email.");
    expect(profilePriorities(db, now)).toEqual(["Email"]);
    db.run("DELETE FROM stage WHERE id=?", removed);
    expect(profilePriorities(db, now)).toEqual([]);
    for (let i = 0; i < 80; i++) message(db, 1, "Read my email.");
    expect(profilePriorities(db, now)).toEqual([]);
  });

  it("keeps the owner's corrections across reads, retries and fresh requests", () => {
    const db = workspace();
    message(db, 3, "Check my calendar and email.");
    message(db, 2, "Review my calendar and email.");
    let profile = editPriorities(db, 0, { op: "save", previous: "Calendar", label: "Spring launch" }, now);
    expect(profile.priorities).toEqual([{ source: "owner", label: "Spring launch" }, { source: "requests", label: "Email", days: 2 }]);
    expect(() => editPriorities(db, 0, { op: "save", label: "Wrong" }, now)).toThrow("Priorities changed");
    profile = editPriorities(db, profile.revision, { op: "remove", previous: "Email" }, now);
    message(db, 1, "Read my calendar and email.");
    expect(profilePriorities(db, now)).toEqual(["Spring launch"]);
    profile = editPriorities(db, profile.revision, { op: "save", label: "Email" }, now);
    expect(profile.priorities[0]).toEqual({ source: "owner", label: "Email" });
  });

  it("keeps manual priorities with learning off and only uses new requests after restarting it", () => {
    const db = workspace();
    message(db, 3, "Check my inbox.");
    message(db, 4, "Check my inbox.");
    editPriorities(db, 0, { op: "save", label: "Renewals" }, date(3));
    editPriorities(db, 1, { op: "learn", on: false }, date(2));
    message(db, 2, "Check my inbox.");
    expect(profilePriorities(db, date(1))).toEqual(["Renewals"]);
    editPriorities(db, 2, { op: "learn", on: true }, date(1));
    message(db, 0, "Check my inbox.");
    expect(profilePriorities(db, now)).toEqual(["Renewals"]);
    message(db, -1, "Check my inbox.");
    expect(profilePriorities(db, date(-1))).toEqual(["Renewals", "Email"]);
  });
});

it("learns across a typed turn and a local voice turn in the next thread", async () => {
  const egg = await newEgg(false);
  const s = new Services(egg, { settings: { ...loadSettings(), agent: "fake", ears: "local", speaks: false }, keys: {} });
  try {
    const thread = s.stage.thread;
    s.chat("What is on my calendar?");
    await vi.waitFor(() => expect(s.stage.dialogue(thread).some(row => row.who === "hatchling")).toBe(true));
    const first = s.stage.dialogue(thread, 1, "user")[0]!;
    egg.db.run("UPDATE stage SET at=? WHERE id=?", new Date(Date.now() - 86_400_000).toISOString(), first.id);
    s.stage.compacted("h_first");
    const next = s.stage.createThread("Today");
    egg.db.run("INSERT INTO daily_handoffs(thread,previous,summary,cards) VALUES(?,?,?,?)", next, thread, "Asked about email", "[]");
    const turn = { id: randomUUID(), thread: next, screen: "Studio", page: "", record: "", focus: "" };
    await spokenTurn(s, turn, "Check my calendar for tomorrow.");
    await vi.waitFor(() => expect(s.stage.dialogue(next).some(row => row.voiceTurn === turn.id && row.who === "user")).toBe(true));
    expect(profilePriorities(egg.db)).toEqual(["Calendar"]);
  } finally {
    await s.stop();
    await egg.close();
  }
});

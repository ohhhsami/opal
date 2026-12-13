import type { SourceApp } from "@egg/schema";
import { describe, expect, it, vi } from "vitest";
import { appFacts, appRead, type BeatApp } from "../src/hatchlings/heartbeat-app-facts.ts";
import { editPriorities } from "../src/personal/profile.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const now = new Date();
const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
const connected = (app: string): SourceApp => ({ app, name: app, logo: null, stamp: "account1" });
const mail = { threadId: "abc123", subject: "Layout drawings", sender: "Lee", labelIds: ["INBOX", "UNREAD"], messageTimestamp: now.toISOString() };
const event = { summary: "Meet the buyer", start: { dateTime: new Date(+now + 30 * 60_000).toISOString() }, htmlLink: "https://www.google.com/calendar/event?eid=exampleABC" };

async function setup() {
  const driver = new FakeDriver();
  const s = new Services(await newEgg(), { driver, settings: { ...settings }, keys: { cloudUrl: "https://unused.test", cloudToken: "test" } });
  const look = vi.spyOn(driver, "drive").mockResolvedValue({ ok: true, text: '{"nudges":[]}', tokens: 3 });
  vi.spyOn(s.reach, "call").mockResolvedValue({ connections: [] });
  const signed = vi.spyOn(s.sources, "signedIn").mockResolvedValue([connected("gmail"), connected("googlecalendar"), connected("other")]);
  const actions = vi.spyOn(s.sources, "actions").mockImplementation(async app => [{ app, appName: app, action: appRead(app as BeatApp, now).action, name: "List", does: "", args: [], reads: true }]);
  const run = vi.spyOn(s.sources, "run").mockImplementation(async action => ({ ok: true,
    data: JSON.stringify(action === "GMAIL_FETCH_EMAILS" ? { messages: [mail] } : { event_data: { items: [event] } }) }));
  return { s, look, signed, actions, run };
}

async function enable(s: Services, app: BeatApp) {
  const status = await s.heartbeat.apps.status();
  return s.heartbeat.apps.set(app, true, status.apps.find(row => row.app === app)?.connection ?? undefined);
}

describe("heartbeat app reads", () => {
  it("polls only the selected account and an allowlisted read; opens the source without starting a run", async () => {
    const { s, look, signed, actions, run } = await setup();
    await s.heartbeat.beat(now);
    expect(signed).not.toHaveBeenCalled();
    expect(actions).not.toHaveBeenCalled();
    expect((await s.heartbeat.apps.status()).apps.map(a => a.app)).toEqual(["gmail", "googlecalendar"]);
    await enable(s, "gmail");
    editPriorities(s.egg.db, 0, { op: "save", label: "Layout" }, now);
    const [draft] = await s.heartbeat.beat(now);
    expect(draft).toMatchObject({ title: "Unread Gmail message", detail: "Lee · Layout drawings", task: "", opens: { kind: "app", id: "https://mail.google.com/mail/u/0/#inbox/abc123" } });
    expect(run).toHaveBeenCalledExactlyOnceWith("GMAIL_FETCH_EMAILS", { query: "newer_than:1d", label_ids: ["INBOX", "UNREAD"], max_results: 8, include_payload: false, verbose: false }, "gmail", "account1");
    const go = vi.spyOn(s.runs, "start");
    expect(s.nudges.decide(s.nudges.list(now)[0]!.id, true)).toBe(true);
    expect(go).not.toHaveBeenCalled();
    const calls = look.mock.calls.length;
    await s.heartbeat.beat(now);
    expect(run).toHaveBeenCalledTimes(2);
    expect(look).toHaveBeenCalledTimes(calls);
    expect(s.nudges.list(now)).toEqual([]);
    expect(look.mock.calls.every(([opts]) => !opts.prompt.includes("drawings"))).toBe(true);
  });

  it("rejects unrelated or write-capable actions and isolates a failed reader from other apps", async () => {
    const { s, actions, run } = await setup();
    await enable(s, "gmail");
    await enable(s, "googlecalendar");
    actions.mockResolvedValueOnce([{ app: "gmail", appName: "Gmail", action: "GMAIL_FETCH_EMAILS", name: "", does: "", args: [], reads: false }]);
    expect(await s.heartbeat.apps.check(now, [])).toMatchObject([{ title: "Upcoming calendar event" }]);
    expect(run.mock.calls.map(([action]) => action)).toEqual(["GOOGLECALENDAR_EVENTS_LIST"]);
    run.mockRejectedValueOnce(new Error("Offline"));
    expect(await s.heartbeat.apps.check(now, [])).toMatchObject([{ title: "Upcoming calendar event" }]);
    s.settings.heartbeat = false;
    await s.heartbeat.beat(now);
    expect(run).toHaveBeenCalledTimes(3);
  });

  it("can revoke offline, drops replaced or disconnected accounts, and ignores a read revoked in flight", async () => {
    const { s, signed, run } = await setup();
    await enable(s, "gmail");
    signed.mockRejectedValue(new Error("Offline"));
    expect(await s.heartbeat.apps.status()).toMatchObject({ available: false, apps: [{ app: "gmail", enabled: true }] });
    expect(await s.heartbeat.apps.set("gmail", false)).toMatchObject({ apps: [] });
    signed.mockResolvedValue([connected("gmail")]);
    await enable(s, "gmail");
    run.mockImplementationOnce(async () => {
      await s.heartbeat.apps.set("gmail", false);
      return { ok: true, data: JSON.stringify({ messages: [mail] }) };
    });
    expect(await s.heartbeat.apps.check(now, ["Layout"])).toEqual([]);
    await enable(s, "gmail");
    const before = await s.heartbeat.apps.status();
    s.nudges.raise(await s.heartbeat.apps.check(now, ["Layout"]), now);
    expect(s.nudges.list(now)).toHaveLength(1);
    signed.mockResolvedValue([{ ...connected("gmail"), stamp: "account2" }]);
    await expect(s.heartbeat.apps.set("gmail", true, before.apps[0]?.connection ?? undefined)).rejects.toThrow("connection changed");
    expect(s.nudges.list(now)).toEqual([]);
    expect(await s.heartbeat.apps.check(now, ["Layout"])).toEqual([]);
    expect(await s.heartbeat.apps.status()).toMatchObject({ apps: [{ app: "gmail", enabled: false }] });
    await enable(s, "gmail");
    signed.mockResolvedValue([]);
    expect((await s.heartbeat.apps.status()).apps).toEqual([]);
  });

  it("ranks relevant subjects and provider signals, drops unsafe links and ignores full external content", () => {
    const message = (item: unknown) => JSON.stringify({ messages: [item] });
    expect(appFacts("gmail", message(mail), now, [])).toEqual([]);
    expect(appFacts("gmail", message({ ...mail, threadId: "../bad" }), now, ["layout"])).toEqual([]);
    expect(appFacts("gmail", message({ ...mail, messageText: "secret", labelIds: ["INBOX", "UNREAD", "STARRED"] }), now, [])).toMatchObject([{ detail: "Lee · Layout drawings" }]);
    expect(appFacts("googlecalendar", JSON.stringify({ items: [{ ...event, htmlLink: "https://bad.test/calendar/event?eid=x" }] }), now, [])).toEqual([]);
    expect(appFacts("github", JSON.stringify({ data: { notifications: [{ unread: true, reason: "review_requested", subject: { url: "https://api.github.com/repos/owner/repo/pulls/42", title: "Map changes" } }] } }), now, [])).toMatchObject([{ title: "GitHub review requested", url: "https://github.com/owner/repo/pull/42" }]);
  });
});

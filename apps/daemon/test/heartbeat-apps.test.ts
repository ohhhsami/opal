import { describe, expect, it, vi } from "vitest";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const now = new Date();
const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
const connected = (at = "account1") => ({ slug: "github", name: "GitHub", how: "key", state: "on", at });
const data = JSON.stringify({ notifications: [{ unread: true, reason: "review_requested",
  subject: { url: "https://api.github.com/repos/owner/repo/pulls/42", title: "Layout drawings" } }] });

async function setup() {
  const driver = new FakeDriver();
  const s = new Services(await newEgg(), { driver, settings: { ...settings }, keys: { cloudUrl: "https://unused.test", cloudToken: "test" } });
  const look = vi.spyOn(driver, "drive").mockResolvedValue({ ok: true, text: '{"nudges":[]}', tokens: 3 });
  const signed = vi.spyOn(s.reach, "call").mockResolvedValue({ heartbeat: true, connections: [connected()] });
  const actions = vi.spyOn(s.sources, "actions").mockResolvedValue([{ app: "github", appName: "GitHub", action: "github.list_notifications", name: "List", does: "", args: [], reads: true }]);
  const run = vi.spyOn(s.sources, "run").mockResolvedValue({ ok: true, data });
  return { s, look, signed, actions, run };
}

async function enable(s: Services, app: "github") {
  const status = await s.heartbeat.apps.status();
  return s.heartbeat.apps.set(app, true, status.apps.find(row => row.app === app)?.connection ?? undefined);
}

describe("heartbeat app reads", () => {
  it("polls only the selected account and an allowlisted read; opens the source without starting a run", async () => {
    const { s, look, signed, actions, run } = await setup();
    await s.heartbeat.beat(now);
    expect(signed).not.toHaveBeenCalled();
    expect(actions).not.toHaveBeenCalled();
    expect((await s.heartbeat.apps.status()).apps.map(a => a.app)).toEqual(["github"]);
    await enable(s, "github");
    const [draft] = await s.heartbeat.beat(now);
    expect(draft).toMatchObject({ title: "GitHub review requested", task: "", opens: { kind: "app", id: "https://github.com/owner/repo/pull/42" } });
    expect(run).toHaveBeenCalledExactlyOnceWith("github.list_notifications", expect.objectContaining({ perPage: 8 }), "github", "account1");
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

  it("ignores old Google grants and never asks a provider for accounts", async () => {
    const { s, signed, actions } = await setup();
    for (const app of ["gmail", "googlecalendar"]) s.egg.db.setMeta("heartbeat:grant:" + app, "composio:old");
    expect(await s.heartbeat.apps.check(now, [])).toEqual([]);
    expect(signed).not.toHaveBeenCalled();
    expect(actions).not.toHaveBeenCalled();
    expect((await s.heartbeat.apps.status()).apps.map(a => a.app)).toEqual(["github"]);
    expect(signed.mock.calls.map(([, path]) => path)).toEqual(["/connections?heartbeat=1"]);
  });

  it("can revoke offline, drops replaced or disconnected accounts, and ignores a read revoked in flight", async () => {
    const { s, signed, run } = await setup();
    await enable(s, "github");
    signed.mockRejectedValue(new Error("Offline"));
    expect(await s.heartbeat.apps.status()).toMatchObject({ available: false, apps: [{ app: "github", enabled: true }] });
    expect(await s.heartbeat.apps.set("github", false)).toMatchObject({ apps: [] });
    signed.mockResolvedValue({ heartbeat: true, connections: [connected()] });
    await enable(s, "github");
    run.mockImplementationOnce(async () => {
      await s.heartbeat.apps.set("github", false);
      return { ok: true, data };
    });
    expect(await s.heartbeat.apps.check(now, ["Layout"])).toEqual([]);
    await enable(s, "github");
    const before = await s.heartbeat.apps.status();
    s.nudges.raise(await s.heartbeat.apps.check(now, ["Layout"]), now);
    expect(s.nudges.list(now)).toHaveLength(1);
    signed.mockResolvedValue({ heartbeat: true, connections: [connected("account2")] });
    await expect(s.heartbeat.apps.set("github", true, before.apps[0]?.connection ?? undefined)).rejects.toThrow("connection changed");
    expect(s.nudges.list(now)).toEqual([]);
    expect(await s.heartbeat.apps.check(now, ["Layout"])).toEqual([]);
    expect(await s.heartbeat.apps.status()).toMatchObject({ apps: [{ app: "github", enabled: false }] });
    await enable(s, "github");
    signed.mockResolvedValue({ heartbeat: true, connections: [] });
    expect((await s.heartbeat.apps.status()).apps).toEqual([]);
  });
});

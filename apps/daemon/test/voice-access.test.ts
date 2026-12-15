import { afterEach, expect, it, vi } from "vitest";
import { appStatus, appsChanged } from "../src/cloud/app-access.ts";
import { loadSettings } from "../src/config.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools } from "../src/runs/tools.ts";
import { waitingSetups } from "../src/runs/setup-queue.ts";
import { Services } from "../src/services.ts";
import { createVoiceSession } from "../src/voice/session.ts";
import { hostedTurn } from "../src/voice/turn.ts";
import { newEgg } from "./fixture.ts";

let service: Services | undefined;
afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  if (service) { await service.stop(); await service.egg.close(); service = undefined; }
});

async function fresh() {
  const driver = new FakeDriver();
  const sites = ["mail.google.com", "private.example"];
  const connections = [
    { slug: "github", name: "GitHub", state: "on", how: "key" },
    { slug: "linear", name: "Linear", state: "again", how: "link" },
    { slug: "custom", name: "private.example", state: "on", how: "address", url: "https://private.example/secret" },
  ];
  const fetcher = vi.fn(async (url: string) => {
    const path = new URL(url).pathname;
    if (path === "/logins") return Response.json({ logins: sites.map(site => ({ site, domains: [site], at: "now" })) });
    if (path === "/connections") return Response.json({ connections });
    throw new Error("Unexpected request");
  });
  const s = service = new Services(await newEgg(false), {
    driver, settings: { ...loadSettings(), agent: "fake" },
    keys: { cloudUrl: "https://cloud.test", cloudToken: "fake-cloud-key", openai: "test-model" },
    fetcher: fetcher as typeof fetch,
  });
  return { s, driver, sites, connections };
}

it("starts the orb with Apps facts on the first question, then rechecks the actual request", async () => {
  const { s, driver, sites } = await fresh();
  const sessions: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    expect(url).toBe("https://api.openai.com/v1/live/sessions");
    sessions.push(JSON.parse(String(init.body)).session.instructions);
    return Response.json({ session: { id: "test" }, transport: { sdp: "answer" } });
  });
  expect(Object.keys(s.egg.definition.hatchlings)).toEqual(["h_first"]);
  await createVoiceSession(s, "first");
  expect(sessions[0]).toContain("Gmail is connected through a saved website sign-in");
  expect(sessions[0]).toContain("source of truth");
  expect(sessions[0]).toContain("GitHub is connected directly");
  expect(sessions[0]).toContain("Linear needs a new direct connection");
  expect(sessions[0]).not.toMatch(/private\.example|fake-cloud-key|mail\.google\.com/);
  vi.spyOn(s, "route").mockResolvedValue(null);
  const prompts: string[] = [];
  const statuses: string[] = [];
  const results: string[] = [];
  vi.spyOn(driver, "drive").mockImplementation(async o => {
    prompts.push(o.prompt);
    statuses.push(await o.tools.find(t => t.name === "app_status")!.handler({ name: "Gmail" }));
    const tool = o.tools.find(t => t.name === "offer_setup")!;
    results.push(await tool.handler({ kind: "app", name: "Gmail" }));
    return { ok: true, tokens: 1, text: results[0]!, session: null };
  });
  const receipt = await hostedTurn(s, { task: "Is Gmail connected?" });
  expect(receipt).toMatchObject({ pending: true, connectedApps: ["GitHub", "Gmail"] });
  await vi.waitFor(() => expect(s.stage.snapshot().bubbles[0]?.text).toContain("Gmail is already connected"), { timeout: 10000 });
  expect(results).toHaveLength(1);
  expect(statuses).toEqual([receipt.facts]);
  expect(prompts[0]).toContain("Gmail is connected through a saved website sign-in");
  expect(waitingSetups(s)).toEqual([]);
  sites.length = 0;
  await createVoiceSession(s, "second");
  expect(sessions[1]).toContain("No current connection in Apps for Gmail");
});

it("does not request another Gmail connection while a saved route is available", async () => {
  const { s, connections } = await fresh();
  connections.push({ slug: "gmail", name: "Gmail", state: "again", how: "link" });
  const { facts } = await appStatus(s, "Check Gmail");
  expect(facts).toContain("Gmail is connected through a saved website sign-in");
  expect(facts).not.toContain("Gmail needs a new direct connection");
});

it("gives voice, Opal and both helpers the same Apps state through a delegated inbox request and removal", async () => {
  const { s, driver, sites } = await fresh();
  vi.spyOn(s, "route").mockResolvedValue(null);
  const all = s.egg.definition.hatchlings;
  const opal = all.h_first!;
  all.h_mail = { ...opal, kind: "keeper", id: "h_mail", name: "Mail", runs: "cloud+local", scope: { ...opal.scope, internet: ["mail.google.com"] } };
  all.h_planner = { ...opal, kind: "keeper", id: "h_planner", name: "Planner", scope: { ...opal.scope, internet: false } };
  const statuses = () => Promise.all(Object.values(all).map(hatchling => {
    const tools = eggTools(s, { id: hatchling.id, hatchling, origin: "chat", tree: null });
    return tools.find(t => t.name === "app_status")!.handler({ name: "Gmail" });
  }));
  const task = "Check my Gmail for the latest email";
  driver.script({ calls: [
    { tool: "offer_setup", args: { kind: "app", name: "Gmail", resume: true } },
    { tool: "delegate", args: { to: "h_mail", task } },
  ], say: "Mail is checking." }, { say: "Waiting for confirmation." });
  const voice = await hostedTurn(s, { task });
  await vi.waitFor(() => expect(driver.prompts).toHaveLength(2), { timeout: 10000 });
  expect(voice.connectedApps).toContain("Gmail");
  for (const prompt of driver.prompts) expect(prompt).toContain(voice.facts);
  expect(await statuses()).toEqual([voice.facts, voice.facts, voice.facts]);
  expect(waitingSetups(s).filter(c => c.target.kind === "app")).toEqual([]);
  sites.shift();
  appsChanged(s);
  const removed = await appStatus(s, "Gmail");
  expect(removed.facts).toContain("No current connection in Apps for Gmail");
  expect(await statuses()).toEqual([removed.facts, removed.facts, removed.facts]);
});

it("retains a confirmed source during an outage and discards a late result from the previous account", async () => {
  const { s } = await fresh();
  vi.spyOn(s.reach, "call").mockRejectedValue(new Error("offline"));
  expect((await appStatus(s)).connectedApps).toEqual(["Gmail"]);
  const reading = appStatus(s);
  s.keys.cloudToken = "changed";
  expect((await reading).connectedApps).toEqual([]);
});

it("keeps voice usable if the website list stalls", async () => {
  const { s } = await fresh();
  vi.useFakeTimers();
  vi.spyOn(s.logins, "view").mockReturnValue(new Promise(() => {}));
  const reading = appStatus(s);
  await vi.advanceTimersByTimeAsync(1300);
  expect((await reading).connectedApps).toEqual(["GitHub"]);
});

it("refreshes Apps before each model call, including a resumed conversation and the helper's first job", async () => {
  const { s, driver, sites, connections } = await fresh();
  const ask = (request: string) => s.runs.start({ hatchling: "h_first", request, origin: "chat" });
  await ask("What apps are connected?");
  expect(driver.prompts[0]).toContain("Gmail is connected through a saved website sign-in");
  expect(driver.prompts[0]).not.toContain("private.example");
  sites.shift();
  connections[0]!.state = "again";
  await ask("What about now?");
  expect(driver.prompts[1]).toContain("Unlisted apps are unknown");
  expect(driver.prompts[1]).not.toContain("Gmail is connected through a saved website sign-in");
  sites.push("calendar.google.com");
  s.egg.definition.hatchlings.h_events = { ...s.egg.definition.hatchlings.h_first!, id: "h_events", name: "Events", kind: "keeper" };
  await s.runs.start({ hatchling: "h_events", request: "Check my next meeting", origin: "chat", source: "approval" });
  expect(driver.prompts[2]).toContain("Google Calendar is connected through a saved website sign-in");
  expect((await appStatus(s, "Check private.example")).connectedApps).toEqual(["Google Calendar", "private.example"]);
});

it("rechecks Apps even when a later turn only looks at earlier work", async () => {
  const { s, driver, sites } = await fresh();
  vi.spyOn(s, "route").mockResolvedValue(null);
  sites.length = 0;
  s.stage.bubble("hatchling", "I can't access Gmail.");
  sites.push("mail.google.com");
  driver.script({ calls: [{ tool: "other_work", args: {} }], say: "The lookup is pending." });
  const receipt = await hostedTurn(s, { task: "I do have Gmail access though. Recheck available access." });
  await vi.waitFor(() => expect(driver.prompts.length).toBe(1), { timeout: 10000 });
  expect(driver.prompts[0]).toContain("Gmail is connected through a saved website sign-in");
  expect(receipt.connectedApps).toContain("Gmail");
  expect(receipt.operation).toBeTruthy();
  const log = s.runs.log(receipt.operation!);
  expect(log.access).toMatchObject([
    { type: "app_check", connected: ["GitHub", "Gmail"], sitesChecked: true, catalogChecked: true },
  ]);
  expect(JSON.stringify(log.access)).not.toMatch(/private.example|fake-cloud-key|mail.google.com/);
  expect(waitingSetups(s)).toEqual([]);
});

it("switches Gmail sign-ins in one chat and ignores the first sign-in's late response", async () => {
  const { s, driver } = await fresh();
  const view = (at?: string) => ({ cloud: true, open: null, failed: null, logins: at ? [{ site: "mail.google.com", domains: ["google.com"], at }] : [] });
  const first = "2026-12-16T01:01:01.000Z", second = "2026-12-16T01:02:02.000Z";
  const read = vi.spyOn(s.logins, "view").mockResolvedValue(view(first));
  const ask = () => s.runs.start({ hatchling: "h_first", request: "Is Gmail connected?", origin: "chat" });
  await ask();
  expect(driver.prompts[0]).toContain("Sign-in version: " + first);
  const late = Promise.withResolvers<ReturnType<typeof view>>();
  const started = Promise.withResolvers<void>();
  read.mockImplementationOnce(() => { started.resolve(); return late.promise; });
  const pending = appStatus(s, "Gmail");
  await started.promise;
  read.mockResolvedValue(view());
  appsChanged(s);
  await ask();
  expect(driver.prompts[1]).toContain("No current connection in Apps for Gmail");
  read.mockResolvedValue(view(second));
  appsChanged(s);
  await ask();
  late.resolve(view(first));
  expect((await pending).facts).toContain("Sign-in version: " + second);
  expect(driver.prompts[2]).toContain("Sign-in version: " + second);
  expect(driver.prompts[2]).not.toContain(first);
});

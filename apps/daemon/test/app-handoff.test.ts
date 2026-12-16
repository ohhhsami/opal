import { type AppBinding, type Hatchling } from "@egg/schema";
import { afterEach, expect, it, vi } from "vitest";
import { loadSettings } from "../src/config.ts";
import { appProblem, pendingMail } from "../src/runs/app-handoff.ts";
import { hostedTurn } from "../src/voice/turn.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools, type RunContext } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const site: AppBinding = { kind: "site", id: "mail.google.com", at: "mail-one" };
const direct: AppBinding = { kind: "direct", id: "github", at: "github-one" };
let current: Services | undefined;
afterEach(async () => {
  if (!current) return;
  await current.stop();
  await current.egg.close();
  current = undefined;
});

async function fresh() {
  const driver = new FakeDriver();
  const inventory = {
    logins: [{ site: site.id, domains: ["google.com"], at: site.at }],
    connections: [{ slug: direct.id, name: "GitHub", how: "key", state: "on", at: direct.at }],
  };
  const s = current = new Services(await newEgg(false), {
    driver, settings: { ...loadSettings(), agent: "fake" },
    keys: { cloudUrl: "https://test.invalid", cloudToken: "test" }, fetcher: async () => Response.json(inventory),
  });
  const opal = s.egg.definition.hatchlings.h_first!;
  const helper: Hatchling = { ...opal, id: "h_inbox", kind: "researcher", name: "Mail", job: "Check the inbox",
    runs: "cloud+local", scope: { ...opal.scope, definition: false, internet: ["*.google.com"] } };
  const send = vi.spyOn(s.errands, "send").mockImplementation(async (_helper, _task, _talk, _thread, run) => {
    s.runs.requests.waitOn(run!, "Waiting for your computer");
    return "Started";
  });
  vi.spyOn(s.cloud, "provision").mockResolvedValue(undefined);
  const context: RunContext = { id: "run_1", hatchling: opal, tree: null, thread: s.stage.thread, origin: "chat" };
  const tools = eggTools(s, context);
  const tool = (name: string) => tools.find(t => t.name === name)!;
  return { s, driver, inventory, helper, send, context, tool };
}

it("requires an eligible helper before offering an arrival or starting a delegated step", async () => {
  const { s, helper, context, tool } = await fresh();
  await tool("offer_setup").handler({ kind: "app", name: "Gmail", resume: true });
  expect(context.bindings).toEqual([site]);
  const task = "Find the latest sender.";
  for (const h of [
    { ...helper, runs: "local" as const },
    { ...helper, scope: { ...helper.scope, internet: false } },
    { ...helper, scope: { ...helper.scope, internet: ["other.example"] } },
    { ...helper, charter: { levels: { signin: "never" as const } } },
    { ...helper, charter: { levels: { "apps.read": "never" as const } } },
  ]) {
    await expect(tool("bus").handler({ hatchling: h, task })).rejects.toThrow(/helper/);
    s.egg.definition.hatchlings[h.id] = h;
    expect(await tool("delegate").handler({ to: h.id, task })).toMatch(/helper/);
    delete s.egg.definition.hatchlings[h.id];
  }
  expect(s.proposals.list("waiting")).toEqual([]);
  expect(s.egg.db.all("SELECT * FROM work_steps")).toEqual([]);
  expect(appProblem(helper, context, true)).toBeUndefined();
});

it("direct work does not require a browser and respects the requested action", async () => {
  const { helper, context, tool } = await fresh();
  const readOnly: Hatchling = { ...helper, scope: { ...helper.scope, internet: false },
    charter: { levels: { signin: "never", "apps.change": "never" } } };
  await tool("offer_setup").handler({ kind: "app", name: "GitHub", resume: true, action: "read" });
  expect(context.bindings).toEqual([direct]);
  expect(appProblem(readOnly, context, true)).toBeUndefined();
  await tool("offer_setup").handler({ kind: "app", name: "GitHub", resume: true, action: "change" });
  expect(appProblem(readOnly, context, true)).toContain("cannot change");
});

it("carries the original app and thread to a new helper after the owner moves to another chat", async () => {
  const { s, driver, helper, send } = await fresh();
  const thread = s.stage.thread;
  driver.script({ calls: [
    { tool: "offer_setup", args: { kind: "app", name: "Gmail", resume: true } },
    { tool: "bus", args: { hatchling: helper, task: "Find the sender" } },
  ] }, { calls: [{ tool: "computer", args: { task: "Look up the sender" } }] });
  await s.runs.start({ hatchling: "h_first", request: "Find the sender in Gmail", origin: "chat" });
  const card = s.proposals.list("waiting")[0]!;
  s.stage.newThread();
  expect((await s.proposals.decide(card.id, true)).status).toBe("accepted");
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1), { timeout: 10000 });
  expect(send.mock.calls[0]).toMatchObject([expect.objectContaining({ id: helper.id }), "Look up the sender", undefined, thread, expect.any(String), undefined, [site], false]);
});

it("invalidates a pending arrival if the attached account changed", async () => {
  const { s, driver, helper, inventory } = await fresh();
  driver.script({ calls: [{ tool: "bus", args: { hatchling: helper, task: "Read my messages" } }] });
  await s.runs.start({ hatchling: "h_first", request: "Read my Gmail messages", origin: "chat" });
  const [card] = s.proposals.list("waiting");
  const offline = vi.spyOn(s.reach, "call").mockRejectedValue(new Error("offline"));
  const sites = vi.spyOn(s.logins, "view").mockRejectedValue(new Error("offline"));
  expect((await s.proposals.decide(card!.id, true)).status).toBe("waiting");
  offline.mockRestore();
  sites.mockRestore();
  inventory.logins[0]!.at = "replacement";
  expect((await s.proposals.decide(card!.id, true)).status).toBe("stale");
  expect(s.egg.definition.hatchlings[helper.id]).toBeUndefined();
  expect(driver.prompts).toHaveLength(1);
});

it("keeps an explicit lookup bound through a paraphrased delegation without a setup call", async () => {
  const { s, driver, helper, send } = await fresh();
  s.egg.definition.hatchlings[helper.id] = helper;
  const early = "I already read it.";
  driver.script({ calls: [{ tool: "delegate", args: { to: helper.id, task: "Get the sender" } }], say: early },
    { calls: [{ tool: "computer", args: { task: "Report the sender" } }], say: early });
  const result = await s.runs.start({ hatchling: "h_first", request: "Read my latest Gmail message", origin: "chat" });
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1), { timeout: 10000 });
  expect(send.mock.calls[0]?.[6]).toEqual([site]);
  await vi.waitFor(() => expect(s.runs.running()).toHaveLength(0), { timeout: 10000 });
  expect(result?.text).toContain("helper");
  expect(s.stage.history(s.stage.thread).some(b => b.text === early)).toBe(false);
  expect(s.egg.stream.since(0).some(e => e.type === "run" && e.event.type === "text_delta" && e.event.text === early)).toBe(false);
});

it("leaves status, advice and workspace work alone, and withholds unsupported completion", async () => {
  const { s, driver, context } = await fresh();
  for (const source of ["task", "approval"] as const) {
    expect(eggTools(s, { ...context, source }).some(t => t.name === "offer_setup")).toBe(true);
  }
  const ask = (request: string) => s.runs.start({ hatchling: "h_first", origin: "chat", request });
  for (const request of ["Check my Gmail connection", "Check if GitHub is set up", "Add a GitHub field to Contacts", "Read the email field in Contacts", "How do I use GitHub?"]) {
    expect((await ask(request))?.run.status).toBe("done");
  }
  driver.script({ say: "I read your messages." });
  expect((await ask("Read my Gmail messages"))?.run.status).toBe("failed");
  expect(s.stage.history(s.stage.thread).some(b => b.text === "I read your messages.")).toBe(false);
});

it("check email uses the connected mailbox even when the first turn only checks setup", async () => {
  const { s, driver, helper, send } = await fresh();
  s.egg.definition.hatchlings[helper.id] = helper;
  driver.script(
    { calls: [{ tool: "offer_setup", args: { kind: "app", name: "email", resume: true } }], say: "I don’t have access to email." },
    { calls: [{ tool: "delegate", args: { to: helper.id, task: "Find the sender" } }] },
    { calls: [{ tool: "computer", args: { task: "Find the sender" } }] },
  );
  const request = await s.runs.start({ hatchling: "h_first", request: "check email", origin: "chat" });
  expect(request?.run.status).toBe("done");
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1), { timeout: 10000 });
  expect(send.mock.calls[0]?.[6]).toEqual([site]);
  expect(driver.prompts[0]).toContain("eligible helper from h_inbox");
  expect(driver.prompts[1]).toContain("No lookup was started");
  expect(s.stage.history(s.stage.thread).map(b => b.text).join(" ")).not.toMatch(/don’t have access|couldn’t verify/);
});

it("keeps the original Gmail work while the helper computer wakes across follow-ups", async () => {
  const { s, driver, helper, send, inventory } = await fresh();
  s.egg.definition.hatchlings[helper.id] = helper;
  const thread = s.stage.thread;
  const task = "Get me my latest email. Read the current Gmail inbox and show the newest received message.";
  driver.script({ calls: [{ tool: "delegate", args: { to: helper.id, task } }] },
    { calls: [{ tool: "computer", args: { task } }] });
  const parent = await s.runs.start({ hatchling: "h_first", request: task, origin: "chat" });
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1), { timeout: 10000 });
  const id = s.runs.requests.ofRun(parent!.run.id)!;
  const before = s.runs.requests.get(id)?.pendingStep?.id;
  expect(before).toBeTruthy();
  await s.turn("I have Gmail connected");
  await hostedTurn(s, { task: "I am signed in. Can you get me my latest email, please? Follow up on the existing Gmail request." });
  expect(driver.prompts).toHaveLength(2);
  expect(s.runs.requests.get(id)?.pendingStep?.id).toBe(before);
  const lines = s.stage.history(thread).map(b => b.text).filter(t => t.includes("Gmail is connected."));
  expect(lines).toHaveLength(2);
  expect(lines.join(" ")).not.toContain("couldn’t verify");
  expect(send).toHaveBeenCalledTimes(1);
  // No matching follow-up means no pause before registering this new turn.
  expect(pendingMail(s, thread, "h_first", "Get my latest email from Lee")).toBeUndefined();
  expect(pendingMail(s, "elsewhere", "h_first", "I have Gmail connected")).toBeUndefined();
  inventory.logins[0]!.at = "replacement";
  expect(await pendingMail(s, thread, "h_first", "I have Gmail connected")).toBeUndefined();
});

it("keeps a change and its original sign-in attached to a retry without an app name", async () => {
  const { s, driver, helper, inventory, send } = await fresh();
  s.egg.definition.hatchlings[helper.id] = helper;
  driver.script({ calls: [{ tool: "offer_setup", args: { kind: "app", name: "Gmail", resume: true, action: "change" } }] },
    { calls: [{ tool: "computer", args: { task: "Finish the request" } }] });
  const run = await s.runs.start({ hatchling: helper.id, request: "Handle the last one", origin: "chat" });
  const request = s.runs.requests.ofRun(run!.run.id)!;
  await vi.waitFor(() => expect(s.runs.requests.get(request)?.status).toBe("open"));
  inventory.logins[0]!.at = "replacement";
  expect(s.carryOn(request)).toBe(true);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1), { timeout: 10000 });
  // The actual dispatch guard receives the original version, so it can reject the switch.
  expect(send.mock.calls[0]?.slice(6)).toEqual([[site], true]);
  expect(appProblem({ ...helper, charter: { levels: { "apps.change": "never" } } },
    { appTask: true, bindings: [site], appChange: true }, true)).toContain("cannot change");
});

it("takes ownership before the chat classifier finishes, even when a helper is asked directly", async () => {
  const { s, driver, helper, send } = await fresh();
  s.egg.definition.hatchlings[helper.id] = helper;
  const classification = Promise.withResolvers<boolean>();
  driver.script({ calls: [{ tool: "computer", args: { task: "Find the sender" } }] });
  const result = await s.runs.start({ hatchling: helper.id, request: "Read my latest Gmail message", origin: "chat", asks: classification.promise });
  classification.resolve(false);
  expect(send).toHaveBeenCalledTimes(1);
  const request = s.runs.requests.ofRun(result!.run.id)!;
  expect(s.runs.requests.get(request)).toMatchObject({ status: "waiting", note: "Waiting for your computer" });
});

import { type AppBinding, type AppInventory, type Hatchling, type SiteProblem } from "@egg/schema";
import { afterEach, expect, it, vi } from "vitest";
import { appStatus, appsChanged } from "../src/cloud/app-access.ts";
import { loadSettings } from "../src/config.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { hostedTurn } from "../src/voice/turn.ts";
import { newEgg } from "./fixture.ts";

let service: Services | undefined;
afterEach(async () => {
  vi.useRealTimers();
  if (service) { await service.stop(); await service.egg.close(); service = undefined; }
});

const mail: AppBinding = { kind: "site", id: "mail.google.com", at: "A" };
const key: AppBinding = { kind: "direct", id: "github", at: "A" };
const answer = "Private result from account A.";

async function world(binding = mail) {
  const state = { version: "A", offline: false, capable: true, siteProblem: undefined as SiteProblem | undefined, used: [binding], answer, items: [] as object[], finishing: false };
  const inventory = (): AppInventory => ({
    connections: state.version ? [{ slug: "github", name: "GitHub", state: "on", how: "key", at: state.version }] : [],
    logins: state.version ? [{ site: mail.id, domains: ["google.com"], binding: state.version, at: "renewed" }] : [],
  });
  const launches: { operation: string; appBindings?: AppBinding[] }[] = [];
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    if (path === "/apps/access") {
      if (state.offline) throw new Error("offline");
      return Response.json(inventory());
    }
    if (path.endsWith("/state")) return Response.json({ status: "idle", appBindings: state.capable, operationReceipts: true });
    if (path.endsWith("/run")) {
      launches.push(JSON.parse(String(init?.body)));
      return Response.json({ run: "run_c" + launches.length });
    }
    if (path.includes("/runs/")) {
      const outcome = state.siteProblem?.reason === "incomplete" ? "stopped: Website sign-in was not completed." : state.siteProblem ? "error: sign-in" : "done";
      return Response.json({ id: path.split("/").pop(), status: state.finishing ? "finishing" : "done", outcome, siteProblem: state.siteProblem, answer: state.answer, appUses: state.used });
    }
    if (path.endsWith("/inbox")) return Response.json({ items: state.items, cursor: 0 });
    if (path.endsWith("/digest") || path.endsWith("/ack")) return Response.json({ ok: true });
    throw new Error("Unexpected request: " + path);
  });
  const driver = new FakeDriver();
  const s = service = new Services(await newEgg(false), { driver, settings: { ...loadSettings(), agent: "fake" },
    keys: { cloudUrl: "https://cloud.test", cloudToken: "test" }, fetcher: fetcher as typeof fetch });
  const opal = s.egg.definition.hatchlings.h_first!;
  const h: Hatchling = { ...opal, id: "h_mail", name: "Mail", kind: "researcher", runs: "cloud+local", scope: { ...opal.scope, internet: true } };
  s.egg.definition.hatchlings[h.id] = h;
  const task = binding.kind === "site" ? "Read my Gmail inbox" : "Check GitHub issues";
  const thread = s.stage.thread;
  s.runs.requests.opened(thread, h.id, task, "local");
  const request = s.runs.requests.ofRun("local")!;
  const send = async (bindings?: AppBinding[]) => {
    const result = await s.errands.send(h, task, undefined, thread, "local", "answer", bindings);
    s.errands.stop();
    return result;
  };
  const status = () => s.runs.requests.get(request)?.status;
  const delivered = () => JSON.stringify([s.stage.history(thread), s.runs.requests.get(request),
    s.egg.db.meta("handoff:" + launches[0]?.operation), s.egg.db.meta("cloud:errands")]);
  return { s, h, task, thread, state, launches, request, send, status, delivered, fetcher, inventory, driver };
}

it.each([mail, key])("pins the actual $kind route even on a direct handoff, rechecks it on cache hits", async binding => {
  const { s, state, status, send, launches, delivered } = await world(binding);
  expect(await send()).toContain("Started");
  expect(launches[0]?.appBindings).toEqual([binding]);
  await s.errands.check();
  expect(status()).toBe("done");
  expect(delivered()).toContain(answer);
  expect(await send([binding])).toBe(answer);
  state.version = "B";
  expect(await send([binding])).not.toContain(answer);
  expect(launches).toHaveLength(1);
});

it.each([
  ["challenge", "still requires verification on the helper’s computer"],
  ["renewal", "couldn’t refresh Gmail from your Mac"],
  ["unverified", "couldn’t verify the saved Gmail session"],
] as const)("explains a %s failure without delivering an unverified answer", async (reason, expected) => {
  const { s, state, status, send, delivered } = await world();
  await send([mail]);
  state.siteProblem = { site: mail.id, reason };
  state.used = [];
  await s.errands.check();
  expect(status()).toBe("open");
  expect(delivered()).toContain(expected);
  expect(delivered()).not.toContain(answer);
});

it.each([
  ["renewal", "Opal couldn’t refresh Gmail from your Mac. Open Apps → Gmail → Update sign-in."],
  ["incomplete", "Gmail sign-in wasn’t completed. I left this request open."],
] as const)("reports %s and starts a fresh operation only on explicit retry", async (reason, note) => {
  const { s, h, task, thread, request, state, launches, send, status, delivered } = await world();
  await send([mail]);
  state.siteProblem = { site: mail.id, reason };
  state.used = [];
  state.finishing = true;
  state.items = [{ seq: 1, key: "k_end_run_c1", hatchling: h.id, run: "run_c1", at: "now", baseCommit: null,
    kind: "finding", risk: "auto", payload: { title: answer }, why: answer, appBindings: [mail], appUses: [] }];
  expect(await s.cloud.pull(h)).toEqual([{ seq: 1, outcome: "rejected", note }]);
  expect(JSON.stringify(s.stage.snapshot())).not.toContain(answer);
  state.items = [];
  await s.errands.check();
  expect(status()).toBe("waiting");
  state.finishing = false;
  await s.errands.check();
  await s.errands.check();
  expect(status()).toBe("open");
  expect(delivered()).toContain(note);
  expect(delivered()).not.toContain(answer);
  expect(delivered()).not.toContain("stale");
  expect(launches).toHaveLength(1);
  state.siteProblem = undefined;
  state.used = [mail];
  s.runs.requests.opened(thread, h.id, task, "retry", undefined, request);
  for (let i = 0; i < 2; i++) await s.errands.send(h, task, undefined, thread, "retry", "answer", [mail]);
  expect(launches).toHaveLength(2);
  expect(launches[1]!.operation).not.toBe(launches[0]!.operation);
  await s.errands.check();
  expect(status()).toBe("done");
  expect(delivered()).toContain(answer);
});

it("does not suggest a new sign-in when the Mac still has the account profile", async () => {
  const { s, state, send, delivered } = await world();
  const marker = vi.spyOn(s.logins, "hasProfile").mockReturnValue(true);
  await send([mail]);
  state.siteProblem = { site: mail.id, reason: "renewal" };
  state.used = [];
  await s.errands.check();
  expect(marker).toHaveBeenCalledWith(mail.id, mail.at);
  expect(delivered()).toContain("couldn’t refresh Gmail from your Mac");
  expect(delivered()).not.toContain("Update sign-in");
});

it("does not make up a startup failure from a finding, or rotate a possibly executed operation", async () => {
  const { s, h, state, send, launches, delivered } = await world();
  await send([mail]);
  state.siteProblem = { site: "calendar.google.com", reason: "renewal" };
  state.used = [];
  state.items = [{ seq: 1, key: "k_end_run_c1", hatchling: h.id, run: "run_c1", at: "now", baseCommit: null,
    kind: "finding", risk: "auto", payload: { title: "Run failed" }, why: "Gmail sign-in expired", appBindings: [mail], appUses: [] }];
  await s.errands.check();
  expect(delivered()).not.toMatch(/Update sign-in|Calendar|Private result|sign-in expired/);
  expect(s.egg.db.meta("auth-retry:" + launches[0]!.operation)).toBeFalsy();
  expect(s.egg.db.get("SELECT outcome FROM cloud_receipts WHERE seq=1")).toMatchObject({ outcome: "stale" });
});

it.each(["removed", "replaced", "late switch", "dropped", "unverified", "failed read", "different route"])("keeps results out of the chat and cache when %s", async mode => {
  const { s, state, status, send, delivered, request } = await world();
  expect(await send([mail])).toContain("Started");
  if (mode === "removed" || mode === "replaced") { state.version = mode === "removed" ? "" : "B"; appsChanged(s); }
  if (mode === "late switch") s.judge = async () => { state.version = "B"; appsChanged(s); return null; };
  if (mode === "dropped") s.runs.requests.drop(request);
  if (mode === "unverified") state.used = [];
  if (mode === "failed read") state.answer = "I couldn’t read Gmail. " + answer;
  if (mode === "different route") state.used = [key];
  await s.errands.check();
  expect(status()).toBe(mode === "dropped" ? "dropped" : "open");
  expect(delivered()).not.toContain(answer);
  expect(s.egg.db.meta("cloud:errands")).toBe("[]");
});

it("retries verification after an outage without running the job again", async () => {
  const { s, state, status, send, launches, delivered } = await world(key);
  await send([key]);
  state.offline = true;
  await s.errands.check();
  expect(status()).toBe("waiting");
  expect(delivered()).not.toContain(answer);
  state.offline = false;
  await s.errands.check();
  expect(status()).toBe("done");
  expect(launches).toHaveLength(1);
});

it("cannot dispatch a queued app job under a replacement key or to an outdated worker", async () => {
  const { s, state, send, launches, status } = await world(key);
  state.offline = true;
  expect(await send([key])).toContain("Waiting");
  state.offline = false;
  state.version = "B";
  await s.errands.check();
  expect(status()).toBe("open");
  expect(launches).toEqual([]);
  state.capable = false;
  expect((await s.cloud.runNow(s.egg.definition.hatchlings.h_mail!, "GitHub", false, undefined, undefined, undefined, [key])).error).toContain("Update");
  expect(launches).toEqual([]);
});

it("rejects an old finding when the inbox arrives before the answer", async () => {
  const { s, h, state } = await world();
  state.version = "B";
  state.items = [{ seq: 1, key: "finding_1", hatchling: h.id, run: "run_c1", at: "now", baseCommit: null,
    kind: "finding", risk: "auto", payload: { title: answer }, why: answer, appBindings: [mail], appUses: [mail] }];
  expect(await s.cloud.pull(h)).toMatchObject([{ seq: 1, outcome: "stale" }]);
  expect(JSON.stringify(s.stage.snapshot())).not.toContain(answer);
});

it("shares a slow opening check with the first request and publishes its actual result", async () => {
  const { s, fetcher, inventory } = await world();
  vi.useFakeTimers();
  const pending = Promise.withResolvers<Response>();
  fetcher.mockReturnValueOnce(pending.promise);
  const initial = appStatus(s);
  const spoken = appStatus(s, "Check my Gmail for the latest email");
  await vi.advanceTimersByTimeAsync(1200);
  expect((await initial).sitesChecked).toBe(false);
  await vi.advanceTimersByTimeAsync(100);
  pending.resolve(Response.json(inventory()));
  const current = await spoken;
  expect(current.connectedApps).toEqual(["GitHub", "Gmail"]);
  expect(current.facts).toContain("Sign-in version: A");
  expect(current.facts).toContain("Direct version: A");
  expect(fetcher.mock.calls.filter(([url]) => url.endsWith("/apps/access"))).toHaveLength(1);
  expect(s.egg.stream.since(0).filter(e => e.type === "apps").at(-1)).toMatchObject({ status: current });
});

it("handles the first spoken Gmail request once, through Opal, a helper, its computer and back to that chat", async () => {
  const { s, h, request, launches, driver } = await world();
  s.runs.requests.drop(request);
  s.stage.newThread();
  const thread = s.stage.thread;
  vi.spyOn(s, "route").mockResolvedValue(null);
  const task = "Can you check my Gmail for the latest email?";
  driver.script({ say: "I can’t access Gmail." }, { calls: [
    { tool: "offer_setup", args: { kind: "app", name: "Gmail", action: "read", resume: true } },
    { tool: "delegate", args: { to: h.id, task: "Find the latest email" } },
  ], say: "I can't access Gmail." }, { calls: [
    { tool: "computer", args: { task: "Find the latest email" } },
  ], say: "I already read it." });
  const receipt = await hostedTurn(s, { task });
  expect(receipt.connectedApps).toContain("Gmail");
  await vi.waitFor(() => expect(launches).toHaveLength(1), { timeout: 8000 });
  s.errands.stop();
  expect(launches[0]?.appBindings).toEqual([mail]);
  expect(driver.prompts).toHaveLength(3);
  expect(driver.prompts[0]).toContain("eligible helper from h_mail");
  expect(driver.prompts[1]).toContain("No lookup was started");
  for (const prompt of driver.prompts) expect(prompt).toContain(receipt.facts);
  const words = () => s.stage.history(thread).map(x => x.text).join(" ");
  expect(words()).not.toMatch(/can['’]t access Gmail|already read it|Private result/);
  s.stage.newThread();
  await s.errands.check();
  await s.errands.check();
  expect(words().split(answer)).toHaveLength(2);
  expect(s.stage.history(s.stage.thread).some(x => x.text === answer)).toBe(false);
  expect(launches).toHaveLength(1);
});

it("blocks a delegated step on confirmed startup failure without waking it again", async () => {
  const { s, h, request, task, launches, driver, state } = await world();
  s.runs.requests.drop(request);
  s.stage.newThread();
  vi.spyOn(s, "route").mockResolvedValue(null);
  driver.script({ calls: [{ tool: "delegate", args: { to: h.id, task } }] },
    { calls: [{ tool: "computer", args: { task } }] });
  await hostedTurn(s, { task });
  await vi.waitFor(() => {
    expect(launches).toHaveLength(1);
    expect(s.runs.running()).toHaveLength(0);
  }, { timeout: 10000 });
  s.errands.stop();
  state.siteProblem = { site: mail.id, reason: "renewal" };
  state.used = [];
  const carry = vi.spyOn(s, "carryOn");
  await s.errands.check();
  s.steps.drain();
  s.runs.requests.reviewPartial();
  await s.errands.check();
  const parent = s.runs.requests.inView().find(r => r.hatchling === "h_first");
  expect(parent?.pendingStep).toMatchObject({ state: "blocked" });
  const child = s.runs.requests.get(parent!.pendingStep!.id);
  expect(child).toMatchObject({ status: "open", note: expect.stringContaining("Update sign-in") });
  expect(child?.retryAt).toBeUndefined();
  expect(carry).not.toHaveBeenCalled();
  expect(launches).toHaveLength(1);
  expect(s.egg.db.meta("cloud:errands")).toBe("[]");
});

it("allows a new check after timeout and discards even later responses from the timed out check", async () => {
  const { s, state, fetcher, inventory } = await world();
  vi.useFakeTimers();
  const slow = Promise.withResolvers<Response>();
  const old = inventory();
  fetcher.mockReturnValueOnce(slow.promise);
  const check = appStatus(s, "GitHub");
  await vi.advanceTimersByTimeAsync(6000);
  expect((await check).catalogChecked).toBe(false);
  state.version = "B";
  const current = await appStatus(s, "GitHub");
  expect(current.facts).toContain("Direct version: B");
  slow.resolve(Response.json(old));
  await vi.advanceTimersByTimeAsync(1);
  expect(s.egg.stream.since(0).filter(e => e.type === "apps").at(-1)).toMatchObject({ status: current });
});

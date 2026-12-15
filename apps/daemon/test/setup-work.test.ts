import { afterEach, expect, it, vi } from "vitest";
import { appsChanged } from "../src/cloud/app-access.ts";
import { loadSettings } from "../src/config.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { refreshSetups } from "../src/runs/setup-offer.ts";
import { skipSetup, waitingSetups } from "../src/runs/setup-queue.ts";
import { eggTools } from "../src/runs/tools.ts";
import { setupReply } from "../src/runs/setup-reply.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

let service: Services | undefined;
afterEach(async () => {
  if (!service) return;
  await service.stop();
  await service.egg.close();
  service = undefined;
});

async function task(initial?: "outage" | "signing-in") {
  const driver = new FakeDriver();
  const s = service = new Services(await newEgg(false), {
    settings: { ...loadSettings(), agent: "fake" }, driver,
    keys: { cloudUrl: "https://cloud.test", cloudToken: "test-only" },
    fetcher: async () => Response.json({ connections: [] }),
  });
  const thread = s.stage.thread;
  const site = "mail.google.com";
  const empty = { cloud: true, open: null, failed: null, logins: [] };
  const view = vi.spyOn(s.logins, "view").mockResolvedValue(empty);
  if (initial === "outage") view.mockRejectedValue(new Error("offline"));
  if (initial === "signing-in") view.mockResolvedValue({ ...empty, open: site });
  const ready = () => view.mockResolvedValue({ ...empty, logins: [{ site, domains: ["google.com"], at: new Date().toISOString() }] });
  const request = "Find unread mail in Gmail";
  driver.script({ calls: [{ tool: "offer_setup", args: { kind: "app", name: "Gmail", resume: true } }], say: "Waiting for sign-in." }, { say: "Inbox checked." });
  s.stage.bubble("user", request);
  const out = await s.runs.start({ hatchling: "h_first", request, origin: "chat" });
  const id = s.runs.requests.ofRun(out!.run.id)!;
  expect(s.runs.requests.get(id)).toMatchObject({ status: "waiting", note: "Waiting for app access" });
  expect(waitingSetups(s)).toHaveLength(1);
  return { s, driver, thread, id, ready, view, empty, site };
}

it("resumes once, but leaves an unverified inbox claim open without a judge", async () => {
  const { s, driver, thread, id, ready, view, empty, site } = await task();
  view.mockResolvedValueOnce({ ...empty, open: site });
  await refreshSetups(s);
  view.mockRejectedValueOnce(new Error("offline"));
  await refreshSetups(s);
  expect(driver.prompts).toHaveLength(1);
  expect(waitingSetups(s)).toHaveLength(1);
  s.stage.newThread();
  ready();
  await Promise.all([refreshSetups(s), refreshSetups(s)]);
  await vi.waitFor(() => expect(s.runs.requests.get(id)?.status).toBe("open"), { timeout: 10000 });
  expect(driver.prompts).toHaveLength(2);
  expect(driver.prompts[1]).toContain("opens mail.google.com automatically");
  expect(s.runs.requests.threadOf(id)).toBe(thread);
  expect(s.runs.requests.get(id)?.note).toBe("App result unverified");
  expect(s.stage.dialogue(thread, 5).map(b => b.text)).not.toContain("Inbox checked.");
  expect(waitingSetups(s)).toEqual([]);
});

it.each(["outage", "signing-in"] as const)("offers a way forward while waiting for %s", async initial => {
  const { s, driver, thread, id, ready } = await task(initial);
  expect(waitingSetups(s)[0]?.target.kind).toBe(initial === "outage" ? "retry-access" : "app");
  expect(setupReply(s, thread, "Okay")).toBe(true);
  expect(driver.prompts).toHaveLength(1);
  ready();
  await refreshSetups(s);
  await vi.waitFor(() => expect(s.runs.requests.get(id)?.status).toBe("open"), { timeout: 10000 });
  expect(driver.prompts).toHaveLength(2);
});

it.each(["skip", "drop", "account"])("never resumes on a late confirmation after %s", async reason => {
  const { s, driver, id, ready } = await task();
  if (reason === "skip") skipSetup(s, waitingSetups(s)[0]!.id);
  if (reason === "drop") s.runs.requests.drop(id);
  if (reason === "account") s.keys.cloudToken = "another-account";
  ready();
  await refreshSetups(s);
  expect(s.runs.requests.get(id)?.status).toBe(reason === "drop" ? "dropped" : "open");
  expect(waitingSetups(s)).toEqual([]);
  expect(driver.prompts).toHaveLength(1);
});

it("keeps the same shared account when its first call creates a copy key", async () => {
  const { s } = await task();
  s.keys = { networkUrl: "https://network.test", networkAccount: { id: "a_1", name: "Ana" }, networkToken: "simulation" };
  const mark = s.reach.setupMark;
  s.keys.copyKey = "initial";
  s.keys.copyBegun = true;
  expect(s.reach.setupMark).toBe(mark);
  s.keys.networkAccount = { id: "a_2", name: "Ben" };
  expect(s.reach.setupMark).not.toBe(mark);
});

it("stops the original turn's local tools even after the guide is dismissed", async () => {
  const { s, thread, id } = await task();
  const r = s.runs.requests.get(id)!;
  const handler = vi.fn().mockResolvedValue("ran");
  const context = { id: r.run!, origin: "chat", thread, tree: null, hatchling: s.egg.definition.hatchlings.h_first!, pausedForSetup: true };
  const tools = eggTools(s, context, [{ name: "interact", description: "test", label: () => "test", shape: {}, handler }]);
  expect(setupReply(s, thread, "Not now")).toBe(true);
  expect(await tools.find(t => t.name === "interact")!.handler({})).toContain("Waiting for Apps");
  expect(handler).not.toHaveBeenCalled();
});

it("a direct OK opens only the outstanding guide and does not grant or launch anything", async () => {
  const { s, thread, driver } = await task();
  const [card] = waitingSetups(s);
  expect(setupReply(s, thread, "OK")).toBe(true);
  expect(s.egg.stream.since(0)).toContainEqual(expect.objectContaining({ type: "setup.open", id: card!.id, thread }));
  expect(waitingSetups(s)).toEqual([card]);
  s.stage.bubble("hatchling", "Another question?");
  expect(setupReply(s, thread, "OK")).toBe(false);
  expect(driver.prompts).toHaveLength(1);
});

it("resumes once on a remote sign-in while Apps and the original chat are closed", async () => {
  const { s, driver, thread, id, ready } = await task();
  s.stage.newThread();
  ready();
  appsChanged(s);
  appsChanged(s);
  await vi.waitFor(() => expect(s.runs.requests.get(id)?.status).toBe("open"), { timeout: 10000 });
  expect(driver.prompts).toHaveLength(2);
  expect(driver.prompts[1]).toContain("opens mail.google.com automatically");
  expect(s.runs.requests.threadOf(id)).toBe(thread);
  expect(waitingSetups(s)).toEqual([]);
});

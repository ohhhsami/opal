// Opal can do anything the owner can in Opal, through the app's own API (plan/05-agent-runtime.md).
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/app.ts";
import { startDaemon } from "../src/main.ts";
import { failedLine } from "../src/runs/failed.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { eggTools, type RunContext } from "../src/runs/tools.ts";
import { Services } from "../src/services.ts";
import { first, newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
const freePort = () => new Promise<number>((resolve) => { const s = createServer(); s.listen(0, "127.0.0.1", () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); }); });

async function daemon() {
  const services = new Services(await newEgg(), { driver: new FakeDriver(), settings, keys: {} });
  const app = Object.assign(new App(), { boot: async () => undefined, services });
  const d = await startDaemon({ app, port: await freePort() });
  const tool = (origin: RunContext["origin"]) => eggTools(services, { id: "run_x", hatchling: first(services.egg), tree: null, origin }).find((t) => t.name === "app");
  return { s: services, d, tool };
}

describe("the app tool", () => {
  it("shows Opal what each route takes, and answers a waiting card in the owner's turn", async () => {
    const { s, d, tool } = await daemon();
    try {
      const app = tool("chat")!;
      expect(app.label({ look: "" })).toBe("looking at Opal");
      expect(app.label({ method: "GET", path: "/api/proposals" })).toBe("using Opal");
      expect(await app.handler({ look: "proposals" })).toContain("POST /api/proposals/:id");
      const p = s.proposals.create({ hatchling: "h_first", kind: "question", title: "Go on?", why: "Go on?", payload: {} });
      expect(await app.handler({ method: "POST", path: `/api/proposals/${p.id}`, body: { accept: false } })).toMatch(/^200/);
      expect(s.proposals.get(p.id)?.status).toBe("declined");
      const merge = s.proposals.create({ hatchling: "h_pip", kind: "merge", title: "Review merge", why: "Share a computer", payload: { into: "h_pip", from: "h_kit" } });
      expect(await app.handler({ method: "POST", path: `/api/proposals/${merge.id}`, body: { accept: true } })).toContain("owner decides");
      expect(s.proposals.get(merge.id)?.status).toBe("waiting");
    } finally { await d.close(); }
  });

  it("shares setup requests between the bell and Opal without changing the setting", async () => {
    const { s, d, tool } = await daemon();
    try {
      s.settings.polish = false;
      const offer = eggTools(s, { id: "setup", origin: "chat", hatchling: first(s.egg), tree: null }).find(t => t.name === "offer_setup")!;
      await offer.handler({ kind: "polish" });
      const url = `http://127.0.0.1:${d.port}/api`;
      const { setups } = await (await fetch(url + "/snapshot")).json();
      expect(setups).toMatchObject([{ title: "Turn on Polish?", target: { kind: "polish" } }]);
      const path = "/api/setup/requests";
      const app = tool("chat")!;
      expect(await app.handler({ path })).toContain(setups[0].id);
      expect((await fetch(url + "/setup/requests/refresh", { method: "POST" })).ok).toBe(true);
      expect((await fetch(url + "/setup/requests/" + setups[0].id, { method: "DELETE" })).ok).toBe(true);
      expect(await app.handler({ path })).toContain('"setups":[]');
      expect(s.settings.polish).toBe(false);
    } finally { await d.close(); }
  });

  it("only reads in a turn the owner did not give, and skips the event stream", async () => {
    const { s, d, tool } = await daemon();
    try {
      const app = tool("schedule")!;
      const p = s.proposals.create({ hatchling: "h_first", kind: "question", title: "Go on?", why: "Go on?", payload: {} });
      expect(await app.handler({ method: "POST", path: `/api/proposals/${p.id}`, body: { accept: true } })).toMatch(/only the user's own turn/);
      expect(s.proposals.get(p.id)?.status).toBe("waiting");
      expect(await app.handler({ method: "GET", path: "/api/proposals" })).toContain(p.id);
      expect(await app.handler({ method: "GET", path: "/api/events" })).toMatch(/not for a tool/);
    } finally { await d.close(); }
  });
});

describe("Opal in the owner's apps", () => {
  it("has no direct Google or app event tools, setup endpoints or provider actions", async () => {
    const { s, d, tool } = await daemon();
    try {
      s.keys.cloudUrl = "https://cloud.test";
      s.keys.cloudToken = "test";
      const tools = eggTools(s, { id: "lookup", origin: "chat", hatchling: first(s.egg), tree: null });
      expect(tools.some(t => t.name === "app_read" || t.name === "read_app" || t.name === "apps")).toBe(false);
      s.settings.delegateOnly = false;
      const remote = vi.spyOn(s.reach, "call");
      for (const path of ["/api/sources", "/api/sources/composio/apps"]) {
        expect(await tool("chat")!.handler({ method: "GET", path })).toMatch(/^404/);
      }
      expect(await tool("chat")!.handler({ method: "POST", path: "/api/apps/run", body: { action: "GMAIL_SEND_EMAIL" } })).toContain("delegate it");
      expect(remote).not.toHaveBeenCalled();
    } finally { await d.close(); }
  });

  it("does not let any model grant itself access or approve payments through the app tool", async () => {
    const { d, tool } = await daemon();
    try {
      expect(await tool("chat")!.handler({ method: "POST", path: "/api/settings", body: { settings: { delegateOnly: false } } })).toContain("Only the owner");
      for (const path of ["/api/cloud/h_shop/approve", "/api/cloud/h_shop/%61pprove", "/api/hatchlings/h_shop/charter", "/api/wallet", "/api/logins/browser/save", "/api/connections", "/api/setup/requests/x"]) {
        expect(await tool("chat")!.handler({ method: "POST", path })).toContain("Only the owner");
      }
    } finally { await d.close(); }
  });

  it("always hands external app work to helpers, even when Opal can edit workspace data", async () => {
    const { s, d, tool } = await daemon();
    try {
      const run = { method: "POST" as const, path: "/api/apps/run", body: { action: "tracker.create_issue", args: { to: "a@b.c" } } };
      s.settings.delegateOnly = true;
      expect(await tool("chat")!.handler(run)).toMatch(/delegate it/);
      s.settings.delegateOnly = false;
      expect(await tool("chat")!.handler(run)).toMatch(/delegate it/);
      expect(await tool("schedule")!.handler(run)).toMatch(/only the user's own turn/);
    } finally { await d.close(); }
  });
});

describe("a failed run", () => {
  it("says when the agent's limit is reached, and until when", () => {
    expect(failedLine("Claude Code returned an error result: You've hit your Fable limit · resets Dec 6 at 4am (Asia/Singapore). Switch to another model")).toBe("My agent's usage limit is reached until Dec 6 at 4am. Switch the model in Settings.");
    expect(failedLine("You've hit your Fable limit · resets 5pm.", "claude-fable-5-2")).toBe("Fable 5.2's usage limit is reached until 5pm. Switch the model in Settings.");
    expect(failedLine("boom")).toBe("Something went wrong on my side.");
    expect(failedLine("Internal error: You've hit your usage limit. Visit the usage page to purchase more credits or try again at Dec 12th, 2026 12:31 PM.", "gpt-6.2-sol")).toBe("Sol 6.2's usage limit is reached until Dec 12th, 2026 12:31 PM. Switch the model in Settings.");
    expect(failedLine("Claude Code returned an error result: There's an issue with the selected model (gpt-6.2-sol). It may not exist or you may not have access to it.", "gpt-6.2-sol")).toBe("I cannot use Sol 6.2 here. Pick another in Settings.");
  });
});

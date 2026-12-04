// Opal can do anything the owner can in Opal, through the app's own API (plan/05-agent-runtime.md).
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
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
  it("hands app work to a helper by default, and can do it itself when delegating is off", async () => {
    const { s, d, tool } = await daemon();
    try {
      const run = { method: "POST" as const, path: "/api/apps/run", body: { action: "GMAIL_SEND_EMAIL", args: { to: "a@b.c" } } };
      s.settings.delegateOnly = true;
      expect(await tool("chat")!.handler(run)).toMatch(/delegate it/);
      s.settings.delegateOnly = false;
      expect(await tool("chat")!.handler(run)).not.toMatch(/delegate it/);
      expect(await tool("schedule")!.handler(run)).toMatch(/only the user's own turn/);
    } finally { await d.close(); }
  });
});

describe("a failed run", () => {
  it("says when the agent's limit is reached, and until when", () => {
    expect(failedLine("Claude Code returned an error result: You've hit your Fable limit · resets Dec 6 at 4am (Asia/Singapore). Switch to another model")).toBe("My agent's usage limit is reached until Dec 6 at 4am. Switch the model in Settings.");
    expect(failedLine("You've hit your Fable limit · resets 5pm.", "claude-fable-5-2")).toBe("Fable 5.2's usage limit is reached until 5pm. Switch the model in Settings.");
    expect(failedLine("boom")).toBe("Something went wrong on my side.");
  });
});

import { describe, expect, it } from "vitest";
import { CloudSetup } from "../src/cloud/setup.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const base = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const cloudHatchling = { id: "h_prices", name: "Pip", job: "Keep prices current", kind: "researcher", runs: "cloud+local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 1000, runsPerDay: 1 }, createdBy: "h_first", why: "A test" };

async function world(keys: Record<string, string>, settings: Record<string, unknown> = {}) {
  const egg = await newEgg();
  const calls: { method: string; path: string; body: any }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ method: init.method ?? "GET", path: new URL(url).pathname, body: init.body ? JSON.parse(String(init.body)) : null });
    return new Response(JSON.stringify({ ok: true, providers: [] }), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const s = new Services(egg, { driver: new FakeDriver(), settings: { ...base, ...settings } as never, keys: { cloudUrl: "https://cloud.test", cloudToken: "t", ...keys }, fetcher });
  return { egg, s, calls };
}

describe("model keys go from the app to the cloud", () => {
  it("sends the keys it has, and never wipes one it does not hold", async () => {
    const { s, calls } = await world({ openai: "sk-test-openai-key" });
    await s.cloud.sync();
    expect(calls[0]).toEqual({ method: "PUT", path: "/keys", body: { keys: { openai: "sk-test-openai-key" } } });
    const none = await world({});
    await none.s.cloud.sync();
    expect(none.calls).toEqual([]);
  });
  it("does nothing when no cloud is connected", async () => {
    const { s, calls } = await world({ cloudUrl: "", openai: "sk-test-openai-key" });
    await s.cloud.sync();
    expect(calls).toEqual([]);
  });
});

describe("what a cloud hatchling thinks with", () => {
  it("is whichever provider has a key, unless settings choose one that has a key too", async () => {
    expect((await world({ openai: "sk-o" })).s.cloud.agent).toBe("codex");
    expect((await world({ anthropic: "sk-a" })).s.cloud.agent).toBe("claude");
    expect((await world({ anthropic: "sk-a", openai: "sk-o" })).s.cloud.agent).toBe("claude");
    expect((await world({ anthropic: "sk-a", openai: "sk-o" }, { cloudAgent: "codex" })).s.cloud.agent).toBe("codex");
    // A choice whose key is gone falls back to the provider that still has one.
    expect((await world({ openai: "sk-o" }, { cloudAgent: "claude" })).s.cloud.agent).toBe("codex");
  });
  it("is sent when a hatchling is provisioned", async () => {
    const { s, calls } = await world({ openai: "sk-o" });
    await s.cloud.provision(cloudHatchling as never);
    expect(calls[0]).toMatchObject({ method: "POST", path: "/h/h_prices/provision", body: { agent: "codex" } });
  });
});

describe("setting the cloud up from the app", () => {
  const run = (script: string) => new Promise<CloudSetup>((resolve) => { const setup = new CloudSetup(["bash", "-c", script]); setup.start(() => resolve(setup)); });
  it("follows the steps and ends connected", async () => {
    const setup = await run('printf "\\n== Cloudflare sign-in\\nSigned in.\\n\\n== Deploying\\nUploaded\\n"');
    expect(setup.state).toEqual({ status: "done", step: "Connected", detail: "" });
  });
  it("says where it stopped and why", async () => {
    const setup = await run('printf "\\n== Storage\\n"; echo "Stopped: R2 has to be turned on for the account first." >&2; exit 1');
    expect(setup.state).toEqual({ status: "failed", step: "Storage", detail: "R2 has to be turned on for the account first." });
  });
});

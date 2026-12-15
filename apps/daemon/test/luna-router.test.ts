import { afterEach, describe, expect, it, vi } from "vitest";
import type { JudgeQuestion } from "@egg/schema";

const fake = vi.hoisted(() => ({
  requests: [] as { method: string; params: any }[],
  notices: [] as ((method: string, params: any) => void)[],
  ends: [] as (() => void)[],
  opened: 0, closed: 0, threads: 0, account: "chatgpt", status: "completed", text: '{"choice":"some","confidence":0.9}', hang: false,
}));
vi.mock("../src/runs/codex-rpc.ts", () => ({ openCodexRpc: async () => {
  fake.opened++;
  return {
    onNotice: (fn: any) => fake.notices.push(fn), onEnd: (fn: any) => fake.ends.push(fn),
    close: () => { fake.closed++; fake.ends.forEach(fn => fn()); },
    request: async (method: string, params: any) => {
      fake.requests.push({ method, params });
      if (method === "account/read") return { account: { type: fake.account } };
      if (method === "thread/start") return { thread: { id: `t${++fake.threads}` } };
      if (method === "turn/start" && !fake.hang) queueMicrotask(() => {
        const say = (method: string, more: object) => fake.notices.forEach(fn => fn(method, { threadId: params.threadId, ...more }));
        say("item/agentMessage/delta", { delta: fake.text });
        say("thread/tokenUsage/updated", { tokenUsage: { last: { inputTokens: 100, outputTokens: 12, cachedInputTokens: 20 } } });
        say("turn/completed", { turn: { status: fake.status } });
      });
      return {};
    },
  };
} }));
import { LunaRouter } from "../src/runs/luna-router.ts";

const questions: JudgeQuestion[] = [{ type: "choice", name: "turn", instructions: "Choose the tier", choices: [{ value: "some", description: "Some thinking" }] }];
let router: LunaRouter;
afterEach(() => {
  router?.close(); vi.useRealTimers();
  Object.assign(fake, { requests: [], notices: [], ends: [], opened: 0, closed: 0, threads: 0, account: "chatgpt", status: "completed", text: '{"choice":"some","confidence":0.9}', hang: false });
});

describe("Luna Instant routes subscription work", () => {
  it("uses no reasoning, returns the choice and accounts for subscription usage", async () => {
    const usage = vi.fn(); router = new LunaRouter(usage, () => ["fake-codex"]);
    expect(await router.judge("A small page", questions)).toEqual([{ type: "choice", name: "turn", choice: "some", confidence: 0.9 }]);
    expect(fake.requests.find(r => r.method === "thread/start")?.params).toMatchObject({ model: "gpt-6-luna", ephemeral: true, sandbox: "read-only", config: { model_reasoning_effort: "none", web_search: "disabled" } });
    expect(fake.requests.find(r => r.method === "turn/start")?.params).toMatchObject({ model: "gpt-6-luna", effort: "none" });
    expect(usage).toHaveBeenCalledWith({ model: "gpt-6-luna", input: 80, output: 12, cacheRead: 20 });
  });

  it("reuses the server with separate threads, including concurrent work", async () => {
    router = new LunaRouter(() => {}, () => ["fake-codex"]);
    const answers = await Promise.all([router.judge("one", questions), router.judge("two", questions)]);
    expect(answers.every(a => a?.[0]?.type === "choice")).toBe(true);
    expect(fake.opened).toBe(1); expect(fake.threads).toBe(2);
  });

  it.each(['{"choice":"bogus","confidence":1}', '{"choice":"some","confidence":2}', 'bad json'])("rejects invalid output: %s", async text => {
    fake.text = text; router = new LunaRouter(() => {}, () => ["fake-codex"]);
    expect(await router.judge("one", questions)).toBeNull();
  });

  it("requires a completed turn, even after text arrived", async () => {
    fake.status = "failed"; router = new LunaRouter(() => {}, () => ["fake-codex"]);
    expect(await router.judge("one", questions)).toBeNull();
  });

  it("does not infer with an API-key account", async () => {
    fake.account = "apiKey"; router = new LunaRouter(() => {}, () => ["fake-codex"]);
    expect(await router.judge("one", questions)).toBeNull();
    expect(fake.requests.some(r => r.method === "turn/start")).toBe(false);
  });

  it("stops slow work and backs off instead of delaying every turn", async () => {
    vi.useFakeTimers(); fake.hang = true; router = new LunaRouter(() => {}, () => ["fake-codex"], 50);
    const answer = router.judge("one", questions);
    await vi.advanceTimersByTimeAsync(51);
    expect(await answer).toBeNull(); expect(fake.closed).toBe(1);
    expect(await router.judge("two", questions)).toBeNull(); expect(fake.opened).toBe(1);
  });
});

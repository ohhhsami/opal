import { describe, expect, it, vi } from "vitest";
import type { JudgeQuestion } from "@egg/schema";
import { configuredJudge, decisionKeys, decisionStatus } from "../src/judges/provider.ts";

const account = "a".repeat(32);
const keys = { openai: "voice-key", judge: "openai-judge", jevKey: "jev-key", clefAccountId: account, clefToken: "clef-token" };
const questions: JudgeQuestion[] = [
  { type: "yesno", name: "asked", instructions: "Is it a request?" },
  { type: "choice", name: "turn", instructions: "Choose effort", choices: [{ value: "low", description: "Simple" }, { value: "high", description: "Complex" }] },
  { type: "score", name: "fit", instructions: "Rate fit", levels: ["none", "some", "all"].map(label => ({ label, description: label })) },
];

describe("the owner's decision API", () => {
  it.each(["clef", "jev"] as const)("uses %s for each question type with only its own credential", async provider => {
    const answers = { asked: { type: "noul", noul: 0 }, turn: { type: "choice", choice: "low", confidence: 0.91 }, fit: { type: "score", score: 1.5, confidence: 0.8 } };
    const payload = { answers, model: provider, usage: { input_tokens: 57, output_tokens: 12 } };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(provider === "jev" ? payload : { success: true, result: payload }));
    const usage = vi.fn();
    const judge = configuredJudge({ ...keys, ...decisionKeys({ provider }, keys) }, "unused", usage, fetcher);
    expect(await judge("turn", questions)).toEqual([
      { name: "asked", type: "yesno", probability: 0 }, { name: "turn", type: "choice", choice: "low", confidence: 0.91 },
      { name: "fit", type: "score", score: 0.75, confidence: 0.8 },
    ]);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(url).toBe(provider === "jev" ? "https://api.typesafe.ai/v1/systemone" : `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/@cf/cloudflare/clef`);
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + (provider === "jev" ? keys.jevKey : keys.clefToken));
    expect(JSON.parse(String(init?.body))).toEqual({ model: provider === "jev" ? "jev-latest" : "clef", state: "turn", questions: {
      asked: { type: "noul", instructions: "Is it a request?" }, turn: { type: "choice", instructions: "Choose effort", criteria: { low: "Simple", high: "Complex" } },
      fit: { type: "score", instructions: "Rate fit", criteria: ["none: none", "some: some", "all: all"] },
    } });
    expect(usage).toHaveBeenCalledWith({ model: provider, input: 57, output: 12, cacheRead: 0 });
  });

  it("keeps credentials separate on replacement, validates Clef, and exposes only saved state", () => {
    expect(decisionKeys({ provider: "jev", key: " new " }, keys)).toEqual({ decisionProvider: "jev", jevKey: "new" });
    expect(decisionKeys({ provider: "jev" }, keys)).toEqual({ decisionProvider: "jev" });
    expect(() => decisionKeys({ provider: "clef", accountId: "bad" }, keys)).toThrow(/account ID/);
    expect(() => decisionKeys({ provider: "jev" }, { openai: "voice" })).toThrow(/TypeSafe/);
    expect(decisionStatus(keys)).toEqual({ provider: "openai", saved: { openai: true, clef: true, jev: true }, accountId: account });
  });

  it("keeps existing OpenAI keys working and never reroutes a failed Jev request to OpenAI", async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async () => new Response(null, { status: 401 }));
    for (const oldKeys of [{ openai: keys.openai }, keys]) {
      await configuredJudge(oldKeys, "gpt-6-luna", vi.fn(), fetcher)("state", questions);
      const [url, init] = fetcher.mock.lastCall!;
      expect(url).toBe("https://api.openai.com/v1/decisions");
      expect(new Headers(init?.headers).get("authorization")).toBe("Bearer " + ("judge" in oldKeys ? oldKeys.judge : oldKeys.openai));
    }
    fetcher.mockClear();
    expect(await configuredJudge({ ...keys, decisionProvider: "jev" }, "", vi.fn(), fetcher)("state", questions)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

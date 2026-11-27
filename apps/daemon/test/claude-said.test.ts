import { describe, expect, it, vi } from "vitest";

// The agent writes its answer, then ends its turn on a tool call, so the SDK's result is empty.
vi.mock("@anthropic-ai/claude-agent-sdk", () => ({
  createSdkMcpServer: () => ({}),
  tool: () => ({}),
  query: async function* () {
    yield { type: "system", subtype: "init", session_id: "s1", apiKeySource: "none" };
    yield { type: "assistant", message: { id: "m1", model: "m", usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: "text", text: "Two duplicates, both merged." }, { type: "tool_use", id: "t1", name: "mcp__egg__check", input: {} }] } };
    yield { type: "assistant", message: { id: "m2", model: "m", usage: { input_tokens: 1, output_tokens: 1 }, content: [] } };
    yield { type: "result", subtype: "success", session_id: "s1", result: "", total_cost_usd: 0, modelUsage: {} };
  },
}));
vi.mock("../src/runs/sandbox.ts", () => ({ prepareSpawner: async () => ({ spawn: () => null, release: () => undefined }) }));

describe("the Claude driver", () => {
  it("answers with what the agent said, when its last message is empty", async () => {
    const { ClaudeDriver } = await import("../src/runs/claude.ts");
    const out = await new ClaudeDriver().drive({ run: "r", cwd: "/tmp/x", brief: "", prompt: "p", tools: [], model: null, resume: null, signal: new AbortController().signal, writes: false, network: false, web: false, skills: null, sandbox: false, maxTokens: 1000, onEvent: () => undefined } as never);
    expect(out.ok).toBe(true);
    expect(out.text).toBe("Two duplicates, both merged.");
  });
});

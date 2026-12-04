import { describe, expect, it } from "vitest";
import { chiefModel, helperModel, modelFor, modelLabel, tierOf } from "../src/runs/models.ts";

describe("which model a run thinks with", () => {
  it("puts Opal on Opus, never the agent's own default", () => {
    expect(chiefModel("claude", null, null)).toBe("claude-opus-5-5");
    expect(chiefModel("codex", null, null)).toBe("gpt-6.2-sol");
    expect(chiefModel("claude", null, "medium")).toBe("claude-sonnet-5-5");
    expect(chiefModel("claude", "max", "medium")).toBe("claude-fable-5-2");
    expect(chiefModel("acp", null, null)).toBeNull();
  });
  it("lets a helper follow the work unless a model is chosen", () => {
    expect(helperModel("claude", null, null, "low")).toEqual({ model: "claude-haiku-5-5", fixed: false });
    expect(helperModel("codex", null, null, "max")).toEqual({ model: "gpt-6.2-astra", fixed: false });
    expect(helperModel("claude", null, "high", "low")).toEqual({ model: "claude-opus-5-5", fixed: true });
    expect(helperModel("claude", "medium", "high", "low")).toEqual({ model: "claude-sonnet-5-5", fixed: true });
    expect(modelFor("claude", "claude-opus-5-5")).toBe("claude-opus-5-5");
  });
  it("names and ranks models", () => {
    expect(modelLabel("claude-opus-5-5")).toBe("Opus 5.5");
    expect(modelLabel("gpt-6.2-astra")).toBe("Astra 6.2");
    expect([tierOf("claude-haiku-5-5"), tierOf("gpt-6.1-terra"), tierOf("gpt-6.2-sol"), tierOf("claude-fable-5-2")]).toEqual(["low", "medium", "high", "max"]);
  });
});

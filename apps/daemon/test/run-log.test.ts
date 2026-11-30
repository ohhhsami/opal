import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { Services } from "../src/services.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };

describe("a run's log, as the owner watches it", () => {
  it("is its steps, its words and whether it is thinking now", async () => {
    const s = new Services(await newEgg(), { driver: new FakeDriver(), settings, keys: {} } as never);
    const dir = join(s.egg.dir, "runs", "run_x");
    mkdirSync(dir, { recursive: true });
    const lines = [
      { type: "tool_use", id: "1", name: "Read", input: {}, label: "looking around" },
      { type: "tool_result", id: "1", ok: true },
      { type: "tool_use", id: "2", name: "mcp__egg__card", input: {}, label: "drawing" },
      { type: "tool_use", id: "3", name: "mcp__egg__card", input: {}, label: "drawing" },
      { type: "text_delta", text: "Here is " },
      { type: "text_delta", text: "the plan." },
      { type: "tool_use", id: "4", name: "mcp__egg__ask_user", input: {}, label: "asking you" },
      { type: "tool_result", id: "4", ok: true },
    ];
    writeFileSync(join(dir, "events.jsonl"), lines.map((l, i) => JSON.stringify({ seq: i + 1, at: "", ...l })).join("\n") + "\n");
    expect(s.runs.log("run_x")).toEqual({ steps: ["looking around", "drawing", "asking you"], text: "Here is the plan.", thinking: true });
    expect(s.runs.log("run_missing")).toEqual({ steps: [], text: "", thinking: false });
  });
});

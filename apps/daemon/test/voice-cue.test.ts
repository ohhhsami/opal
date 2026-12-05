import { expect, it, vi } from "vitest";
import { VOICE_CUE_GROUPS } from "@egg/schema";
import { configuredJudge } from "../src/judges/provider.ts";
import { voiceCue } from "../src/voice/cue.ts";

it("sends the utterance and context to the decision model and uses its selected reaction", async () => {
  const text = "Well, that was something.";
  for (const choice of Object.keys(VOICE_CUE_GROUPS)) {
    expect(await voiceCue(async (state, [q]) => {
      expect(JSON.parse(state)).toEqual({ transcript: text, previous: "The previous exchange" });
      expect(q?.type === "choice" && q.choices.map(c => c.value)).toEqual(Object.keys(VOICE_CUE_GROUPS));
      return [{ name: "receipt", type: "choice", choice, confidence: 0.67 }];
    }, text, "The previous exchange")).toBe(choice);
  }
});

it.each(["openai", "clef", "jev"] as const)("uses the configured %s API even for unfamiliar wording", async provider => {
  const answer = { name: "receipt", type: "choice", choice: "worry", confidence: 0.87 };
  const payload = { answers: { receipt: answer } };
  const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json(provider === "openai"
    ? { answers: [answer] } : provider === "clef" ? { result: payload } : payload));
  const judge = configuredJudge({ decisionProvider: provider, judge: "fixture", jevKey: "fixture", clefAccountId: "a".repeat(32), clefToken: "fixture" }, "test", () => {}, fetcher);
  expect(await voiceCue(judge, "The blue envelope is back again.", "Test results due today.")).toBe("worry");
  expect(fetcher).toHaveBeenCalledOnce();
  expect(fetcher.mock.calls[0]?.[1]?.body).toContain("The blue envelope is back again.");
});

it("always returns neutral for provider failure or an invalid response, irrespective of wording", async () => {
  for (const text of ["Hello", "A hexagon?", "Ça alors !", "Still nothing.", "Please add a record."]) {
    expect(await voiceCue(async () => { throw Error("offline"); }, text, "")).toBe("neutral");
    expect(await voiceCue(async () => [{ name: "receipt", type: "choice", choice: "unknown", confidence: 0.9 }], text, "")).toBe("neutral");
  }
  const judge = vi.fn(async () => null);
  expect(await voiceCue(judge, "  ", "")).toBeNull();
  expect(judge).not.toHaveBeenCalled();
});

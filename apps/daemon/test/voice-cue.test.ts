import { expect, it } from "vitest";
import { VOICE_CUES } from "@egg/schema";
import { voiceCue } from "../src/voice/cue.ts";

it("offers the configured judge every recorded reaction and silence, with conversation context", async () => {
  for (const id of Object.keys(VOICE_CUES)) {
    expect(await voiceCue(async (state, [q]) => {
      expect(JSON.parse(state)).toEqual({ transcript: "User words", previous: "Previous bubble" });
      expect(q?.type === "choice" && q.choices.map(c => c.value)).toEqual(["silence", ...Object.keys(VOICE_CUES)]);
      return [{ name: "receipt", type: "choice", choice: id, confidence: 0.91 }];
    }, "User words", "Previous bubble")).toBe(id);
  }
});

it("stays silent for uncertainty, invalid choices, silence and provider failure", async () => {
  for (const [choice, confidence] of [["request", 0.7], ["silence", 1], ["invented", 1], ["constructor", 1]] as const)
    expect(await voiceCue(async () => [{ name: "receipt", type: "choice", choice, confidence }], "Some words", "")).toBeNull();
  expect(await voiceCue(async () => { throw Error("offline"); }, "Some words", "")).toBeNull();
});

it("recognizes clear offline turns and leaves a question or an explicit silent decision alone", async () => {
  expect(await voiceCue(async () => null, "Move Friday’s review to Monday.", "")).toBe("request");
  expect(await voiceCue(async () => null, "It didn't appear.", "")).toBe("complaint");
  expect(await voiceCue(async () => null, "Did the review move?", "")).toBeNull();
  expect(await voiceCue(async () => [{ type: "choice", name: "receipt", choice: "silence", confidence: 1 }], "Move it now.", "")).toBeNull();
});

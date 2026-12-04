import type { Bubble } from "@egg/schema";
import { expect, it } from "vitest";
import { chatTranscript } from "../src/stage/chat-transcript.ts";

it("shows the played words once with their speaker, keeping the user's words and distinct results", () => {
  const user: Bubble = { id: "u", at: "", who: "user", voiceTurn: "t", text: "Where am I?", spokenReply: { kind: "answer", text: "Weekly orders" } };
  const echo: Bubble = { id: "a", at: "", who: "hatchling", voiceTurn: "t", text: "Weekly orders." };
  expect(chatTranscript([user, echo], "helper").map(b => [b.who, b.text])).toEqual([["user", "Where am I?"], ["hatchling", "Weekly orders"]]);
  expect(chatTranscript([user], "helper")[1]?.hatchling).toBe("helper");
  expect(chatTranscript([{ ...user, spokenReply: { kind: "interim", text: "Checking orders." } }, echo], "helper").map(b => b.text))
    .toEqual(["Where am I?", "Checking orders.", "Weekly orders."]);
  expect(chatTranscript([{ ...user, spokenReply: undefined }, echo], "helper")).toHaveLength(2);
});

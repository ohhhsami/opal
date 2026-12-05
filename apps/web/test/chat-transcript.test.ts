import type { Bubble } from "@egg/schema";
import { expect, it } from "vitest";
import { chatTranscript, isChatUpdate, recentBubbles } from "../src/stage/chat-transcript.ts";

it("shows the played words once with their speaker, keeping the user's words and distinct results", () => {
  const user: Bubble = { id: "u", at: "", who: "user", voiceTurn: "t", text: "Where am I?", spokenReply: { kind: "answer", text: "Weekly orders" } };
  const echo: Bubble = { id: "a", at: "", who: "hatchling", voiceTurn: "t", text: "Weekly orders." };
  expect(chatTranscript([user, echo], "helper").map(b => [b.who, b.text])).toEqual([["user", "Where am I?"], ["hatchling", "Weekly orders"]]);
  expect(chatTranscript([user], "helper")[1]?.hatchling).toBe("helper");
  expect(chatTranscript([{ ...user, spokenReply: { kind: "interim", text: "Checking orders." } }, echo], "helper").map(b => b.text))
    .toEqual(["Where am I?", "Checking orders.", "Weekly orders."]);
  expect(chatTranscript([{ ...user, spokenReply: undefined }, echo], "helper")).toHaveLength(2);
});

it("keeps human dialogue visible through a burst of updates", () => {
  const user: Bubble = { id: "u", who: "user", text: "Which plant?", at: "" };
  const updates = Array.from({ length: 100 }, (_, n): Bubble => ({ id: String(n), who: "hatchling", source: "review", at: "", text: "Reviewed" }));
  const history = recentBubbles([user, ...updates]);
  expect(history.filter(b => !isChatUpdate(b))).toEqual([user]);
  expect(history.filter(isChatUpdate)).toHaveLength(80);
  expect(isChatUpdate({ ...user, who: "hatchling", source: "message", talk: "p.one.two" })).toBe(false);
});

it.each([["request", "Got it."], ["request-2", "On it."]] as const)("keeps %s and a distinct quick answer once after reloading", (receipt, line) => {
  const user: Bubble = { id: "u", voiceTurn: "turn", who: "user", at: "", text: "Move the review.", receipt, spokenReply: { kind: "interim", text: "Friday is free." } };
  const reply: Bubble = { id: "a", voiceTurn: "turn", who: "hatchling", at: "", text: line };
  expect(chatTranscript([user, reply, { ...reply, id: "b", text: "Moved." }], "h_first").map(b => b.text))
    .toEqual(["Move the review.", line, "Friday is free.", "Moved."]);
});

it("starts a delayed quick reply's caption when its audio plays", () => {
  const at = "2026-12-05T04:00:00Z";
  const played = "2026-12-05T04:00:08Z";
  const transcript = chatTranscript([{id:"u", who:"user", text:"What happened?", at, receipt:"neutral",
    spokenReply:{kind:"answer", text:"Wren is looking.", at:played}}], "h_first");
  expect(transcript[1]?.text).toBe("Ya."); // What the owner heard on this older turn.
  expect(transcript.map(b => b.at)).toEqual([at, at, played]);
});

it.each(["computer", "task"] as const)("shows the owner's %s result in the main chat", source => {
  const reply: Bubble = { source, requestedReply: true, who: "hatchling", id: "b", at: "", text: "The result" };
  expect(isChatUpdate(reply)).toBe(false);
  expect(isChatUpdate({ ...reply, requestedReply: undefined })).toBe(true);
});

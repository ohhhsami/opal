import type { Bubble } from "@egg/schema";
import { expect, it } from "vitest";
import { chatTranscript, isChatUpdate, recentBubbles, repeatsLookup } from "../src/stage/chat-transcript.ts";

it("shows one lookup promise through a live Calendar handoff, then the guide and result", () => {
  const user: Bubble = { id: "u", who: "user", text: "How do I do it", at: "" };
  const live = (text: string): Bubble => ({ id: text, who: "hatchling", hatchling: "h_first", text, at: "", source: "chat" });
  const first = live("I'll pull up the steps for you.");
  const next = live("I'll check Opal's access and show you anything left to do.");
  const still = live("Still checking, I'll show you once I have the next steps.");
  const guide: Bubble = { ...live("Sign in to calendar.google.com?"), setupGuide: { target: { kind: "app", name: "calendar.google.com" }, steps: ["Choose Sign in."] } };
  const result = live("You can use your saved login.");
  const history = [user, first, next, still, guide, result];
  expect(repeatsLookup(first, "I’ll check Opal’s access")).toBe(true);
  expect(chatTranscript(history, "h_first")).toEqual([user, first, guide, result]);
  expect(history).toHaveLength(6);
  for (const b of [live("Still checking, but access failed."), live("I’ll check. Which account?"), live("I'll check, can you sign in?"),
    { ...next, run: "r" }, { ...next, voiceTurn: "t" }, { ...next, setupGuide: guide.setupGuide }, { ...next, hatchling: "h_trip" }]) {
    expect(chatTranscript([user, first, b], "h_first")).toEqual([user, first, b]);
  }
  expect(chatTranscript([user, first, user, next], "h_first")).toEqual([user, first, user, next]);
});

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

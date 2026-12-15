import { afterEach, expect, it, vi } from "vitest";
import { localReply } from "../src/stage/local-reply.ts";

function setup(receipt?: import("@egg/schema").VoiceCue) {
  let pending: { text: string; start?: () => void }[] = [];
  const played: string[] = [];
  const ack = vi.fn();
  const reply = localReply("mine", {
    say(text, start) { pending.push({ text, start }); },
    stop() { pending = []; },
  }, ack, receipt);
  let seq = 0;
  const answer = (text: string, turn = "mine", id = String(++seq)) => reply.event({ type: "bubble", bubble: { id, voiceTurn: turn, who: "hatchling", at: "", text }, seq: ++seq, at: "" });
  const delta = (text: string) => reply.event({ type: "run", voiceTurn: "mine", conversational: true, run: "r", hatchling: "h_first", event: { type: "text_delta", text }, seq: ++seq, at: "" });
  const play = () => { for (const p of pending.splice(0)) { played.push(p.text); p.start?.(); } };
  const question = () => reply.event({ type: "voice.question", question: "Which review?", turn: "mine", seq: ++seq, at: "" });
  return { reply, answer, delta, play, played, question, ack };
}
const interim = { kind: "interim", text: "Friday’s review was booked for three." } as const;
afterEach(() => { vi.useRealTimers(); });
it("a final answer replaces an interim buffer before playback, including replayed bubbles", () => {
  const s = setup();
  s.reply.offer(interim);
  s.answer("Moved to Monday.", "mine", "one");
  s.play();
  s.answer("Moved to Monday.", "mine", "one");
  s.reply.offer(interim);
  s.play();
  expect(s.played).toEqual(["Moved to Monday."]);
  expect(s.ack).not.toHaveBeenCalled();
});
it("keeps a late task update quiet even if it still carries the spoken turn ID", () => {
  const s = setup();
  s.reply.event({ type: "run", source: "review", voiceTurn: "mine", conversational: true, run: "r", hatchling: "h_first", event: { type: "text_delta", text: "Review complete. " }, seq: 1, at: "" });
  s.reply.event({ type: "bubble", bubble: { source: "task", id: "old", voiceTurn: "mine", who: "hatchling", at: "", text: "Task finished." }, seq: 2, at: "" });
  s.play();
  expect(s.played).toEqual([]);
});

it("a fast grounded answer closes speech even if the agent paraphrases it", () => {
  const s = setup();
  s.reply.offer({ kind: "answer", text: "Weekly orders" });
  s.play();
  s.delta("You're currently in Weekly orders. ");
  s.answer("This is the Weekly orders view.");
  s.play();
  expect(s.played).toEqual(["Weekly orders"]);
  expect(s.ack).toHaveBeenCalledOnce();
});

it("speaks a newer Apps answer even when the earlier line was complete and no tool was used", () => {
  const s = setup();
  s.reply.offer({ kind: "answer", text: "Gmail is connected." }, 10);
  s.play();
  s.reply.appsChanged(11);
  s.answer("Gmail was removed.");
  s.play();
  expect(s.played).toEqual(["Gmail is connected.", "Gmail was removed."]);
});

it("drops a previous account's voice line in transit or waiting for playback", () => {
  for (const inTransit of [true, false]) {
    const s = setup();
    if (inTransit) s.reply.appsChanged(12);
    s.reply.offer({ kind: "answer", text: "It is the original account." }, 10);
    if (!inTransit) s.reply.appsChanged(12);
    s.reply.appsChanged(11);
    s.play();
    s.answer("Gmail has a new sign-in.");
    s.play();
    expect(s.played).toEqual(["Gmail has a new sign-in."]);
    expect(s.ack).not.toHaveBeenCalled();
  }
});
it("one spoken interim allows a clarification and a confirmed result; progress stays quiet", () => {
  const s = setup();
  s.reply.offer(interim); s.play();
  s.delta("I’m checking the review. ");
  s.question(); s.question(); s.play();
  s.answer("I’m checking Friday’s review. Moved to Monday."); s.play();
  expect(s.played).toEqual([interim.text, "Which review?", "Moved to Monday."]);
});
it("the thinker works alone when the fast path fails or arrives late", () => {
  const s = setup();
  s.reply.offer(null);
  s.delta("The review is Monday. ");
  s.reply.offer(interim);
  s.answer("The review is Monday."); s.play();
  expect(s.played).toEqual(["The review is Monday."]);
});
it("a delayed sentence, late model reply and other turns cannot speak after an interruption", () => {
  vi.useFakeTimers();
  const s = setup();
  s.delta("An unfinished reply.");
  s.answer("Elsewhere.", "another");
  s.reply.stop(); vi.advanceTimersByTime(1000);
  s.reply.offer(interim); s.answer("Old."); s.play();
  expect(s.played).toEqual([]);
});
it("keeps draft claims about a change quiet until the daemon confirms the result", () => {
  const s = setup();
  s.reply.event({ type: "run", run: "r", hatchling: "h_first", voiceTurn: "mine", conversational: false, event: { type: "text_delta", text: "Moved to Monday. " }, seq: 1, at: "" });
  s.play();
  expect(s.played).toEqual([]);
  s.answer("That change could not be saved.", "mine");
  s.play();
  expect(s.played).toEqual(["That change could not be saved."]);
});

it("speaks a newly verified correction even after a complete conversational answer", () => {
  const s = setup();
  s.reply.offer({ kind: "answer", text: "We agreed on Monday." });
  s.play();
  s.reply.event({ type: "run", voiceTurn: "mine", run: "r", hatchling: "h_first", event: { type: "tool_result", id: "lookup", ok: true }, seq: 1, at: "" });
  s.answer("The saved booking is Tuesday.");
  s.play();
  expect(s.played).toEqual(["We agreed on Monday.", "The saved booking is Tuesday."]);
});

it("keeps a prerecorded receipt out of both generated replies and still speaks the answer", () => {
  const s = setup("complaint");
  s.reply.offer({ kind: "interim", text: "I hear you." });
  s.delta("I hear you. ");
  s.answer("I hear you. The review is on Friday.");
  s.play();
  expect(s.played).toEqual(["The review is on Friday."]);
});

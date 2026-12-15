// Owns speech for one submitted turn. A generated buffer only counts as heard when playback starts.
import { isDialogue, VOICE_CUES, type VoiceCue, type StreamEvent, type VoiceLine } from "@egg/schema";
import { sameWords, sayer } from "@egg/voice";
import type { Mouth } from "./mouth.ts";
import { watchVoiceApps } from "./voice-apps.ts";

// Some final messages still open with a separate acknowledgment despite the spoken-turn instructions.
// Keep a sentence carrying a result after a comma, and leave genuine failures and questions intact.
function isPreamble(line: string): boolean {
  if (line.includes("?") || /[,;:]/.test(line)) return false;
  return /^(?:okay|ok|sure|got it|alright|on it)[.!…]*$/i.test(line)
    || /^(?:let me (?:check|look)|i(?:’|')ll (?:check|look)|i(?:’|')m (?:checking|looking into))\b/i.test(line);
}

export function localReply(id: string, mouth: Pick<Mouth, "say" | "stop">, onHeard: () => void, receipt?: VoiceCue) {
  const feed = sayer();
  let text = "";
  let live = true;
  let offered = false;
  let revision = -1;
  let superseded = false;
  let heard: VoiceLine | undefined;
  let authoritative = false;
  let lastSeq = -1;
  let deferredAnswer = "";
  let hasOutcome = false;
  const marks = new Set<string>();
  let lull: ReturnType<typeof setTimeout> | undefined;
  const bubbles = new Set<string>();
  const questions = new Set<string>();
  const mark = (part: string) => {
    if (marks.has(part)) return;
    marks.add(part);
    performance.mark(`opal.voice.${id}.${part}`);
  };
  mark("transcript");

  const redundant = (line: string) => !!receipt && (isPreamble(line) || (sameWords(line, VOICE_CUES[receipt].text) && sameWords(VOICE_CUES[receipt].text, line)));
  function say(lines: string[]) {
    lines = lines.filter(line => !redundant(line));
    if (!live || !lines.length) return;
    if (!authoritative) {
      authoritative = true;
      if (offered && !heard) mouth.stop();
      mark("phrase");
    }
    for (const line of lines) mouth.say(line, () => mark("answer-audio"), () => mark("answer-buffer"));
  }

  return {
    id,
    appsChanged(next: number) {
      if (!live || next <= revision) return;
      revision = next;
      if (!offered || authoritative || superseded) return;
      superseded = true;
      deferredAnswer = "";
      clearTimeout(lull);
      mouth.stop();
    },
    offer(line: VoiceLine | null, at = -1) {
      if (!line || !live || offered || authoritative || at < revision || redundant(line.text)) return;
      revision = at;
      offered = true;
      mouth.say(line.text, () => {
        if (!live || authoritative || superseded) return;
        heard = line;
        mark(line.kind === "answer" ? "answer-audio" : "interim-audio");
        onHeard();
      }, () => mark(line.kind === "answer" ? "answer-buffer" : "interim-buffer"));
    },
    event(ev: StreamEvent) {
      if (!live || ev.seq <= lastSeq) return;
      lastSeq = ev.seq;
      if ((ev.type === "run" && !isDialogue(ev)) || (ev.type === "bubble" && !isDialogue(ev.bubble))) return;
      if (ev.type === "voice.question" && ev.turn === id && !questions.has(ev.question)) {
        questions.add(ev.question);
        say([ev.question]);
      }
      if (ev.type === "run" && ev.voiceTurn === id && ev.event.type === "tool_result") hasOutcome = true;
      if (ev.type === "run" && ev.voiceTurn === id && ev.event.type === "status") {
        const status = ev.event.status;
        if (status === "done" || status === "failed" || status === "over-budget") mark("completion");
        if (status === "failed" || status === "over-budget") {
          hasOutcome = true;
          if (deferredAnswer) { say([deferredAnswer]); deferredAnswer = ""; }
        }
      }
      if (ev.type === "run" && ev.voiceTurn === id && ev.event.type === "text_delta") {
        if (!text) mark("text");
        text += ev.event.text;
        // After a fast line, wait for the committed result or an actual question.
        if (heard || superseded || ev.beside || !ev.conversational) return;
        say(feed.push(text));
        clearTimeout(lull);
        lull = setTimeout(() => { if (!heard) say(feed.settle()); }, 700);
      }
      if (ev.type !== "bubble" || ev.bubble.voiceTurn !== id || ev.bubble.who !== "hatchling" || ev.bubble.mark || bubbles.has(ev.bubble.id)) return;
      bubbles.add(ev.bubble.id);
      clearTimeout(lull);
      const result = ev.bubble.text.trim();
      if (!result || questions.has(result)) return;
      // A complete spoken answer needs no second reading. A tool result, correction or failure can add new information.
      if (heard?.kind === "answer" && !superseded && !hasOutcome && !/^(actually\b|correction\b|i was wrong\b)/i.test(result)) {
        deferredAnswer = result;
        return;
      }
      const final = sayer();
      const lines = final.push(result + "\n");
      say(lines.filter(line => {
        if (sameWords(line, feed.given()) || questions.has(line)) return false;
        if (heard && !superseded && sameWords(line, heard.text)) return false;
        return heard?.kind !== "interim" || !isPreamble(line);
      }));
    },
    stop() { live = false; clearTimeout(lull); mouth.stop(); },
  };
}

// The page's numbered event stream also drives the canvas. Subscribe only while a local voice is open.
let active: ReturnType<typeof localReply> | null = null;
let stopWatchingApps: (() => void) | undefined;
export function startLocalReply(id: string, mouth: Mouth, onHeard: () => void, receipt?: VoiceCue) {
  endLocalReply();
  active = localReply(id, mouth, onHeard, receipt);
  stopWatchingApps = watchVoiceApps(status => active?.appsChanged(status.revision));
  return active;
}
export function endLocalReply() {
  stopWatchingApps?.();
  stopWatchingApps = undefined;
  const was = active;
  active = null;
  was?.stop();
}
export function localVoiceEvent(event: StreamEvent) { active?.event(event); }
export function currentLocalReply() { return active?.id; }

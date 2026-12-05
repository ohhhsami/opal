import { localCue, type VoiceCue } from "@egg/schema";

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim();

// Speculate once on an interim. A corrected, finished stretch gets its own decision.
// A decision may play only in this turn's pause. Submission never awaits it.
export function earlyCue(deps: {
  decide(text: string): Promise<VoiceCue | null>;
  play(cue: VoiceCue): boolean;
  stop(): void;
}) {
  let active = false, paused = false, stable = false, speculated = false;
  let version = 0;
  let draft = "", latest = "", asked: string | null = null, candidate: VoiceCue | null = null;
  let decision: { words: string; result?: VoiceCue | null } | undefined;
  let played: VoiceCue | undefined;
  function discard() { version++; asked = null; candidate = null; }
  function tryPlay() {
    if (active && paused && stable && !played && candidate && asked === draft && deps.play(candidate)) played = candidate;
  }
  function ask(text: string) {
    if (!active || played || !draft || asked === draft) return;
    const mine = ++version;
    asked = draft;
    decision = { words: draft };
    void deps.decide(text).then(cue => {
      if (mine !== version) return;
      decision!.result = cue;
      candidate = cue;
      tryPlay();
    }).catch(() => {});
  }
  return {
    start() {
      decision = undefined;
      if (!draft) played = undefined;
      deps.stop(); discard();
      active = true; paused = false; stable = false; speculated = false; draft = "";
    },
    draft(text: string) {
      if (!active) return;
      const next = words(text);
      if (!next) { discard(); draft = ""; return; }
      stable = paused || next === draft;
      latest = text;
      if (next !== draft) {
        if (played) deps.stop();
        discard(); draft = next;
      }
      if (paused || (!speculated && (stable || next.includes(" ")))) {
        if (!paused) speculated = true;
        ask(text);
        tryPlay();
      }
    },
    pause() {
      if (!active) return;
      paused = true;
      if (draft) ask(latest);
      tryPlay();
    },
    finish(text = "") {
      // tick clears the draft immediately before emitting the accepted turn. A remote request
      // can still be in flight. An explicit silent decision for these words has priority.
      if (!played && active && paused && decision && decision.words === words(text)) {
        const cue = decision.result === undefined ? localCue(text) : decision.result;
        if (cue && deps.play(cue)) played = cue;
      }
      const receipt = played;
      discard(); active = false; played = undefined;
      return receipt;
    },
    cancel() {
      discard(); deps.stop(); active = false; played = undefined;
    },
  };
}

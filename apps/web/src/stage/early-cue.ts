import { VOICE_CUE_GROUPS, voiceCueId, type VoiceCue, type VoiceCueGroup } from "@egg/schema";

const words = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim();

// Classify drafts while the user is speaking. The finished stretch can always request a fresh decision.
// A decision may play only in this turn's pause. Submission never awaits it.
export function earlyCue(deps: {
  decide(text: string): Promise<VoiceCueGroup | null>;
  play(cue: VoiceCue, accepted?: boolean): boolean;
  stop(): void;
}) {
  let active = false, paused = false, stable = false;
  let nextSpeculation = 0;
  let beforeStretch: string | null = null;
  let version = 0;
  let draft = "", latest = "", asked: string | null = null, candidate: VoiceCueGroup | null = null;
  let decision: { words: string; result?: VoiceCueGroup | null } | undefined;
  let played: VoiceCue | undefined;
  const nextLine = new Map<VoiceCueGroup, number>();
  function play(group: VoiceCueGroup, accepted = false) {
    const index = nextLine.get(group) ?? 0;
    const id = voiceCueId(group, index);
    if (!deps.play(id, accepted)) return;
    played = id;
    nextLine.set(group, (index + 1) % VOICE_CUE_GROUPS[group].lines.length);
  }
  function discard() { version++; asked = null; candidate = null; }
  function tryPlay() {
    if (active && paused && stable && !played && candidate && asked === draft) play(candidate);
  }
  function ask(text: string) {
    if (!active || played || !draft || asked === draft) return;
    const mine = ++version;
    asked = draft;
    decision = { words: draft };
    void deps.decide(text).then(cue => {
      if (mine !== version) return;
      decision!.result = cue;
      candidate = cue ?? "neutral";
      tryPlay();
    }).catch(() => {});
  }
  return {
    start() {
      decision = undefined;
      if (!draft) played = undefined;
      beforeStretch = draft;
      discard();
      active = true; paused = false; stable = false; nextSpeculation = 0; draft = "";
    },
    draft(text: string) {
      if (!active) return;
      const next = words(text);
      if (!next) { discard(); draft = ""; return; }
      // Wait for words from this stretch. A detector start can be the speaker's own audio.
      if (beforeStretch !== null && next !== beforeStretch) {
        deps.stop();
        beforeStretch = null;
      }
      stable = paused || next === draft;
      latest = text;
      if (next !== draft) {
        discard(); draft = next;
      }
      const now = performance.now();
      if (paused || stable || now >= nextSpeculation) {
        if (!paused && asked !== draft) nextSpeculation = now + 1000;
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
      // The final transcript can arrive just before submission. Use the judge's choice
      // for those words, or the neutral recording if the provider missed this turn.
      if (!played && active && text.trim()) {
        const cue = decision?.words === words(text) ? decision.result ?? "neutral" : "neutral";
        play(cue, true);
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

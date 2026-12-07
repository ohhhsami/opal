// The voice of the local ears: sentences in, sound out, one after another. It can be paused where it is,
// carried on, or stopped, and it knows what it has said so far. It wears the voice tone in force.
import { bandsOf, toneChain, tuneAnalyser } from "@egg/voice";
import type { VoiceCue } from "@egg/schema";
import { cueAudio } from "./cue-audio.ts";

type Reply = { id: number; ok?: boolean; error?: string; audio?: Float32Array; rate?: number };

export type Mouth = {
  cue(id: VoiceCue): boolean;
  stopCue(): void;
  say(sentence: string, started?: () => void, ready?: () => void): void;
  /** While the user is speaking, no new sound is made, so hearing them is never slowed. What is made already plays on. */
  hush(on: boolean): void;
  /** Stops where it is, keeping what was to come. */
  pause(): void;
  resume(): void;
  /** Stops and forgets what was to come. */
  stop(): void;
  /** What has been said of the reply so far, up to and with the sentence being spoken. */
  said(): string;
  /** What is being spoken, or was a moment ago: what the microphone may be hearing of it. */
  recent(): string;
  /** Speaking, or about to. */
  busy(): boolean;
  level(): number;
  /** Settles once the speaking model has loaded: false if it did not. */
  ready(): Promise<boolean>;
  /** How loud it is at each of BANDS pitches (bands.ts), into `into`. */
  bands(into: Float32Array): void;
  close(): void;
};

/** How long after a sentence its sound may still be coming back through the microphone. */
const ECHO_MS = 1200;
const SLOW_AUDIO_MS = 6000;
/** Notes that the voice is slow, not that it failed. */
export const STILL_LOADING = "Still loading the speaking model…", STILL_PREPARING = "Still preparing reply audio…";
/** `on` while sound plays. `busy` from the first sentence of a reply until its last has been played, gaps included. */
export async function openMouth(model: string, voice: string, onSpeaking: (on: boolean, busy: boolean) => void, warn: (message: string | null) => void, signal: AbortSignal): Promise<Mouth> {
  const worker = new Worker(new URL("./speak.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (r: Reply) => void>();
  let seq = 0;
  worker.onmessage = (e: MessageEvent<Reply>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
  let closed = false;
  const release = () => {
    closed = true;
    for (const [id, resolve] of waiting) resolve({ id, error: "The speaking model stopped" });
    waiting.clear();
  };
  const abort = () => { release(); worker.terminate(); };
  signal.addEventListener("abort", abort, { once: true });
  worker.onerror = worker.onmessageerror = () => { release(); warn("The speaking model stopped"); };
  const call = (body: Record<string, unknown>) => new Promise<Reply>((resolve) => { const id = ++seq; if (closed) return resolve({ id, error: "The speaking model stopped" }); waiting.set(id, resolve); worker.postMessage({ id, ...body }); });
  // Recorded receipts can play while the normal voice is still warming.
  const loading = setTimeout(() => warn(STILL_LOADING), 15000);
  const loaded = call({ type: "load", model }).then(result => {
    if (!closed) warn(result.ok ? null : result.error || "The speaking model did not load");
    return !!result.ok;
  }).finally(() => clearTimeout(loading));

  const context = new AudioContext();
  const analyser = context.createAnalyser();
  tuneAnalyser(analyser);
  // The level is read before the tone, so the face moves the same in every tone.
  const tone = toneChain(context);
  analyser.connect(tone.input);
  tone.output.connect(context.destination);
  const samples = new Float32Array(analyser.fftSize);
  const bins = new Float32Array(analyser.frequencyBinCount);
  const bufferOf = (out: Reply) => { const b = context.createBuffer(1, out.audio!.length, out.rate ?? 24_000); b.copyToChannel(out.audio as Float32Array<ArrayBuffer>, 0); return b; };
  /** Sentences waiting for their sound, and sounds waiting to be played, in order. */
  type Piece = { text: string; started?: () => void; ready?: () => void };
  let texts: Piece[] = [];
  let sounds: (Piece & { buffer: AudioBuffer })[] = [];
  let making = false;
  let synthesizing: number | null = null;
  let playing: { text: string; source: AudioBufferSourceNode } | null = null;
  let paused = false;
  /** Raised by stop: a sound made for an earlier reply is dropped. */
  let round = 0;
  let said: string[] = [];
  let last = { text: "", until: 0 };
  let speaking = false;
  let hushed = false;
  let wake: (() => void) | null = null;
  const busy = () => !!playing || sounds.length > 0 || texts.length > 0 || synthesizing === round;
  let told = false;
  const cue = cueAudio(context, analyser, () => {
    if (!cue.playing()) play();
    tell();
  });
  function tell() {
    const on = (!!playing || cue.playing()) && !paused;
    const pending = busy() || cue.playing();
    if (on === speaking && pending === told) return;
    speaking = on; told = pending;
    onSpeaking(on, pending);
  }

  function play(): void {
    if (closed || cue.playing() || playing || paused || hushed) return;
    if (sounds.length && context.state !== "running") {
      warn("Reply audio is suspended");
      return;
    }
    const next = sounds.shift();
    if (!next) return tell();
    const source = context.createBufferSource();
    source.buffer = next.buffer;
    source.connect(analyser);
    playing = { text: next.text, source };
    said.push(next.text);
    source.onended = () => {
      if (playing?.source !== source) return;
      last = { text: next.text, until: performance.now() + ECHO_MS };
      playing = null;
      play();
    };
    source.start();
    warn(null);
    next.started?.();
    tell();
  }

  context.onstatechange = () => {
    if (closed || paused) return;
    if (playing && context.state !== "running") warn("Reply audio is suspended");
    else if (playing) warn(null);
    else play();
  };

  async function make(): Promise<void> {
    if (making) return;
    making = true;
    if (!await loaded) {
      making = false;
      texts = [];
      tell();
      return;
    }
    while (texts.length) {
      while (hushed) await new Promise<void>((r) => { wake = r; });
      const piece = texts.shift();
      if (!piece) break;
      const of = round;
      synthesizing = of;
      const slow = setTimeout(() => {
        if (of === round && !playing && !paused && !hushed) warn(STILL_PREPARING);
      }, SLOW_AUDIO_MS);
      const timeout = setTimeout(() => {
        abort();
        warn("The speaking model stopped responding");
      }, 60000);
      try {
        const out = await call({ type: "say", text: piece.text, voice });
        if (of !== round) continue;
        if (!out.audio?.length) { warn(out.error || "Couldn’t generate reply audio"); continue; }
        const buffer = bufferOf(out);
        piece.ready?.();
        sounds.push({ ...piece, buffer });
        play();
      } catch {
        if (of === round) warn("Couldn’t play reply audio");
      } finally {
        synthesizing = null;
        clearTimeout(slow);
        clearTimeout(timeout);
      }
    }
    making = false;
    tell();
  }

  return {
    cue(id) { return !closed && !paused && !hushed && !busy() && cue.play(id); },
    stopCue: cue.stop,
    say(sentence, started, ready) { texts.push({ text: sentence, started, ready }); void context.resume().catch(() => warn("Reply audio is suspended")); tell(); void make(); },
    hush(on) { hushed = on; if (on && !paused && context.state === "suspended") void context.resume().catch(() => {}); if (!on) { wake?.(); wake = null; play(); } },
    pause() { if (paused) return; paused = true; void context.suspend(); tell(); },
    resume() { if (!paused) return; paused = false; void context.resume(); play(); tell(); },
    stop() {
      warn(null);
      round++;
      texts = []; sounds = []; said = [];
      const was = playing;
      playing = null;
      try { was?.source.stop(); } catch { /* already over */ }
      if (was) last = { text: was.text, until: performance.now() + ECHO_MS };
      if (paused) { paused = false; void context.resume(); }
      tell();
    },
    said: () => said.join(" "),
    recent: () => [cue.recent(), playing?.text ?? "", performance.now() < last.until ? last.text : ""].filter(Boolean).join(" "),
    busy,
    ready: () => loaded,
    level() {
      if ((!playing && !cue.playing()) || paused) return 0;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    },
    bands(into) { if ((!playing && !cue.playing()) || paused) into.fill(0); else bandsOf(analyser, context.sampleRate, into, bins); },
    close() { closed = true; cue.stop(); context.onstatechange = null; signal.removeEventListener("abort", abort); release(); hushed = false; wake?.(); round++; texts = []; sounds = []; try { playing?.source.stop(); } catch { /* already over */ } playing = null; tell(); worker.terminate(); tone.close(); void context.close(); },
  };
}

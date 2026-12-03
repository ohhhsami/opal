// The voice of the local ears: sentences in, sound out, one after another. It can be paused where it is,
// carried on, or stopped, and it knows what it has said so far. It wears the voice tone in force.
import { bandsOf, toneChain, tuneAnalyser } from "@egg/voice";

type Reply = { id: number; ok?: boolean; error?: string; audio?: Float32Array; rate?: number };

export type Mouth = {
  say(sentence: string): void;
  /** A short sound of agreement, the moment a spoken turn is sent, so the wait for the reply is not silent. Not part of the reply. */
  ack(): void;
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
  /** How loud it is at each of BANDS pitches (bands.ts), into `into`. */
  bands(into: Float32Array): void;
  close(): void;
};

/** How long after a sentence its sound may still be coming back through the microphone. */
const ECHO_MS = 1200;
/** Said back when a turn is sent. Made once, when the voice loads, so they play at once. */
const ACKS = ["Okay.", "Sure.", "Right.", "Got it.", "Alright."];

/** `on` while sound plays. `busy` from the first sentence of a reply until its last has been played, gaps included. */
export async function openMouth(model: string, voice: string, onSpeaking: (on: boolean, busy: boolean) => void): Promise<Mouth> {
  const worker = new Worker(new URL("./speak.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (r: Reply) => void>();
  let seq = 0;
  worker.onmessage = (e: MessageEvent<Reply>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
  const call = (body: Record<string, unknown>) => new Promise<Reply>((resolve) => { const id = ++seq; waiting.set(id, resolve); worker.postMessage({ id, ...body }); });
  // The model makes one sound at a time.
  let line: Promise<unknown> = Promise.resolve();
  const speak = (text: string) => { const out = line.then(() => call({ type: "say", text, voice })); line = out; return out; };
  if ((await call({ type: "load", model })).error) { worker.terminate(); throw new Error("The speaking model did not load"); }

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
  const acks: { text: string; buffer: AudioBuffer }[] = [];
  void (async () => { for (const text of ACKS) { const out = await speak(text); if (out.audio?.length) acks.push({ text, buffer: bufferOf(out) }); } })();
  let lastAck = -1;
  let acking: { text: string; source: AudioBufferSourceNode } | null = null;

  /** Sentences waiting for their sound, and sounds waiting to be played, in order. */
  let texts: string[] = [];
  let sounds: { text: string; buffer: AudioBuffer }[] = [];
  let making = false;
  let playing: { text: string; source: AudioBufferSourceNode } | null = null;
  let paused = false;
  /** Raised by stop: a sound made for an earlier reply is dropped. */
  let round = 0;
  let said: string[] = [];
  let last = { text: "", until: 0 };
  let speaking = false;
  let hushed = false;
  let wake: (() => void) | null = null;
  const busy = () => !!playing || sounds.length > 0 || texts.length > 0 || making;
  let told = false;
  const tell = () => { const on = (!!playing || !!acking) && !paused, b = busy(); if (on !== speaking || b !== told) { speaking = on; told = b; onSpeaking(on, b); } };

  function play(): void {
    if (playing || acking || paused) return;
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
    tell();
  }

  async function make(): Promise<void> {
    if (making) return;
    making = true;
    while (texts.length) {
      while (hushed) await new Promise<void>((r) => { wake = r; });
      const text = texts.shift();
      if (!text) break;
      const of = round;
      const out = await speak(text);
      if (of !== round || !out.audio?.length) continue;
      sounds.push({ text, buffer: bufferOf(out) });
      play();
    }
    making = false;
    tell();
  }

  return {
    say(sentence) { texts.push(sentence); void context.resume(); tell(); void make(); },
    ack() {
      if (acking || playing || paused || !acks.length) return;
      let i = Math.floor(Math.random() * acks.length);
      if (i === lastAck) i = (i + 1) % acks.length;
      lastAck = i;
      const { text, buffer } = acks[i]!;
      void context.resume();
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(analyser);
      acking = { text, source };
      // The reply waits for it to end, then plays.
      source.onended = () => { if (acking?.source !== source) return; last = { text, until: performance.now() + ECHO_MS }; acking = null; play(); tell(); };
      source.start();
      tell();
    },
    hush(on) { hushed = on; if (!on) { wake?.(); wake = null; } },
    pause() { if (paused) return; paused = true; void context.suspend(); tell(); },
    resume() { if (!paused) return; paused = false; void context.resume(); play(); tell(); },
    stop() {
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
    recent: () => [acking?.text ?? "", playing?.text ?? "", performance.now() < last.until ? last.text : ""].filter(Boolean).join(" "),
    busy,
    level() {
      if ((!playing && !acking) || paused) return 0;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    },
    bands(into) { if ((!playing && !acking) || paused) into.fill(0); else bandsOf(analyser, context.sampleRate, into, bins); },
    close() { hushed = false; wake?.(); round++; texts = []; sounds = []; try { playing?.source.stop(); acking?.source.stop(); } catch { /* already over */ } playing = null; acking = null; tell(); worker.terminate(); tone.close(); void context.close(); },
  };
}

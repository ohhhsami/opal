// The local ears: a voice detector and a transcriber that run on this computer, in place of a hosted voice.
// They hear the user, send what was said after a pause, and hold a reply the user talks over. Nothing is spoken.
// The detector and the transcriber are passed in, so this file has no model in it and runs in a test.
import type { VoiceStatus } from "./contract.ts";
import { BANDS, bandsOfFrame } from "./bands.ts";
import { turnTaker, type TurnOut } from "./turn-taking.ts";

export type EarsDetector = { start(): Promise<void>; pause(): Promise<void>; destroy(): Promise<void> };
export type EarsHandlers = {
  onSpeechStart(): void;
  /** The whole stretch, 16 kHz mono. */
  onSpeechEnd(audio: Float32Array): void;
  onMisfire(): void;
  /** Every frame heard, 16 kHz mono. The array may be reused: copy to keep. */
  onFrame(frame: Float32Array): void;
};

export type EarsDeps = {
  detector(handlers: EarsHandlers): Promise<EarsDetector>;
  /** A blank transcript had no recognizable words. Null is filtered noise or playback echo. */
  transcribe(audio: Float32Array): Promise<string | null>;
  now(): number;
  every(ms: number, fn: () => void): () => void;
};

export type EarsEvent =
  | { type: "status"; status: VoiceStatus }
  | { type: "listening"; on: boolean }
  | { type: "warning"; message: string | null }
  | TurnOut
  | { type: "error"; message: string; fatal?: boolean };

export type EarsOptions = {
  replying: () => boolean;
  shown: () => string;
  onEvent: (event: EarsEvent) => void;
  /** A real stretch ended, as distinct from a detector misfire. */
  onPause?: () => void;
  pauseMs?: number;
  clearWords?: number;
};

/** `bands` fills BANDS numbers (bands.ts): how loud the microphone is at each pitch. */
export type EarsSession = { setMuted(muted: boolean): void; close(): Promise<void>; micLevel(): number; bands(into: Float32Array): void };

const INPUT_STALL_MS = 5000;
const TRANSCRIPT_DELAY_MS = 6000;

const RATE = 16_000;
/** How often the stretch being spoken is transcribed so far. */
const INTERIM_MS = 600;
/** Sound kept from before speech was noticed, so the first word is whole. */
const LEAD_FRAMES = 12;
/** A stretch is cut here, so one long monologue cannot grow without end. */
const MAX_SAMPLES = RATE * 28;

function join(frames: Float32Array[]): Float32Array {
  const out = new Float32Array(frames.reduce((n, f) => n + f.length, 0));
  let at = 0;
  for (const f of frames) { out.set(f, at); at += f.length; }
  return out;
}

export async function connectEars(options: EarsOptions, deps: EarsDeps): Promise<EarsSession> {
  const emit = options.onEvent;
  const taker = turnTaker(options);
  const out = (list: TurnOut[]) => { for (const o of list) emit(o); };
  let lead: Float32Array[] = [];
  let frames: Float32Array[] = [];
  let samples = 0;
  let speaking = false;
  let stretch = 0;
  let lastInterim = 0;
  let busy = false;
  let level = 0;
  const heard = new Float32Array(BANDS);
  let muted = false;
  let closed = false;
  let generation = 0;
  let lastFrame = deps.now();
  let lastTick = lastFrame;
  let warning: string | null = null;
  const pending = new Map<symbol, number>();
  function warn(message: string | null) {
    if (warning === message) return;
    warning = message;
    emit({ type: "warning", message });
  }
  let micChange = Promise.resolve();

  emit({ type: "status", status: "connecting" });

  /** Transcribes the stretch so far, one at a time. A result for a stretch that has ended is dropped. */
  function interim() {
    if (busy || !speaking || samples < RATE * 0.5) return;
    busy = true;
    const of = stretch;
    lastInterim = deps.now();
    void deps.transcribe(join(frames)).then((text) => { if (of === stretch && speaking && !closed) out(taker.interim(text ?? "", deps.now())); }, () => undefined).finally(() => { busy = false; });
  }

  const detector = await deps.detector({
    onSpeechStart() {
      if (muted || closed) return;
      speaking = true;
      stretch++;
      frames = [...lead];
      samples = frames.reduce((n, f) => n + f.length, 0);
      lastInterim = deps.now();
      emit({ type: "listening", on: true });
      out(taker.speechStart(deps.now()));
    },
    onSpeechEnd(audio) {
      if (!speaking || closed) return;
      speaking = false;
      frames = [];
      emit({ type: "listening", on: false });
      out(taker.speechEnd(deps.now()));
      const clip = audio.length > MAX_SAMPLES ? audio.subarray(audio.length - MAX_SAMPLES) : audio;
      const of = generation;
      const request = Symbol();
      pending.set(request, deps.now());
      void deps.transcribe(clip).then(text => {
        if (closed || of !== generation) return;
        out(taker.segment(text ?? "", deps.now()));
        if (text === "") emit({ type: "error", message: "Heard sound, but couldn’t make out the words" });
      }, () => {
        if (!closed && of === generation) emit({ type: "error", message: "The voice model could not transcribe speech", fatal: true });
      }).finally(() => pending.delete(request));
      options.onPause?.();
    },
    onMisfire() {
      if (!speaking) return;
      speaking = false;
      frames = [];
      emit({ type: "listening", on: false });
      out(taker.misfire(deps.now()));
    },
    onFrame(frame) {
      lastFrame = deps.now();
      let sum = 0;
      for (const s of frame) sum += s * s;
      level = muted ? 0 : Math.min(1, Math.sqrt(sum / frame.length) * 4);
      if (muted) heard.fill(0); else bandsOfFrame(frame, RATE, heard);
      const copy = frame.slice();
      if (speaking) {
        if (samples < MAX_SAMPLES) { frames.push(copy); samples += copy.length; }
        if (deps.now() - lastInterim >= INTERIM_MS) interim();
      } else {
        lead.push(copy);
        if (lead.length > LEAD_FRAMES) lead.shift();
      }
    },
  });
  try { await detector.start(); } catch (err) {
    await detector.destroy().catch(() => undefined);
    throw err;
  }
  lastTick = lastFrame = deps.now();
  const stop = deps.every(150, () => {
    const now = deps.now();
    // Give capture time to resume when the whole tab or computer wakes up.
    if (now - lastTick >= INPUT_STALL_MS) lastFrame = now;
    lastTick = now;
    if (!muted) {
      const oldest = pending.values().next().value;
      if (now - lastFrame >= INPUT_STALL_MS) warn("No audio from the microphone");
      else if (oldest !== undefined && now - oldest >= TRANSCRIPT_DELAY_MS) warn("Still transcribing…");
      else warn(null);
    }
    out(taker.tick(now));
  });
  emit({ type: "status", status: "live" });

  return {
    setMuted(next) {
      if (next === muted || closed) return;
      muted = next;
      lastFrame = deps.now();
      pending.clear();
      warn(null);
      if (next) {
        generation++; speaking = false; frames = []; lead = []; stretch++;
        emit({ type: "listening", on: false });
        out(taker.reset());
      }
      micChange = micChange.then(async () => {
        if (closed || next !== muted) return;
        if (next) await detector.pause();
        else await detector.start();
      }).catch(() => {
        if (!closed && next === muted) emit({ type: "error", message: "Could not change the microphone. Try again.", fatal: true });
      });
    },
    async close() {
      if (closed) return;
      closed = true;
      stop();
      out(taker.reset());
      await micChange;
      await detector.destroy().catch(() => undefined);
      emit({ type: "status", status: "closed" });
    },
    micLevel: () => level,
    bands: (into) => into.set(heard),
  };
}

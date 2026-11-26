// The voice of the local ears: sentences in, sound out, one after another. It can be paused where it is,
// carried on, or stopped, and it knows what it has said so far.

type Reply = { id: number; ok?: boolean; error?: string; audio?: Float32Array; rate?: number };

export type Mouth = {
  say(sentence: string): void;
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
  close(): void;
};

/** How long after a sentence its sound may still be coming back through the microphone. */
const ECHO_MS = 1200;

export async function openMouth(model: string, voice: string, onSpeaking: (on: boolean) => void): Promise<Mouth> {
  const worker = new Worker(new URL("./speak.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (r: Reply) => void>();
  let seq = 0;
  worker.onmessage = (e: MessageEvent<Reply>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
  const call = (body: Record<string, unknown>) => new Promise<Reply>((resolve) => { const id = ++seq; waiting.set(id, resolve); worker.postMessage({ id, ...body }); });
  if ((await call({ type: "load", model })).error) { worker.terminate(); throw new Error("The speaking model did not load"); }

  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  analyser.connect(context.destination);
  const samples = new Float32Array(analyser.fftSize);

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
  const tell = () => { const on = !!playing && !paused; if (on !== speaking) { speaking = on; onSpeaking(on); } };

  function play(): void {
    if (playing || paused) return;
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
      const out = await call({ type: "say", text, voice });
      if (of !== round || !out.audio?.length) continue;
      const buffer = context.createBuffer(1, out.audio.length, out.rate ?? 24_000);
      buffer.copyToChannel(out.audio as Float32Array<ArrayBuffer>, 0);
      sounds.push({ text, buffer });
      play();
    }
    making = false;
  }

  return {
    say(sentence) { texts.push(sentence); void context.resume(); void make(); },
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
    recent: () => [playing?.text ?? "", performance.now() < last.until ? last.text : ""].filter(Boolean).join(" "),
    busy,
    level() {
      if (!playing || paused) return 0;
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    },
    close() { hushed = false; wake?.(); round++; texts = []; sounds = []; try { playing?.source.stop(); } catch { /* already over */ } playing = null; tell(); worker.terminate(); void context.close(); },
  };
}

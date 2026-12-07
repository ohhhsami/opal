// A voice tone: a pass over whichever voice speaks (GPT-Live or the voice on this computer), between it and the
// speakers. All of it runs in the page, so it works with no network. The voice wears the tone of the hatchling
// that has the floor. "plain" is no pass at all.
import type { VoiceTone } from "@egg/schema";
import { speakThroughCall, type Speaker } from "./loopback.ts";
import { ToneDsp, type ToneParams } from "./tone-dsp.ts";

type Band = { f: number; gain: number; q?: number };
export type ToneShape = Partial<ToneParams> & {
  /** Soft clipping, 0 to 1. */
  drive?: number;
  highpass?: number;
  lowpass?: number;
  peak?: Band;
  lowShelf?: Band;
  highShelf?: Band;
  /** A short echo fed back on itself: a metal ring. */
  comb?: { ms: number; feedback: number; wet: number };
  /** Evens out the loudness the rest changes. */
  gain?: number;
};

export const TONES: Record<Exclude<VoiceTone, "plain">, ToneShape> = {
  // Cute: a smaller creature's voice, brighter, and for some a lilt.
  cute: { ratio: 1.26, highpass: 150, highShelf: { f: 3500, gain: 3 }, gain: 1.05 },
  chirpy: { ratio: 1.4, wobble: 0.3, highpass: 180, highShelf: { f: 3500, gain: 4 }, gain: 1.05 },
  soft: { ratio: 1.16, highpass: 120, lowShelf: { f: 250, gain: 2 }, lowpass: 5200, gain: 1.15 },
  tiny: { ratio: 1.62, highpass: 260, highShelf: { f: 4000, gain: 2 }, gain: 1.1 },
  goblin: { ratio: 1.33, drive: 0.3, highpass: 260, peak: { f: 1700, gain: 9, q: 1.3 }, lowpass: 7000, gain: 0.26 },
  orc: { ratio: 0.68, drive: 0.6, lowShelf: { f: 180, gain: 7 }, lowpass: 3600, gain: 0.16 },
  robot: { ring: 55, ringMix: 0.85, comb: { ms: 9, feedback: 0.55, wet: 0.5 }, highpass: 160, gain: 1.2 },
  pixel: { ratio: 1.08, bits: 5, hold: 6, highpass: 200, gain: 1.1 },
  glitch: { glitch: 0.8, bits: 8, hold: 2, gain: 1 },
};

const NEUTRAL: ToneParams = { ratio: 1, bits: 0, hold: 1, ring: 0, ringMix: 0, glitch: 0, wobble: 0 };
const PARAMS = Object.keys(NEUTRAL) as (keyof ToneParams)[];

/** The worklet's whole source: the sound work, and the processor around it. */
export function toneWorkletSource(): string {
  return `const Dsp = (${ToneDsp.toString()});
registerProcessor("egg-tone", class extends AudioWorkletProcessor {
  static get parameterDescriptors() { return ${JSON.stringify(PARAMS.map((name) => ({ name, defaultValue: NEUTRAL[name], automationRate: "k-rate" })))}; }
  constructor() { super(); this.dsp = new Dsp(sampleRate, 1 + Math.floor(Math.random() * 1e9)); this.quiet = new Float32Array(128); }
  process(inputs, outputs, p) {
    const out = outputs[0];
    if (!out || !out[0]) return true;
    const input = (inputs[0] && inputs[0][0]) || this.quiet;
    const params = {};
    for (const k of ${JSON.stringify(PARAMS)}) params[k] = p[k][0];
    this.dsp.process(input, out[0], params);
    for (let c = 1; c < out.length; c++) out[c].set(out[0]);
    return true;
  }
});`;
}

const loaded = new WeakMap<BaseAudioContext, Promise<void>>();
function loadWorklet(context: BaseAudioContext): Promise<void> {
  let ready = loaded.get(context);
  if (!ready) {
    const url = URL.createObjectURL(new Blob([toneWorkletSource()], { type: "text/javascript" }));
    ready = context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url));
    loaded.set(context, ready);
  }
  return ready;
}

/** A soft clipping curve. */
function driveCurve(drive: number): Float32Array<ArrayBuffer> {
  const k = 1 + drive * 12, n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(k * x) / Math.tanh(k); }
  return curve;
}

export type ToneChain = { input: AudioNode; output: AudioNode; set(tone: VoiceTone): void; close(): void };

// The tone in force, and every chain that follows it.
let current: VoiceTone = "plain";
const following = new Set<{ set(tone: VoiceTone): void }>();

/** Sets the tone every open voice wears. */
export function setVoiceTone(tone: VoiceTone): void {
  if (tone === current) return;
  current = tone;
  for (const c of following) c.set(tone);
}
export const voiceTone = (): VoiceTone => current;

/**
 * input -> worklet -> drive -> high pass -> peak -> low shelf -> high shelf -> low pass -> (dry + comb) -> gain -> limiter -> output.
 * Plain, input goes straight to output. `fixed` keeps one tone instead of following the one in force.
 */
export function toneChain(context: BaseAudioContext, fixed?: VoiceTone): ToneChain {
  const input = context.createGain(), output = context.createGain();
  const shaper = context.createWaveShaper();
  shaper.oversample = "2x";
  const hp = context.createBiquadFilter(), peak = context.createBiquadFilter(), shelf = context.createBiquadFilter(), top = context.createBiquadFilter(), lp = context.createBiquadFilter();
  hp.type = "highpass"; peak.type = "peaking"; shelf.type = "lowshelf"; top.type = "highshelf"; lp.type = "lowpass";
  const delay = context.createDelay(0.1), feedback = context.createGain(), wet = context.createGain(), level = context.createGain();
  shaper.connect(hp).connect(peak).connect(shelf).connect(top).connect(lp).connect(level);
  lp.connect(delay).connect(wet).connect(level);
  delay.connect(feedback).connect(delay);
  // No tone may clip.
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -3; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.1;
  level.connect(limiter).connect(output);

  let node: AudioWorkletNode | null = null;
  let tone: VoiceTone = "plain";
  let routed = false;
  let closed = false;
  const route = () => {
    const on = tone !== "plain" && !!node;
    if (on === routed) return;
    routed = on;
    input.disconnect();
    input.connect(on ? node! : output);
  };
  const apply = () => {
    const shape: ToneShape = tone === "plain" ? {} : TONES[tone];
    const t = context.currentTime;
    if (node) for (const k of PARAMS) node.parameters.get(k)?.setValueAtTime(shape[k] ?? NEUTRAL[k], t);
    shaper.curve = shape.drive ? driveCurve(shape.drive) : null;
    hp.frequency.setValueAtTime(shape.highpass ?? 10, t);
    peak.frequency.setValueAtTime(shape.peak?.f ?? 1000, t);
    peak.gain.setValueAtTime(shape.peak?.gain ?? 0, t);
    peak.Q.setValueAtTime(shape.peak?.q ?? 1, t);
    shelf.frequency.setValueAtTime(shape.lowShelf?.f ?? 200, t);
    shelf.gain.setValueAtTime(shape.lowShelf?.gain ?? 0, t);
    top.frequency.setValueAtTime(shape.highShelf?.f ?? 4000, t);
    top.gain.setValueAtTime(shape.highShelf?.gain ?? 0, t);
    lp.frequency.setValueAtTime(shape.lowpass ?? context.sampleRate / 2, t);
    delay.delayTime.setValueAtTime((shape.comb?.ms ?? 10) / 1000, t);
    feedback.gain.setValueAtTime(shape.comb?.feedback ?? 0, t);
    wet.gain.setValueAtTime(shape.comb?.wet ?? 0, t);
    level.gain.setValueAtTime(shape.gain ?? 1, t);
    route();
  };
  input.connect(output);

  const chain: ToneChain = {
    input, output,
    set(next) { tone = next; apply(); },
    close() { closed = true; following.delete(chain); input.disconnect(); output.disconnect(); try { node?.disconnect(); } catch { /* gone */ } },
  };
  // Until the worklet has loaded, the voice is plain.
  void loadWorklet(context).then(() => {
    if (closed) return;
    node = new AudioWorkletNode(context, "egg-tone", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], channelCount: 1, channelCountMode: "explicit" });
    node.connect(shaper);
    apply();
  }, () => undefined);
  if (!fixed) following.add(chain);
  chain.set(fixed ?? current);
  return chain;
}

type RemoteDeps = { AudioContext: new () => AudioContext; speak: (context: AudioContext, from: AudioNode) => Speaker };

/**
 * GPT-Live's sound, from the remote stream. Plain, it plays from the element only. With a tone, the element is
 * muted and the stream goes through a chain; back to plain, the chain lets go of the stream, so the voice is never
 * heard twice. Chrome only gives Web Audio a remote stream's sound while an element plays it, so the element stays.
 */
export function routeRemote(stream: MediaStream, element: HTMLAudioElement, deps: RemoteDeps = { AudioContext, speak: speakThroughCall }): { fade(ms: number): Promise<void>; close(): void } {
  let context: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let gain: GainNode | null = null;
  let chain: ToneChain | null = null;
  let speaker: Speaker | null = null;
  let toned = false;
  const follow = { set: (t: VoiceTone) => sync(t) };
  function sync(tone: VoiceTone) {
    const on = tone !== "plain";
    if (on && !context) {
      context = new deps.AudioContext();
      gain = context.createGain();
      chain = toneChain(context, tone);
      source = context.createMediaStreamSource(stream);
      chain.output.connect(gain);
      speaker = deps.speak(context, gain);
    }
    chain?.set(tone);
    if (source && chain && on !== toned) {
      if (on) source.connect(chain.input);
      else source.disconnect();
    }
    toned = on;
    element.muted = on;
    if (context) void context.resume();
  }
  following.add(follow);
  sync(current);
  return {
    fade(ms) {
      if (!context || !gain || !toned) return Promise.resolve();
      gain.gain.setValueAtTime(gain.gain.value, context.currentTime);
      gain.gain.linearRampToValueAtTime(0, context.currentTime + ms / 1000);
      return new Promise((resolve) => setTimeout(resolve, ms));
    },
    close() { following.delete(follow); speaker?.close(); chain?.close(); void context?.close(); context = null; },
  };
}

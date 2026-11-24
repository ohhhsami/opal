// Sound levels from an AnalyserNode, and a steady on/off signal derived from them.
export type Meter = { level(): number; stop(): void };

/** A 0 to 1 level for a stream. */
export function meter(context: AudioContext, stream: MediaStream): Meter {
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return {
    level() {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const s of samples) sum += s * s;
      return Math.min(1, Math.sqrt(sum / samples.length) * 4);
    },
    stop: () => source.disconnect(),
  };
}

export type LevelWatch = { micLevel(): number; outLevel(): number; stop(): void };

/** Meters for the microphone and the voice, reporting when each starts and stops being heard. */
export function watchLevels(options: {
  context: AudioContext;
  mic: MediaStream;
  /** The voice's stream, once it has arrived. */
  remote: () => MediaStream | null;
  muted: () => boolean;
  now: () => number;
  onChange: (what: "listening" | "speaking", on: boolean) => void;
  everyMs?: number;
}): LevelWatch {
  const micMeter = meter(options.context, options.mic);
  let outMeter: Meter | null = null;
  const state = { listening: false, speaking: false };
  const heard = activity();
  const spoke = activity();
  const micLevel = () => (options.muted() ? 0 : micMeter.level());
  const outLevel = () => {
    const stream = outMeter ? null : options.remote();
    if (stream) outMeter = meter(options.context, stream);
    return outMeter?.level() ?? 0;
  };
  const report = (what: "listening" | "speaking", on: boolean | null) => {
    if (on === null || state[what] === on) return;
    state[what] = on;
    options.onChange(what, on);
  };
  const timer = setInterval(() => {
    const now = options.now();
    report("listening", heard(micLevel(), now));
    report("speaking", spoke(outLevel(), now));
  }, options.everyMs ?? 80);
  return {
    micLevel,
    outLevel,
    stop() {
      clearInterval(timer);
      micMeter.stop();
      outMeter?.stop();
      report("listening", false);
      report("speaking", false);
    },
  };
}

/** Turns a jittery level into on and off, holding on through short gaps. Returns the new state when it changes. */
export function activity(threshold = 0.06, holdMs = 400): (level: number, now: number) => boolean | null {
  let on = false;
  let lastLoud = -Infinity;
  return (level, now) => {
    if (level >= threshold) lastLoud = now;
    const next = now - lastLoud <= holdMs;
    if (next === on) return null;
    on = next;
    return on;
  };
}

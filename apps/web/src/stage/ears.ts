// The local ears in the page: Silero's voice detector on the microphone, and a transcriber in a worker.
import { connectEars, type EarsDeps, type EarsOptions, type EarsSession, isEcho } from "@egg/voice";

declare const __EARS_BASE__: string;

type Reply = { id: number; ok?: boolean; error?: string; text?: string } | { type: "progress"; share: number };

/** Sounds a transcriber writes for silence or noise, which nobody said. */
const NOISE = /^\W*(thank you|thanks for watching|you|uh|um|hmm|\(.*\)|\[.*\])?\W*$/i;

/** Said when the worker that transcribes did not start, or stopped. */
const STOPPED = "The voice model stopped";

/** `spoken` is what the voice is saying right now, if it speaks: hearing that back is not the user.
 *  `fetched` is told how much of the words model is here, 0 to 1, while it is fetched. */
export async function openEars(options: EarsOptions, model: string, spoken: () => string = () => "", fetched: (share: number) => void = () => undefined, signal?: AbortSignal): Promise<EarsSession> {
  const worker = new Worker(new URL("./hear.worker.ts", import.meta.url), { type: "module" });
  type Answer = Extract<Reply, { id: number }>;
  const waiting = new Map<number, (r: Answer) => void>();
  let seq = 0;
  let broken = false;
  let hearing = false;
  let loadTimer: ReturnType<typeof setTimeout>;
  const waitForModel = () => {
    clearTimeout(loadTimer);
    loadTimer = setTimeout(() => {
      for (const [id, done] of waiting) done({ id, error: "Speech recognition stopped responding" });
      waiting.clear();
    }, 90000);
  };
  worker.onmessage = (e: MessageEvent<Reply>) => { if ("type" in e.data) { waitForModel(); return fetched(e.data.share); } waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
  // A worker that does not start, or stops, answers nothing more. What waits on it ends here, not never:
  // a start fails with its message, and ears that were hearing say so and close.
  worker.onerror = worker.onmessageerror = () => {
    if (broken) return;
    broken = true;
    for (const [id, done] of waiting) done({ id, error: STOPPED });
    waiting.clear();
    if (hearing) options.onEvent({ type: "error", message: STOPPED, fatal: true });
  };
  const abort = () => {
    broken = true;
    worker.terminate();
    for (const [id, done] of waiting) done({ id, error: STOPPED });
    waiting.clear();
  };
  signal?.addEventListener("abort", abort, { once: true });
  const call = (body: Record<string, unknown>, move: Transferable[] = []) => new Promise<Answer>((resolve) => { const id = ++seq; if (broken) return resolve({ id, error: STOPPED }); waiting.set(id, resolve); worker.postMessage({ id, ...body }, move); });

  const deps: EarsDeps = {
    async detector(h) {
      const { MicVAD, getDefaultRealTimeVADOptions } = await import("@ricky0123/vad-web");
      const defaults = getDefaultRealTimeVADOptions("v6");
      let track: MediaStreamTrack | undefined;
      const openMic = async () => {
        const stream = await defaults.getStream();
        track = stream.getAudioTracks()[0];
        return stream;
      };
      return MicVAD.new({
        getStream: openMic, resumeStream: openMic,
        model: "v6", baseAssetPath: __EARS_BASE__, onnxWASMBasePath: __EARS_BASE__, startOnLoad: false,
        // A stretch ends after a short quiet. The turn waits a little longer than that (turn-taking.ts).
        positiveSpeechThreshold: 0.5, negativeSpeechThreshold: 0.35, redemptionMs: 600, minSpeechMs: 250, preSpeechPadMs: 400,
        onSpeechStart: h.onSpeechStart, onSpeechEnd: h.onSpeechEnd, onVADMisfire: h.onMisfire, onFrameProcessed: (_p, frame) => {
          // A disconnected device can still feed the detector synthetic silence.
          if (track?.readyState === "live" && !track.muted) h.onFrame(frame);
        },
      });
    },
    async transcribe(audio) {
      const echo = spoken();
      const copy = audio.slice();
      const result = await call({ type: "hear", audio: copy }, [copy.buffer]);
      if (result.error) throw new Error(result.error);
      const text = (result.text ?? "").trim();
      if (!text) return "";
      return NOISE.test(text) || isEcho(text, echo) ? null : text;
    },
    now: () => performance.now(),
    every: (ms, fn) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  };

  try {
    // The words model first, so nothing said is lost while it loads. The first time, it is fetched.
    waitForModel();
    const loaded = await call({ type: "load", model }).finally(() => clearTimeout(loadTimer));
    if (loaded.error) throw new Error(loaded.error === "Speech recognition stopped responding" ? loaded.error : "The voice model did not load");
    const session = await connectEars(options, deps);
    hearing = true;
    return { ...session, close: async () => { await session.close(); worker.terminate(); } };
  } catch (e) {
    worker.terminate();
    throw e;
  }
}

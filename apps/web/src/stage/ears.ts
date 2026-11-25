// The local ears in the page: Silero's voice detector on the microphone, and a transcriber in a worker.
import { connectEars, type EarsDeps, type EarsOptions, type EarsSession, isEcho } from "@egg/voice";

declare const __EARS_BASE__: string;

type Reply = { id: number; ok?: boolean; error?: string; text?: string };

/** Sounds a transcriber writes for silence or noise, which nobody said. */
const NOISE = /^\W*(thank you|thanks for watching|you|uh|um|hmm|\(.*\)|\[.*\])?\W*$/i;

/** `spoken` is what the voice is saying right now, if it speaks: hearing that back is not the user. */
export async function openEars(options: EarsOptions, model: string, spoken: () => string = () => ""): Promise<EarsSession> {
  const worker = new Worker(new URL("./hear.worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (r: Reply) => void>();
  let seq = 0;
  worker.onmessage = (e: MessageEvent<Reply>) => { waiting.get(e.data.id)?.(e.data); waiting.delete(e.data.id); };
  const call = (body: Record<string, unknown>, move: Transferable[] = []) => new Promise<Reply>((resolve) => { const id = ++seq; waiting.set(id, resolve); worker.postMessage({ id, ...body }, move); });

  const deps: EarsDeps = {
    async detector(h) {
      const { MicVAD } = await import("@ricky0123/vad-web");
      return MicVAD.new({
        model: "v6", baseAssetPath: __EARS_BASE__, onnxWASMBasePath: __EARS_BASE__, startOnLoad: false,
        // A stretch ends after a short quiet. The turn waits a little longer than that (turn-taking.ts).
        positiveSpeechThreshold: 0.5, negativeSpeechThreshold: 0.35, redemptionMs: 600, minSpeechMs: 250, preSpeechPadMs: 400,
        onSpeechStart: h.onSpeechStart, onSpeechEnd: h.onSpeechEnd, onVADMisfire: h.onMisfire, onFrameProcessed: (_p, frame) => h.onFrame(frame),
      });
    },
    async transcribe(audio) {
      const copy = audio.slice();
      const text = ((await call({ type: "hear", audio: copy }, [copy.buffer])).text ?? "").trim();
      return NOISE.test(text) || isEcho(text, spoken()) ? "" : text;
    },
    now: () => performance.now(),
    every: (ms, fn) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  };

  try {
    // The words model first, so nothing said is lost while it loads. The first time, it is fetched.
    if ((await call({ type: "load", model })).error) throw new Error("The voice model did not load");
    const session = await connectEars(options, deps);
    return { ...session, close: async () => { await session.close(); worker.terminate(); } };
  } catch (e) {
    worker.terminate();
    throw e;
  }
}

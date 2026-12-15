// The local ears in the page: Silero on the microphone and a transcriber shared across sessions.
import { connectEars, type EarsDeps, type EarsOptions, type EarsSession, isEcho } from "@egg/voice";
import { takeDetector } from "./detector.ts";
import { speechModel } from "./speech-models.ts";

/** Sounds a transcriber writes for silence or noise, which nobody said. */
const NOISE = /^\W*(thanks for watching|you|uh|um|hmm|\(.*\)|\[.*\])?\W*$/i;

export async function openEars(options: EarsOptions, model: string, spoken: () => string = () => "", fetched: (share: number) => void = () => undefined, signal?: AbortSignal): Promise<EarsSession> {
  const words = speechModel("hear", model);
  let hearing = false;
  let broken = false;
  const detach = words.watch(() => {
    broken = true;
    if (hearing) options.onEvent({ type: "error", message: "The voice model stopped", fatal: true });
  }, fetched);
  signal?.addEventListener("abort", detach, { once: true });
  const release = () => { signal?.removeEventListener("abort", detach); detach(); };
  const deps: EarsDeps = {
    detector: h => takeDetector(h, signal),
    async transcribe(audio) {
      const echo = spoken();
      const copy = audio.slice();
      const result = await words.call({ type: "hear", audio: copy }, [copy.buffer]);
      if (result.error) throw new Error(result.error);
      const text = (result.text ?? "").trim();
      if (!text) return "";
      return NOISE.test(text) || isEcho(text, echo) ? null : text;
    },
    now: () => performance.now(),
    every: (ms, fn) => { const t = setInterval(fn, ms); return () => clearInterval(t); },
  };

  try {
    const loaded = await words.loaded;
    signal?.throwIfAborted();
    if (!loaded.ok || broken) throw new Error(loaded.error === "Speech recognition stopped responding" ? loaded.error : "The voice model did not load");
    const session = await connectEars(options, deps);
    if (broken || signal?.aborted) {
      await session.close();
      throw new Error("The voice model stopped");
    }
    hearing = true;
    return { ...session, close: async () => { release(); await session.close(); } };
  } catch (e) {
    release();
    throw e;
  }
}

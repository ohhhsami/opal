// Turns speech into words, off the main thread. The model is fetched once and kept by the browser.
import { pipeline } from "@huggingface/transformers";

type Hear = (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text?: string } | { text?: string }[]>;
type Ask = { id: number; type: "load"; model: string } | { id: number; type: "hear"; audio: Float32Array };

let hear: Hear | null = null;
let whisper = false;
/** The large model is the one hearing. If it breaks, the small one comes back. */
let large = false;
let gpu = false;
/** The transcript being made now. A model is let go only after it. */
let last: Promise<unknown> = Promise.resolve();

/** Hears from the first second, while the large model loads behind it. Small enough for wasm. */
const SMALL = "onnx-community/moonshine-base-ONNX";

async function make(model: string, gpu: boolean): Promise<{ hear: Hear; whisper: boolean }> {
  const large = /cohere-transcribe/i.test(model);
  const isWhisper = /whisper/i.test(model);
  // Cohere Transcribe is 2B parameters: four bits throughout, as its makers ship it for the browser.
  // For the others the encoder keeps its precision, and the decoder is small enough to shrink.
  const dtype = large ? "q4" : { encoder_model: isWhisper && gpu ? "fp16" : "fp32", decoder_model_merged: gpu ? "q4" : "q8" };
  const on = (device: "webgpu" | "wasm") => pipeline("automatic-speech-recognition", model, { device, dtype } as never) as unknown as Promise<Hear>;
  const made = await (gpu ? on("webgpu").catch((e) => { if (large) throw e; return on("wasm"); }) : on("wasm"));
  // The first run compiles the model. Doing it now keeps the first words quick.
  await made(new Float32Array(16_000), { max_new_tokens: 4 }).catch((err: Error) => console.warn("hear: warming", model, err?.message ?? err));
  return { hear: made, whisper: isWhisper };
}

async function load(model: string): Promise<void> {
  gpu = !!(navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu && !!(await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
  const behind = /cohere-transcribe/i.test(model);
  ({ hear, whisper } = await make(behind ? SMALL : model, gpu));
  // The large model takes over a minute to start, every time, and needs a graphics card. Listening does not
  // wait for it: the small one hears until it is ready, and goes on hearing if it never is.
  if (behind && gpu) void make(model, gpu).then((next) => {
    const was = hear as (Hear & { dispose?: () => Promise<void> }) | null;
    ({ hear, whisper } = next);
    large = true;
    void last.finally(() => was?.dispose?.());
  }, (err: Error) => console.warn("hear: the large model did not load", err?.message ?? err));
}

async function words(audio: Float32Array): Promise<string> {
  // About six tokens a second is all speech needs. Without a limit a short sound can run on.
  const limit = Math.max(12, Math.ceil((audio.length / 16_000) * 6.5));
  const run = async () => { const out = await hear!(audio, { max_new_tokens: limit, ...(whisper ? { task: "transcribe" } : {}) }); return (Array.isArray(out) ? out[0]?.text : out.text) ?? ""; };
  try { return await run(); } catch (err) {
    console.warn("hear", (err as Error)?.message ?? err);
    if (!large) return "";
    // The large model stopped working, as when the graphics card runs out of room. The small one hears this again.
    large = false;
    ({ hear, whisper } = await make(SMALL, gpu));
    return run().catch(() => "");
  }
}

addEventListener("message", (e: MessageEvent<Ask>) => {
  const ask = e.data;
  const done = (body: Record<string, unknown>) => postMessage({ id: ask.id, ...body });
  if (ask.type === "load") return void load(ask.model).then(() => done({ ok: true }), (err: Error) => done({ error: err.message }));
  if (!hear) return done({ text: "" });
  const next = last.then(() => words(ask.audio)).catch(() => "");
  last = next;
  void next.then((text) => done({ text }));
});

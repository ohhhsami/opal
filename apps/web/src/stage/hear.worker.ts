// Turns speech into words, off the main thread. The model is fetched once and kept by the browser.
import { pipeline } from "@huggingface/transformers";

type Hear = (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text?: string } | { text?: string }[]>;
type Ask = { id: number; type: "load"; model: string } | { id: number; type: "hear"; audio: Float32Array };

let hear: Hear | null = null;
let whisper = false;

async function load(model: string): Promise<void> {
  const gpu = !!(navigator as { gpu?: { requestAdapter(): Promise<unknown> } }).gpu && !!(await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
  whisper = /whisper/i.test(model);
  // The encoder keeps its precision. The decoder is small enough to shrink.
  const dtype = { encoder_model: whisper && gpu ? "fp16" : "fp32", decoder_model_merged: gpu ? "q4" : "q8" };
  const make = (device: "webgpu" | "wasm") => pipeline("automatic-speech-recognition", model, { device, dtype } as never) as unknown as Promise<Hear>;
  hear = await (gpu ? make("webgpu").catch(() => make("wasm")) : make("wasm"));
  // The first run compiles the model. Doing it now keeps the first words quick.
  await hear(new Float32Array(16_000), { max_new_tokens: 4 }).catch(() => undefined);
}

addEventListener("message", (e: MessageEvent<Ask>) => {
  const ask = e.data;
  const done = (body: Record<string, unknown>) => postMessage({ id: ask.id, ...body });
  if (ask.type === "load") return void load(ask.model).then(() => done({ ok: true }), (err: Error) => done({ error: err.message }));
  if (!hear) return done({ text: "" });
  // About six tokens a second is all speech needs. Without a limit a short sound can run on.
  const limit = Math.max(12, Math.ceil((ask.audio.length / 16_000) * 6.5));
  void hear(ask.audio, { max_new_tokens: limit, ...(whisper ? { task: "transcribe" } : {}) }).then((out) => done({ text: (Array.isArray(out) ? out[0]?.text : out.text) ?? "" }), () => done({ text: "" }));
});

// Turns speech into words, off the main thread. The model is fetched once and kept by Egg (kept.ts).
import { kept } from "./kept.ts";
import { env, pipeline } from "@huggingface/transformers";

// Egg has the models, so the browser keeps no copy of its own. The runtime's files come through Egg too.
env.fetch = (input, init) => fetch(input, init);
env.useBrowserCache = false;
env.useWasmCache = false;
const wasm = env.backends.onnx.wasm as { wasmPaths?: string | Record<string, string | URL> } | undefined;
if (wasm?.wasmPaths) wasm.wasmPaths = typeof wasm.wasmPaths === "string" ? kept(wasm.wasmPaths) : Object.fromEntries(Object.entries(wasm.wasmPaths).map(([k, v]) => [k, kept(String(v))]));

type Hear = (audio: Float32Array, options?: Record<string, unknown>) => Promise<{ text?: string } | { text?: string }[]>;
type Ask = { id: number; type: "load"; model: string } | { id: number; type: "hear"; audio: Float32Array };

type Recognizer = { hear: Hear & { dispose(): Promise<void> }; model: string; device: "webgpu" | "wasm" };
let current: Recognizer | null = null;
/** The transcript being made now. A model is let go only after it. */
let last: Promise<unknown> = Promise.resolve();

/** Hears from the first second, while the large model loads behind it. Small enough for wasm. */
const SMALL = "onnx-community/moonshine-base-ONNX";

/** `fetched` is told how much of the model is here, 0 to 1, as it comes in. */
async function make(model: string, gpu: boolean, fetched?: (share: number) => void): Promise<Recognizer> {
  const large = /cohere-transcribe/i.test(model);
  const progress_callback = fetched && ((p: { status: string; progress?: number }) => { if (p.status === "progress_total") fetched((p.progress ?? 0) / 100); });
  const on = async (device: Recognizer["device"]): Promise<Recognizer> => {
    const dtype = large ? "q4" : { encoder_model: /whisper/i.test(model) && device === "webgpu" ? "fp16" : "fp32", decoder_model_merged: device === "webgpu" ? "q4" : "q8" };
    const hear = await pipeline("automatic-speech-recognition", model, { device, dtype, progress_callback } as never) as unknown as Recognizer["hear"];
    try {
      await hear(new Float32Array(16_000), { max_new_tokens: 4 });
      return { hear, model, device };
    } catch (err) {
      await hear.dispose().catch(() => undefined);
      throw err;
    }
  };
  if (!gpu) return on("wasm");
  try { return await on("webgpu"); } catch (err) {
    if (large) throw err;
    return on("wasm");
  }
}

async function load(model: string): Promise<void> {
  const gpu = !!(await navigator.gpu?.requestAdapter().catch(() => null));
  const behind = /cohere-transcribe/i.test(model);
  // Only the model that hears first is waited for, so only its fetch is shown (orb/Loading.tsx).
  let most = 0;
  current = await make(behind ? SMALL : model, gpu, (share) => { if (share > most) { most = share; postMessage({ type: "progress", share }); } });
  const first = current;
  // The large model takes over a minute to start, every time, and needs a graphics card. Listening does not
  // wait for it: the small one hears until it is ready, and goes on hearing if it never is.
  if (behind && gpu) void make(model, gpu).then((next) => {
    last = last.then(async () => {
      // If the first model already lost its GPU, keep the working fallback.
      if (current !== first) return next.hear.dispose().catch(() => undefined);
      current = next;
      await first.hear.dispose().catch(() => undefined);
    });
  }, (err: Error) => console.warn("hear: the large model did not load", err?.message ?? err));
}

async function words(audio: Float32Array): Promise<string> {
  // About six tokens a second is all speech needs. Without a limit a short sound can run on.
  const limit = Math.max(12, Math.ceil((audio.length / 16_000) * 6.5));
  const run = async ({ hear, model }: Recognizer) => {
    const out = await hear(audio, { max_new_tokens: limit, ...(/whisper/i.test(model) ? { task: "transcribe" } : {}) });
    return (Array.isArray(out) ? out[0]?.text : out.text) ?? "";
  };
  const active = current;
  if (!active) throw new Error("The voice model is unavailable");
  try { return await run(active); } catch (err) {
    if (active.device === "wasm") throw err;
    const large = /cohere-transcribe/i.test(active.model);
    current = null;
    await active.hear.dispose().catch(() => undefined);
    current = await make(large ? SMALL : active.model, large);
    return run(current);
  }
}

addEventListener("message", (e: MessageEvent<Ask>) => {
  const ask = e.data;
  const done = (body: Record<string, unknown>) => postMessage({ id: ask.id, ...body });
  if (ask.type === "load") return void load(ask.model).then(() => done({ ok: true }), (err: Error) => done({ error: err.message }));
  const next = last.then(() => words(ask.audio));
  last = next.then(text => done({ text }), () => done({ error: "The voice model could not transcribe speech" }));
});

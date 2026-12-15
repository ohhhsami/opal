// Turns words into speech, off the main thread. The model is fetched once and kept by Egg (kept.ts).
import { kept } from "./kept.ts";
import { env, KokoroTTS } from "kokoro-js";

// The runtime's files come through Egg, as the model and the voices do.
const paths = (env as { wasmPaths?: unknown }).wasmPaths;
if (typeof paths === "string") (env as { wasmPaths: string }).wasmPaths = kept(paths);

type Ask = { id: number; type: "load"; model: string; voice: string } | { id: number; type: "say"; text: string; voice: string };

let tts: KokoroTTS | null = null;

async function load(model: string, voice: string): Promise<void> {
  const gpu = !!(navigator as { gpu?: unknown }).gpu && !!(await (navigator as unknown as { gpu: { requestAdapter(): Promise<unknown> } }).gpu.requestAdapter().catch(() => null));
  // On the graphics card the model keeps its precision: shrunk, it speaks noise there.
  const make = (device: "webgpu" | "wasm") => KokoroTTS.from_pretrained(model, { device, dtype: device === "webgpu" ? "fp32" : "q8" });
  tts = await (gpu ? make("webgpu").catch(() => make("wasm")) : make("wasm"));
  // The first sound compiles the model. Making one now keeps the first sentence quick.
  await tts.generate("Hello.", { voice: (voice || "af_heart") as never }).catch(() => undefined);
}

addEventListener("message", (e: MessageEvent<Ask>) => {
  const ask = e.data;
  const done = (body: Record<string, unknown>, move: Transferable[] = []) => (postMessage as (m: unknown, t: Transferable[]) => void)({ id: ask.id, ...body }, move);
  if (ask.type === "load") return void load(ask.model, ask.voice).then(() => done({ ok: true }), (err: Error) => done({ error: err.message }));
  if (!tts) return done({ error: "The speaking model is unavailable" });
  void tts.generate(ask.text, { voice: ask.voice as never }).then((out) => { const audio = out.audio as Float32Array; done({ audio, rate: out.sampling_rate }, [audio.buffer]); }, () => done({ error: "Couldn’t generate reply audio" }));
});

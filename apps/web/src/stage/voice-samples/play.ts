// Plays an example line in a tone, for the voice picker. One at a time: a new one stops the last.
import type { VoiceTone } from "@egg/schema";
import { toneChain } from "@egg/voice";
import type { VoiceSampleId } from "./lines.ts";

const URLS: Record<VoiceSampleId, string> = {
  hi: new URL("./hi.wav", import.meta.url).href,
  morning: new URL("./morning.wav", import.meta.url).href,
  back: new URL("./back.wav", import.meta.url).href,
  built: new URL("./built.wav", import.meta.url).href,
};

let context: AudioContext | null = null;
const buffers = new Map<VoiceSampleId, Promise<AudioBuffer>>();
let now: { source: AudioBufferSourceNode; close(): void } | null = null;

const bufferOf = (id: VoiceSampleId) => {
  let b = buffers.get(id);
  if (!b) { b = fetch(URLS[id]).then((r) => r.arrayBuffer()).then((data) => context!.decodeAudioData(data)); buffers.set(id, b); }
  return b;
};

export function stopSample(): void {
  try { now?.source.stop(); } catch { /* over */ }
  now?.close();
  now = null;
}

/** Resolves when the line has been said, or was cut by another. */
export async function playSample(id: VoiceSampleId, tone: VoiceTone): Promise<void> {
  context ??= new AudioContext();
  void context.resume();
  stopSample();
  const chain = toneChain(context, tone);
  chain.output.connect(context.destination);
  const source = context.createBufferSource();
  const mine = { source, close: () => chain.close() };
  now = mine;
  source.buffer = await bufferOf(id);
  // The tone's worklet may still be loading the first time: a moment's wait, so the first line is not plain.
  await new Promise((r) => setTimeout(r, 80));
  if (now !== mine) return chain.close();
  source.connect(chain.input);
  await new Promise<void>((resolve) => { source.onended = () => resolve(); source.start(); });
  if (now === mine) { now = null; setTimeout(() => chain.close(), 300); }
}

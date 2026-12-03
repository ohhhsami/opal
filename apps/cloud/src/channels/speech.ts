// Hearing a voice note and saying a reply as one, in the worker. Workers AI on the owner's own Cloudflare account:
// no key, nothing to set up (developers.cloudflare.com/workers-ai/models, checked 2026-12-04). Whisper hears any
// language. Aura 2 speaks English and Spanish, as MP3, which Telegram and LINE both take as a voice note.
// Another provider is another `Speech`. Design: plan/23-channels.md, "Voice notes".
import type { Sound } from "./adapter.ts";

/** `language` is two letters, as the hearing model names it: "en". */
export type Heard = { text: string; language: string };
export type Said = Sound & { ms: number };

export interface Speech {
  /** null when nothing was said, or it could not be made out. */
  hear(sound: Sound): Promise<Heard | null>;
  /** null when there is no voice for the language. */
  speak(text: string, language: string): Promise<Said | null>;
}

/** The part of the `AI` binding this uses. */
export type Runner = { run(model: string, input: Record<string, unknown>): Promise<unknown> };

export const HEAR_MODEL = "@cf/openai/whisper-large-v3-turbo";
/** One voice a language. The speaker is the one setting to change to try another. */
export const VOICES: Record<string, { model: string; speaker: string }> = {
  en: { model: "@cf/deepgram/aura-2-en", speaker: "luna" },
  es: { model: "@cf/deepgram/aura-2-es", speaker: "celeste" },
};
/** A reply longer than this is sent as words: about a minute said. */
export const SPOKEN_CHARS = 900;

const NAMED: Record<string, string> = { english: "en", spanish: "es" };
const languageOf = (value: unknown): string => {
  const said = typeof value === "string" ? value.trim().toLowerCase() : "";
  return NAMED[said] ?? said.slice(0, 2);
};

function base64(bytes: Uint8Array): string {
  let text = "";
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
}

/** What a model gave back, as bytes: a stream, a response, a buffer, or base64 in `audio`. */
async function bytesOf(out: unknown): Promise<Uint8Array | null> {
  if (out instanceof Uint8Array) return out;
  if (out instanceof ArrayBuffer) return new Uint8Array(out);
  if (out instanceof Response) return new Uint8Array(await out.arrayBuffer());
  if (out instanceof ReadableStream) return new Uint8Array(await new Response(out).arrayBuffer());
  const audio = (out as { audio?: unknown } | null)?.audio;
  if (typeof audio !== "string" || !audio) return null;
  return Uint8Array.from(atob(audio), (c) => c.charCodeAt(0));
}

const V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
/** By the header's version bits: 3 is MPEG 1, 2 is MPEG 2, 0 is MPEG 2.5. */
const RATES: Record<number, number[]> = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };

/** How long an MP3 plays, in milliseconds, by walking its frames. 0 when it is not one. LINE asks for the length. */
export function mp3Ms(b: Uint8Array): number {
  let i = b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33 ? 10 + (((b[6]! & 0x7f) << 21) | ((b[7]! & 0x7f) << 14) | ((b[8]! & 0x7f) << 7) | (b[9]! & 0x7f)) : 0;
  let seconds = 0;
  while (i + 4 <= b.length) {
    const version = (b[i + 1]! >> 3) & 3;
    const bitrate = (version === 3 ? V1 : V2)[b[i + 2]! >> 4];
    const rate = RATES[version]?.[(b[i + 2]! >> 2) & 3];
    // Layer III only: its two bits are 01.
    if (b[i] !== 0xff || (b[i + 1]! & 0xe0) !== 0xe0 || ((b[i + 1]! >> 1) & 3) !== 1 || !bitrate || !rate) { i++; continue; }
    const samples = version === 3 ? 1152 : 576;
    seconds += samples / rate;
    i += Math.floor(((samples / 8) * bitrate * 1000) / rate) + ((b[i + 2]! >> 1) & 1);
  }
  return Math.round(seconds * 1000);
}

export function workersSpeech(ai: Runner): Speech {
  return {
    async hear(sound) {
      const out = (await ai.run(HEAR_MODEL, { audio: base64(sound.bytes), vad_filter: true })) as { text?: unknown; transcription_info?: { language?: unknown } } | null;
      const text = typeof out?.text === "string" ? out.text.trim() : "";
      return text ? { text, language: languageOf(out?.transcription_info?.language) } : null;
    },
    async speak(text, language) {
      const voice = VOICES[language];
      if (!voice || !text.trim()) return null;
      const bytes = await bytesOf(await ai.run(voice.model, { text, speaker: voice.speaker, encoding: "mp3" }));
      return bytes?.length ? { bytes, type: "audio/mpeg", ms: mp3Ms(bytes) } : null;
    },
  };
}

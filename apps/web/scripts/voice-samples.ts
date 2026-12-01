// Says the voice picker's example lines once with Egg's own voice (Kokoro, af_heart), so every tone can be heard
// at once, offline, whichever voice the egg speaks with. Run again only to change the lines:
//   node apps/web/scripts/voice-samples.ts
import { writeFileSync } from "node:fs";
import { KokoroTTS } from "kokoro-js";
import { VOICE_SAMPLES } from "../src/stage/voice-samples/lines.ts";

const out = new URL("../src/stage/voice-samples/", import.meta.url);
const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" });

function wav(samples: Float32Array, rate: number): Buffer {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write("RIFF", 0); b.writeUInt32LE(36 + samples.length * 2, 4); b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write("data", 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((v, i) => b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), 44 + i * 2));
  return b;
}

for (const { id, text } of VOICE_SAMPLES) {
  const said = await tts.generate(text, { voice: "af_heart" });
  const audio = said.audio as Float32Array;
  // Quiet at either end is cut, so a line plays the moment it is pressed.
  let a = 0, z = audio.length;
  while (a < z && Math.abs(audio[a]!) < 0.01) a++;
  while (z > a && Math.abs(audio[z - 1]!) < 0.01) z--;
  writeFileSync(new URL(`${id}.wav`, out), wav(audio.subarray(Math.max(0, a - 240), Math.min(audio.length, z + 2400)), said.sampling_rate));
  console.log(id, ((z - a) / said.sampling_rate).toFixed(2), "s");
}

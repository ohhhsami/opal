import { VOICE_CUES, isVoiceCueGroup, type VoiceCue } from "@egg/schema";

// Decode once per voice session, so the microphone pause needs no fetch or synthesis.
export function cueAudio(context: AudioContext, output: AudioNode, changed: () => void) {
  const buffers = new Map<VoiceCue, AudioBuffer>();
  const urls = import.meta.glob<string>("./voice-cues/*.wav", { eager: true, query: "?url", import: "default" });
  // Queue the first recording of every use case before its alternatives.
  const ids = Object.keys(VOICE_CUES) as VoiceCue[];
  for (const id of ids.sort((a, b) => Number(isVoiceCueGroup(b)) - Number(isVoiceCueGroup(a)))) {
    void fetch(urls[`./voice-cues/${id}.wav`]!).then(r => r.arrayBuffer()).then(b => context.decodeAudioData(b))
      .then(buffer => buffers.set(id, buffer)).catch(() => {});
  }
  let source: AudioBufferSourceNode | null = null;
  let text = "", until = 0;
  function stop() {
    if (!source) return;
    const old = source;
    source = null;
    old.onended = null;
    old.stop(); old.disconnect();
    until = performance.now() + 1200;
    changed();
  }
  return {
    play(id: VoiceCue) {
      const buffer = buffers.get(id);
      if (source || !buffer || context.state === "closed") return false;
      const node = context.createBufferSource();
      node.buffer = buffer; node.connect(output);
      source = node; text = VOICE_CUES[id].text;
      node.onended = () => {
        node.disconnect();
        source = null; until = performance.now() + 1200; changed();
      };
      node.start(); changed();
      if (context.state !== "running") void context.resume().catch(() => { if (source === node) stop(); });
      return true;
    },
    stop,
    playing: () => !!source,
    recent: () => source || performance.now() < until ? text : "",
  };
}

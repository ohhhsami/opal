// Prepare Silero without a stream. Each session claims a fresh detector, including its own frame history.
import type { EarsHandlers } from "@egg/voice";

declare const __EARS_BASE__: string;
async function prepare() {
  const { MicVAD, getDefaultRealTimeVADOptions } = await import("@ricky0123/vad-web");
  const defaults = getDefaultRealTimeVADOptions("v6");
  let track: MediaStreamTrack | undefined;
  let handlers: EarsHandlers | undefined;
  let signal: AbortSignal | undefined;
  const openMic = async () => {
    if (!handlers || signal?.aborted) throw new Error("Voice ended");
    const stream = await defaults.getStream();
    if (signal?.aborted) {
      for (const t of stream.getTracks()) t.stop();
      throw new Error("Voice ended");
    }
    track = stream.getAudioTracks()[0];
    return stream;
  };
  const detector = await MicVAD.new({
    getStream: openMic, resumeStream: openMic,
    model: "v6", baseAssetPath: __EARS_BASE__, onnxWASMBasePath: __EARS_BASE__, startOnLoad: false,
    positiveSpeechThreshold: 0.5, negativeSpeechThreshold: 0.35, redemptionMs: 600, minSpeechMs: 250, preSpeechPadMs: 400,
    onSpeechStart: () => handlers?.onSpeechStart(), onSpeechEnd: audio => handlers?.onSpeechEnd(audio),
    onVADMisfire: () => handlers?.onMisfire(), onFrameProcessed: (_p, frame) => {
      if (track?.readyState === "live" && !track.muted) handlers?.onFrame(frame);
    },
  });
  return (h: EarsHandlers, stop?: AbortSignal) => {
    handlers = h;
    signal = stop;
    return detector;
  };
}

let spare: ReturnType<typeof prepare> | undefined;
export function warmDetector(): void {
  if (spare) return;
  const pending = spare = prepare();
  void pending.catch(() => { if (pending === spare) spare = undefined; });
}

export async function takeDetector(handlers: EarsHandlers, signal?: AbortSignal) {
  const pending = spare ?? prepare();
  spare = undefined;
  try { return (await pending)(handlers, signal); }
  finally { warmDetector(); }
}

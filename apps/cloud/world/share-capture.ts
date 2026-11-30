// Asking the browser for what is to be shared: a screen, the camera, the microphone.
import type { Ctx } from "./ctx.ts";

export type Captured = { stream: MediaStream; title: string; aspect: number };

const PICTURE: MediaTrackConstraints = { frameRate: { ideal: 24, max: 30 }, width: { ideal: 1280, max: 1920 }, height: { ideal: 720, max: 1080 } };
const VOICE: MediaTrackConstraints = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

/** Closing the browser's own picker, or saying no to it, is not a failure worth a word. */
function failed(ctx: Ctx, e: unknown): null {
  const name = (e as { name?: string } | null)?.name;
  if (name !== "AbortError" && name !== "NotAllowedError") ctx.toast("Could not share");
  return null;
}

export async function microphone(ctx: Ctx): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) { ctx.toast("Not supported here"); return null; }
  return navigator.mediaDevices.getUserMedia({ audio: VOICE, video: false }).catch((e: unknown) => failed(ctx, e));
}

/** `mic` is a microphone already open (the walking voice): a voice share takes a copy of it and asks for nothing. */
export async function captureFor(ctx: Ctx, kind: "screen" | "camera" | "audio", mic?: MediaStreamTrack | null): Promise<Captured | null> {
  const devices = navigator.mediaDevices;
  if (kind === "audio") {
    const stream = mic && mic.readyState === "live" ? new MediaStream([mic.clone()]) : await microphone(ctx);
    return stream && { stream, title: "Voice", aspect: 1.2 };
  }
  if (kind === "screen" ? !devices?.getDisplayMedia : !devices?.getUserMedia) { ctx.toast("Not supported here"); return null; }
  const stream = await (kind === "screen"
    ? devices.getDisplayMedia({ video: PICTURE, audio: true })
    : devices.getUserMedia({ video: { ...PICTURE, facingMode: "user" }, audio: VOICE })
  ).catch((e: unknown) => failed(ctx, e));
  if (!stream) return null;
  const settings = stream.getVideoTracks()[0]?.getSettings();
  const aspect = settings?.width && settings.height ? settings.width / settings.height : 16 / 9;
  const surface = settings?.displaySurface;
  const title = kind === "camera" ? "Video" : surface === "browser" ? "Tab" : surface === "window" ? "Window" : "Screen";
  return { stream, title, aspect };
}

// The camera driver: webcam frames to landmark frames. Frames never leave the machine.
import { handsAssetUrls } from "../assets.ts";
import { HANDS } from "../constants.ts";
import { createDetector, type Detector } from "../detect/detector.ts";
import type { HandsStatus, LandmarkFrame } from "../types.ts";

export type CameraDriverOptions = {
  video?: HTMLVideoElement;
  deviceId?: string;
  assetBase?: string;
  onFrame: (frame: LandmarkFrame) => void;
  /** The camera is live: its label and its width / height. */
  onCamera: (label: string, aspect: number) => void;
  onStatus: (s: HandsStatus, detail?: string) => void;
};

type FrameVideo = HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };

const detail = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function startCameraDriver(o: CameraDriverOptions): { stop(): void } {
  let stopped = false;
  let stream: MediaStream | null = null;
  let detector: Detector | null = null;
  const video: FrameVideo = o.video ?? document.createElement("video");
  const ownsVideo = !o.video;
  if (ownsVideo) {
    // Kept in the page, but unseen: some browsers stop decoding a detached video.
    video.setAttribute("aria-hidden", "true");
    video.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
    document.body.appendChild(video);
  }

  function release() {
    stream?.getTracks().forEach((track) => track.stop());
    stream = null;
    detector?.close();
    detector = null;
    video.srcObject = null;
    if (ownsVideo) video.remove();
  }

  async function open(): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera access in this browser");
    return navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        width: { ideal: HANDS.camera.width },
        height: { ideal: HANDS.camera.height },
        deviceId: o.deviceId ? { exact: o.deviceId } : undefined,
      },
    });
  }

  function loop() {
    let busy = false;
    let last = -Infinity;
    const schedule = (cb: () => void) =>
      video.requestVideoFrameCallback ? video.requestVideoFrameCallback(cb) : requestAnimationFrame(cb);
    const tick = () => {
      if (stopped || !detector) return;
      schedule(tick);
      const now = performance.now();
      if (busy || now - last < HANDS.detectIntervalMs || video.readyState < 2) return;
      last = now;
      busy = true;
      detector.detect(video, now).then(
        (frame) => {
          busy = false;
          if (!stopped) o.onFrame(frame);
        },
        (err: unknown) => {
          busy = false;
          if (stopped) return;
          stopped = true;
          release();
          o.onStatus("error", detail(err));
        },
      );
    };
    schedule(tick);
  }

  async function run() {
    const [opened, made] = await Promise.allSettled([open(), createDetector(handsAssetUrls(o.assetBase))]);
    if (opened.status === "fulfilled") stream = opened.value;
    if (made.status === "fulfilled") detector = made.value;
    if (stopped) return release();
    if (opened.status === "rejected") throw opened.reason;
    if (made.status === "rejected") throw made.reason;

    const track = opened.value.getVideoTracks()[0];
    track?.addEventListener("ended", () => {
      if (!stopped) o.onStatus("lost", "camera");
    });
    video.muted = true;
    video.playsInline = true;
    video.srcObject = opened.value;
    await video.play();
    if (stopped) return release();

    const aspect = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 0;
    o.onCamera(track?.label ?? "", aspect);
    o.onStatus("on", `${made.value.where} ${made.value.delegate}`);
    loop();
  }

  run().catch((err: unknown) => {
    if (stopped) return;
    stopped = true;
    release();
    o.onStatus("error", detail(err));
  });

  return {
    stop() {
      stopped = true;
      release();
    },
  };
}

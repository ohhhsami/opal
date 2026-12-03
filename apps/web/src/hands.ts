// The hand as a third source of the focus signal: a closed fist moves a highlight from one thing on screen to
// the next, as a TV remote does. Off by default, and turned on from its own sheet, where you see what the
// camera sees before anything follows your hand.
import { CONTROL_SELECTOR, createCalibration, createHandsOverlay, type HandsHandle, handsDriverFromUrl, type HandTarget, type LandmarkFrame, startHands } from "@egg/hands";
import { setFocus } from "./focus.ts";
import { HANDS_OFF, type HandsLive } from "./hands-live.ts";
import { getState, go, setState, toast } from "./state.ts";
import { zoomBy } from "./stage/canvas-store.ts";
import { speechActive } from "./stage/voice.ts";

let running: HandsHandle | null = null;
let overlay: ReturnType<typeof createHandsOverlay> | null = null;
let calibration: ReturnType<typeof createCalibration> | null = null;
let video: HTMLVideoElement | null = null;
const watchers = new Set<(frame: LandmarkFrame) => void>();
const live = (patch: Partial<HandsLive>) => setState((s) => ({ handsLive: { ...s.handsLive, ...patch } }));

/** Choosing what is lit: the control itself, or the one inside a field or a card. An input takes the keys. */
function choose(t: HandTarget): void {
  const el = t.element as HTMLElement;
  const control = el.matches(CONTROL_SELECTOR) ? el : (el.querySelector<HTMLElement>(CONTROL_SELECTOR) ?? el);
  control.focus?.({ preventScroll: true });
  control.click();
}

/** The one video the camera plays into. It stays in the page while hands are on, seen or not. */
export function handsVideo(): HTMLVideoElement {
  if (video) return video;
  video = document.createElement("video");
  video.playsInline = true;
  video.muted = true;
  parkHandsVideo();
  return video;
}
/** Out of sight, but still in the page: some browsers stop decoding a detached video. */
export function parkHandsVideo(): void {
  if (!video) return;
  video.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
  document.body.appendChild(video);
}

/** Raw frames, for drawing the hand over the picture. */
export function onHandsFrame(watch: (frame: LandmarkFrame) => void): () => void {
  watchers.add(watch);
  return () => { watchers.delete(watch); };
}

export function stopHands(): void {
  running?.stop();
  overlay?.destroy();
  running = null;
  overlay = null;
  calibration = null;
  if (video) video.srcObject = null;
  setState((s) => ({ hands: false, handsLive: { ...HANDS_OFF, ...(s.handsLive.status === "error" ? { status: "error", detail: s.handsLive.detail } : {}) } }));
}

export function startHandsNow(deviceId?: string): void {
  if (running) stopHands();
  setState({ handsLive: { ...HANDS_OFF, status: "starting" } });
  // The top bar keeps the hand lit, with a dot, while the camera is on.
  overlay = createHandsOverlay(document.body, { indicator: false });
  const o = overlay;
  running = startHands({
    ...o.handlers,
    video: handsVideo(),
    deviceId,
    driver: handsDriverFromUrl(location.search),
    speechActive,
    // What is lit is pushed after 250 ms of stability. A plain button with no address says nothing to the voice.
    onTarget: (t) => { const heard = t?.addressed ? t : null; o.handlers.onTarget?.(heard); setFocus(heard ? { ref: heard.ref, kind: heard.kind, label: heard.label, source: "hand" } : null); },
    // A hold chooses when no speech follows. Not while the camera is still being set up.
    onDwell: (t) => { if (getState().nav.overlay !== "hands") choose(t); },
    onZoom: (factor, cx, cy) => { if (getState().nav.stage !== "closed") zoomBy(factor, cx, cy); },
    onGesture: (g) => live({ gesture: g }),
    onFrame: (frame) => {
      calibration?.feed(frame);
      const seen = frame.hands.length > 0;
      if (seen !== getState().handsLive.seen) live({ seen });
      for (const w of watchers) w(frame);
    },
    onCamera: (c) => { live({ camera: c.label, known: c.known, mirror: c.profile.mirror }); if (!c.known) calibrateHands(); },
    onStatus: (s, detail) => {
      o.handlers.onStatus?.(s, detail);
      if (s !== "error") { live({ status: s, detail: null }); return; }
      live({ status: "error", detail: detail ?? "Camera unavailable" });
      // The sheet shows why. Anywhere else, say it once.
      if (getState().nav.overlay !== "hands") toast(detail ?? "Camera unavailable");
      stopHands();
    },
  });
  setState({ hands: true });
}

/** The short setup for a camera: which way it faces, and which hand is which. */
export function calibrateHands(): void {
  if (!running) return;
  const handle = running;
  calibration = createCalibration({
    onStep: (step) => live({ step: step === "done" ? null : step }),
    onDone: (profile) => { calibration = null; handle.setProfile(profile); live({ step: null, known: true, mirror: profile.mirror }); },
  });
  live({ step: calibration.step() === "done" ? null : calibration.step() });
}
export const skipHandsSetup = (): void => calibration?.skip();

/** The hand button. Turning hands on always goes through the sheet, so the camera is never a surprise. */
export function toggleHands(): void {
  if (running) stopHands();
  else go({ overlay: "hands" });
}

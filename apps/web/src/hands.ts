// The hand as a third source of the focus signal: a closed fist moves a highlight from one thing on screen to
// the next, as a TV remote does. It only points: it presses nothing, and what is said does the rest. The other
// hand's fist drags: the card that is lit, or the canvas. Off by default, and turned on from its own sheet, where
// you see what the camera sees before anything follows your hand.
import { createCalibration, createHandsOverlay, type Handedness, type HandsHandle, handsDriverFromUrl, type LandmarkFrame, type LandmarkTrack, startHands } from "@egg/hands";
import { parseRef, setFocus } from "./focus.ts";
import { HANDS_OFF, type HandsLive } from "./hands-live.ts";
import { getState, go, setState, toast } from "./state.ts";
import { canvas, hold, panBy, zoomBy } from "./stage/canvas-store.ts";
import { beginMove, clearSelection, nudge, pick, settleSelection } from "./stage/selection.ts";

let running: HandsHandle | null = null;
let overlay: ReturnType<typeof createHandsOverlay> | null = null;
let calibration: ReturnType<typeof createCalibration> | null = null;
let video: HTMLVideoElement | null = null;
const watchers = new Set<(frame: LandmarkFrame) => void>();
const live = (patch: Partial<HandsLive>) => setState((s) => ({ handsLive: { ...s.handsLive, ...patch } }));

// Which hand points is the owner's choice, kept on this computer. The other hand drags.
const POINT = "egg.hands.point";
export function handsPointHand(): Handedness {
  try { return localStorage.getItem(POINT) === "Left" ? "Left" : "Right"; } catch { return "Right"; }
}
/** The two hands change jobs. Returns the hand that points now. */
export function swapHandJobs(): Handedness {
  const hand: Handedness = handsPointHand() === "Right" ? "Left" : "Right";
  try { localStorage.setItem(POINT, hand); } catch { /* It lasts for this session only. */ }
  running?.setPointHand(hand);
  return hand;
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
  let at = { x: 0, y: 0, visible: false };
  /** The card in the dragging hand. Null when it has the canvas, or the page. */
  let carried: string | null = null;
  const onCanvas = () => getState().nav.stage !== "closed";
  running = startHands({
    ...o.handlers,
    video: handsVideo(),
    deviceId,
    driver: handsDriverFromUrl(location.search),
    // With `?hands=fake`, a track put here is replayed in place of the built-in tour.
    fakeTrack: (globalThis as { __eggHandTrack?: LandmarkTrack }).__eggHandTrack,
    pointHand: handsPointHand(),
    onPointer: (p) => { at = p; o.handlers.onPointer?.(p); },
    // The dragging fist takes the lit card, as a press on it would. With no card lit, it takes the canvas.
    onGrab: (t) => {
      o.handlers.onGrab?.();
      if (!onCanvas()) return;
      hold(true);
      const id = t?.addressed && t.kind === "card" ? parseRef(t.ref).card : undefined;
      carried = id && canvas().pos[id] ? id : null;
      if (carried) { pick(carried, false); beginMove(); }
    },
    onPan: (dx, dy) => {
      if (!onCanvas()) (at.visible ? document.elementFromPoint(at.x, at.y) : null)?.closest(".egg-view-body, .egg-reading")?.scrollBy(0, -dy);
      else if (carried) nudge(dx, dy, canvas().zoom);
      else panBy(dx, dy);
      o.handlers.onPan?.();
    },
    // Let go: the card keeps its new place, as after a drag by mouse.
    onRelease: () => {
      o.handlers.onRelease?.();
      if (carried) { settleSelection(); clearSelection(); carried = null; }
      hold(false);
    },
    // What is lit is pushed after 250 ms of stability. A plain button with no address says nothing to the voice.
    onTarget: (t) => { const heard = t?.addressed ? t : null; o.handlers.onTarget?.(heard); setFocus(heard ? { ref: heard.ref, kind: heard.kind, label: heard.label, source: "hand" } : null); },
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

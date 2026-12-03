// The hand as a third source of the focus signal: it moves a highlight from one thing on screen to the next, as
// a TV remote does. One hand does it all: open, it moves the highlight; closed, it acts on what is lit. A card on
// the canvas is moved; anything else, with the fist held still a moment, is pressed. The other hand's fist only points. Off by default. The first
// time, it is turned on from its own sheet, where you see what the camera sees before anything follows your hand.
import { CONTROL_SELECTOR, createCalibration, createHandsOverlay, type Handedness, type HandsHandle, handsDriverFromUrl, type HandTarget, type LandmarkFrame, type LandmarkTrack, startHands } from "@egg/hands";
import { parseRef, setFocus } from "./focus.ts";
import { HANDS_OFF, type HandsLive } from "./hands-live.ts";
import { handButtonDoes, handsCamera, handsPointHand, markHandsReady, setHandsCamera, setHandsPointHand } from "./hands-prefs.ts";
import { getState, go, setState, toast } from "./state.ts";
import { canvas, hold, zoomBy } from "./stage/canvas-store.ts";
import { beginMove, clearSelection, nudge, pick, settleSelection } from "./stage/selection.ts";

let running: HandsHandle | null = null;
let overlay: ReturnType<typeof createHandsOverlay> | null = null;
let calibration: ReturnType<typeof createCalibration> | null = null;
let video: HTMLVideoElement | null = null;
const watchers = new Set<(frame: LandmarkFrame) => void>();
const live = (patch: Partial<HandsLive>) => setState((s) => ({ handsLive: { ...s.handsLive, ...patch } }));

/** Pressing what is lit: the control itself, or the one inside a field or a card. An input takes the keys. */
function press(t: HandTarget): void {
  const el = t.element as HTMLElement;
  const control = el.matches(CONTROL_SELECTOR) ? el : (el.querySelector<HTMLElement>(CONTROL_SELECTOR) ?? el);
  control.focus?.({ preventScroll: true });
  control.click();
}

// Which hand points is the owner's choice, kept on this computer. The other hand drags.
export { handsPointHand };
/** The two hands change jobs. Returns the hand that points now. */
export function swapHandJobs(): Handedness {
  const hand: Handedness = handsPointHand() === "Right" ? "Left" : "Right";
  setHandsPointHand(hand);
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

/** Turns hands on. A camera named here was picked in the sheet, and is the one used from then on. */
export function startHandsNow(deviceId?: string): void {
  if (running) stopHands();
  if (deviceId) setHandsCamera(deviceId);
  const remembered = deviceId ? undefined : handsCamera();
  setState({ handsLive: { ...HANDS_OFF, status: "starting" } });
  // The top bar keeps the hand lit, with a dot, while the camera is on.
  overlay = createHandsOverlay(document.body, { indicator: false });
  const o = overlay;
  let at = { x: 0, y: 0, visible: false };
  /** The card in the acting hand, on the canvas. */
  let carried: string | null = null;
  /** The fist closed on something that a hold may press. */
  let pressable = false;
  const onCanvas = () => getState().nav.stage !== "closed";
  running = startHands({
    ...o.handlers,
    video: handsVideo(),
    deviceId: deviceId ?? remembered,
    driver: handsDriverFromUrl(location.search),
    // With `?hands=fake`, a track put here is replayed in place of the built-in tour.
    fakeTrack: (globalThis as { __eggHandTrack?: LandmarkTrack }).__eggHandTrack,
    pointHand: handsPointHand(),
    onPointer: (p) => { at = p; o.handlers.onPointer?.(p); },
    // The fist closes on what is lit. A card on the canvas is taken, as a press on it by mouse would take it.
    // Anything else may be pressed by holding, except in the hands sheet, where moves are only tried.
    onGrab: (t) => {
      o.handlers.onGrab?.();
      const id = onCanvas() && t?.addressed && t.kind === "card" ? parseRef(t.ref).card : undefined;
      carried = id && canvas().pos[id] ? id : null;
      pressable = !carried && getState().nav.overlay !== "hands";
      if (carried) { hold(true); pick(carried, false); beginMove(); }
    },
    onPan: (dx, dy) => {
      if (!onCanvas()) (at.visible ? document.elementFromPoint(at.x, at.y) : null)?.closest(".egg-view-body, .egg-reading")?.scrollBy(0, -dy);
      else if (carried) nudge(dx, dy, canvas().zoom);
      o.handlers.onPan?.();
    },
    onHolding: (share) => o.handlers.onHolding?.(pressable ? share : 0),
    onHold: (t) => { if (pressable) press(t); },
    // Let go: the card keeps its new place, as after a drag by mouse.
    onRelease: () => {
      o.handlers.onRelease?.();
      if (carried) { settleSelection(); clearSelection(); carried = null; hold(false); }
      pressable = false;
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
    // A camera never used before gets its short setup, which is shown in the sheet.
    onCamera: (c) => {
      live({ camera: c.label, known: c.known, mirror: c.profile.mirror });
      if (c.known) return;
      if (getState().nav.overlay !== "hands") go({ overlay: "hands" });
      calibrateHands();
    },
    onStatus: (s, detail) => {
      o.handlers.onStatus?.(s, detail);
      if (s === "on") markHandsReady();
      if (s !== "error") { live({ status: s, detail: null }); return; }
      // The camera picked before may be gone: forget it, and try whichever there is.
      if (remembered) { setHandsCamera(null); queueMicrotask(() => startHandsNow()); return; }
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

/** The hand button. It shows the sheet the first time only: after that it turns hands on and off. Settings opens the sheet. */
export function toggleHands(): void {
  const does = handButtonDoes(running !== null);
  if (does === "stop") stopHands();
  else if (does === "start") startHandsNow();
  else go({ overlay: "hands" });
}

// startHands: wires a driver (camera or fake) to the gesture engine and the DOM.
import { DEFAULT_ASPECT } from "./constants.ts";
import { createEngine } from "./core/engine.ts";
import { collectTargets, toHandTarget, type DomTarget } from "./dom/targets.ts";
import { startCameraDriver } from "./drivers/camera.ts";
import { playTrack } from "./fake/play.ts";
import { demoTrack } from "./fake/synth.ts";
import type { HandsDriver } from "./flags.ts";
import { defaultProfile, loadProfile, saveProfile } from "./profile.ts";
import type {
  CameraProfile,
  Gesture,
  Handedness,
  HandsEvents,
  HandsStatus,
  HandTarget,
  LandmarkFrame,
  LandmarkTrack,
  View,
} from "./types.ts";

export type StartHandsOptions = HandsEvents & {
  video?: HTMLVideoElement;
  deviceId?: string;
  /** Where the app serves `packages/hands/assets`. Defaults to `/hands/`. */
  assetBase?: string;
  driver?: HandsDriver;
  fakeTrack?: LandmarkTrack;
  /** Where to look for stops. Defaults to the document. */
  root?: ParentNode;

  /** The stop lit right now, before the 250 ms stability delay. For the highlight. */
  onAttach?: (t: HandTarget | null) => void;
  /** Raw frames, before any smoothing. For calibration and for recording tracks. */
  onFrame?: (frame: LandmarkFrame) => void;
  /** The camera is live. `known` is false the first time this camera is used. */
  onCamera?: (camera: { label: string; profile: CameraProfile; known: boolean }) => void;
  /** The hand that only points, with its fist. The other points with its open hand, and its fist acts. Defaults to the right. */
  pointHand?: Handedness;
  /** Viewport size. Defaults to the window. */
  view?: () => View;
  /** Fake driver only: replay the track again when it ends. Defaults to true. */
  loop?: boolean;
};

export type HandsHandle = { stop(): void; setProfile(p: CameraProfile): void; setPointHand(hand: Handedness): void };

const TARGET_REFRESH_MS = 100;

export function startHands(opts: StartHandsOptions): HandsHandle {
  const root = opts.root ?? document;
  const view = opts.view ?? (() => ({ width: window.innerWidth, height: window.innerHeight }));
  let stopped = false;
  let running = false;
  let cameraLabel: string | null = null;
  let status: HandsStatus = "off";
  let cached: DomTarget[] = [];
  let cachedAt = -Infinity;

  function setStatus(s: HandsStatus, detail?: string) {
    if (s === status && detail === undefined) return;
    status = s;
    opts.onStatus?.(s, detail);
  }

  // What the app has been told, so that stop() only undoes what is showing.
  const shown = { pointer: { x: 0, y: 0, visible: false }, attached: false, target: false, grab: false, gesture: "none" as Gesture };

  const engine = createEngine<DomTarget>({
    view,
    profile: defaultProfile(),
    pointHand: opts.pointHand,
    targets(t) {
      if (t - cachedAt >= TARGET_REFRESH_MS) {
        cached = collectTargets(root, view());
        cachedAt = t;
      }
      return cached;
    },
    events: {
      onZoom: opts.onZoom,
      onLean: opts.onLean,
      onPan: opts.onPan,
      onHolding: opts.onHolding,
      onHold: (t) => opts.onHold?.(toHandTarget(t)),
      onGrab(t) {
        shown.grab = true;
        opts.onGrab?.(t ? toHandTarget(t) : null);
      },
      onRelease() {
        shown.grab = false;
        opts.onRelease?.();
      },
      onPointer(p) {
        shown.pointer = p;
        opts.onPointer?.(p);
      },
      onGesture(g) {
        shown.gesture = g;
        opts.onGesture?.(g);
      },
      onAttach(t) {
        shown.attached = t !== null;
        opts.onAttach?.(t ? toHandTarget(t) : null);
      },
      onTarget(t) {
        shown.target = t !== null;
        opts.onTarget?.(t ? toHandTarget(t) : null);
      },
      onHand(present) {
        if (running) setStatus(present ? "on" : "lost", present ? undefined : "hand");
      },
    },
  });

  function feed(frame: LandmarkFrame) {
    if (stopped) return;
    opts.onFrame?.(frame);
    engine.feed(frame);
  }

  function onDriverStatus(s: HandsStatus, detail?: string) {
    if (stopped) return;
    running = s === "on";
    setStatus(s, detail);
  }

  setStatus("starting", opts.driver === "fake" ? "fake" : "camera");
  let stopDriver: () => void;
  if (opts.driver === "fake") {
    const track = opts.fakeTrack ?? demoTrack(view());
    engine.setAspect(track.aspect ?? DEFAULT_ASPECT);
    onDriverStatus("on", "fake");
    stopDriver = playTrack(feed, track, { loop: opts.loop ?? true });
  } else {
    stopDriver = startCameraDriver({
      video: opts.video,
      deviceId: opts.deviceId,
      assetBase: opts.assetBase,
      onFrame: feed,
      onStatus: onDriverStatus,
      onCamera(label, aspect) {
        cameraLabel = label;
        engine.setAspect(aspect);
        const stored = loadProfile(label);
        const profile = stored ?? defaultProfile();
        engine.setProfile(profile);
        opts.onCamera?.({ label, profile, known: stored !== null });
      },
    }).stop;
  }

  return {
    stop() {
      if (stopped) return;
      stopped = true;
      running = false;
      stopDriver();
      if (shown.grab) opts.onRelease?.();
      if (shown.pointer.visible) opts.onPointer?.({ ...shown.pointer, visible: false });
      if (shown.attached) opts.onAttach?.(null);
      if (shown.target) opts.onTarget?.(null);
      if (shown.gesture !== "none") opts.onGesture?.("none");
      setStatus("off");
    },
    setProfile(p) {
      engine.setProfile(p);
      if (cameraLabel !== null) saveProfile(cameraLabel, p);
    },
    setPointHand: (hand) => engine.setPointHand(hand),
  };
}

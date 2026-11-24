// The whole gesture pipeline as one pure machine: landmark frames in, events out.
// No camera, no DOM. Time comes from the frames.
import { DEFAULT_ASPECT, DEFAULT_PROFILE, HANDS, type HandsConstants } from "../constants.ts";
import type { CameraProfile, Gesture, LandmarkFrame, Point, TargetRect, View } from "../types.ts";
import { createPan, createZoom } from "./motion.ts";
import { createPointerMapper, toView } from "./pointer.ts";
import { INDEX_TIP, palmCentre } from "./pose.ts";
import { createDwell, createSnapper } from "./snap.ts";
import { createHandTracker, type TrackedHand } from "./tracker.ts";

export type EngineEvents<T extends TargetRect> = {
  onPointer?: (p: { x: number; y: number; visible: boolean }) => void;
  /** The target attached right now, before the stability delay. */
  onAttach?: (t: T | null) => void;
  onTarget?: (t: T | null) => void;
  onDwell?: (t: T) => void;
  onGesture?: (g: Gesture) => void;
  onPan?: (dx: number, dy: number) => void;
  onZoom?: (factor: number, cx: number, cy: number) => void;
  /** A hand came into view, or left it for longer than the grace period. */
  onHand?: (present: boolean) => void;
};

export type EngineOptions<T extends TargetRect> = {
  events: EngineEvents<T>;
  view: () => View;
  /** Addressable targets in viewport px. Only asked for while the pointer shows. */
  targets: (tMs: number) => readonly T[];
  /** While true, dwell does not count: speech is the click. */
  speechActive?: () => boolean;
  profile?: CameraProfile;
  aspect?: number;
  constants?: HandsConstants;
};

export type Engine = {
  feed(frame: LandmarkFrame): void;
  setProfile(p: CameraProfile): void;
  setAspect(aspect: number): void;
};

export function createEngine<T extends TargetRect>(o: EngineOptions<T>): Engine {
  const c = o.constants ?? HANDS;
  const ev = o.events;
  const tracker = createHandTracker(c);
  const mapper = createPointerMapper(c);
  const snapper = createSnapper<T>(c);
  const dwell = createDwell(c);
  const pan = createPan(c);
  const zoom = createZoom(c);

  let profile = o.profile ?? DEFAULT_PROFILE;
  let aspect = o.aspect ?? DEFAULT_ASPECT;
  let primaryId = -1;
  let gesture: Gesture = "none";
  let present = false;
  let afterZoom = false;
  let pos: Point | null = null;
  let visible = false;
  let lastPointAt = -Infinity;
  let sent = { x: NaN, y: NaN, visible: false };

  /** The hand that drives the pointer: sticky, else the one doing something. */
  function choosePrimary(hands: TrackedHand[]): TrackedHand | null {
    if (hands.length === 0) return null;
    const active = hands.filter((h) => h.pose !== "none");
    const prev = hands.find((h) => h.id === primaryId);
    if (prev && (prev.pose !== "none" || active.length === 0)) return prev;
    if (active.length === 0) return hands[0];
    return active.find((h) => h.handedness === "Right") ?? active[0];
  }

  function place(p: Point, view: View): Point {
    return toView(p, view, profile.mirror, c.reachGain);
  }

  return {
    setProfile(p) {
      profile = p;
      mapper.reset();
    },
    setAspect(a) {
      if (a > 0) aspect = a;
    },
    feed(frame) {
      const t = frame.t;
      const view = o.view();
      const hands = tracker.update(frame, aspect, profile.swapHands);
      const primary = choosePrimary(hands);
      primaryId = primary ? primary.id : -1;

      if (present !== hands.length > 0) {
        present = hands.length > 0;
        ev.onHand?.(present);
      }

      const fists = hands.filter((h) => h.pose === "fist");
      // After a zoom, a fist that is still closed does not start a pan: both must open first.
      if (fists.length === 2) afterZoom = true;
      else if (fists.length === 0) afterZoom = false;
      let next: Gesture = primary ? primary.pose : "none";
      if (fists.length === 2) next = "two-fists";
      else if (afterZoom) next = hands.some((h) => h.pose === "palm") ? "palm" : "none";
      if (next !== gesture) {
        gesture = next;
        ev.onGesture?.(gesture);
      }

      // Pointer: follows the index tip while pointing, and holds still otherwise.
      if (primary && gesture === "point") {
        if (primary.seen && primary.rawPose === "point") {
          pos = mapper.map(primary.landmarks[INDEX_TIP], t, view, profile.mirror);
        }
        lastPointAt = t;
      }
      const grabbing = gesture === "fist" || gesture === "two-fists";
      visible = pos !== null && primary !== null && (grabbing || t - lastPointAt <= c.pointerLingerMs);
      if (pos && (pos.x !== sent.x || pos.y !== sent.y || visible !== sent.visible)) {
        sent = { x: pos.x, y: pos.y, visible };
        ev.onPointer?.(sent);
      }

      // Snapping, stability and dwell.
      const snap = snapper.update(visible ? pos : null, visible ? o.targets(t) : [], t);
      if (snap.attachedChanged) ev.onAttach?.(snap.attached);
      if (snap.stableChanged) ev.onTarget?.(snap.stable);
      const resting = gesture === "point" && !o.speechActive?.();
      if (pos && dwell.update(snap.attached ? snap.attached.ref : null, pos, t, resting) && snap.attached) {
        ev.onDwell?.(snap.attached);
      }

      // Grab: one fist pans, two fists zoom.
      const moved = pan.update(gesture === "fist" && primary ? place(palmCentre(primary.landmarks), view) : null);
      if (moved) ev.onPan?.(moved.dx, moved.dy);
      const two = gesture === "two-fists";
      const scaled = zoom.update(
        two ? place(palmCentre(fists[0].landmarks), view) : null,
        two ? place(palmCentre(fists[1].landmarks), view) : null,
      );
      if (scaled) ev.onZoom?.(scaled.factor, scaled.cx, scaled.cy);
    },
  };
}

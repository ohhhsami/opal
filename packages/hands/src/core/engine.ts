// The whole gesture pipeline as one pure machine: landmark frames in, events out.
// No camera, no DOM. Time comes from the frames.
import { DEFAULT_ASPECT, DEFAULT_PROFILE, HANDS, type HandsConstants } from "../constants.ts";
import type { CameraProfile, Gesture, LandmarkFrame, Point, TargetRect, View } from "../types.ts";
import { createDwell } from "./dwell.ts";
import { createFocus } from "./focus.ts";
import { createZoom } from "./motion.ts";
import { createPointerMapper, toView } from "./pointer.ts";
import { palmCentre } from "./pose.ts";
import { centreOf } from "./spatial.ts";
import { createHandTracker, type TrackedHand } from "./tracker.ts";

export type EngineEvents<T extends TargetRect> = {
  /** Where the highlight is: the middle of the lit stop. With nothing to light, where the fist is. */
  onPointer?: (p: { x: number; y: number; visible: boolean }) => void;
  /** The stop lit right now, before the stability delay. */
  onAttach?: (t: T | null) => void;
  onTarget?: (t: T | null) => void;
  /** How far towards the next step the fist is, -1 to 1 on each axis. */
  onLean?: (x: number, y: number) => void;
  /** How far a hold on the lit stop has got, 0 to 1. */
  onDwelling?: (share: number) => void;
  onDwell?: (t: T) => void;
  onGesture?: (g: Gesture) => void;
  onZoom?: (factor: number, cx: number, cy: number) => void;
  /** A hand came into view, or left it for longer than the grace period. */
  onHand?: (present: boolean) => void;
};

export type EngineOptions<T extends TargetRect> = {
  events: EngineEvents<T>;
  view: () => View;
  /** The stops in viewport px. Only asked for while the highlight shows. */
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
  const focus = createFocus<T>(c);
  const dwell = createDwell(c);
  const zoom = createZoom(c);

  let profile = o.profile ?? DEFAULT_PROFILE;
  let aspect = o.aspect ?? DEFAULT_ASPECT;
  let primaryId = -1;
  let gesture: Gesture = "none";
  let present = false;
  let afterZoom = false;
  /** Where the driving fist is, in viewport px. */
  let pos: Point | null = null;
  let lastFistAt = -Infinity;
  let sent = { x: NaN, y: NaN, visible: false };
  let sentLean = { x: 0, y: 0 };
  let sentShare = 0;

  /** The hand that drives the highlight: sticky, else the one doing something. */
  function choosePrimary(hands: TrackedHand[]): TrackedHand | null {
    if (hands.length === 0) return null;
    const active = hands.filter((h) => h.pose !== "none");
    const prev = hands.find((h) => h.id === primaryId);
    if (prev && (prev.pose !== "none" || active.length === 0)) return prev;
    if (active.length === 0) return hands[0];
    return active.find((h) => h.handedness === "Right") ?? active[0];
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
      // After a zoom, a fist that is still closed does not drive the highlight: both must open first.
      if (fists.length === 2) afterZoom = true;
      else if (fists.length === 0) afterZoom = false;
      let next: Gesture = primary ? primary.pose : "none";
      if (fists.length === 2) next = "two-fists";
      else if (afterZoom) next = hands.some((h) => h.pose === "palm") ? "palm" : "none";
      if (next !== gesture) {
        gesture = next;
        // A fist that closes again starts from where it is now, so the hand can be brought back between moves.
        if (gesture === "fist") mapper.reset();
        ev.onGesture?.(gesture);
      }

      // One closed fist drives. Its travel is read at the palm, which is steadier than a fingertip.
      const driving = gesture === "fist" && primary !== null;
      if (driving) {
        if (primary.seen && primary.rawPose === "fist") pos = mapper.map(palmCentre(primary.landmarks), t, view, profile.mirror);
        lastFistAt = t;
      }
      const visible = pos !== null && primary !== null && t - lastFistAt <= c.focusLingerMs;

      // The highlight: stepping, stability and dwell.
      const lit = focus.update(visible, driving ? pos : null, visible ? o.targets(t) : [], view, t);
      const at = lit.attached ? centreOf(lit.attached) : pos;
      if (at && (at.x !== sent.x || at.y !== sent.y || visible !== sent.visible)) {
        sent = { x: at.x, y: at.y, visible };
        ev.onPointer?.(sent);
      }
      if (lit.attachedChanged) ev.onAttach?.(lit.attached);
      if (lit.stableChanged) ev.onTarget?.(lit.stable);
      if (lit.lean.x !== sentLean.x || lit.lean.y !== sentLean.y) {
        sentLean = lit.lean;
        ev.onLean?.(sentLean.x, sentLean.y);
      }
      const resting = driving && !o.speechActive?.();
      const chosen = pos !== null && dwell.update(lit.attached ? lit.attached.ref : null, pos, t, resting) && lit.attached !== null;
      const share = pos === null ? 0 : dwell.share();
      if (share !== sentShare) {
        sentShare = share;
        ev.onDwelling?.(share);
      }
      if (chosen && lit.attached) ev.onDwell?.(lit.attached);

      // Two fists zoom.
      const two = gesture === "two-fists";
      const place = (p: Point) => toView(p, view, profile.mirror, c.reachGain);
      const scaled = zoom.update(two ? place(palmCentre(fists[0].landmarks)) : null, two ? place(palmCentre(fists[1].landmarks)) : null);
      if (scaled) ev.onZoom?.(scaled.factor, scaled.cx, scaled.cy);
    },
  };
}

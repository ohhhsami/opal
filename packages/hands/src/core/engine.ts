// The whole gesture pipeline as one pure machine: landmark frames in, events out.
// No camera, no DOM. Time comes from the frames.
import { DEFAULT_ASPECT, DEFAULT_POINT_HAND, DEFAULT_PROFILE, HANDS, type HandsConstants } from "../constants.ts";
import type { CameraProfile, Gesture, Handedness, LandmarkFrame, Point, TargetRect, View } from "../types.ts";
import { createDwell } from "./dwell.ts";
import { createFocus } from "./focus.ts";
import { createPan, createZoom } from "./motion.ts";
import { createPointerMapper, toView } from "./pointer.ts";
import { palmCentre } from "./pose.ts";
import { centreOf } from "./spatial.ts";
import { createHandTracker } from "./tracker.ts";

export type EngineEvents<T extends TargetRect> = {
  /** Where the highlight is: the middle of the lit stop. With nothing to light, where the fist is. */
  onPointer?: (p: { x: number; y: number; visible: boolean }) => void;
  /** The stop lit right now, before the stability delay. */
  onAttach?: (t: T | null) => void;
  onTarget?: (t: T | null) => void;
  /** How far towards the next step the fist is, -1 to 1 on each axis. */
  onLean?: (x: number, y: number) => void;
  onGesture?: (g: Gesture) => void;
  /** The dragging hand's fist closed. `t` is what was lit at that moment. */
  onGrab?: (t: T | null) => void;
  onPan?: (dx: number, dy: number) => void;
  onRelease?: () => void;
  /** How far a hold of the dragging fist on what is lit has got, 0 to 1. */
  onHolding?: (share: number) => void;
  /** The dragging fist stayed closed and still on what is lit. Once per closing. */
  onHold?: (t: T) => void;
  onZoom?: (factor: number, cx: number, cy: number) => void;
  /** A hand came into view, or left it for longer than the grace period. */
  onHand?: (present: boolean) => void;
};

export type EngineOptions<T extends TargetRect> = {
  events: EngineEvents<T>;
  view: () => View;
  /** The stops in viewport px. Only asked for while the highlight shows. */
  targets: (tMs: number) => readonly T[];
  profile?: CameraProfile;
  /** The hand whose fist moves the highlight. The other one's fist drags. */
  pointHand?: Handedness;
  aspect?: number;
  constants?: HandsConstants;
};

export type Engine = {
  feed(frame: LandmarkFrame): void;
  setProfile(p: CameraProfile): void;
  setPointHand(hand: Handedness): void;
  setAspect(aspect: number): void;
};

export function createEngine<T extends TargetRect>(o: EngineOptions<T>): Engine {
  const c = o.constants ?? HANDS;
  const ev = o.events;
  const tracker = createHandTracker(c);
  const mapper = createPointerMapper(c);
  const focus = createFocus<T>(c);
  const pan = createPan(c);
  const dwell = createDwell(c);
  const zoom = createZoom(c);

  let profile = o.profile ?? DEFAULT_PROFILE;
  let pointHand: Handedness = o.pointHand ?? DEFAULT_POINT_HAND;
  let aspect = o.aspect ?? DEFAULT_ASPECT;
  let gesture: Gesture = "none";
  let present = false;
  let afterZoom = false;
  let driving = false;
  let grabbing = false;
  /** When each hand's fist closed, by hand id. */
  const closedAt = new Map<number, number>();
  /** Where the pointing fist is, in viewport px. */
  let pos: Point | null = null;
  let lastActiveAt = -Infinity;
  let sent = { x: NaN, y: NaN, visible: false };
  let sentLean = { x: 0, y: 0 };
  let sentShare = 0;

  return {
    setProfile(p) {
      profile = p;
      mapper.reset();
    },
    setPointHand(hand) {
      pointHand = hand;
      mapper.reset();
    },
    setAspect(a) {
      if (a > 0) aspect = a;
    },
    feed(frame) {
      const t = frame.t;
      const view = o.view();
      const hands = tracker.update(frame, aspect, profile.swapHands);
      const place = (p: Point) => toView(p, view, profile.mirror, c.reachGain);

      if (present !== hands.length > 0) {
        present = hands.length > 0;
        ev.onHand?.(present);
      }

      const fists = hands.filter((h) => h.pose === "fist");
      for (const id of [...closedAt.keys()]) if (!fists.some((h) => h.id === id)) closedAt.delete(id);
      for (const h of fists) if (!closedAt.has(h.id)) closedAt.set(h.id, t);

      // Two fists that closed together zoom. Closed apart, each hand does its own job.
      const together = fists.length === 2 && Math.abs(closedAt.get(fists[0].id)! - closedAt.get(fists[1].id)!) <= c.zoomTogetherMs;
      // After a zoom, a fist that is still closed does nothing: both must open first.
      if (together) afterZoom = true;
      else if (fists.length === 0) afterZoom = false;

      // One hand points, the other drags.
      const pointer = hands.find((h) => h.handedness === pointHand) ?? null;
      const dragger = hands.find((h) => h !== pointer && h.handedness !== pointHand) ?? null;
      const free = !together && !afterZoom;
      const nowGrabbing = free && dragger?.pose === "fist";
      // While something is being dragged the highlight holds still, so what is carried stays lit.
      const nowDriving = free && !nowGrabbing && pointer?.pose === "fist";

      const next: Gesture = together ? "two-fists" : nowGrabbing ? "grab" : nowDriving ? "fist" : hands.some((h) => h.pose === "palm") ? "palm" : "none";
      if (next !== gesture) {
        gesture = next;
        ev.onGesture?.(gesture);
      }

      // The pointing fist's travel is read at the palm, which is steadier than a fingertip.
      if (nowDriving && pointer) {
        // A fist that closes again starts from where it is now, so the hand can be brought back between moves.
        if (!driving) mapper.reset();
        if (pointer.seen && pointer.rawPose === "fist") pos = mapper.map(palmCentre(pointer.landmarks), t, view, profile.mirror);
        lastActiveAt = t;
      } else if (nowGrabbing && sent.visible) lastActiveAt = t;
      driving = nowDriving;
      const visible = pos !== null && hands.length > 0 && t - lastActiveAt <= c.focusLingerMs;

      // The highlight: stepping and stability. The pointing hand only points: nothing is pressed by it.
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

      // The dragging fist: what was lit when it closed is what it carries.
      if (nowGrabbing && !grabbing) ev.onGrab?.(lit.attached);
      const fistAt = nowGrabbing && dragger ? place(palmCentre(dragger.landmarks)) : null;
      const moved = pan.update(fistAt);
      if (moved) ev.onPan?.(moved.dx, moved.dy);
      // Held still on what is lit, it presses. Once it travels it is a drag, and presses nothing.
      const held = dwell.update(fistAt !== null, lit.attached ? lit.attached.ref : null, fistAt ?? { x: 0, y: 0 }, t);
      if (dwell.share() !== sentShare) {
        sentShare = dwell.share();
        ev.onHolding?.(sentShare);
      }
      if (held && lit.attached) ev.onHold?.(lit.attached);
      if (!nowGrabbing && grabbing) ev.onRelease?.();
      grabbing = nowGrabbing;

      const scaled = zoom.update(together ? place(palmCentre(fists[0].landmarks)) : null, together ? place(palmCentre(fists[1].landmarks)) : null);
      if (scaled) ev.onZoom?.(scaled.factor, scaled.cx, scaled.cy);
    },
  };
}

// Follows up to two hands across frames: identity, smoothing, pose, handedness.
import { HANDS, type HandsConstants } from "../constants.ts";
import type { HandObservation, Handedness, Landmark, LandmarkFrame, Pose } from "../types.ts";
import { createOneEuro, type OneEuro } from "./filters.ts";
import { createHandednessLatch, otherHand, type HandednessLatch } from "./handedness.ts";
import { createHold, type Hold } from "./hold.ts";
import { createPoseReader, WRIST, type PoseReader } from "./pose.ts";

export type TrackedHand = {
  id: number;
  bornAt: number;
  lastSeen: number;
  /** False while the hand is missing but still inside the grace period. */
  seen: boolean;
  /** Smoothed landmarks. */
  landmarks: Landmark[];
  /** Pose after the hold timers. */
  pose: Pose;
  /** Pose in this frame, before the hold timers. */
  rawPose: Pose;
  handedness: Handedness;
};

type Internal = TrackedHand & {
  filters: OneEuro[];
  reader: PoseReader;
  hold: Hold<Pose>;
  latch: HandednessLatch;
};

export type HandTracker = {
  update(frame: LandmarkFrame, aspect: number, swapHands: boolean): TrackedHand[];
  reset(): void;
};

const MAX_HANDS = 2;

export function createHandTracker(c: HandsConstants = HANDS): HandTracker {
  let tracks: Internal[] = [];
  let nextId = 1;

  function birth(t: number): Internal {
    return {
      id: nextId++,
      bornAt: t,
      lastSeen: t,
      seen: true,
      landmarks: [],
      pose: "none",
      rawPose: "none",
      handedness: "Right",
      filters: [],
      reader: createPoseReader(c),
      hold: createHold<Pose>("none", c.holdOnMs, c.holdOffMs),
      latch: createHandednessLatch(c.handednessFlipFrames, c.handednessMinScore),
    };
  }

  function absorb(track: Internal, obs: HandObservation, t: number, aspect: number, swap: boolean) {
    const smooth = (v: number, i: number) => (track.filters[i] ??= createOneEuro(c.landmarkFilter)).filter(v, t);
    track.landmarks = obs.landmarks.map((p, i) => ({
      x: smooth(p.x, i * 3),
      y: smooth(p.y, i * 3 + 1),
      z: p.z === undefined ? undefined : smooth(p.z, i * 3 + 2),
    }));
    track.seen = true;
    track.lastSeen = t;
    track.handedness = track.latch.update(swap ? otherHand(obs.handedness) : obs.handedness, obs.score);
    track.rawPose = track.reader.read(track.landmarks, aspect, obs.hint);
    track.pose = track.hold.update(track.rawPose, t);
  }

  /** Pairs observations with existing tracks, nearest wrist first. */
  function match(hands: HandObservation[]): Map<number, Internal> {
    const pairs: { d: number; h: number; track: Internal }[] = [];
    hands.forEach((obs, h) => {
      for (const track of tracks) {
        const a = obs.landmarks[WRIST];
        const b = track.landmarks[WRIST];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d <= c.matchDistance) pairs.push({ d, h, track });
      }
    });
    pairs.sort((p, q) => p.d - q.d);
    const byHand = new Map<number, Internal>();
    const taken = new Set<Internal>();
    for (const p of pairs) {
      if (byHand.has(p.h) || taken.has(p.track)) continue;
      byHand.set(p.h, p.track);
      taken.add(p.track);
    }
    return byHand;
  }

  return {
    update(frame, aspect, swapHands) {
      const t = frame.t;
      const hands = frame.hands.filter((h) => h.landmarks.length >= 21).slice(0, MAX_HANDS);
      // After a stall (a hidden tab, say) old hands are not picked up again.
      tracks = tracks.filter((track) => t - track.lastSeen <= c.lostGraceMs);
      const byHand = match(hands);
      for (const track of tracks) track.seen = false;
      hands.forEach((obs, h) => {
        let track = byHand.get(h);
        if (!track) {
          track = birth(t);
          tracks.push(track);
        }
        absorb(track, obs, t, aspect, swapHands);
      });
      if (tracks.length > MAX_HANDS) {
        tracks = [...tracks].sort((a, b) => b.lastSeen - a.lastSeen || a.bornAt - b.bornAt).slice(0, MAX_HANDS);
        tracks.sort((a, b) => a.id - b.id);
      }
      return tracks;
    },
    reset() {
      tracks = [];
    },
  };
}

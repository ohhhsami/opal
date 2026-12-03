// Synthesises landmark tracks, so gesture tests need no recordings.
// Positions are viewport px under the default camera profile (mirrored).
import { DEFAULT_ASPECT, DEFAULT_PROFILE, HANDS } from "../constants.ts";
import { fromView } from "../core/pointer.ts";
import type { Handedness, LandmarkFrame, LandmarkTrack, Point, View } from "../types.ts";
import { handLandmarks, POSE_CURLS, type Curls, type HandAnchor } from "./hand-shape.ts";

export type SynthPose = keyof typeof POSE_CURLS;
/** `at` is where the anchor sits: the straight index tip by default, or the palm centre. */
export type SynthHand = { at: Point; pose: SynthPose; side?: Handedness; anchor?: HandAnchor };
export type SynthOptions = {
  view: View;
  fps?: number;
  aspect?: number;
  /** Landmark noise, as a share of the image width. */
  jitter?: number;
  seed?: number;
};

type HandState = { at: Point; curls: Curls; side: Handedness; anchor: HandAnchor };

export type Synth = {
  /** Hands appear, or change, at once. */
  show(hands: SynthHand[]): Synth;
  /** Hands glide to new positions and poses over `ms`. */
  to(hands: SynthHand[], ms: number): Synth;
  hold(ms: number): Synth;
  /** No hand in view. */
  hide(ms: number): Synth;
  track(): LandmarkTrack;
};

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const asState = (h: SynthHand): HandState => ({
  at: h.at,
  curls: [...POSE_CURLS[h.pose]] as Curls,
  side: h.side ?? "Right",
  anchor: h.anchor ?? "index",
});

export function synth(o: SynthOptions): Synth {
  const step = 1000 / (o.fps ?? 30);
  const aspect = o.aspect ?? DEFAULT_ASPECT;
  const random = mulberry32(o.seed ?? 1);
  const noise = () => (o.jitter ? (random() - 0.5) * 2 * o.jitter : 0);
  const frames: LandmarkFrame[] = [];
  let t = 0;
  let hands: HandState[] = [];

  function emit(state: HandState[]) {
    frames.push({
      t,
      hands: state.map((h) => ({
        landmarks: handLandmarks(
          {
            aim: fromView(h.at, o.view, DEFAULT_PROFILE.mirror, HANDS.reachGain),
            curls: h.curls,
            side: h.side,
            anchor: h.anchor,
          },
          aspect,
        ).map((p) => ({ x: p.x + noise(), y: p.y + noise() * aspect, z: p.z })),
        handedness: h.side,
        score: 0.95,
      })),
    });
    t += step;
  }

  const self: Synth = {
    show(next) {
      hands = next.map(asState);
      return self;
    },
    to(next, ms) {
      const from = hands;
      const goal = next.map(asState);
      const n = Math.max(1, Math.round(ms / step));
      for (let i = 1; i <= n; i++) {
        const k = i / n;
        emit(
          goal.map((g, h) => {
            const f = from[h] ?? g;
            return {
              at: { x: lerp(f.at.x, g.at.x, k), y: lerp(f.at.y, g.at.y, k) },
              curls: g.curls.map((c, j) => lerp(f.curls[j], c, k)) as Curls,
              side: g.side,
              anchor: g.anchor,
            };
          }),
        );
      }
      hands = goal;
      return self;
    },
    hold(ms) {
      for (let i = 0; i < Math.round(ms / step); i++) emit(hands);
      return self;
    },
    hide(ms) {
      for (let i = 0; i < Math.round(ms / step); i++) emit([]);
      return self;
    },
    track: () => ({ aspect, frames: [...frames] }),
  };
  return self;
}

/** A fist closes at A, travels to B, then rests there. Positions are the middle of the palm. */
export function synthFist(o: SynthOptions, from: Point, to: Point, ms = 600, restMs = 1200): LandmarkTrack {
  return synth(o)
    .show([{ at: from, pose: "fist", anchor: "palm" }])
    .hold(400)
    .to([{ at: to, pose: "fist", anchor: "palm" }], ms)
    .hold(restMs)
    .track();
}

/** The other hand's fist closes at A, drags to B, then opens. Positions are the middle of the palm. */
export function synthGrab(o: SynthOptions, from: Point, to: Point, ms = 600, side: Handedness = "Left"): LandmarkTrack {
  const hand = (at: Point, pose: SynthPose): SynthHand[] => [{ at, pose, side, anchor: "palm" }];
  return synth(o).show(hand(from, "fist")).hold(400).to(hand(to, "fist"), ms).hold(300).to(hand(to, "palm"), 150).hold(300).track();
}

/** The acting hand, open, moves the highlight, then closes on what is lit and holds. */
export function synthHover(o: SynthOptions, from: Point, to: Point, ms = 600, holdMs = 1000, side: Handedness = "Left"): LandmarkTrack {
  const hand = (at: Point, pose: SynthPose): SynthHand[] => [{ at, pose, side, anchor: "palm" }];
  return synth(o).show(hand(from, "palm")).hold(400).to(hand(to, "palm"), ms).hold(300).to(hand(to, "fist"), 150).hold(holdMs).to(hand(to, "palm"), 150).hold(300).track();
}

/** Two fists, centred on a point, move from one gap to another. */
export function synthTwoFists(o: SynthOptions, centre: Point, gapFrom: number, gapTo: number, ms = 600): LandmarkTrack {
  const pair = (gap: number): SynthHand[] => [
    { at: { x: centre.x - gap / 2, y: centre.y }, pose: "fist", side: "Left", anchor: "palm" },
    { at: { x: centre.x + gap / 2, y: centre.y }, pose: "fist", side: "Right", anchor: "palm" },
  ];
  return synth(o).show(pair(gapFrom)).hold(500).to(pair(gapTo), ms).hold(300).track();
}

/** Plays tracks one after another, with a short gap of no hand between them. */
export function concatTracks(tracks: LandmarkTrack[], gapMs = 400): LandmarkTrack {
  const frames: LandmarkFrame[] = [];
  let offset = 0;
  for (const track of tracks) {
    for (const f of track.frames) frames.push({ t: offset + f.t, hands: f.hands });
    const last = frames.length ? frames[frames.length - 1].t : 0;
    frames.push({ t: last + 33, hands: [] });
    offset = last + gapMs;
    frames.push({ t: offset, hands: [] });
    offset += 33;
  }
  return { aspect: tracks[0]?.aspect, frames };
}

/** A short tour of every gesture, for the `?hands=fake` flag. */
export function demoTrack(view: View): LandmarkTrack {
  const p = (x: number, y: number): Point => ({ x: view.width * x, y: view.height * y });
  const o = { view, jitter: 0.001 };
  return concatTracks([
    synthFist(o, p(0.25, 0.3), p(0.6, 0.3)),
    synthFist(o, p(0.5, 0.4), p(0.5, 0.75)),
    synthHover(o, p(0.3, 0.5), p(0.55, 0.5)),
    synthGrab(o, p(0.4, 0.5), p(0.6, 0.4)),
    synthTwoFists(o, p(0.5, 0.5), view.width * 0.2, view.width * 0.4),
  ]);
}

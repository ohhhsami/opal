// The fake-hand driver: replays a landmark track instead of reading a camera.
import type { LandmarkFrame, LandmarkTrack } from "../types.ts";

/** Feeds a whole track at once. Time comes from the frames, so this is exact. */
export function runTrack(feed: (frame: LandmarkFrame) => void, track: LandmarkTrack, startAt = 0): number {
  let last = startAt;
  for (const frame of track.frames) {
    last = startAt + frame.t;
    feed({ t: last, hands: frame.hands });
  }
  return last;
}

export type PlayOptions = {
  loop?: boolean;
  /** Called when a track that does not loop has finished. */
  onEnd?: () => void;
};

const LOOP_GAP_MS = 1200;
const LOOP_GAP_STEP_MS = 100;

/** Replays a track in real time. Returns a function that stops it. */
export function playTrack(feed: (frame: LandmarkFrame) => void, track: LandmarkTrack, o: PlayOptions = {}): () => void {
  const frames = [...track.frames];
  if (o.loop && frames.length > 0) {
    // Between loops the hand is away, long enough for the pointer and target to clear.
    const end = frames[frames.length - 1].t;
    for (let gap = LOOP_GAP_STEP_MS; gap <= LOOP_GAP_MS; gap += LOOP_GAP_STEP_MS) frames.push({ t: end + gap, hands: [] });
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let i = 0;
  let offset = 0;

  function next() {
    if (stopped || frames.length === 0) return;
    const frame = frames[i];
    feed({ t: offset + frame.t, hands: frame.hands });
    i++;
    if (i < frames.length) {
      timer = setTimeout(next, Math.max(0, frames[i].t - frame.t));
    } else if (o.loop) {
      offset += frame.t + LOOP_GAP_STEP_MS;
      i = 0;
      timer = setTimeout(next, LOOP_GAP_STEP_MS);
    } else {
      o.onEnd?.();
    }
  }

  timer = setTimeout(next, 0);
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

export type Recorder = { onFrame(frame: LandmarkFrame): void; track(): LandmarkTrack };

/** Records live frames into a track that the fake-hand driver can replay. */
export function createRecorder(aspect?: number): Recorder {
  const frames: LandmarkFrame[] = [];
  return {
    onFrame(frame) {
      frames.push(frame);
    },
    track() {
      const t0 = frames.length ? frames[0].t : 0;
      return { aspect, frames: frames.map((f) => ({ t: f.t - t0, hands: f.hands })) };
    },
  };
}

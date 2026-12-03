// A bounce: struck, the orb is pressed down, springs back up past where it was, and settles in a few goes.
// No DOM in here: the same strikes and steps always give the same answer, so it is tested as it runs.

/** `at` is how far down it is (1 is a full press, under 0 is the lift after one). `speed` is how fast it moves, 0 to 1. */
export type Bounce = { at: number; speed: number };

const W = 14;
const DAMP = 0.2;
/** One strike from rest presses it about all the way down. */
const KICK = W * 1.3;

export function createBounce(): { hit(): void; step(dt: number): Bounce; rest(): Bounce } {
  let at = 0, vel = 0;
  const now = (): Bounce => ({ at, speed: Math.min(1, Math.abs(vel) / KICK) });
  return {
    // Struck again before it has settled, it goes on from where it is, and never further than a press and a half.
    hit() { vel = Math.min(KICK * 1.4, Math.max(vel, 0) + KICK); },
    step(dt) {
      vel += (W * W * -at - 2 * DAMP * W * vel) * dt;
      at = Math.max(-1.2, Math.min(1.5, at + vel * dt));
      if (Math.abs(at) < 0.001 && Math.abs(vel) < 0.01) { at = 0; vel = 0; }
      return now();
    },
    rest() { at = 0; vel = 0; return now(); },
  };
}

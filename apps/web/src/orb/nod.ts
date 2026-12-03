// Whoever is in front keeps time with its words: a figure nods (Helper.tsx), Chief's orb bounces (Orb.tsx). A word starts where the voice rises over how loud it has lately been:
// that kicks a spring down, harder the louder the word, and it comes back a little past level. Between words it
// rides the voice. No DOM in here: the same voice always gives the same nod, so it is tested as it runs.

/** The spring: how fast it swings, and how hard a word kicks it. */
const W = 15;
const KICK = 13;

/**
 * `at` is how far it has dipped (1 is a full nod, under 0 the lift after one). `speed` is how fast it moves, 0 to 1.
 * `word` is how hard a word began on this step, 0 to 1, and 0 on every other step: Chief's orb sends a wave on it.
 */
export type Nod = { at: number; speed: number; word: number };

export function createNod(): { step(dt: number, t: number, talking: boolean, level: number): Nod; rest(): Nod } {
  let at = 0, vel = 0, usual = 0, was = 0, kicked = -1;
  const out: Nod = { at: 0, speed: 0, word: 0 };
  return {
    rest() { at = vel = 0; out.at = out.speed = out.word = 0; return out; },
    step(dt, t, talking, level) {
      out.word = 0;
      if (talking && level > was && level - usual > 0.07 && t - kicked > 0.24) { kicked = t; out.word = Math.min(1, 0.45 + (level - usual) * 3); vel += KICK * out.word; }
      usual += (level - usual) * (1 - Math.exp(-dt * 3.5));
      was = level;
      const rest = talking ? 0.22 * Math.min(1, level * 1.6) : 0;
      vel += (W * W * (rest - at) - 2 * 0.42 * W * vel) * dt;
      at = Math.max(-0.6, Math.min(1.2, at + vel * dt));
      out.at = at;
      out.speed = Math.min(1, Math.abs(vel) / (W * 0.9));
      return out;
    },
  };
}

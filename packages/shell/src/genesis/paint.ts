// Opal's colours changed while the scene runs (plan/48-onboarding.md): every colour the scene was built with
// eases to the new one over about a second, so the orb, its light, the sky and the giant turn together.
import type { Color } from "three/webgpu";

type ColourUniform = { value: Color };
/** Which of the four colours (its own, violet, blue, pink) each uniform was made from. */
export type Painted = [ColourUniform, 0 | 1 | 2 | 3][];

export function painter(painted: Painted) {
  const to = painted.map(([u]) => u.value.clone());
  return {
    /** The four colours to turn to. */
    set(palette: readonly string[], now = false): void {
      painted.forEach(([u, i], k) => { to[k]!.set(palette[i] ?? "#ffffff"); if (now) u.value.copy(to[k]!); });
    },
    /** Moves every colour a step on, for a frame `dt` seconds long. */
    step(dt: number): void {
      const k = 1 - Math.exp(-dt * 3.2);
      painted.forEach(([u], i) => u.value.lerp(to[i]!, k));
    },
  };
}

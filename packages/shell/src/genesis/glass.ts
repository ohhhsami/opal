// Opal's glass (plan/48-onboarding.md): lobes of colour on tilted orbits round a white core, a rim lit from above
// and to the left, a highlight, a glint. It is the orb the app draws everywhere else (apps/web/src/orb/gl.ts). It is
// drawn on the ball (planet.ts) and on whatever shape Opal takes for a moment (shapes.ts), so both are one substance.
import { cos, dot, exp, float, mix, mx_noise_float, normalize, sin, smoothstep, vec2, vec3 } from "three/tsl";
import type { Node } from "three/webgpu";

type F = Node<"float">;
type V2 = Node<"vec2">;
type V3 = Node<"vec3">;

/** Where on a face the glass is drawn. */
export type Face = {
  /** Which way the face leans here, as seen: nothing in the middle, one long at the edge. */
  q: V2;
  /** How near the edge, 0 to 1. */
  r: F;
  /** Where in the colours inside this looks. */
  inside: V2;
  /** How much the face looks at the eye, 1 in the middle. */
  facing: F;
};

export function opalGlass(u: { t: F; level: F; col: readonly V3[] }, { q, r, inside, facing }: Face): V3 {
  const white = vec3(1, 1, 1);
  const t = u.t;
  const loud = u.level;
  const flowAt = vec3(inside.mul(1.7), t.mul(0.22));
  const flow = vec2(mx_noise_float(flowAt), mx_noise_float(flowAt.add(17.3))).mul(0.5);
  const w = inside.add(flow.mul(0.34));
  const spin = t.mul(0.45);
  let sum: V3 = vec3(0, 0, 0);
  let weight: F = float(0);
  let near: F = float(0);
  for (let i = 0; i < 6; i++) {
    const a = spin.mul((0.7 + 0.13 * i) * (i % 2 === 0 ? 1 : -0.8)).add(i * 1.047);
    const reach = sin(t.mul(0.7).add(i * 2)).mul(0.2).add(0.8).mul(loud.mul(0.2).add(0.46));
    const cx = cos(a).mul(reach), cy0 = sin(a).mul(reach);
    const tilt = 0.9 + i * 0.7;
    const cy1 = cy0.mul(Math.cos(tilt)), cz = cy0.mul(-Math.sin(tilt));
    const turn = sin(t.mul(0.21).add(i)).mul(0.3).add(i * 0.9);
    const lx = cx.mul(cos(turn)).add(cy1.mul(sin(turn)));
    const ly = cy1.mul(cos(turn)).sub(cx.mul(sin(turn)));
    const d = w.sub(vec2(lx, ly));
    const dd = dot(d, d);
    const size = cz.mul(0.3).add(1).mul(0.3).mul(loud.mul(0.3).add(1));
    const depth = cz.mul(0.5).add(0.75);
    const k0 = depth.div(dd.div(size.mul(size).mul(0.35)).add(1));
    const k = k0.mul(k0);
    sum = sum.add(u.col[i % 4]!.mul(k));
    weight = weight.add(k);
    near = near.add(exp(dd.div(size.mul(size)).negate()).mul(depth));
  }
  const lobes = sum.div(weight);
  const filled = exp(near.mul(-1.9)).oneMinus();
  let glass: V3 = mix(mix(white, lobes, 0.65), lobes, filled);
  glass = mix(vec3(dot(glass, vec3(0.299, 0.587, 0.114))), glass, 1.3);
  const thread = sin(w.x.mul(cos(t.mul(0.1))).add(w.y.mul(1.3)).mul(9).add(mx_noise_float(vec3(w.mul(2.4), t.mul(0.3))).mul(3.5))).mul(0.5).add(0.5);
  glass = glass.add(thread.mul(thread).mul(0.1).mul(filled));
  const core = exp(dot(w, w).div(loud.mul(0.08).add(0.045)).negate());
  glass = mix(glass, white, core.mul(loud.mul(0.2).add(0.72)));
  // The glass itself: deeper at the edge, a rim lit from above and to the left, a highlight, a glint.
  glass = mix(glass, glass.mul(glass), smoothstep(0.5, 1, r).mul(0.42));
  const from = normalize(vec2(-0.55, 0.83));
  const toward = dot(q.div(r.max(0.001)), from).mul(0.5).add(0.5);
  glass = mix(glass, white, smoothstep(0.8, 0.985, r).mul(toward.mul(toward).mul(0.6).add(0.1)));
  const hi = q.sub(from.mul(0.56)).mul(vec2(1, 1.5));
  glass = mix(glass, white, exp(dot(hi, hi).div(-0.035)).mul(0.62));
  const far = q.add(from.mul(0.5));
  glass = glass.add(lobes.mul(exp(dot(far, far).div(-0.09))).mul(0.22).mul(facing));
  const glint = q.sub(vec2(0.44, -0.6));
  glass = mix(glass, white, exp(dot(glint, glint).div(-0.004)).mul(0.35));
  return glass;
}

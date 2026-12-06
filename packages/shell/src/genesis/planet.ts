// What the galaxy falls into (plan/48-onboarding.md): a ball that is first a pearl and then Opal. One sphere, one
// material. The pearl is cream nacre with pastel colour sliding over it as it turns away, its shadow violet and
// never grey. Opal is the orb the app draws everywhere else (apps/web/src/orb/gl.ts), here on a real sphere: lobes
// of colour on tilted orbits round a white core, behind glass. One spreads into the other along a wandering front.
import { cos, dot, exp, float, length, mix, mx_fractal_noise_float, mx_noise_float, normalView, normalize, positionLocal, positionViewDirection, pow, sin, smoothstep, uniform, uv, vec2, vec3 } from "three/tsl";
import { AdditiveBlending, Color, Mesh, MeshBasicNodeMaterial, SphereGeometry, Sprite, SpriteNodeMaterial } from "three/webgpu";
import type { Node } from "three/webgpu";

type F = Node<"float">;
type V2 = Node<"vec2">;
type V3 = Node<"vec3">;
const TAU = Math.PI * 2;

export function buildPlanet(palette: readonly string[]) {
  const u = {
    t: uniform(0),
    /** 0 a pearl, 1 Opal. */
    opal: uniform(0),
    /** 0 just born and white hot, 1 cooled. */
    cool: uniform(0),
    /** How loud the voice is, 0 to 1: the core answers. */
    level: uniform(0),
    halo: uniform(0),
    col: palette.slice(0, 4).map((c) => uniform(new Color(c))),
  };
  const white = vec3(1, 1, 1);
  const n = normalize(normalView);
  const v = normalize(positionViewDirection);
  const facing = dot(n, v).clamp(0, 1);
  // Where on the ball's face this is, as the orb's flat drawing has it: the middle is 0, the edge 1.
  const q: V2 = n.sub(v.mul(facing)).xy;
  const r = length(q);
  const p = positionLocal;
  const t = u.t;

  // The pearl.
  const bands = mx_fractal_noise_float(vec3(p.x.mul(1.3), p.y.mul(4.2), p.z.mul(1.3)).add(t.mul(0.02)), 3, 2, 0.5);
  const away = pow(facing.oneMinus(), 2.2);
  const slide = away.mul(1.35).add(bands.mul(0.4)).add(dot(n.xy, vec2(0.3, 0.2)));
  const film = cos(vec3(0, 0.33, 0.67).add(slide).mul(TAU)).mul(0.5).add(0.5);
  const nacre = vec3(0.9, 0.85, 0.83);
  const sheen = mix(nacre, nacre.mul(mix(white, film, 0.8)).mul(1.1), away.mul(0.55).add(0.3)).add(bands.mul(0.035));
  const sun = normalize(vec3(-0.5, 0.72, 0.55));
  const lit = dot(n, sun).mul(0.5).add(0.5);
  const shaded = sheen.mul(mix(vec3(0.4, 0.33, 0.88), white, smoothstep(0.08, 0.86, lit)));
  const half = dot(n, normalize(sun.add(v))).max(0);
  const gloss = pow(half, 70).mul(0.75).add(pow(half, 9).mul(0.2));
  const pearl = mix(shaded, white, gloss.min(1)).add(mix(u.col[1]!, u.col[3]!, 0.5).mul(pow(facing.oneMinus(), 3)).mul(0.55));

  // Opal: what is inside the glass.
  const inside = q.mul(r.mul(r).mul(0.3).add(0.7));
  const flowAt = vec3(inside.mul(1.7), t.mul(0.22));
  const flow = vec2(mx_noise_float(flowAt), mx_noise_float(flowAt.add(17.3))).mul(0.5);
  const w = inside.add(flow.mul(0.34));
  const spin = t.mul(0.45);
  const loud = u.level;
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

  // One becomes the other along a front that wanders over the ball, a line of light at its edge.
  const front = mx_noise_float(p.mul(1.7).add(t.mul(0.05)));
  const turned = smoothstep(0, 1, u.opal.mul(1.75).sub(0.375).sub(front.mul(0.375)));
  const seam = turned.mul(turned.oneMinus()).mul(4);
  const cooled = mix(pearl, glass, turned).add(mix(u.col[1]!, white, 0.6).mul(seam).mul(0.6));
  const material = new MeshBasicNodeMaterial();
  material.colorNode = mix(vec3(2.6, 2.3, 2.0), cooled, smoothstep(0, 1, u.cool));
  material.fog = false;
  const ball = new Mesh(new SphereGeometry(1, 128, 80), material);
  ball.renderOrder = 1;

  // The light round it: pale round the pearl, its own colours round Opal.
  const at = uv().sub(0.5).mul(2);
  const out = length(at).mul(HALO).sub(1).max(0);
  const ang = at.y.atan(at.x);
  let ring: V3 = mix(u.col[0]!, u.col[1]!, sin(ang.add(t.mul(0.4))).mul(0.5).add(0.5));
  ring = mix(ring, u.col[2]!, sin(ang.mul(2).sub(t.mul(0.3)).add(1)).mul(0.5).add(0.5));
  const glow = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  glow.colorNode = mix(mix(vec3(1, 0.8, 0.9), ring, 0.6), mix(ring, white, 0.18), u.opal);
  glow.opacityNode = exp(out.mul(loud.mul(-1.4).add(3.4)).negate()).mul(smoothstep(1, 0.6, length(at))).mul(u.halo).mul(loud.mul(0.5).add(1));
  glow.fog = false;
  const halo = new Sprite(glow);
  halo.scale.setScalar(HALO * 2);
  halo.renderOrder = 0;
  return { u, ball, halo, material };
}

/** How many of the ball's own radius the light round it reaches. */
const HALO = 3.4;

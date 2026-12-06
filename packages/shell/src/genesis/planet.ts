// What the galaxy falls into (plan/48-onboarding.md): a ball that is first a pearl and then Opal. One sphere, one
// material. The pearl is cream nacre with pastel colour sliding over it as it turns away, its shadow violet and
// never grey. Opal is the orb the app draws everywhere else (apps/web/src/orb/gl.ts), here on a real sphere: lobes
// of colour on tilted orbits round a white core, behind glass (glass.ts). One spreads into the other along a wandering front.
import { cos, dot, exp, length, mix, mx_fractal_noise_float, mx_noise_float, normalView, normalize, positionLocal, positionViewDirection, pow, sin, smoothstep, uniform, uv, vec2, vec3 } from "three/tsl";
import { AdditiveBlending, Color, Mesh, MeshBasicNodeMaterial, SphereGeometry, Sprite, SpriteNodeMaterial } from "three/webgpu";
import type { Node } from "three/webgpu";
import { opalGlass } from "./glass.ts";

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
    /** 0 the ball is there, 1 it has gone into a shape (shapes.ts): the light round it loses its edge. */
    away: uniform(0),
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

  const glass = opalGlass(u, { q, r, inside: q.mul(r.mul(r).mul(0.3).add(0.7)), facing });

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
  const loud = u.level;
  const at = uv().sub(0.5).mul(2);
  const reach = length(at).mul(HALO);
  const out = reach.sub(1).max(0);
  const ang = at.y.atan(at.x);
  // The colours go round it, and meet as one in the middle, which shows when the ball is away.
  const round = smoothstep(0.1, 1, reach).mul(0.5);
  let ring: V3 = mix(u.col[0]!, u.col[1]!, sin(ang.add(t.mul(0.4))).mul(round).add(0.5));
  ring = mix(ring, u.col[2]!, sin(ang.mul(2).sub(t.mul(0.3)).add(1)).mul(round).add(0.5));
  const glow = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  glow.colorNode = mix(mix(vec3(1, 0.8, 0.9), ring, 0.6), mix(ring, white, 0.18), u.opal);
  const edged = exp(out.mul(loud.mul(-1.4).add(3.4)).negate());
  glow.opacityNode = mix(edged, exp(reach.mul(reach).div(-1.6)).mul(0.7), u.away).mul(smoothstep(1, 0.6, length(at))).mul(u.halo).mul(loud.mul(0.5).add(1));
  glow.fog = false;
  const halo = new Sprite(glow);
  halo.scale.setScalar(HALO * 2);
  halo.renderOrder = 0;
  return { u, ball, halo, material };
}

/** How many of the ball's own radius the light round it reaches. */
const HALO = 3.4;

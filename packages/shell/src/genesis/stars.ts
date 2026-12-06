// The stars of setup (plan/48-onboarding.md): up to a million points of light, each placed by the graphics card
// from nothing but its own number. Loose in the dark at first, they gather into a galaxy with two arms, then
// fall in on its middle and are gone as the pearl appears there. A few far ones stay out as the sky.
// In the galaxy each star goes round at its own speed, quick near the middle and slow at the edge. The arms are
// where stars crowd as they pass, not a set of stars, so they keep their shape however long it turns.
import { cos, float, hash, instanceIndex, length, log, mix, pow, sin, smoothstep, step, uniform, uv, varying, vec3 } from "three/tsl";
import { AdditiveBlending, Color, Sprite, SpriteNodeMaterial } from "three/webgpu";
import type { Node } from "three/webgpu";

const TAU = Math.PI * 2;
/** How fast the stars go round, in turns of one radian a second, before their distance from the middle slows them. */
const ORBIT = 0.2;
/** How fast the arms themselves turn. Slower than any star. */
const ARMS = 0.016;
/** How much stars crowd into an arm, 0 none, 1 all of them. */
const CROWD = 0.72;
type F = Node<"float">;

export type StarColours = { core: string; mid: string; edge: string; far: string };

export function buildStars(count: number, colours: StarColours) {
  const u = {
    /** How far along setup the scene is, 0 to 4. */
    s: uniform(0),
    t: uniform(0),
    /** How wide one pixel of the page is, a step away from the view. */
    px: uniform(0.001),
    gain: uniform(1),
    core: uniform(new Color(colours.core)),
    mid: uniform(new Color(colours.mid)),
    edge: uniform(new Color(colours.edge)),
    far: uniform(new Color(colours.far)),
  };
  const h = (n: number): F => hash(instanceIndex.add(n));
  const ease = (x: F): F => x.mul(x).mul(float(3).sub(x.mul(2)));
  const turnY = (p: Node<"vec3">, a: F) => vec3(p.x.mul(cos(a)).sub(p.z.mul(sin(a))), p.y, p.x.mul(sin(a)).add(p.z.mul(cos(a))));

  // What a star is: one of the far sky (always there), or one of the galaxy. A few of the galaxy's are out early.
  const sky = step(h(3), 0.06);
  const early = step(h(11), 0.012);

  // Loose: anywhere in a wide shell round the middle, turning very slowly.
  const up = h(7919).mul(2).sub(1);
  const round = h(104729).mul(TAU);
  const flat = up.mul(up).oneMinus().max(0).sqrt();
  const dir = vec3(flat.mul(cos(round)), up, flat.mul(sin(round)));
  const reach = mix(pow(h(31), 0.7).mul(34).add(10), h(31).mul(60).add(48), sky);
  const loose = turnY(dir.mul(reach), u.t.mul(0.006));

  // The galaxy: a disc with two arms that wind out from a thick bright middle.
  const middle = step(h(57), 0.12);
  const rr = log(h(99).mul(0.985).oneMinus()).mul(-2.5).add(0.12);
  // A star's own turning: about the same pace along its path wherever it is, so many more turns near the middle.
  const turning = (r: F): F => float(ORBIT).div(r.mul(0.55).add(0.6));
  // Where it is against the arms, which turn slower than any star: it catches them up, lingers in one, and goes on.
  const against = h(13).mul(TAU).add(turning(rr).sub(ARMS).mul(u.t));
  const lingered = against.sub(sin(against.mul(2)).mul(CROWD / 2));
  const inArm = cos(against.mul(2)).mul(0.5).add(0.5);
  const stray = h(17).add(h(19)).sub(1).mul(0.34);
  const theta = log(rr.div(0.55).add(1)).mul(3.1).add(u.t.mul(ARMS)).add(lingered).add(stray);
  const ballR = pow(h(99), 2.2).mul(1.9);
  const thick = float(0.07).add(float(0.42).div(rr.mul(rr).mul(0.6).add(1)));
  const disc = vec3(rr.mul(cos(theta)), h(23).add(h(29)).sub(1).mul(thick), rr.mul(sin(theta)));
  const ballDir = turnY(dir, u.t.mul(turning(ballR)));
  const ball = ballDir.mul(ballR).mul(vec3(1, 0.62, 1));
  const galaxy = mix(disc, ball, middle);
  const fromMiddle = mix(rr, ballR, middle);

  // Gathering, each star in its own time, coming in on a curve.
  const k1 = ease(smoothstep(h(41).mul(0.5), h(41).mul(0.5).add(0.5), u.s));
  const gathered = mix(loose, turnY(galaxy, k1.oneMinus().mul(1.6)), k1);

  // Falling in: the arms wind up and the stars close on the middle, where the pearl is.
  const wait = mix(h(43), fromMiddle.div(9.5).oneMinus().clamp(0, 1), 0.45).mul(0.42);
  const k2 = ease(smoothstep(wait.add(1.04), wait.add(1.52), u.s));
  const onPearl = turnY(dir.zxy, u.t.mul(0.2)).mul(0.96);
  const fallen = mix(turnY(galaxy.mul(k2.oneMinus().mul(0.75).add(0.25)), k2.mul(k2).mul(2.8)), onPearl, k2);

  const position = mix(mix(gathered, fallen, step(0.0001, k2)), loose, sky);

  // How bright: the far sky is faint and always there; the rest come up as they set out and go as they land.
  const twinkle = sin(u.t.mul(h(61).mul(2.2).add(0.6)).add(h(67).mul(40))).mul(0.22).add(0.78);
  const shown = smoothstep(0, 0.3, k1).max(early.mul(0.9));
  const gone = smoothstep(0.62, 1, k2).oneMinus();
  // Where stars are crowded each gives less, so the middle glows and does not burn out.
  const crowd = mix(smoothstep(0, 5, fromMiddle).mul(0.5).add(0.055), 0.5, k1.oneMinus());
  const large = step(0.9965, h(71));
  const bright = pow(h(73), 3).mul(0.9).add(0.35);
  // A star is at its brightest as it passes through an arm.
  const lit = mix(mix(0.62, 1.3, inArm.mul(inArm)), 1, middle);
  const alpha = mix(shown.mul(gone).mul(crowd).mul(lit).mul(bright.add(large)), bright.mul(0.42).add(large.mul(0.3)), sky).mul(twinkle).mul(u.gain);

  // Colour: warm at the middle, pink in the arms, blue and violet at the edge. Never white all through.
  const along = smoothstep(0.2, 8.5, fromMiddle.add(h(79).sub(0.5).mul(2.4)));
  const tint = mix(mix(u.core, u.mid, smoothstep(0, 0.45, along)), u.edge, smoothstep(0.4, 1, along));
  const own = mix(tint, u.far, h(83).mul(0.35));
  const hot = mix(own, vec3(1, 1, 1), large.mul(0.6).add(pow(h(89), 6).mul(0.7)));
  const colour = mix(hot, mix(u.far, vec3(1, 1, 1), h(89).mul(0.7)), sky);

  // Size, in pixels of the page: nearly all are a point, a few are a small glow.
  const size = h(97).mul(h(97)).mul(1.5).add(1.5).add(large.mul(h(101).mul(5).add(3.5))).add(early.mul(1.4));

  const vAlpha = varying(alpha);
  const vColour = varying(colour);
  const vLarge = varying(large);
  const d = length(uv().sub(0.5)).mul(2);
  // A point is a soft disc. A large one is a bright heart in a wide faint glow.
  const dot = mix(smoothstep(0.25, 1, d).oneMinus(), pow(d.oneMinus().max(0), 3.2), vLarge);

  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending });
  material.sizeAttenuation = false;
  material.positionNode = position;
  material.scaleNode = size.mul(u.px);
  material.colorNode = vColour;
  material.opacityNode = dot.mul(vAlpha);
  material.fog = false;

  const sprite = new Sprite(material);
  sprite.count = count;
  sprite.frustumCulled = false;
  sprite.renderOrder = 2;
  return { u, sprite, material };
}

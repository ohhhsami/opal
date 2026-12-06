// Draws what Opal acts out (acts.ts) in the ball's place (plan/48-onboarding.md): a flat figure facing the eye, made
// of the pieces of a pose joined the way drops join, in Opal's own glass (glass.ts). With one piece, the ball, it
// is the ball as planet.ts draws it, so the ball can be hidden and this shown with nothing to see between them.
import { exp, float, fwidth, length, log, mix, smoothstep, uniform, uniformArray, uv, vec2 } from "three/tsl";
import { Sprite, SpriteNodeMaterial, Vector4 } from "three/webgpu";
import type { Node, PerspectiveCamera } from "three/webgpu";
import { ADDS, CUTS, LEAVING, LENGTH, OFF, pose } from "./acts.ts";
import type { Act, Part } from "./acts.ts";
import { opalGlass } from "./glass.ts";

type F = Node<"float">;
type V2 = Node<"vec2">;
type V3 = Node<"vec3">;
type V4 = Node<"vec4">;

/** How many of the ball's radius the figure may reach from the middle. */
export const REACH = 1.5;
/** How far in front of the ball's middle the figure stands, so the light round the ball stays behind it. */
const NEAR = 0.6;
/** How far from the middle the widest of what is acted out reaches, with a little air. */
const NEED = 1.36;
/** How deep the glass's edge goes on a formed shape, where the ball's goes to its middle. */
const EDGE = 0.2;
/** How much of the colours inside a formed shape looks into. */
const SPREAD = 0.55;

export function buildShapes(u: { t: F; level: F; col: readonly V3[] }) {
  const blank = (n: number): Vector4[] => Array.from({ length: n * 2 }, () => new Vector4());
  const add = blank(ADDS), cut = blank(CUTS);
  const adds = uniformArray(add, "vec4"), cuts = uniformArray(cut, "vec4");
  const goo = uniform(0.1), formed = uniform(0);

  // How far outside one piece a place is. A piece is two vectors: where and how big, then its turn, corner and band.
  const piece = (p: V2, a: V4, b: V4): F => {
    const o = p.sub(a.xy);
    const e = vec2(o.x.mul(b.x).add(o.y.mul(b.y)), o.y.mul(b.x).sub(o.x.mul(b.y))).abs().sub(a.zw);
    const d = length(e.max(0)).add(e.x.max(e.y).min(0)).sub(b.z);
    return d.add(b.w).abs().sub(b.w);
  };
  // How far outside the whole figure: pieces near each other reach out and join, and the cuts are taken away.
  const figure = (p: V2): F => {
    let sum: F = float(0);
    for (let i = 0; i < ADDS; i++) sum = sum.add(exp(piece(p, adds.element(i * 2), adds.element(i * 2 + 1)).div(goo).negate().clamp(-60, 60)));
    let d: F = log(sum.max(1e-26)).mul(goo).negate();
    for (let i = 0; i < CUTS; i++) d = d.max(piece(p, cuts.element(i * 2), cuts.element(i * 2 + 1)).negate());
    return d;
  };

  const p: V2 = uv().sub(0.5).mul(2 * REACH);
  const d = figure(p);
  const step = 0.012;
  const slope = vec2(figure(p.add(vec2(step, 0))).sub(d), figure(p.add(vec2(0, step))).sub(d));
  const out = slope.div(length(slope).max(1e-5));
  // The glass's edge: on the ball it leans all the way to the middle, on a shape only near its outline.
  const r = d.div(mix(float(1), float(EDGE), formed)).add(1).clamp(0, 1);
  const q = out.mul(r);
  const inside = mix(q.mul(r.mul(r).mul(0.3).add(0.7)), p.mul(SPREAD), formed);
  const material = new SpriteNodeMaterial({ transparent: true, depthWrite: true });
  material.colorNode = opalGlass(u, { q, r, inside, facing: r.mul(r).oneMinus().max(0).sqrt() });
  const soft = fwidth(d);
  material.opacityNode = smoothstep(soft, soft.negate(), d);
  material.alphaTest = 0.04;
  material.fog = false;
  const sprite = new Sprite(material);
  sprite.renderOrder = 1;
  sprite.visible = false;

  const write = (to: Vector4[], parts: readonly Part[], most: number): void => {
    for (let i = 0; i < most; i++) {
      const part = parts[i] ?? OFF;
      to[i * 2]!.set(part.x, part.y, part.hx, part.hy);
      to[i * 2 + 1]!.set(Math.cos(part.turn), Math.sin(part.turn), part.round, part.band);
    }
  };

  let now: { act: Act; time: number; held: boolean } | null = null;
  let queue: Act[] = [];
  return {
    sprite,
    material,
    /** Acts it out once, after whatever is being acted out now. `at` holds it at that many seconds in instead. */
    play(what: Act, at?: number): void {
      if (at !== undefined) { now = { act: what, time: at, held: true }; queue = []; }
      else if (!now) now = { act: what, time: 0, held: false };
      else if (queue.length < 4) queue.push(what);
    },
    stop(): void { now = null; queue = []; },
    showing: (): Act | null => now?.act ?? null,
    /** How far from the ball it is now, 0 to 1. */
    away: (): number => (now ? formed.value : 0),
    /** Moves on by `dt` seconds and stands before the ball. `rests` is the scene staying at Opal: if not, the shape goes back. `room` is how many of the ball's radii of the view are free round it. Says whether it is drawn, in the ball's place. */
    step(dt: number, rests: boolean, camera: PerspectiveCamera, room: number): boolean {
      if (now && !now.held) {
        if (!rests) { now.time = Math.max(now.time, LENGTH[now.act] - LEAVING); queue = []; }
        now.time += dt;
        if (now.time >= LENGTH[now.act]) { const next = queue.shift(); now = next ? { act: next, time: 0, held: false } : null; }
      }
      // One not begun, with the scene still on its way to Opal, waits unseen.
      const waits = now !== null && !now.held && now.time === 0 && dt === 0;
      sprite.visible = now !== null && !waits;
      if (!now || waits) return false;
      const at = pose(now.act, now.time);
      write(add, at.add, ADDS);
      write(cut, at.cut, CUTS);
      goo.value = at.goo; formed.value = at.formed;
      // As big as the ball looks from here, though nearer. A shape wider than the view has room for is made smaller as it leaves the ball.
      const far = camera.position.length(), fits = 1 + (Math.min(1, Math.max(0.3, room / NEED)) - 1) * at.formed;
      sprite.position.copy(camera.position).multiplyScalar(NEAR / far);
      sprite.scale.setScalar((fits * 2 * REACH * (far - NEAR)) / far / Math.sqrt(1 - 1 / (far * far)));
      return true;
    },
  };
}

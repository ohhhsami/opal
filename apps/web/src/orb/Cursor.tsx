// Chief's cursor: its orb, small. It rests by the line, goes to what Chief works on and shows the act inside it as
// light, the way the orb in front does (Orb.tsx): one thing at two sizes. A helper's cursor is its creature in
// liquid (wisp/Wisp.tsx). Chief has no body, so this is all there is of it. It moves as every cursor does (wisp/sim.ts).
import { useEffect, useRef } from "react";
import { BALLS, sample, SHAPES } from "../wisp/shapes.ts";
import { createSim, step } from "../wisp/sim.ts";
import type { WispProps } from "../wisp/Wisp.tsx";
import { createOrbPainter, type OrbLook } from "./gl.ts";
import { held, ICON, REST } from "./small.ts";
import { spoken } from "./spoken.ts";

/** The canvas's side in CSS px, and how much of it the ball's width takes (gl.ts draws it at 0.56 of the half side). */
const BOX = 112;
const BALL = BOX * 0.56;
/** How fast it must travel, in px a second, for what is inside to trail all the way behind. */
const TRAIL = 900;

export function Cursor({ shape, goal, home, small = 1, colours, dark, seed = 1, calling = false, atWorkOnly = false }: Omit<WispProps, "pet">) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef({ shape, goal, home, colours, dark, small });
  live.current = { shape, goal, home, colours, dark, small };

  useEffect(() => {
    const el = canvas.current;
    const host = root.current;
    if (!el || !host) return;
    const px = Math.min(2, window.devicePixelRatio || 1);
    el.width = el.height = Math.round(BOX * px);
    const paint = createOrbPainter(el);
    if (!paint) { host.style.display = "none"; return; }
    host.style.display = "";
    const lost = () => { host.style.display = "none"; };
    el.addEventListener("webglcontextlost", lost);
    const start = live.current.home();
    const sim = createSim(start.x, start.y, seed);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const look: OrbLook = { listen: 0, talk: 0, work: 0, level: 0, form: 0, nod: 0, squeeze: 0, lean: [0, 0] };
    const pts = new Float32Array(BALLS * 3);
    const to = new Float32Array(BALLS * 2);
    let frame = 0, last = performance.now(), t = seed * 10, spin = seed * 3, size = REST, share = live.current.small, sized = "", painted = "";
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      const { shape: doing, goal: g, home: h, colours: hex, dark: night, small: little } = live.current;
      if (painted !== hex.join() + night) { painted = hex.join() + night; paint.setColours(hex, night); }
      const place = g();
      host.dataset.pointing = place && doing !== "rest" ? "true" : "false";
      host.dataset.inMini = place?.dot ? "true" : "false";
      step(sim, dt, SHAPES[doing], place, h(), still);
      const hold = held(doing, !!place?.dot);
      const ease = (to: number, from: number, rate: number) => from + (to - from) * (still ? 1 : 1 - Math.exp(-dt * rate));
      look.talk = ease(hold.talk ? 1 : 0, look.talk, 7);
      look.work = ease(hold.work, look.work, 6);
      const level = hold.talk ? spoken(t) : 0;
      look.level = ease(Math.min(1, level * 1.6), look.level, level > look.level ? 22 : 9);
      // The figure of the act, poured from the same strokes as a helper's cursor and the orb in front.
      if (hold.figure) {
        sample(hold.figure.strokes(still ? 1 : t), BALLS, to);
        const r = (hold.figure.r / hold.figure.scale) * ICON;
        const pour = look.form < 0.02 || still ? 1 : 1 - Math.exp(-dt * 11);
        for (let i = 0; i < BALLS; i++) {
          pts[i * 3] += (to[i * 2]! * ICON - pts[i * 3]!) * pour;
          pts[i * 3 + 1] += (-to[i * 2 + 1]! * ICON - pts[i * 3 + 1]!) * pour;
          pts[i * 3 + 2] += (r - pts[i * 3 + 2]!) * pour;
        }
      }
      look.form = ease(hold.figure ? 1 : 0, look.form, 8);
      // On its way somewhere, what is inside trails a little behind the glass.
      const follow = still ? 1 : 1 - Math.exp(-dt * 9);
      look.lean[0] += (Math.max(-1, Math.min(1, -sim.cvx / TRAIL)) - look.lean[0]) * follow;
      look.lean[1] += (Math.max(-1, Math.min(1, sim.cvy / TRAIL)) - look.lean[1]) * follow;
      size = ease(hold.size, size, 8);
      // Small where it rests with others, whole where it works.
      share = ease(place ? 1 : little, share, 8);
      const k = share.toFixed(3);
      if (k !== sized) { sized = k; host.style.setProperty("--wisp-k", k); }
      t += dt;
      spin += dt * (0.55 + 3.4 * look.work * (1 - 0.6 * look.form) + 0.9 * look.talk * look.level);
      host.style.transform = `translate3d(${(sim.cx - 130).toFixed(1)}px, ${(sim.cy - 130).toFixed(1)}px, 0)`;
      el.style.transform = `scale(${((size / BALL) * share).toFixed(4)})`;
      paint.draw(still ? 0 : t, still ? 0.6 : spin, look, pts);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); el.removeEventListener("webglcontextlost", lost); paint.dispose(); };
  }, [seed]);

  return <div ref={root} className="wisp-root" data-at-work-only={atWorkOnly || undefined}>
    <canvas ref={canvas} className="wisp-orb" aria-hidden style={{ width: BOX, height: BOX }} />
    {calling && <span className="wisp-call" aria-hidden />}
    <svg className="wisp-pointer" aria-hidden viewBox="0 0 18 22">
      <path d="M1 1v17l5-4 4 7 3-2-4-7 7-1L1 1Z" />
    </svg>
  </div>;
}

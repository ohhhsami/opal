// Chief in front of you: an orb of glass and colour over the blurred room. It rises out of the place its cursor
// rests, by the line, and goes back into it. Its cursor is the same orb, small (Cursor.tsx): one thing at two sizes.
import { useEffect, useMemo, useRef } from "react";
import { levels } from "../stage/voice.ts";
import { glowPalette } from "../views/Backdrop.tsx";
import { homeOf } from "../wisp/Wisps.tsx";
import { forcedLevel, frontSpace } from "./Front.tsx";
import { createOrbPainter, type OrbLook } from "./gl.ts";
import { createNod } from "./nod.ts";
import type { Mode } from "./presence.ts";
import { REST as SMALL } from "./small.ts";
import { spoken } from "./spoken.ts";
import { BALLS, sample, SHAPES, type ShapeName } from "../wisp/shapes.ts";

/** How far it leans toward the pointer at most, as a share of its size. */
const LEAN = 0.075;

/** How much of the ball the icon of an act takes, from its middle to the icon's edge. */
const ICON = 0.48;

/** The canvas's side in CSS px, and how much of it the ball's diameter takes (gl.ts draws it at 0.56 of the half side). */
const BOX = 480;
const BALL = BOX * 0.56;
/** By the line it is the size of its cursor (SMALL): the same orb, resting there (Cursor.tsx). */

/** How big the ball is for the space it has: large with the room to itself, smaller above an open conversation. */
export const orbSize = (space: number): number => Math.max(110, Math.min(280, space * 0.5));

/**
 * `act` is what Chief is doing, as its cursor would show it (wisp/shapes.ts), or null at rest. `veil` is whether
 * the room blurs behind it: not while it simply waits in a bare room.
 */
export function Orb({ mode, act, veil, accent, dark, onAmount }: { mode: Mode; act: ShapeName | null; veil: boolean; accent: string; dark: boolean; onAmount: (k: number, veil: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colours = useMemo(() => glowPalette(accent, 0), [accent]);
  const live = useRef({ mode, act, veil, onAmount, colours, dark });
  live.current = { mode, act, veil, onAmount, colours, dark };
  const wake = useRef<() => void>(() => undefined);
  useEffect(() => { wake.current(); }, [mode, act, veil, colours, dark]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const px = Math.min(2, window.devicePixelRatio || 1);
    el.width = el.height = Math.round(BOX * px);
    const paint = createOrbPainter(el);
    if (!paint) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, last = 0, t = 0, spin = 0, k = 0, vel = 0, veiled = 0;
    let painted = "";
    const look: OrbLook = { listen: 0, talk: 0, work: 0, level: 0, form: 0, nod: 0, squeeze: 0, lean: [0, 0] };
    // Where the pointer is, or null once it has left the window. The orb leans toward it, more the nearer it is.
    let mouse: { x: number; y: number } | null = null;
    const moved = (e: PointerEvent) => { mouse = { x: e.clientX, y: e.clientY }; };
    const left = () => { mouse = null; };
    addEventListener("pointermove", moved, { passive: true });
    document.documentElement.addEventListener("pointerleave", left);
    const nod = createNod();
    const pts = new Float32Array(BALLS * 3);
    const to = new Float32Array(BALLS * 2);
    const tick = (now: number) => {
      frame = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const { mode: m, act: doing, veil: behind, onAmount: tell, colours: hex, dark: night } = live.current;
      if (painted !== hex.join() + night) { painted = hex.join() + night; paint.setColours(hex, night); }
      const up = m === "away" ? 0 : 1;
      // A spring with no bounce: quick to rise, a little quicker to go.
      if (still) { k = up; vel = 0; }
      else { const w = up ? 9.5 : 12; vel += (w * w * (up - k) - 2 * w * vel) * dt; k = Math.max(0, Math.min(1, k + vel * dt)); }
      if (k < 0.002 && !up) { el.style.display = "none"; last = 0; veiled = 0; tell(0, 0); return; }
      const ease = (to: number, from: number, rate: number) => from + (to - from) * (still ? 1 : 1 - Math.exp(-dt * rate));
      veiled = ease(behind ? 1 : 0, veiled, 5);
      look.listen = ease(m === "listening" ? 1 : 0, look.listen, 7);
      look.talk = ease(m === "talking" ? 1 : 0, look.talk, 7);
      look.work = ease(m === "working" ? 0.75 : m === "thinking" ? 0.4 : 0, look.work, 6);
      // The icon of what it is doing, poured from the same strokes as the cursor's. Not while it talks or listens.
      const shape = doing && doing !== "rest" && doing !== "speak" && doing !== "dot" && m !== "talking" && m !== "listening" ? SHAPES[doing] : null;
      if (shape) {
        sample(shape.strokes(still ? 1 : t), BALLS, to);
        const r = (shape.r / shape.scale) * ICON * 0.94;
        const pour = look.form < 0.02 ? 1 : still ? 1 : 1 - Math.exp(-dt * 11);
        for (let i = 0; i < BALLS; i++) {
          pts[i * 3] += (to[i * 2]! * ICON - pts[i * 3]!) * pour;
          pts[i * 3 + 1] += (-to[i * 2 + 1]! * ICON - pts[i * 3 + 1]!) * pour;
          pts[i * 3 + 2] += (r - pts[i * 3 + 2]!) * pour;
        }
      }
      look.form = ease(shape ? 1 : 0, look.form, 8);
      // How loud: the microphone while it listens, its own voice while it speaks. Words written with no voice
      // still move it, in the rhythm of speech.
      const heard = levels();
      const level = forcedLevel() ?? (m === "talking" ? spoken(t) : m === "listening" ? Math.max(heard.mic, 0.12) : 0);
      look.level = ease(Math.min(1, level * 1.6), look.level, level > look.level ? 22 : 9);
      // It nods with its words (nod.ts). Flatter the further down it is; drawn out while it moves fast.
      const n = still ? nod.rest() : nod.step(dt, t, m === "talking", level);
      look.nod = n.at;
      look.squeeze = 0.05 * n.at - 0.022 * n.speed;
      t += dt;
      spin += dt * (0.55 + 3.4 * look.work * (1 - 0.6 * look.form) + 0.9 * look.talk * look.level - 0.25 * look.listen);
      const space = frontSpace();
      // With nothing veiled the greeting is still to be read: it keeps clear of it, and comes up over it to talk.
      const clear = Math.min(space.bottom - 150, document.querySelector(".greeting")?.getBoundingClientRect().bottom ?? 0);
      const top = space.top + Math.max(0, clear + 6 - space.top) * (1 - veiled);
      const size = orbSize(space.bottom - top);
      const home = homeOf(0);
      const cy = top + (space.bottom - top) * 0.47;
      // It rises along a soft curve, growing as it comes, and is whole a little before it arrives.
      const e = k * k * (3 - 2 * k);
      let x = home.x + (space.cx - home.x) * e, y = home.y + (cy - home.y) * e;
      // It leans toward the pointer: a little from anywhere on the screen, more as the pointer comes close, and
      // not at all with the pointer on its middle.
      let lx = 0, ly = 0;
      if (mouse && !still && up) {
        const dx = mouse.x - x, dy = mouse.y - y, far = Math.hypot(dx, dy);
        const close = 1 / (1 + (far / (size * 1.6)) ** 2);
        const pull = (0.35 + 0.65 * close) / (far + size * 0.35);
        lx = dx * pull; ly = dy * pull;
      }
      const follow = still ? 1 : 1 - Math.exp(-dt * 5.5);
      look.lean[0] += (lx - look.lean[0]) * follow;
      look.lean[1] += (-ly - look.lean[1]) * follow;
      x += look.lean[0] * size * LEAN * e; y -= look.lean[1] * size * LEAN * e;
      const scale = (SMALL + (size - SMALL) * e) / BALL;
      el.style.display = "";
      el.style.opacity = String(Math.min(1, k * 7));
      el.style.transform = `translate3d(${(x - BOX / 2).toFixed(1)}px, ${(y - BOX / 2).toFixed(1)}px, 0) scale(${scale.toFixed(4)})`;
      paint.draw(still ? 0 : t, still ? 0.6 : spin, look, pts);
      tell(k, k * veiled);
      frame = requestAnimationFrame(tick);
    };
    wake.current = () => { if (!frame) frame = requestAnimationFrame(tick); };
    wake.current();
    const lost = () => { el.style.display = "none"; };
    el.addEventListener("webglcontextlost", lost);
    return () => { cancelAnimationFrame(frame); wake.current = () => undefined; el.removeEventListener("webglcontextlost", lost); removeEventListener("pointermove", moved); document.documentElement.removeEventListener("pointerleave", left); paint.dispose(); live.current.onAmount(0, 0); };
  }, []);

  return <canvas ref={canvas} className="front-orb" aria-hidden style={{ width: BOX, height: BOX, display: "none" }} />;
}

// Opal in front of you: an orb of glass and colour over the blurred room. It rises out of the place its cursor
// rests, by the line, and goes back into it. Its cursor is the same orb, small (Cursor.tsx): one thing at two sizes.
import { useEffect, useMemo, useRef } from "react";
import { BANDS } from "@egg/voice";
import { bands as readBands, levels } from "../stage/voice.ts";
import { glowPalette } from "../views/Backdrop.tsx";
import { homeOf } from "../wisp/Wisps.tsx";
import { createBounce } from "./bounce.ts";
import { forcedLevel, frontSpace } from "./Front.tsx";
import { createOrbPainter, type OrbLook, WAVE_S, WAVES } from "./gl.ts";
import { createNod } from "./nod.ts";
import type { Mode } from "./presence.ts";
import { REST as SMALL } from "./small.ts";
import { spoken } from "./spoken.ts";
import { BALLS, sample, SHAPES, type ShapeName } from "../wisp/shapes.ts";

/** How a voice is spread over the bands, low to high, for a level set by hand to move it by. */
const SPEECH = [0.75, 0.95, 1, 0.85, 0.7, 0.55, 0.42, 0.3];
/** What the microphone hears with no one speaking: under this a band counts as quiet. */
const FLOOR = 0.14;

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
 * `act` is what Opal is doing, as its cursor would show it (wisp/shapes.ts), or null at rest.
 */
export function Orb({ mode, act, accent, dark, onAmount, openChat }: { mode: Mode; act: ShapeName | null; accent: string; dark: boolean; onAmount: (k: number, veil: number) => void; openChat?: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const colours = useMemo(() => glowPalette(accent, 0), [accent]);
  const live = useRef({ mode, act, onAmount, colours, dark, openChat });
  live.current = { mode, act, onAmount, colours, dark, openChat };
  const wake = useRef<() => void>(() => undefined);
  useEffect(() => { wake.current(); }, [mode, act, colours, dark]);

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
    const splash: [number, number, number] = [-1, 0, 1];
    // The last few words' waves, as gl.ts takes them: how long ago each left and how hard, in turn.
    const waves = new Float32Array(WAVES * 2).fill(-1);
    const born = new Float32Array(WAVES).fill(-9);
    let nextWave = 0;
    // The voice pitch by pitch, as heard and as drawn: quick to rise, a little slower to fall.
    const heardBands = new Float32Array(BANDS), bands = new Float32Array(BANDS);
    const look: OrbLook = { listen: 0, talk: 0, work: 0, level: 0, form: 0, nod: 0, squeeze: 0, lean: [0, 0], hop: 0, splash, waves, bands };
    // Where the pointer is, or null once it has left the window. The orb leans toward it, more the nearer it is.
    let mouse: { x: number; y: number } | null = null;
    const moved = (e: PointerEvent) => { mouse = { x: e.clientX, y: e.clientY }; };
    const left = () => { mouse = null; };
    addEventListener("pointermove", moved, { passive: true });
    document.documentElement.addEventListener("pointerleave", left);
    const nod = createNod();
    // Clicked, it bounces and throws off a few drops. Its canvas takes no clicks, so the pointer is tried against
    // where it was last drawn. A control over it keeps its click; the room behind it does not get this one.
    const bounce = createBounce();
    const drawn = { x: 0, y: 0, r: 0 };
    let struckAt = -1, swallow = 0;
    const struck = (e: PointerEvent) => {
      if (e.button !== 0) return;
      swallow = 0;
      if (live.current.mode === "away" || k < 0.9 || Math.hypot(e.clientX - drawn.x, e.clientY - drawn.y) > drawn.r) return;
      const on = e.target instanceof Element ? e.target : null;
      if (on?.closest("button, a, input, textarea, select, label, [role='button'], [contenteditable], [data-talk]")) return;
      if (!still) {
        bounce.hit();
        struckAt = t;
        splash[1] = Math.random() * 97;
      }
      e.stopPropagation();
      swallow = performance.now();
    };
    const after = (e: MouseEvent) => {
      if (!swallow || performance.now() - swallow >= 700) return;
      e.stopPropagation();
      if (e.type !== "click") return;
      swallow = 0;
      if (Math.hypot(e.clientX - drawn.x, e.clientY - drawn.y) <= drawn.r) live.current.openChat?.();
    };
    addEventListener("pointerdown", struck, true);
    addEventListener("pointerup", after, true);
    addEventListener("click", after, true);
    const pts = new Float32Array(BALLS * 3);
    const to = new Float32Array(BALLS * 2);
    const tick = (now: number) => {
      frame = 0;
      const elapsed = last ? (now - last) / 1000 : 0.016;
      const dt = Math.min(0.05, elapsed);
      last = now;
      const { mode: m, act: doing, onAmount: tell, colours: hex, dark: night } = live.current;
      if (painted !== hex.join() + night) { painted = hex.join() + night; paint.setColours(hex, night); }
      const up = m === "away" ? 0 : 1;
      // Step the critically damped spring by elapsed time so a slow frame cannot hold the room blurred.
      if (still) { k = up; vel = 0; }
      else {
        const rate = up ? 9.5 : 12;
        const offset = k - up;
        const drift = vel + rate * offset;
        const decay = Math.exp(-rate * elapsed);
        k = Math.max(0, Math.min(1, up + (offset + drift * elapsed) * decay));
        vel = (vel - rate * drift * elapsed) * decay;
      }
      if (k < 0.002 && !up) { el.style.display = "none"; last = 0; veiled = 0; tell(0, 0); return; }
      const ease = (to: number, from: number, rate: number) => from + (to - from) * (still ? 1 : 1 - Math.exp(-dt * rate));
      veiled = still ? 1 : 1 - (1 - veiled) * Math.exp(-5 * elapsed);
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
      // Only your voice runs through it: while it speaks it only pulses, so who is speaking is plain.
      if (m === "listening") {
        readBands("mic", heardBands);
        // A level set by hand: a voice's spread, in the rhythm of speech.
        if (forcedLevel() !== undefined) {
          for (let i = 0; i < BANDS; i++) heardBands[i] = FLOOR + (1 - FLOOR) * Math.min(1, level * 1.3 * SPEECH[i]! * (0.55 + 0.45 * Math.sin(t * (4.3 + 1.9 * i) + i * 2.3)));
        }
      } else heardBands.fill(0);
      for (let i = 0; i < BANDS; i++) {
        const to = still ? 0 : Math.max(0, (heardBands[i]! - FLOOR) / (1 - FLOOR));
        bands[i] = ease(to, bands[i]!, to > bands[i]! ? 30 : 11);
      }
      // It bounces with its words, on the spring a figure nods on (nod.ts): up a little, drawn out taller while it
      // moves fast, a little flatter as it comes down past level. Each word sends a wave of light out from its edge.
      const n = still ? nod.rest() : nod.step(dt, t, m === "talking", level);
      look.nod = 0;
      look.squeeze = 0.1 * Math.max(0, -n.at) - 0.025 * n.speed;
      if (n.word > 0) { born[nextWave] = t; waves[nextWave * 2 + 1] = n.word; nextWave = (nextWave + 1) % WAVES; }
      for (let i = 0; i < WAVES; i++) waves[i * 2] = still || t - born[i]! > WAVE_S ? -1 : t - born[i]!;
      const b = still ? bounce.rest() : bounce.step(dt);
      look.hop = 0.1 * b.at - 0.04 * n.at;
      look.squeeze += 0.115 * b.at - 0.03 * b.speed;
      splash[0] = struckAt < 0 || t - struckAt > 1 ? -1 : t - struckAt;
      t += dt;
      spin += dt * (0.55 + 3.4 * look.work * (1 - 0.6 * look.form) + 0.9 * look.talk * look.level - 0.25 * look.listen);
      const space = frontSpace();
      // With nothing veiled the greeting is still to be read: it keeps clear of it, and comes up over it to talk.
      const clear = Math.min(space.bottom - 150, document.querySelector(".greeting")?.getBoundingClientRect().bottom ?? 0);
      const top = space.top + Math.max(0, clear + 6 - space.top) * (1 - veiled);
      const size = orbSize(space.bottom - top);
      const home = homeOf();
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
      drawn.x = x; drawn.y = y; drawn.r = (SMALL + (size - SMALL) * e) / 2;
      look.px = drawn.r * 2;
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
    return () => { cancelAnimationFrame(frame); wake.current = () => undefined; el.removeEventListener("webglcontextlost", lost); removeEventListener("pointermove", moved); removeEventListener("pointerdown", struck, true); removeEventListener("pointerup", after, true); removeEventListener("click", after, true); document.documentElement.removeEventListener("pointerleave", left); paint.dispose(); live.current.onAmount(0, 0); };
  }, []);

  return <canvas ref={canvas} className="front-orb" aria-hidden style={{ width: BOX, height: BOX, display: "none" }} />;
}

// While the voice gets ready to hear you, everything blurs behind an orb of Chief's glass, and comes back sharp once
// it can. The orb comes out of the microphone on the line and goes back into it. It turns as Chief's does at work,
// and while what hears is still being fetched a ring round it fills. The line stays in front: you can type, mute or
// end the voice. A press or Escape puts the veil away and the loading carries on, as the line still says
// (plan/07-stage-voice-canvas.md, Connecting). When it is up is veil.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { useVoice } from "../stage/voice.ts";
import { glowPalette } from "../views/Backdrop.tsx";
import { BALLS } from "../wisp/shapes.ts";
import { frontSpace } from "./Front.tsx";
import { createOrbPainter, type OrbLook, type OrbPainter } from "./gl.ts";
import { createVeil } from "./veil.ts";
import "./loading.css";

/** The canvas's side in CSS px, and how much of it the ball's width takes (gl.ts draws it at 0.56 of the half side). */
const BOX = 300;
const BALL = BOX * 0.56;
/** Its width as it leaves the microphone: the icon's. */
const MIC = 18;
/** The ring's radius, in ball radii. */
const RING = 1.32;

/** How big the ball is for the space it has. Smaller than Chief's: it is not someone to talk to. */
export const loadingSize = (space: number): number => Math.max(84, Math.min(150, space * 0.3));

// For looking at it by hand: __eggLoading(true), __eggLoading(true, 0.4) with the ring, __eggLoading(null) to let go.
let forced: { up: boolean; share: number | null } | null = null;
const forcedWatch = new Set<() => void>();
(window as unknown as { __eggLoading?: unknown }).__eggLoading = (up: boolean | null, share?: number) => {
  forced = up === null ? null : { up, share: share ?? null };
  for (const w of forcedWatch) w();
};

export function Loading({ accent, dark }: { accent: string; dark: boolean }) {
  const voice = useVoice();
  const loading = voice.status === "connecting";
  const veil = useRef(createVeil());
  const [up, setUp] = useState(false);
  const [turn, again] = useState(0);
  useEffect(() => { const on = () => again((n) => n + 1); forcedWatch.add(on); return () => { forcedWatch.delete(on); }; }, []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      const step = veil.current.step({ loading, now: Date.now() });
      setUp(step.up);
      timer = Number.isFinite(step.again) ? setTimeout(look, step.again + 5) : null;
    };
    look();
    return () => { if (timer) clearTimeout(timer); };
  }, [loading, turn]);

  const shown = forced ? forced.up : up;
  const share = forced ? forced.share : voice.fetched;
  // Only a fetch under way is worth a ring. One kept from before is over in a moment.
  const known = share !== null && share > 0 && share < 1;
  const away = () => { veil.current.letGo(); forced = null; again((n) => n + 1); };

  useEffect(() => {
    if (!shown) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); away(); } };
    addEventListener("keydown", key, true);
    return () => removeEventListener("keydown", key, true);
  }, [shown]);

  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const colours = useMemo(() => glowPalette(accent, 0), [accent]);
  const live = useRef({ shown, colours, dark });
  live.current = { shown, colours, dark };
  const wake = useRef<() => void>(() => undefined);
  useEffect(() => { wake.current(); }, [shown, colours, dark]);

  useEffect(() => {
    const el = root.current, orb = body.current, cv = canvas.current, words = label.current;
    if (!el || !orb || !cv || !words) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Made the first time it is needed: most windows never wait long enough to see it.
    let paint: OrbPainter | null | undefined;
    let frame = 0, last = 0, t = 0, spin = 0, k = 0, vel = 0, painted = "";
    const look: OrbLook = { listen: 0, talk: 0, work: 0, level: 0, form: 0, nod: 0, squeeze: 0, lean: [0, 0] };
    const pts = new Float32Array(BALLS * 3);
    const app = () => document.querySelector<HTMLElement>(".app");
    const lost = () => { cv.style.display = "none"; };
    cv.addEventListener("webglcontextlost", lost);
    const tick = (now: number) => {
      frame = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const { shown: on, colours: hex, dark: night } = live.current;
      const to = on ? 1 : 0;
      // The same spring as Chief's orb: quick to rise, a little quicker to go.
      if (still) { k = to; vel = 0; }
      else { const w = to ? 9.5 : 12; vel += (w * w * (to - k) - 2 * w * vel) * dt; k = Math.max(0, Math.min(1, k + vel * dt)); }
      if (k < 0.002 && !to) { el.style.display = "none"; app()?.removeAttribute("data-loading"); last = 0; return; }
      if (paint === undefined) {
        const px = Math.min(2, window.devicePixelRatio || 1);
        cv.width = cv.height = Math.round(BOX * px);
        paint = createOrbPainter(cv);
        if (!paint) lost();
      }
      if (paint && painted !== hex.join() + night) { painted = hex.join() + night; paint.setColours(hex, night); }
      look.work = still ? 0.75 : look.work + ((to ? 0.75 : 0.2) - look.work) * (1 - Math.exp(-dt * 6));
      t += dt;
      spin += dt * (0.55 + 3.4 * look.work);
      const space = frontSpace();
      const size = loadingSize(space.bottom - space.top);
      const cy = space.top + (space.bottom - space.top) * 0.46;
      const mic = document.querySelector("[data-mic]")?.getBoundingClientRect();
      const from = mic && mic.width ? { x: mic.left + mic.width / 2, y: mic.top + mic.height / 2 } : { x: innerWidth / 2, y: innerHeight - 51 };
      const e = k * k * (3 - 2 * k);
      const x = from.x + (space.cx - from.x) * e, y = from.y + (cy - from.y) * e;
      el.style.display = "";
      // On its way down it is no longer in the way of a press.
      el.style.pointerEvents = to ? "" : "none";
      el.style.setProperty("--load-k", k.toFixed(3));
      // The line comes in front of the veil (loading.css).
      app()?.setAttribute("data-loading", "");
      orb.style.opacity = String(Math.min(1, k * 7));
      orb.style.transform = `translate3d(${(x - BOX / 2).toFixed(1)}px, ${(y - BOX / 2).toFixed(1)}px, 0) scale(${((MIC + (size - MIC) * e) / BALL).toFixed(4)})`;
      words.style.opacity = String(Math.max(0, Math.min(1, (k - 0.6) / 0.35)));
      words.style.transform = `translate3d(${space.cx.toFixed(1)}px, ${(cy + (size / 2) * RING + 16).toFixed(1)}px, 0) translateX(-50%)`;
      paint?.draw(still ? 0 : t, still ? 0.6 : spin, look, pts);
      frame = requestAnimationFrame(tick);
    };
    wake.current = () => { if (!frame) frame = requestAnimationFrame(tick); };
    wake.current();
    return () => { cancelAnimationFrame(frame); wake.current = () => undefined; cv.removeEventListener("webglcontextlost", lost); paint?.dispose(); app()?.removeAttribute("data-loading"); };
  }, []);

  const r = (BALL / 2) * RING;
  return (
    <div ref={root} className="voice-loading" role="status" style={{ display: "none" }} onPointerDown={away}>
      <div ref={body} className="voice-loading-body" style={{ width: BOX, height: BOX }} aria-hidden>
        <canvas ref={canvas} />
        <svg className="voice-loading-ring" viewBox={`0 0 ${BOX} ${BOX}`} data-known={known || undefined}>
          <circle className="voice-loading-track" cx={BOX / 2} cy={BOX / 2} r={r} />
          <circle className="voice-loading-fill" cx={BOX / 2} cy={BOX / 2} r={r} pathLength={1} strokeDasharray={1} strokeDashoffset={1 - Math.max(0, Math.min(1, share ?? 0))} />
        </svg>
      </div>
      <div ref={label} className="voice-loading-label">Loading voice</div>
    </div>
  );
}

// A helper in front of you: its own body, as it is in the room, stood close and facing you while you talk with it.
// It talks with its hands and its mouth while it speaks, nodding with its words and turning a little from side to
// side as it goes, and stands and listens otherwise. It steps up from where
// its cursor rests, by the line, and back down when it goes to work; the room has it again then.
import { useEgg } from "@egg/blocks";
import { mountCreatureStage, type CreatureStage } from "@egg/shell";
import { useEffect, useRef } from "react";
import { drawnAs } from "../species.ts";
import { useStore } from "../state.ts";
import { frontSpace } from "./Front.tsx";
import { createNod } from "./nod.ts";
import type { Mode } from "./presence.ts";
import { spoken } from "./spoken.ts";

/** How grown a body is drawn, 1 (newly hatched) to 4 (soaring). */
const GROWN = ["egg", "hatched", "fledgling", "flying", "soaring"];

export function Helper({ id, mode, accent, onAmount }: { id: string; mode: Mode; accent: string; onAmount: (k: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const species = useStore((s) => drawnAs(s.definition, id));
  const grown = useStore((s) => Math.max(1, GROWN.indexOf(s.growth[id]?.stage ?? "hatched")));
  const { dark } = useEgg();
  const stage = useRef<CreatureStage | null>(null);
  const ready = useRef(false);
  const live = useRef({ mode, onAmount });
  live.current = { mode, onAmount };
  const wake = useRef<() => void>(() => undefined);

  // The body is made only once it is wanted in front, and kept while this helper has the floor.
  const wanted = mode !== "away";
  const made = useRef(false);
  if (wanted) made.current = true;
  useEffect(() => {
    if (!made.current || !canvas.current) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const s = mountCreatureStage(canvas.current, { stage: grown, accent, spin: 0, still });
    s.face(0);
    s.set(species);
    stage.current = s;
    void s.ready.then(() => { ready.current = true; wake.current(); }, () => undefined);
    return () => { stage.current = null; ready.current = false; s.dispose(); };
  }, [made.current, species, grown, accent]);

  useEffect(() => { stage.current?.setDark(dark); }, [dark, made.current, species, grown, accent]);
  useEffect(() => { stage.current?.play(mode === "talking" ? "talk" : "stand"); wake.current(); }, [mode]);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, last = 0, k = 0, vel = 0, t = 0, turn = 0, talk = 0;
    const nod = createNod();
    const tick = (now: number) => {
      frame = 0;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
      last = now;
      const { mode: m, onAmount: tell } = live.current;
      // Until its body is drawn there is nothing to bring forward.
      const up = m !== "away" && ready.current ? 1 : 0;
      if (still) { k = up; vel = 0; }
      else { const w = up ? 9 : 12; vel += (w * w * (up - k) - 2 * w * vel) * dt; k = Math.max(0, Math.min(1, k + vel * dt)); }
      if (k < 0.002 && !up) { el.style.visibility = "hidden"; last = 0; nod.rest(); turn = talk = 0; stage.current?.face(0); tell(0); if (m !== "away") frame = requestAnimationFrame(tick); return; }
      const space = frontSpace();
      const h = Math.max(240, Math.min(780, (space.bottom - space.top) * 1.02));
      const w = Math.min(innerWidth - 40, h * 0.86);
      el.style.width = `${w.toFixed(0)}px`;
      el.style.height = `${h.toFixed(0)}px`;
      const e = k * k * (3 - 2 * k);
      el.style.visibility = "visible";
      el.style.opacity = String(Math.min(1, k * 4));
      // While it speaks it nods with its words, its feet where they are: its head dips as it gives a little. And it
      // moves as one talking does, turning and leaning a little from side to side.
      t += dt;
      const talking = m === "talking";
      const n = still ? nod.rest() : nod.step(dt, t, talking, talking ? spoken(t) : 0);
      talk += ((talking && !still ? 1 : 0) - talk) * (1 - Math.exp(-dt * 4));
      const sway = Math.sin(t * 0.9) * 0.7 + Math.sin(t * 2.3 + 1) * 0.3;
      turn += (sway * 0.2 * talk - turn) * (1 - Math.exp(-dt * 6));
      stage.current?.face(turn);
      // It steps up from the line: small and low at first, full size as it arrives.
      const size = 0.55 + 0.45 * e;
      el.style.transform = `translate3d(${(space.cx - w / 2 + sway * 7 * talk).toFixed(1)}px, ${(space.bottom - h + 26 + (1 - e) * 70).toFixed(1)}px, 0) rotate(${(sway * 1.1 * talk).toFixed(3)}deg) scale(${(size * (1 + 0.018 * n.at)).toFixed(4)}, ${(size * (1 - 0.042 * n.at + 0.012 * n.speed)).toFixed(4)})`;
      tell(k);
      frame = requestAnimationFrame(tick);
    };
    wake.current = () => { if (!frame) frame = requestAnimationFrame(tick); };
    wake.current();
    return () => { cancelAnimationFrame(frame); wake.current = () => undefined; live.current.onAmount(0); };
  }, []);

  return <canvas ref={canvas} className="front-helper" aria-hidden style={{ visibility: "hidden" }} />;
}

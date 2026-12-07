// Setup, a step at a time, over the scene that grows with it (plan/48-onboarding.md): loose stars gather into a
// galaxy as the model is connected, the galaxy becomes a pearl as the voice is, the pearl becomes Opal, and at the
// name the view turns to who holds it. Each step checks itself; this file holds the scene, the steps' order and the way on.
import type { Act, Genesis } from "@egg/shell/genesis";
import { useCallback, useEffect, useRef, useState } from "react";
import { get, post } from "../api.ts";
import type { Status } from "../App.tsx";
import { forgetOwnerName } from "../owner-name.ts";
import { getState, useStore } from "../state.ts";
import { Abilities } from "./Abilities.tsx";
import { Glyph } from "./Bullet.tsx";
import { tintGlyphs } from "./glyphs.ts";
import { PALETTES } from "./palette.ts";
import type { Looks } from "../views/LookFields.tsx";
import "./onboarding.css";
import { Rehearsal, STAGED } from "./Rehearsal.tsx";
import type { SetupState, StepProps } from "./state.ts";
import { StepLinks } from "./StepLinks.tsx";
import { StepModel } from "./StepModel.tsx";
import { StepName } from "./StepName.tsx";
import { StepVoice } from "./StepVoice.tsx";
import { Welcome } from "./Welcome.tsx";

const TITLES = ["Model", "Voice", "Connections", "Your name"] as const;
/** Below this width the panel sits under the scene, not beside it. */
const NARROW = "(max-width: 820px)";
/** How far the scene's subject stands aside for the panel, in pixels. */
const ASIDE = 230;
/** The least the welcome is up for, however soon things are done, and how long they must be undone before it comes back. */
const WELCOME_MS = 2600, BACK_MS = 400;

/** Where the scene is, 0 to 4, for a step and how much of it is done. */
export const sceneAt = (step: number, share: number): number => (step === 0 ? share : step === 1 ? 1 + share : step === 2 ? 3 : 4);

export default function Onboarding({ status, onStatus, onDone, rehearse = false }: {
  status: Status; onStatus: (s: Status) => void; onDone: (s: Status) => void;
  /** Nothing is asked of the daemon and nothing is kept: every bullet is done by pressing it (Rehearsal.tsx). */
  rehearse?: boolean;
}) {
  const [state, setState] = useState<SetupState | null>(rehearse ? STAGED : null);
  const [step, setStep] = useState(0);
  /** The model step's second face: who does what, set there, before Voice. */
  const [summary, setSummary] = useState(false);
  /** Settings picked on that face in the rehearsal, kept here only. */
  const [held, setHeld] = useState<Partial<Status>>({});
  const [share, setShare] = useState(0);
  const [flat, setFlat] = useState(false);
  const [ending, setEnding] = useState(false);
  /** The welcome is over, and Opal's mark is at the top left. */
  const [greeted, setGreeted] = useState(false);
  /** When the welcome came up. */
  const up = useRef(0);
  const root = useRef<HTMLDivElement>(null);
  const toasts = useStore((s) => s.toasts);
  /** How Opal will look, picked on the name step: the sheet and the scene take it at once, the workspace at Begin. */
  const [look, setLook] = useState<Looks>(() => getState().definition.egg.theme);
  const accent = useRef(look.accent);
  accent.current = look.accent;
  const holder = useRef<HTMLDivElement>(null);
  const scene = useRef<Genesis | null>(null);
  const sheet = useRef<HTMLElement>(null);
  const at = useRef(0);
  at.current = sceneAt(step, share);

  const loaded = state !== null;
  useEffect(() => {
    if (loaded) return;
    const ask = () => void get<SetupState>("/api/onboarding").then((s) => { setStep(s.step); setState(s); if (s.step > 0) setGreeted(true); }, () => undefined);
    ask();
    const t = setInterval(ask, 1500);
    return () => clearInterval(t);
  }, [loaded]);

  // The scene has a canvas of its own, made here and gone with it.
  useEffect(() => {
    if (!loaded) return;
    const canvas = document.createElement("canvas");
    holder.current!.append(canvas);
    const narrow = matchMedia(NARROW);
    // Narrow, the sheet is below, so the subject goes up by half the sheet's height, into what is left of the view.
    const aside = () => {
      const right = narrow.matches ? 0 : ASIDE, up = narrow.matches ? Math.min(innerHeight * 0.3, (sheet.current?.offsetHeight ?? 0) / 2) : 0;
      scene.current?.shift(right, up);
      // The welcome stands where the scene's subject does.
      root.current?.style.setProperty("--onb-x", `${innerWidth / 2 + right}px`);
      root.current?.style.setProperty("--onb-y", `${innerHeight / 2 - up}px`);
    };
    const watch = new ResizeObserver(aside);
    if (sheet.current) watch.observe(sheet.current);
    narrow.addEventListener("change", aside);
    addEventListener("resize", aside);
    let gone = false;
    void import("@egg/shell/genesis")
      .then(({ mountGenesis }) => mountGenesis(canvas, { palette: PALETTES[accent.current], reduced: matchMedia("(prefers-reduced-motion: reduce)").matches, start: at.current }))
      .then((made) => {
        if (gone) return made.dispose();
        scene.current = made;
        aside();
        made.set(at.current);
        (window as { genesis?: Genesis }).genesis = made;
      }, () => { if (!gone) setFlat(true); });
    return () => { gone = true; watch.disconnect(); narrow.removeEventListener("change", aside); removeEventListener("resize", aside); scene.current?.dispose(); scene.current = null; canvas.remove(); };
  }, [loaded]);

  useEffect(() => { scene.current?.set(sceneAt(step, share)); }, [step, share]);
  useEffect(() => { scene.current?.paint(PALETTES[look.accent]); tintGlyphs(PALETTES[look.accent]); }, [look.accent]);

  // The welcome is up at the model step through its first bullet (it has three), and goes at the second, never at
  // once. Another model picked can undo them: then it comes back.
  const welcome = step === 0 && share < 0.5;
  useEffect(() => {
    if (!loaded || greeted === !welcome) return;
    const t = setTimeout(() => { if (welcome) up.current = performance.now(); setGreeted(!welcome); }, welcome ? BACK_MS : Math.max(0, WELCOME_MS - (performance.now() - up.current)));
    return () => clearTimeout(t);
  }, [loaded, greeted, welcome]);

  const go = (to: number) => {
    setSummary(false);
    setShare(0);
    setStep(to);
    scene.current?.level(0);
    if (!rehearse) void post<SetupState>("/api/onboarding", { step: to }).then(setState, () => undefined);
  };
  const refresh = useCallback(() => get<SetupState>("/api/onboarding").then((s) => { setState(s); return s; }), []);
  const choose = useCallback<StepProps["choose"]>((choice) => {
    if (!rehearse) return post<SetupState>("/api/onboarding", choice).then((s) => { setState(s); return s; });
    let made: SetupState | null = null;
    setState((s) => (made = s && { ...s, ...choice }));
    return Promise.resolve(made!);
  }, [rehearse]);
  const settle = useCallback((settings: Partial<Status>) => (rehearse ? Promise.resolve(setHeld((h) => ({ ...h, ...settings }))) : post<Status>("/api/settings", { settings }).then(onStatus)), [rehearse, onStatus]);
  const report = useCallback((v: number) => {
    const share = Math.min(1, Math.max(0, v));
    up.current ||= performance.now();
    setShare(share);
  }, []);
  const level = useCallback((v: number) => scene.current?.level(v), []);
  const show = useCallback((what: Act) => scene.current?.show(what), []);

  /** The name is kept, Opal's light fills the view, and the room opens. */
  const finish = async (name: string) => {
    const s = rehearse ? status : await post<Status>("/api/onboarding/finish", { name, theme: look });
    if (!rehearse) forgetOwnerName();
    setEnding(true);
    await Promise.race([scene.current?.finish() ?? Promise.resolve(), new Promise((r) => setTimeout(r, 4000))]);
    onDone(s);
  };

  const props: StepProps | null = state && { state, status, refresh, choose, report, level, show, onStatus };
  const done = share >= 1;
  return (
    <div ref={root} className="onb egg-surface" data-egg-mode="dark" data-egg-accent={look.accent} data-egg-type={look.type} data-egg-density={look.density} data-flat={flat ? "" : undefined} data-ending={ending ? "" : undefined} data-step={step}>
      <div ref={holder} className="onb-scene" />
      {loaded && <Welcome away={greeted} />}
      {props && (
        <section ref={sheet} className="onb-panel" aria-label="Setup">
          <header className="onb-head">
            <h1>{TITLES[step]}</h1>
            <ol className="onb-beads" aria-label={`Step ${step + 1} of ${TITLES.length}`}>
              {TITLES.map((title, i) => <li key={title}><Glyph name="bead" state={i < step ? "done" : i === step ? "active" : "idle"} size={16} /></li>)}
            </ol>
          </header>
          {summary && <Abilities {...props} status={{ ...status, ...held }} settle={settle} />}
          {rehearse && step < 3 && !summary && <Rehearsal key={step} step={step} report={report} level={level} show={show} />}
          {!rehearse && step === 0 && !summary && <StepModel {...props} />}
          {!rehearse && step === 1 && <StepVoice {...props} />}
          {!rehearse && step === 2 && <StepLinks {...props} />}
          {step === 3 && <StepName {...props} look={look} onLook={(patch) => setLook((l) => ({ ...l, ...patch }))} onFinish={finish} />}
          <footer className="onb-foot">
            {(step > 0 || summary) && <button type="button" className="onb-back" aria-label="Back" onClick={() => (summary ? setSummary(false) : go(step - 1))}><Glyph name="back" state="idle" size={34} /></button>}
            {step < 3 && <button type="button" className="egg-button onb-next" data-tone={done ? "accent" : undefined} disabled={step === 0 && !done} onClick={() => (step === 0 && !summary ? setSummary(true) : go(step + 1))}>{done || step === 0 ? "Next" : "Skip"}</button>}
          </footer>
        </section>
      )}
      <div className="toasts">{toasts.map((t) => <div key={t.id} className="toast egg-surface">{t.text}</div>)}</div>
    </div>
  );
}

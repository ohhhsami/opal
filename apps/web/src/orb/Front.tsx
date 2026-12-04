// Whoever you talk to comes to the front at home, over the room, and the room blurs behind it: half as far as it
// does for Mission Control. Opal has no body, so it is an orb (Orb.tsx). A helper is its own body, as in the room
// (Helper.tsx). Each rises from where its cursor rests by the line and goes back there, and its cursor is away
// meanwhile. Only at home, with the room in view (plan/22-room-life.md, In front of you).
// Opal waits at the front by default and steps back when the owner clicks elsewhere at home.
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { setRoomBlur } from "@egg/shell";
import { getState, go, setState, useStore } from "../state.ts";
import { floorOf } from "../stage/floor.ts";
import { useVoice, voiceNow } from "../stage/voice.ts";
import { isOver, LINGER_MS } from "../wisp/act.ts";
import type { ShapeName } from "../wisp/shapes.ts";
import { useDwell } from "../wisp/Wisps.tsx";
import { usePublishing } from "../views/published/store.ts";
import { Helper } from "./Helper.tsx";
import { Orb } from "./Orb.tsx";
import { createPresence, HOME_RETURN_MS, type Mode } from "./presence.ts";
import "./front.css";

/** The room blurs to 80 px for Mission Control. In front of it, someone talking to you blurs it half as far. */
export const FRONT_BLUR_PX = 40;
const BUSY = ["queued", "running", "checking"];
const roomInView = () => !document.hidden && !document.querySelector(".home-scroll[data-away]");

// Which helper is at the front, for the room: it is not on the floor meanwhile.
let helperUp: string | null = null;
const watchers = new Set<() => void>();
const setHelperUp = (id: string | null) => { if (id !== helperUp) { helperUp = id; for (const w of watchers) w(); } };
export const useFrontHelper = (): string | null => useSyncExternalStore((l) => { watchers.add(l); return () => watchers.delete(l); }, () => helperUp);

/** How far up whoever is in front is, 0 to 1 (its cursor fades by it), and how far the room is veiled behind it. */
// Called every frame it moves: what was last written is kept, so a value that has not changed is not written again.
let wrote = "";
function setAmount(k: number, veil = k): void {
  const app = document.querySelector<HTMLElement>(".app");
  if (!app) return;
  const now = k < 0.002 ? "" : `${k.toFixed(3)} ${veil.toFixed(3)}`;
  if (now === wrote && (now === "") !== app.hasAttribute("data-front")) return;
  wrote = now;
  setRoomBlur("front", now ? veil * FRONT_BLUR_PX : 0);
  if (!now) { app.removeAttribute("data-front"); for (const v of ["--front-k", "--front-veil", "--front-blur"]) app.style.removeProperty(v); return; }
  app.setAttribute("data-front", "");
  app.style.setProperty("--front-k", k.toFixed(3));
  app.style.setProperty("--front-veil", veil.toFixed(3));
  app.style.setProperty("--front-blur", `${(veil * FRONT_BLUR_PX).toFixed(1)}px`);
}

/** What Opal is doing, as its cursor would show it: held long enough to be seen, and gone once a finished mark has lingered. */
function useAct(): ShapeName | null {
  const act = useDwell(useStore((s) => s.acts.h_first));
  const [, wake] = useState(0);
  useEffect(() => {
    if (!act || !isOver(act.shape)) return;
    const t = setTimeout(() => wake((n) => n + 1), Math.max(0, act.at + LINGER_MS - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [act]);
  return !act || (isOver(act.shape) && Date.now() - act.at >= LINGER_MS) ? null : act.shape;
}

/** Where it stands: the middle of the space between the top bar and whatever the line holds above it, and how tall that space is. */
export function frontSpace(): { cx: number; top: number; bottom: number } {
  const dock = document.querySelector(".chrome-talk")?.getBoundingClientRect();
  const top = 66;
  const bottom = Math.max(top + 120, (dock && dock.height ? dock.top : innerHeight - 90) - 14);
  return { cx: innerWidth / 2, top, bottom };
}

// For looking at it by hand: __eggFront("talking", 0.6), __eggFront("listening"), __eggFront(null) to let go.
// A third word gives the floor first: __eggFront("talking", 0.6, "h_tidy").
let forced: { mode: Mode; level?: number } | null = null;
const forcedWatch = new Set<() => void>();
(window as unknown as { __eggFront?: unknown }).__eggFront = (mode: Mode | null, level?: number, to?: string) => {
  if (to) setState((s) => ({ nav: { ...s.nav, to: to === "h_first" ? null : to, talk: null } }));
  forced = mode ? { mode, level } : null;
  for (const w of forcedWatch) w();
};
export const forcedLevel = (): number | undefined => forced?.level;

export function Front({ accent, dark }: { accent: string; dark: boolean }) {
  const nav = useStore((s) => s.nav);
  const definition = useStore((s) => s.definition);
  const turned = usePublishing((s) => s.side || !!s.visit);
  const voice = useVoice();
  const floor = floorOf(nav, definition);
  const running = useStore((s) => (floor ? s.running[floor] : undefined));
  const doing = useStore((s) => (floor ? s.doing[floor] ?? 0 : 0));
  const live = useStore((s) => (floor ? !!s.live[floor] : false));
  const act = useAct();
  // No helper yet: the room is bare and Opal is all there is in it.
  const alone = useStore((s) => !Object.values(s.definition.hatchlings).some((h) => h.kind !== "first"));
  const [, again] = useState(0);
  useEffect(() => { const on = () => again((n) => n + 1); forcedWatch.add(on); return () => { forcedWatch.delete(on); }; }, []);

  const page = !nav.room && nav.page && definition.pages[nav.page];
  const atHome = !page && nav.stage !== "open" && !nav.record && !nav.overlay && !turned;
  // Whoever is shown stays until it has gone back down, and only then does the next come up.
  const [who, setWho] = useState<string | null>(floor);
  const [mode, setMode] = useState<Mode>("away");
  const [dismissedUntil, setDismissedUntil] = useState(0);
  const presence = useRef(createPresence());
  const typed = useRef(0);
  const down = useRef(true);

  useEffect(() => {
    const key = (e: Event) => { if ((e.target as Element | null)?.matches?.("[data-talk]")) { typed.current = Date.now(); again((n) => n + 1); } };
    addEventListener("input", key, true);
    return () => removeEventListener("input", key, true);
  }, []);

  useEffect(() => {
    if (!atHome || floor !== "h_first") return;
    const click = (e: MouseEvent) => {
      if (e.button !== 0 || !roomInView() || !(e.target instanceof Element) || !e.target.closest(".app")) return;
      setDismissedUntil(e.target.closest(".chrome-talk") ? 0 : Date.now() + HOME_RETURN_MS);
    };
    const focus = (e: FocusEvent) => {
      if (e.target instanceof Element && e.target.matches("[data-talk]")) setDismissedUntil(0);
    };
    // Listen after the orb's window capture so a click on its glass belongs to the orb.
    document.addEventListener("click", click, true);
    document.addEventListener("focusin", focus);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("focusin", focus);
    };
  }, [atHome, floor]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const look = () => {
      if (timer) clearTimeout(timer);
      timer = null;
      const now = Date.now();
      const s = getState();
      const v = voiceNow();
      const mine = who !== null && who === floor;
      const chief = who === "h_first";
      // Scrolled down to the tiles, the room is gone and so is whoever stood in front of it.
      const home = atHome && mine && roomInView();
      const typing = now - typed.current < 900;
      const until = chief ? dismissedUntil : 0;
      const step = forced && home && now >= until ? { mode: forced.mode, again: Infinity } : presence.current.step({
        home, opal: chief, alone: alone && chief, dismissedUntil: until, chat: s.nav.chat, now,
        listening: v.listening || typing,
        talking: v.speaking || v.saying || !!v.draft.hatchling || live,
        busy: BUSY.includes(running ?? ""), doing,
      });
      setMode(step.mode);
      // The floor went to another: this one goes down first, then the other is shown.
      if (!mine && down.current && who !== floor) { presence.current.reset(); setWho(floor); return; }
      const wait = Math.min(step.again, typing ? 950 - (now - typed.current) : Infinity, mine || who === floor ? 400 : 120);
      timer = setTimeout(look, Math.max(30, wait));
    };
    look();
    return () => { if (timer) clearTimeout(timer); };
  }, [who, floor, atHome, nav.chat, voice.listening, voice.speaking, voice.saying, voice.draft.hatchling, running, doing, live, alone, dismissedUntil]);

  const amount = (k: number, veil = k) => { down.current = k < 0.02; setAmount(k, veil); if (who && who !== "h_first") setHelperUp(k > 0.02 ? who : null); };
  useEffect(() => () => { setAmount(0); setHelperUp(null); }, []);
  const openChat = () => {
    go({ chat: true });
    document.querySelector<HTMLInputElement>("[data-talk]")?.focus();
  };
  // The floor's own level in the room: nobody in front while a talk between several is open.
  if (!who || !definition.hatchlings[who]) return null;
  return (
    <>
      <div className="front-frost" aria-hidden />
      {who === "h_first" ? <Orb mode={mode} act={act} accent={accent} dark={dark} onAmount={amount} openChat={atHome && who === floor && !nav.chat ? openChat : undefined} /> : <Helper key={who} id={who} mode={mode} accent={accent} onAmount={amount} />}
    </>
  );
}

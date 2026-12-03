// Every hatchling's cursor, over the whole window. Chief's is always there, resting by the line you talk into:
// its orb, small (orb/Cursor.tsx). A helper's is its creature in liquid (Wisp.tsx), and appears while it runs. Each one finds the thing it is working on and moves to it. At home the one
// by the line rises to the front while you talk with it (orb/Front.tsx), and is not here meanwhile.
import type { Definition } from "@egg/schema";
import { useEffect, useMemo, useRef, useState } from "react";
import { drawnAs } from "../species.ts";
import { getState, setState, talkTo, useStore } from "../state.ts";
import { Cursor } from "../orb/Cursor.tsx";
import { hatchlingName } from "../stage/Face.tsx";
import { glowPalette } from "../views/Backdrop.tsx";
import { type Act, isOver, LINGER_MS, type Target } from "./act.ts";
import { useWispPet } from "./fitted.ts";
import type { ShapeName } from "./shapes.ts";
import type { Rect } from "./sim.ts";
import { Wisp } from "./Wisp.tsx";

type Timed = Act & { at: number };
const BUSY = ["queued", "running", "checking", "waiting"];

function shown(el: Element | null): Rect | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return null;
  const x = Math.max(r.left, 12), y = Math.max(r.top, 12);
  return { x, y, w: Math.min(r.right, innerWidth - 12) - x, h: Math.min(r.bottom, innerHeight - 12) - y };
}

/**
 * Where a card is, as far as the canvas shows it. A card that has been moved out of sight is pointed at from the
 * nearest edge, so the cursor follows the canvas as it moves and never wanders off over the rest of the app.
 */
function onCanvas(card: Element | null): Rect | null {
  const area = card?.closest(".canvas")?.getBoundingClientRect();
  if (!card || !area || area.width < 8) return null;
  const r = card.getBoundingClientRect();
  const left = Math.max(r.left, area.left), top = Math.max(r.top, area.top), right = Math.min(r.right, area.right), bottom = Math.min(r.bottom, area.bottom);
  if (right - left >= 24 && bottom - top >= 24) return shownRect({ x: left, y: top, w: right - left, h: bottom - top });
  const x = Math.min(Math.max(r.left + r.width / 2, area.left + 30), area.right - 30), y = Math.min(Math.max(r.top + r.height / 2, area.top + 30), area.bottom - 30);
  return shownRect({ x: x - 22, y: y - 22, w: 44, h: 44 });
}
const shownRect = (r: Rect): Rect | null => (r.x + r.w < 0 || r.y + r.h < 0 || r.x > innerWidth || r.y > innerHeight ? null : r);

/**
 * The place on screen a target is, if it is on screen. A page that is not open is pointed at where it is listed,
 * unless `itself` is asked for: then only the page counts.
 */
export function locate(target: Target | null, definition: Definition, itself = false): Rect | null {
  if (!target) return null;
  const q = (sel: string) => shown(document.querySelector(sel));
  const stage = () => q('.egg-panel[data-panel="stage"]:not([data-slot="hidden"])') ?? q(".canvas");
  if (target.card) return onCanvas(document.querySelector(`[data-card="${CSS.escape(target.card)}"], [data-card-from="${CSS.escape(target.card)}"]`)) ?? stage();
  if (target.stage) return stage();
  if (target.record) return q(`.egg-panel[data-slot="focus"] [data-egg-ref$="/record:${CSS.escape(target.record)}"]`) ?? q(`.egg-panel[data-panel="record:${CSS.escape(target.record)}"]`);
  const collection = target.collection ?? (target.view ? definition.views[target.view]?.collection : undefined);
  if (collection) return q(`.egg-panel[data-slot="focus"] [data-egg-collection="${CSS.escape(collection)}"]`);
  if (target.page) return q(`.egg-panel[data-panel="page:${CSS.escape(target.page)}"][data-slot="focus"]`) ?? (itself ? null : q(`[data-rail-page="${CSS.escape(target.page)}"]`));
  return null;
}

/**
 * The place a target has in the mini window: the block being written, the record, the collection, or else the
 * whole of it. The cursor works there as a dot.
 */
function inMini(target: Target | null): Rect | null {
  const mini = document.querySelector(".mini");
  if (!mini) return null;
  const find = (sel: string) => shown(mini.querySelector(sel));
  const r = find("[data-writing]") ?? (target?.record ? find(`[data-egg-ref$="/record:${CSS.escape(target.record)}"]`) : null) ?? (target?.collection ? find(`[data-egg-collection="${CSS.escape(target.collection)}"]`) : null) ?? find("[data-egg-collection]") ?? shown(mini);
  return r && { ...r, dot: true };
}

/**
 * Just left of the line you talk into, one place further out for each extra hatchling. Where the window has no room
 * further out, the extras stand one above another instead, so none is pushed off the edge onto another.
 */
export function homeOf(index: number): { x: number; y: number } {
  const talk = document.querySelector(".talk")?.getBoundingClientRect();
  if (!talk || !talk.width) return { x: innerWidth / 2 - 300 - index * 46, y: innerHeight - 51 };
  const x = talk.left - 40, y = talk.top + talk.height / 2;
  if (x - index * 48 >= 30) return { x: x - index * 48, y };
  return { x: Math.max(26, x), y: y - index * 54 };
}

/** Acts can come faster than the eye: each one is held long enough to be seen, and the rest wait their turn. */
const DWELL_MS = 700;
export function useDwell(latest: Timed | undefined): Timed | undefined {
  const [showing, setShowing] = useState(latest);
  const queue = useRef<Timed[]>([]);
  const since = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!latest) return;
    const pump = () => {
      timer.current = null;
      const next = queue.current.shift();
      if (!next) return;
      since.current = performance.now();
      // A mark that waited its turn lingers from when it is shown, not from when it happened.
      setShowing({ ...next, at: Date.now() });
      if (queue.current.length) timer.current = setTimeout(pump, DWELL_MS);
    };
    queue.current.push(latest);
    if (queue.current.length > 6) queue.current.splice(0, queue.current.length - 6);
    if (!timer.current) timer.current = setTimeout(pump, Math.max(0, since.current + DWELL_MS - performance.now()));
  }, [latest]);
  // The timer is forgotten with it: one left named here would stop the next mark from ever being shown.
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); timer.current = null; }, []);
  return showing;
}

function One({ id, index, hue, act: latest, accent, dark, pressable, calling }: { id: string; index: number; hue: number; act: Timed | undefined; accent: string; dark: boolean; pressable: boolean; calling: boolean }) {
  const definition = useStore((s) => s.definition);
  const act = useDwell(latest);
  // A helper rests as the creature it is in the room. Chief has no body: its cursor is its orb.
  const chief = id === "h_first";
  const pet = useWispPet(chief ? null : drawnAs(definition, id));
  // A finished mark fades back to rest on its own.
  const [, wake] = useState(0);
  useEffect(() => {
    if (!act || !isOver(act.shape)) return;
    const t = setTimeout(() => wake((n) => n + 1), Math.max(0, act.at + LINGER_MS - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [act]);
  const resting = !act || (isOver(act.shape) && Date.now() - act.at >= LINGER_MS);
  const shape: ShapeName = resting ? "rest" : act.shape;
  const target = resting ? null : act.target;
  const colours = useMemo(() => glowPalette(accent, hue * 70), [accent, hue]);
  // While the mini window shows this hatchling's work, that is where it is.
  const away = useStore((s) => s.mini?.hatchling === id);
  const where = useMemo(() => {
    // Looking an element up is cheap, but not every frame: a few times a second is as fast as anything moves.
    let at = 0, rect: Rect | null = null;
    // A card moves with the canvas under your hand, so it is looked up every frame. It is one element: that is cheap.
    const every = target?.card ? 0 : 180;
    return () => { const now = performance.now(); if (now - at >= every) { at = now; rect = away && !resting ? locate(target, definition, true) ?? inMini(target) : locate(target, definition); } return rect; };
  }, [target, definition, away, resting]);
  const all = { shape, goal: where, home: () => homeOf(index), colours, dark, seed: index + 1, name: hatchlingName(definition, id), onPress: pressable ? () => talkTo(id) : undefined, calling };
  return chief ? <Cursor key={id} {...all} /> : <Wisp key={id} {...all} pet={pet} />;
}

export function Wisps({ accent, dark }: { accent: string; dark: boolean }) {
  const acts = useStore((s) => s.acts);
  const running = useStore((s) => s.running);
  const hatchlings = useStore((s) => s.definition.hatchlings);
  const raised = useStore((s) => s.raised);
  // The one resting by the line is the hatchling you are talking to. Others show while they work, or while they
  // have something for you (plan/26-several-at-once.md): those come first, with a dot.
  const to = useStore((s) => (!s.nav.talk && s.nav.to && hatchlings[s.nav.to] ? s.nav.to : "h_first"));
  const order = ["h_first", ...Object.keys(hatchlings).filter((id) => id !== "h_first")];
  const calls = (id: string) => id !== to && !!raised[id];
  const others = order.filter((id) => id !== to && (calls(id) || BUSY.includes(running[id] ?? "") || (acts[id] && Date.now() - acts[id]!.at < 4000)));
  const ids = [to, ...others.filter(calls), ...others.filter((id) => !calls(id))].slice(0, 4);
  // Each keeps its own hue wherever it stands. Pressing one beside turns to it; the one by the line lists them all.
  return <div className="wisps">{ids.map((id, i) => <One key={id} id={id} index={i} hue={Math.min(order.indexOf(id), 3)} act={acts[id]} accent={accent} dark={dark} pressable={i > 0} calling={calls(id)} />)}</div>;
}

// For looking at a shape by hand: __eggWisp("bash"), __eggWisp("data", { collection: "c_projects" }, "h_tidy").
(window as unknown as { __eggWisp?: unknown }).__eggWisp = (shape: ShapeName, target: Target | null = null, hatchling = "h_first") =>
  setState({ acts: { ...getState().acts, [hatchling]: { shape, target, at: Date.now() } } });

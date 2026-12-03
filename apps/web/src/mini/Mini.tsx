// The mini window: a small, live picture of another screen, at the lower left, shown while a hatchling works on
// something that is not on the screen in front of you. A page that exists is shown as it is, filling in as the
// work lands. A page that is being made is shown as far as it has been written, with a shimmer in the place of
// each block still to come. The hatchling's cursor works on it as a dot.
import { Icon, Surface } from "@egg/blocks";
import { Component, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { EggProvider } from "../runtime.tsx";
import { getState, go, setState, useStore } from "../state.ts";
import { records } from "../sync.ts";
import type { Target } from "../wisp/act.ts";
import { locate } from "../wisp/Wisps.tsx";
import { drafted, overlay } from "./drafts.ts";
import { type MiniView, miniView } from "./view.ts";
import "./mini.css";

const BUSY = ["queued", "running", "checking", "waiting"];
const same = (a: Target, b: Target) => JSON.stringify(a) === JSON.stringify(b);
/** The size a page is drawn at before it is made small: the size of a panel. */
const W = 880, H = 600;

/**
 * Decides what the mini window shows. It opens for the newest act whose place is not on screen, stays while that
 * hatchling thinks between acts, and closes when the work is over or you go to the place yourself.
 */
let seen = 0;
/** A target is in front of you when it is on screen itself, or when the page the mini window would show is. */
function there(t: Target, s: ReturnType<typeof getState>): boolean {
  if (locate(t, s.definition, true)) return true;
  const v = miniView(t, s.definition, overlay(s.definition, s.drafts), (id) => records.get(id)?.collection);
  return !!v?.real && !!locate({ page: v.page.id }, s.definition, true);
}
function watch(): void {
  const s = getState();
  const now = Date.now();
  let best: { hatchling: string; target: Target; at: number } | null = null;
  for (const [hatchling, act] of Object.entries(s.acts)) {
    const t = act.target;
    // One act lasts as long as its write does, so its age is not asked: a busy hatchling's newest act is current.
    if (!t || t.card || t.stage || !BUSY.includes(s.running[hatchling] ?? "")) continue;
    if (there(t, s)) continue;
    if (!best || act.at > best.at) best = { hatchling, target: t, at: act.at };
  }
  const cur = s.mini;
  if (best) {
    seen = now;
    if (!cur || cur.hatchling !== best.hatchling || !same(cur.target, best.target)) setState({ mini: { hatchling: best.hatchling, target: best.target } });
    return;
  }
  if (!cur) return;
  const busy = BUSY.includes(s.running[cur.hatchling] ?? "");
  const elsewhere = !!s.acts[cur.hatchling]?.target && now - seen > 1200;
  if (there(cur.target, s) || elsewhere || now - seen > (busy ? 15_000 : 2500)) setState({ mini: null });
}

/** A block that does not draw is left out of the picture; the rest of it stays. */
class Boundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const Shim = ({ id, writing }: { id?: string; writing?: boolean }) => (
  <div className="mini-shim" data-draft={id} data-writing={writing || undefined}><span className="shim" style={{ width: "34%" }} /><span className="shim" /><span className="shim" style={{ width: "72%" }} /></div>
);

/**
 * `small` is where it starts: drawn in to a line with the page's name when a website or file fills the screen, so
 * it does not sit on it. The owner's own press holds until the window closes.
 */
export function Mini({ dark, small: smallFirst = false }: { dark: boolean; small?: boolean }) {
  const mini = useStore((s) => s.mini);
  const [chosen, choose] = useState<boolean | null>(null);
  useEffect(() => { if (!mini) choose(null); }, [mini]);
  const small = chosen ?? smallFirst;
  const base = useStore((s) => s.definition);
  const drafts = useStore((s) => s.drafts);
  const [width, setWidth] = useState(() => Math.max(220, Math.min(320, innerWidth * 0.24)));
  useEffect(() => {
    const timer = setInterval(watch, 250);
    const size = () => setWidth(Math.max(220, Math.min(320, innerWidth * 0.24)));
    addEventListener("resize", size);
    return () => { clearInterval(timer); removeEventListener("resize", size); };
  }, []);
  const over = useMemo(() => overlay(base, drafts), [base, drafts]);
  const found = useMemo(() => (mini ? miniView(mini.target, base, over, (id) => records.get(id)?.collection) : null), [mini, base, over]);
  // A collection or view that has only been named has nothing to show yet: what was there stays until it has.
  const last = useRef<MiniView | null>(null);
  const nothing = !!found && found.page.id === "p_mini" && !found.page.components.length;
  const view = nothing && mini && last.current ? last.current : found;
  last.current = mini ? view : null;
  const definition = useMemo(() => (view?.view ? { ...over, views: { ...over.views, [view.view.id]: view.view } } : over), [over, view]);
  if (!mini || !view) return null;
  const { page, missing } = view;
  const scale = width / W;
  const empty = !page.components.some((c) => c.id === "root");
  const skeleton = <div className="mini-blank"><Shim writing /><Shim /><Shim /></div>;
  const open = () => { if (view.real) go({ room: false, page: page.id, record: null, stage: "closed", overlay: null }); };
  const title = page.title ? <span className="mini-name">{page.title}</span> : <span className="shim mini-name-shim" />;
  if (small) return (
    <div className="mini" data-small data-fresh={view.fresh || undefined}>
      <button type="button" className="mini-line" disabled={!view.real} onClick={open}>{title}</button>
      <button type="button" className="egg-icon-button mini-toggle" aria-label="Open the mini window" onClick={() => choose(false)}><Icon name="maximize-2" size={13} /></button>
    </div>
  );
  return (
    <div className="mini" data-fresh={view.fresh || undefined} style={{ width, height: H * scale }}>
      <button type="button" className="mini-shot" disabled={!view.real} aria-label={page.title || "Mini window"} onClick={open}>
        <div className="mini-view" inert style={{ width: W, height: H, transform: `scale(${scale})` }}>
          <EggProvider dark={dark} definition={definition} quiet>
            <div className="panel egg-surface" data-kind={page.kind}>
              <header className="panel-head">{page.title ? <span className="panel-title">{page.title}</span> : <span className="shim mini-title" />}</header>
              <div className="panel-body">
                {empty ? skeleton : (
                  <Boundary key={`${page.id}:${page.components.length}`} fallback={skeleton}>
                    <Surface page={page} components={page.components} data={page.data} address={`mini:${page.id}`} placeholder={(id) => <Shim key={id} id={id} writing={id === missing[0]} />} />
                  </Boundary>
                )}
              </div>
            </div>
          </EggProvider>
        </div>
      </button>
      <button type="button" className="egg-icon-button mini-toggle" aria-label="Minimise" onClick={() => choose(true)}><Icon name="minimize-2" size={13} /></button>
    </div>
  );
}

// For looking at it by hand: __eggMini({ page: "p_orders" }), __eggMini(null).
(window as unknown as { __eggMini?: unknown }).__eggMini = (target: Target | null, hatchling = "h_first") => {
  seen = Date.now();
  setState((s) => ({ mini: target && { hatchling, target }, running: { ...s.running, [hatchling]: target ? "running" : "done" }, acts: { ...s.acts, [hatchling]: { shape: target ? "write" : "done", target, at: Date.now() } } }));
};
// A file as it is written: __eggDraft("pages/p_new.json", '{"id":"p_new","title":"New"').
(window as unknown as { __eggDraft?: unknown }).__eggDraft = (path: string, text: string, hatchling = "h_first") => {
  const drafts = drafted(getState().drafts, hatchling, { type: "tool_start", id: "hand", name: "Write", hint: { path, text } }, getState().definition);
  if (drafts) setState({ drafts });
};

// Layout blocks. A page is a panel in the room, not an endless document: it fits its panel.
import { type ReactNode, startTransition, useEffect, useLayoutEffect, useRef, useState, ViewTransition } from "react";
import { EditText } from "../core/edit-text.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useRevealed } from "../core/reveal.ts";
import { useSurface } from "../core/runtime.ts";

/**
 * The runtime half of the fit check: the renderer measures real height, and if the panel would still overflow
 * on a small window, its lower sections fold into tabs automatically.
 */
function Page(props: BlockProps<{ children: string[] }>) {
  const s = useSurface();
  // A delivered record lets its reader or deck decide where its content breaks.
  if (s.flow) return <div className="egg-page" data-flow="">{props.c.children.map((id) => s.render(id))}</div>;
  return <FitPage {...props} />;
}

function FitPage({ c }: BlockProps<{ children: string[] }>) {
  const s = useSurface();
  const ref = useRef<HTMLDivElement>(null);
  const recordLayout = s.page?.kind === "record";
  const deferred = useRef(false);
  const panelOf = (el: Element) => recordLayout ? el.closest("[data-egg-panel]") : null;
  const covered = (panel: Element | null) => !!panel?.querySelector(":scope > .egg-over");
  const [folds, setFolds] = useState<string[][] | null>(null);
  const [at, setAt] = useState(0);
  // Moving a block inside a row or a column changes heights too, so the whole shape is the key, not the top level.
  const key = [...s.components.values()].map((x) => `${x.id}:${Array.isArray(x.children) ? x.children.join(".") : ""}:${x.ratio ?? ""}`).join(",");
  const [again, setAgain] = useState(0);
  const folded = useRef(false);
  folded.current = folds !== null;
  // Heights are only real while everything is laid out, so a folded page unfolds first and is measured before it is painted.
  const unfold = () => { setFolds(null); setAgain((n) => n + 1); };
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Rebuilding the background folds would unmount an open drawer. Its own reader can still measure its room.
    deferred.current = covered(panelOf(el));
    if (deferred.current) return;
    if (folded.current) return unfold();
    const room = el.clientHeight;
    const items = [...el.querySelectorAll<HTMLElement>(":scope > .egg-page-measure > *")];
    if (!room || !items.length) return;
    const gap = Number.parseFloat(getComputedStyle(el.firstElementChild!).rowGap) || 0;
    // A view squeezed below its least height spills out of its own box: what it needs is the larger of the two.
    // What is inside a view scrolls there and is sized a moment late, so it is left out while reading.
    el.setAttribute("data-measuring", "");
    const heights = items.map((i) => Math.max(i.offsetHeight, i.scrollHeight));
    el.removeAttribute("data-measuring");
    const total = heights.reduce((n, h) => n + h, 0) + gap * (items.length - 1);
    if (total <= room + 2) return;
    const groups: string[][] = [[]];
    let used = 0;
    const budget = room - 34; // the strip of dots takes a row
    heights.forEach((height, i) => {
      const h = height + gap;
      if (used + h > budget && groups.at(-1)!.length) { groups.push([]); used = 0; }
      groups.at(-1)!.push(c.children[i]!);
      used += h;
    });
    if (groups.length > 1) setFolds(groups);
  }, [key, again, recordLayout]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const panel = panelOf(el);
    const remeasure = () => setAgain((n) => n + 1);
    let w = el.clientWidth;
    let h = el.clientHeight;
    const ro = new ResizeObserver(() => {
      if (el.clientWidth === w && el.clientHeight === h) return;
      w = el.clientWidth;
      h = el.clientHeight;
      remeasure();
    });
    ro.observe(el);
    const layers = panel && new MutationObserver(() => { if (deferred.current && !covered(panel)) remeasure(); });
    if (layers && panel) layers.observe(panel, { childList: true });
    return () => { ro.disconnect(); layers?.disconnect(); };
  }, [recordLayout]);
  // A folded page turns one fold per wheel or swipe, like a deck. Something inside that still scrolls takes it first.
  const count = folds?.length ?? 0;
  useEffect(() => {
    const el = ref.current;
    if (!el || count < 2) return;
    let sum = 0;
    let turned = false;
    let idle: ReturnType<typeof setTimeout> | undefined;
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const down = e.deltaY > 0;
      for (let n = e.target as Element | null; n && n !== el; n = n.parentElement) {
        if (n.scrollHeight > n.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(n).overflowY) && (down ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0)) return;
      }
      e.preventDefault();
      // One gesture, trackpad glide included, is one turn: it ends when the wheel rests.
      clearTimeout(idle);
      idle = setTimeout(() => { sum = 0; turned = false; }, 180);
      if (turned) return;
      sum += e.deltaY;
      if (Math.abs(sum) < 30) return;
      turned = true;
      setAt((a) => Math.max(0, Math.min(count - 1, a + (sum > 0 ? 1 : -1))));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { clearTimeout(idle); el.removeEventListener("wheel", wheel); };
  }, [count]);
  // A place search asked for is shown on the fold that holds it.
  const asked = useRevealed();
  useEffect(() => {
    const i = asked && folds ? folds.findIndex((group) => group.some((id) => asked.path.includes(id))) : -1;
    if (i >= 0) setAt(i);
  }, [asked?.n, folds]);
  const current = folds ? folds[Math.min(at, folds.length - 1)]! : c.children;
  return (
    <div className="egg-page" ref={ref} data-folded={folds ? "" : undefined}>
      {/* Everything is laid out once, invisibly, so heights are real. Only the current fold is shown. */}
      <div className="egg-page-measure" aria-hidden={folds ? true : undefined} data-hidden={folds ? "" : undefined}>{c.children.map((id) => <div key={id}>{folds ? null : s.render(id)}{folds && <div style={{ height: 0 }} />}</div>)}</div>
      {folds && <div className="egg-page-fold">{current.map((id) => <div key={id}>{s.render(id)}</div>)}</div>}
      {folds && <div className="egg-dots" role="tablist">{folds.map((_, i) => <button type="button" key={i} role="tab" aria-selected={i === at} aria-label={`${i + 1}`} onClick={() => setAt(i)} onDragEnter={() => setAt(i)} />)}</div>}
    </div>
  );
}

const Stack = ({ ids, className }: { ids: string[]; className: string }) => { const s = useSurface(); return <div className={className}>{ids.map((id) => s.render(id))}</div>; };

function Section({ c }: BlockProps<{ title?: string; children: string[] }>) {
  const s = useSurface();
  return (
    <section className="egg-section">
      {c.title !== undefined && <EditText className="egg-section-title" value={c.title} onCommit={(title) => s.patch(c.id, { title }, "Rename a section")} disabled={!s.editable} />}
      <Stack ids={c.children} className="egg-stack" />
    </section>
  );
}

function Tabs({ c }: BlockProps<{ tabs: { label: string; child: string }[]; look?: "line" | "pills" | "side" }>) {
  const s = useSurface();
  const [at, setAt] = useState(0);
  const asked = useRevealed();
  useEffect(() => { const i = asked ? c.tabs.findIndex((t) => asked.path.includes(t.child)) : -1; if (i >= 0) setAt(i); }, [asked?.n]);
  const tab = c.tabs[Math.min(at, c.tabs.length - 1)];
  const rename = (i: number, label: string) => s.patch(c.id, { tabs: c.tabs.map((t, j) => (j === i ? { ...t, label } : t)) }, "Rename a tab");
  const body = useRef<HTMLDivElement>(null);
  // In a paged record a new tab opens at its first page, in the same transition as the switch.
  const open = (i: number) => startTransition(() => {
    setAt(i);
    body.current?.dispatchEvent(new CustomEvent("egg:show-in-reader", { bubbles: true, cancelable: true, detail: body.current }));
  });
  const side = c.look === "side";
  return (
    <div className="egg-tabs" data-look={c.look ?? "line"}>
      {/* Beside the body, the strip follows a long tab onto each page of a paged record. */}
      <div className="egg-tabs-strip" role="tablist" data-pin={side || undefined}>
        {c.tabs.map((t, i) => (
          <button type="button" key={t.child} role="tab" aria-selected={i === at} className="egg-tab" onClick={() => open(i)}>
            {i === at && s.editable ? <EditText value={t.label} onCommit={(l) => rename(i, l)} /> : t.label}
          </button>
        ))}
      </div>
      {/* React captures the new tab only once it is drawn: a slow frame keeps the old one a moment longer, never a blank. */}
      <div className="egg-tab-body" ref={body}><ViewTransition>{tab && s.render(tab.child)}</ViewTransition></div>
    </div>
  );
}

const START = { equal: 0.5, "wide-left": 0.64, "wide-right": 0.36 } as const;

/** Two panes and a handle between them. Dragging resizes; the share is remembered on this computer, not in the page. */
function Split({ c }: BlockProps<{ left: string; right: string; ratio?: keyof typeof START }>) {
  const s = useSurface();
  const key = `egg.split.${s.address}/${c.id}`;
  const [share, setShare] = useState(() => Number(localStorage.getItem(key)) || START[c.ratio ?? "equal"]);
  const box = useRef<HTMLDivElement>(null);
  const drag = (e: React.PointerEvent) => {
    const el = box.current;
    if (!el) return;
    e.preventDefault();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    let last = share;
    const move = (m: PointerEvent) => { last = Math.min(0.8, Math.max(0.2, (m.clientX - r.left) / r.width)); setShare(last); };
    const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); localStorage.setItem(key, String(last)); };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };
  const nudge = (by: number) => setShare((v) => { const n = Math.min(0.8, Math.max(0.2, v + by)); localStorage.setItem(key, String(n)); return n; });
  return (
    <div className="egg-split" ref={box} style={{ ["--share" as string]: share }}>
      <div className="egg-split-pane">{s.render(c.left)}</div>
      <div className="egg-split-handle" role="separator" aria-orientation="vertical" aria-label="Resize" tabIndex={0} aria-valuenow={Math.round(share * 100)}
        onPointerDown={drag} onDoubleClick={() => { localStorage.removeItem(key); setShare(START[c.ratio ?? "equal"]); }}
        onKeyDown={(e) => { if (e.key === "ArrowLeft") nudge(-0.04); if (e.key === "ArrowRight") nudge(0.04); }} />
      <div className="egg-split-pane">{s.render(c.right)}</div>
    </div>
  );
}

const wrap = (render: (c: any, children: (ids: string[]) => ReactNode) => ReactNode) => ({ c }: BlockProps<any>) => { const s = useSurface(); return <>{render(c, (ids) => ids.map((id) => s.render(id)))}</>; };

registerBlock("Page", Page);
registerBlock("Section", Section);
registerBlock("Tabs", Tabs);
registerBlock("Stack", ({ c }: BlockProps<{ children: string[] }>) => <Stack ids={c.children} className="egg-stack" />);
registerBlock("Columns", wrap((c, kids) => <div className="egg-columns" data-ratio={c.ratio ?? "equal"} style={{ ["--n" as string]: c.children.length }}>{kids(c.children)}</div>));
registerBlock("Grid", wrap((c, kids) => <div className="egg-grid" style={{ ["--n" as string]: c.columns ?? 3 }}>{kids(c.children)}</div>));
registerBlock("Split", Split);

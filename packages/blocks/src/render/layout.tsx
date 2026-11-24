// Layout blocks. A page is a panel in the room, not an endless document: it fits its panel.
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { EditText } from "../core/edit-text.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useSurface } from "../core/runtime.ts";

/**
 * The runtime half of the fit check: the renderer measures real height, and if the panel would still overflow
 * on a small window, its lower sections fold into tabs automatically.
 */
function Page({ c }: BlockProps<{ children: string[] }>) {
  const s = useSurface();
  const ref = useRef<HTMLDivElement>(null);
  const [folds, setFolds] = useState<string[][] | null>(null);
  const [at, setAt] = useState(0);
  const key = c.children.join(",");
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const room = el.clientHeight;
      const items = [...el.querySelectorAll<HTMLElement>(":scope > .egg-page-measure > *")];
      if (!room || !items.length) return;
      const gap = Number.parseFloat(getComputedStyle(el.firstElementChild!).rowGap) || 0;
      const total = items.reduce((n, i) => n + i.offsetHeight, 0) + gap * (items.length - 1);
      if (total <= room + 2) return setFolds(null);
      const groups: string[][] = [[]];
      let used = 0;
      const budget = room - 34; // the strip of dots takes a row
      items.forEach((item, i) => {
        const h = item.offsetHeight + gap;
        if (used + h > budget && groups.at(-1)!.length) { groups.push([]); used = 0; }
        groups.at(-1)!.push(c.children[i]!);
        used += h;
      });
      setFolds(groups.length > 1 ? groups : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [key]);
  const current = folds ? folds[Math.min(at, folds.length - 1)]! : c.children;
  return (
    <div className="egg-page" ref={ref} data-folded={folds ? "" : undefined}>
      {/* Everything is laid out once, invisibly, so heights are real. Only the current fold is shown. */}
      <div className="egg-page-measure" aria-hidden={folds ? true : undefined} data-hidden={folds ? "" : undefined}>{c.children.map((id) => <div key={id}>{folds ? null : s.render(id)}{folds && <div style={{ height: 0 }} />}</div>)}</div>
      {folds && <div className="egg-page-fold">{current.map((id) => <div key={id}>{s.render(id)}</div>)}</div>}
      {folds && <div className="egg-dots" role="tablist">{folds.map((_, i) => <button type="button" key={i} role="tab" aria-selected={i === at} aria-label={`${i + 1}`} onClick={() => setAt(i)} />)}</div>}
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

function Tabs({ c }: BlockProps<{ tabs: { label: string; child: string }[] }>) {
  const s = useSurface();
  const [at, setAt] = useState(0);
  const tab = c.tabs[Math.min(at, c.tabs.length - 1)];
  const rename = (i: number, label: string) => s.patch(c.id, { tabs: c.tabs.map((t, j) => (j === i ? { ...t, label } : t)) }, "Rename a tab");
  return (
    <div className="egg-tabs">
      <div className="egg-tabs-strip" role="tablist">
        {c.tabs.map((t, i) => (
          <button type="button" key={t.child} role="tab" aria-selected={i === at} className="egg-tab" onClick={() => { if (document.startViewTransition) document.startViewTransition(() => setAt(i)); else setAt(i); }}>
            {i === at && s.editable ? <EditText value={t.label} onCommit={(l) => rename(i, l)} /> : t.label}
          </button>
        ))}
      </div>
      <div className="egg-tab-body">{tab && s.render(tab.child)}</div>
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
registerBlock("Split", wrap((c, kids) => <div className="egg-columns" data-ratio={c.ratio ?? "equal"} style={{ ["--n" as string]: 2 }}>{kids([c.left, c.right])}</div>));

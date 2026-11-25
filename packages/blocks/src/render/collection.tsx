// A saved view of a collection. Switching presentation changes only `layout`: the data is untouched,
// and each layout's settings are remembered.
import { type Collection, DATED, type EggRecord, type Field, fieldOf, GROUPABLE, type Layout, LAYOUTS, layoutNeed, runQuery, serialise, type View, viewQuery, visibleFields } from "@egg/schema";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { VIEW_ROWS } from "../defs/index.ts";
import { Icon } from "../core/icon.tsx";
import { layoutOf } from "../core/layouts.ts";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";
import { resolve } from "../core/surface-model.ts";
import { setViewState, useViewState } from "../core/view-state.ts";
import { GroupsChart } from "./layouts/groups-chart.tsx";
import "./layouts/index.ts";

const ICON: Record<Layout, string> = { table: "table", list: "list", cards: "layout-grid", gallery: "image", board: "columns-3", calendar: "calendar", timeline: "gantt-chart", chart: "chart-column" };
const NAME: Record<Layout, string> = { table: "Table", list: "List", cards: "Cards", gallery: "Gallery", board: "Board", calendar: "Calendar", timeline: "Timeline", chart: "Chart" };

/** Fills in a layout's setting from the first field that suits it. */
function settingsFor(layout: Layout, c: Collection): View["layouts"] | null {
  const first = (types: string[]) => visibleFields(c).find((f) => types.includes(f.type))?.id;
  if (layout === "board") { const f = first(GROUPABLE); return f ? { board: { groupBy: f } } : null; }
  if (layout === "calendar") { const f = first(DATED); return f ? { calendar: { date: f } } : null; }
  if (layout === "timeline") { const f = first(DATED); return f ? { timeline: { start: f } } : null; }
  if (layout === "chart") { const f = first(GROUPABLE); return f ? { chart: { kind: "bar", groupBy: f, fn: "count" } } : null; }
  return {};
}

export function ViewBody({ view, collection, address, pinned, rows: size = "medium", offer = [] }: { view: View; collection: Collection; address: string; pinned?: Layout; rows?: keyof typeof VIEW_ROWS; /** The other layouts this view may be switched to. None by default: a view shows one way. */ offer?: readonly Layout[] }) {
  const rt = useEgg();
  const all = rt.useRecords(collection.id);
  const state = useViewState(view.id);
  const [searching, setSearching] = useState(false);
  const [missing, setMissing] = useState<{ layout: Layout; need: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const layout = pinned ?? view.layout;
  useEffect(() => { rt.use(`view:${view.id}`); }, [view.id]);
  useLayoutEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setHeight(Math.floor(e!.contentRect.height)));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const rows: EggRecord[] = useMemo(() => {
    const spec = viewQuery(view, state.search);
    const filter = state.filters.length ? { all: [...(spec.filter ? [spec.filter] : []), ...state.filters] } : spec.filter;
    const result = runQuery({ ...spec, filter }, all, { collection, labelOf: rt.labelOf });
    return result.kind === "rows" ? result.rows : [];
  }, [all, view, state, collection]);
  const fields = (view.fields.length ? view.fields : visibleFields(collection).map((f) => f.id)).map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden);
  const saveView = (patch: Partial<View>, reason: string) => void rt.edit([{ path: `views/${view.id}.json`, content: serialise({ ...view, ...patch }) }], reason).catch((e: Error) => rt.toast(e.message.split("\n")[0]!));
  const change = (next: Layout) => {
    const need = layoutNeed(view, collection, next);
    if (need === "date" || need === "select") return setMissing({ layout: next, need });
    setMissing(null);
    const extra = need === "pick" ? settingsFor(next, collection) : {};
    const apply = () => saveView({ layout: next, layouts: { ...view.layouts, ...extra } }, `Show as ${NAME[next].toLowerCase()}`);
    // Changes inside a panel use the browser's View Transitions. Camera moves do not.
    if (document.startViewTransition) document.startViewTransition(apply); else apply();
  };
  /** The one-click fix when a layout's need is not met: an ordinary definition change. */
  const fix = async () => {
    if (!missing) return;
    const type = missing.need === "date" ? "date" : "select";
    await rt.structure.apply({ action: "add", collection: collection.id, name: type === "date" ? "Date" : "Status", type });
    setMissing(null);
  };
  // Any view can be drawn any way, but only the ways asked for are offered, and the one showing among them.
  const offered = pinned ? [] : LAYOUTS.filter((l) => l === layout || offer.includes(l));
  const switcher = offered.length > 1;
  const Layout = layoutOf(layout);
  const usable = layoutNeed(view, collection, layout) === null;
  return (
    <div className="egg-view" data-egg-collection={collection.id} data-size={size} style={{ ["--rows" as string]: VIEW_ROWS[size] }}>
      {switcher || searching ? (
        <div className="egg-view-bar">
          {switcher && <div className="egg-switcher" role="tablist">{offered.map((l) => <button type="button" key={l} role="tab" aria-selected={l === layout} aria-label={NAME[l]} className="egg-icon-button" aria-pressed={l === layout} onClick={() => change(l)}><Icon name={ICON[l]} size={14} filled={l === layout} /></button>)}</div>}
          {missing && <span className="egg-view-need"><span className="egg-ink-2">{NAME[missing.layout]} needs {missing.need === "date" ? "a date" : "options"}</span><button type="button" className="egg-button" onClick={() => void fix()}>Add</button></span>}
          <span className="egg-view-bar-end">
            {searching && <input className="egg-input egg-view-search" autoFocus value={state.search} onChange={(e) => setViewState(view.id, { search: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") { setViewState(view.id, { search: "" }); setSearching(false); } }} />}
            <button type="button" className="egg-icon-button" aria-label="Search" aria-pressed={searching} onClick={() => { if (searching) setViewState(view.id, { search: "" }); setSearching(!searching); }}><Icon name="search" size={14} /></button>
          </span>
        </div>
      ) : <button type="button" className="egg-icon-button egg-view-search-float" aria-label="Search" onClick={() => setSearching(true)}><Icon name="search" size={14} /></button>}
      <div className="egg-view-body" ref={box} style={{ viewTransitionName: `view-${view.id}` }}>
        {Layout && usable && height > 0 && <Layout view={view} collection={collection} rows={rows} fields={fields} height={height} address={`${address}/view:${view.id}`} saveView={saveView} />}
      </div>
    </div>
  );
}

function CollectionView({ c, pinned }: BlockProps<{ view: string; size?: keyof typeof VIEW_ROWS; offer?: Layout[] }> & { pinned?: Layout }) {
  const rt = useEgg();
  const s = useSurface();
  const view = rt.definition.views[c.view];
  const collection = view && rt.definition.collections[view.collection];
  if (!view || !collection) return null;
  return <ViewBody view={view} collection={collection} address={s.address} pinned={pinned} rows={c.size} offer={c.offer} />;
}

function Chart({ c }: BlockProps<{ data: unknown; kind?: "bar" | "line" | "pie"; label?: string; format?: string; size?: "small" | "medium" | "large" }>) {
  const s = useSurface();
  const groups = resolve<{ key: string | null; label: string; value: number | null }[]>(c.data, s.model) ?? [];
  const rows = { small: 5, medium: 8, large: 11 }[c.size ?? "medium"];
  // The chart takes whatever height its place on the page gives it.
  const fit = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    if (!fit.current) return;
    const ro = new ResizeObserver(([e]) => setHeight(Math.floor(e!.contentRect.height)));
    ro.observe(fit.current);
    return () => ro.disconnect();
  }, []);
  return (
    <div className="egg-chart-block" style={{ ["--rows" as string]: rows }}>
      {c.label && <div className="egg-label">{c.label}</div>}
      <div className="egg-chart-fit" ref={fit}>{height > 0 && <GroupsChart groups={groups} kind={c.kind ?? "bar"} height={height} format={c.format} />}</div>
    </div>
  );
}

registerBlock("CollectionView", CollectionView);
for (const [name, layout] of [["Table", "table"], ["Cards", "cards"], ["Board", "board"], ["Calendar", "calendar"], ["Timeline", "timeline"], ["List", "list"], ["Gallery", "gallery"]] as [string, Layout][]) {
  registerBlock(name, (props: BlockProps<{ view: string; size?: keyof typeof VIEW_ROWS }>) => <CollectionView {...props} pinned={layout} />);
}
registerBlock("Chart", Chart);

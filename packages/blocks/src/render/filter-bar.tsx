// A quiet row over a view: a search box, then one chip per field. A chip at rest shows the field's name; set, it
// shows its value and fills with the accent. One select field of five options or fewer becomes a segmented scope.
// Nothing here is saved: the saved view is the definition.
import { type Collection, type Condition, type DateWindow, type Field, fieldOf } from "@egg/schema";
import { toneOf } from "../core/field-editor.tsx";
import { Icon } from "../core/icon.tsx";
import { Popover } from "../core/popover.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg } from "../core/runtime.ts";
import { setViewState, useViewState } from "../core/view-state.ts";

const WINDOWS: DateWindow[] = ["today", "this-week", "next-7-days", "this-month", "next-30-days", "past", "future"];
const pretty = (w: string) => w.replace(/-/g, " ").replace(/^\w/, (m) => m.toUpperCase());

/** What a set condition reads as on its chip. */
function said(cond: Condition, field: Field, labelOf: (id: string) => string): string {
  if (cond.in) return cond.in.map((id) => field.options?.find((o) => o.id === id)?.name ?? labelOf(String(id))).join(", ");
  if (cond.within) return pretty(cond.within);
  if (cond.is === true) return "Yes";
  if (cond.is === false) return "No";
  if (cond.contains) return cond.contains;
  if (cond.gte !== undefined || cond.lte !== undefined) return `${cond.gte ?? ""}–${cond.lte ?? ""}`;
  return "";
}

function Choices({ field, collection, cond, set }: { field: Field; collection: Collection; cond: Condition | undefined; set: (c: Condition | null) => void }) {
  const rt = useEgg();
  const related = rt.useRecords(field.type === "relation" ? field.to ?? "" : "");
  const picked = (cond?.in ?? []) as string[];
  const toggle = (id: string) => { const next = picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]; set(next.length ? { field: field.id, in: next } : null); };
  if (field.type === "select" || field.type === "multi-select" || field.type === "relation") {
    const items = field.type === "relation" ? related.slice(0, 40).map((r) => ({ id: r.id, label: rt.labelOf(r.id), tone: undefined })) : (field.options ?? []).map((o, i) => ({ id: o.id, label: o.name, tone: toneOf(o, i) }));
    return <div className="egg-pick-list">{items.map((i) => <button type="button" key={i.id} className="egg-menu-item" aria-pressed={picked.includes(i.id)} onClick={() => toggle(i.id)}>{i.tone ? <span className="egg-chip" data-tone={i.tone}>{i.label}</span> : <span>{i.label}</span>}{picked.includes(i.id) && <Icon name="check" size={14} />}</button>)}</div>;
  }
  if (field.type === "date" || field.type === "date-range") {
    return <div className="egg-pick-list">{WINDOWS.map((w) => <button type="button" key={w} className="egg-menu-item" aria-pressed={cond?.within === w} onClick={() => set(cond?.within === w ? null : { field: field.id, within: w })}><span>{pretty(w)}</span>{cond?.within === w && <Icon name="check" size={14} />}</button>)}</div>;
  }
  if (field.type === "checkbox") {
    return <div className="egg-segmented">{[true, false].map((v) => <button type="button" key={String(v)} aria-pressed={cond?.is === v} onClick={() => set(cond?.is === v ? null : { field: field.id, is: v })}>{v ? "Yes" : "No"}</button>)}</div>;
  }
  if (["number", "money", "rating", "progress", "formula"].includes(field.type)) {
    const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
    const apply = (gte: number | undefined, lte: number | undefined) => set(gte === undefined && lte === undefined ? null : { field: field.id, ...(gte !== undefined && { gte }), ...(lte !== undefined && { lte }) });
    return (
      <div className="egg-range egg-filter-range">
        <input className="egg-input" type="number" aria-label="From" autoFocus defaultValue={cond?.gte ?? ""} onChange={(e) => apply(num(e.target.value), cond?.lte as number | undefined)} />
        <Icon name="minus" size={12} />
        <input className="egg-input" type="number" aria-label="To" defaultValue={cond?.lte ?? ""} onChange={(e) => apply(cond?.gte as number | undefined, num(e.target.value))} />
      </div>
    );
  }
  return <input className="egg-input" autoFocus aria-label={field.name} defaultValue={cond?.contains ?? ""} onChange={(e) => set(e.target.value ? { field: field.id, contains: e.target.value } : null)} />;
}

function FilterBar({ c }: BlockProps<{ view: string; fields: string[]; search?: boolean }>) {
  const rt = useEgg();
  const view = rt.definition.views[c.view];
  const collection = view && rt.definition.collections[view.collection];
  const state = useViewState(c.view);
  if (!collection) return null;
  const fields = c.fields.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden);
  const condOf = (f: Field) => state.filters.find((x) => x.field === f.id);
  const set = (f: Field, cond: Condition | null) => setViewState(c.view, { filters: [...state.filters.filter((x) => x.field !== f.id), ...(cond ? [cond] : [])] });
  const any = state.filters.length > 0 || state.search !== "";
  const only = fields.length === 1 ? fields[0]! : null;
  const scope = only?.type === "select" && (only.options?.length ?? 0) > 0 && (only.options?.length ?? 0) <= 5 ? only : null;
  return (
    <div className="egg-filterbar">
      {c.search !== false && (
        <label className="egg-filter-search">
          <Icon name="search" size={14} />
          <input className="egg-input" aria-label="Search" value={state.search} onChange={(e) => setViewState(c.view, { search: e.target.value })} onKeyDown={(e) => { if (e.key === "Escape") setViewState(c.view, { search: "" }); }} />
        </label>
      )}
      {scope ? (
        <div className="egg-segmented" role="tablist" aria-label={scope.name}>
          <button type="button" role="tab" aria-pressed={!condOf(scope)} onClick={() => set(scope, null)}>All</button>
          {scope.options!.map((o) => { const on = condOf(scope)?.in?.length === 1 && condOf(scope)!.in![0] === o.id; return <button type="button" role="tab" key={o.id} aria-pressed={on} onClick={() => set(scope, on ? null : { field: scope.id, in: [o.id] })}>{o.name}</button>; })}
        </div>
      ) : fields.map((f) => {
        const cond = condOf(f);
        return (
          <Popover key={f.id} className="egg-filter-pop" trigger={(open) => (
            <button type="button" className="egg-filter-chip" aria-pressed={!!cond} onClick={open}>
              <span>{f.name}</span>
              {cond && <span className="egg-filter-value">{said(cond, f, rt.labelOf)}</span>}
              <Icon name="chevron-down" size={12} />
            </button>
          )}>
            {() => <Choices field={f} collection={collection} cond={cond} set={(next) => set(f, next)} />}
          </Popover>
        );
      })}
      {any && <button type="button" className="egg-bare egg-filter-clear" onClick={() => setViewState(c.view, { search: "", filters: [] })}>Clear</button>}
    </div>
  );
}

registerBlock("FilterBar", FilterBar);

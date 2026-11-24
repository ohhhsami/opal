// Input flows. The app asks for as little as it can: one line is enough, pick instead of typing,
// and a form step shows at most five fields.
import { type Collection, type Condition, DATE_WINDOWS, type Field, fieldOf, runQuery, viewQuery, visibleFields } from "@egg/schema";
import { useState } from "react";
import { runAction } from "../core/actions.ts";
import { EditText } from "../core/edit-text.tsx";
import { Chip, FieldEditor, PICKS, toneOf } from "../core/field-editor.tsx";
import { Rest } from "../core/field-value.tsx";
import { Icon } from "../core/icon.tsx";
import { Popover } from "../core/popover.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";
import { setViewState, useViewState } from "../core/view-state.ts";

function QuickAdd({ c }: BlockProps<{ collection: string; fields?: string[]; placeholder?: string }>) {
  const rt = useEgg();
  const s = useSurface();
  const [line, setLine] = useState("");
  const [over, setOver] = useState(false);
  const collection = rt.definition.collections[c.collection];
  if (!collection) return null;
  const add = (text: string, data?: Record<string, unknown>) => rt.quickAdd(collection.id, text, c.fields, data).catch((e: Error) => rt.toast(e.message));
  /** Take anything: pasted lines become records, and so does a dropped file or link. */
  const takeFiles = async (files: File[]) => {
    const target = visibleFields(collection).find((f) => f.type === "file" || f.type === "image");
    for (const file of files) { const up = await rt.upload(file); await add(file.name.replace(/\.[^.]+$/, ""), target ? { [target.id]: [up] } : undefined); }
  };
  return (
    <div className="egg-quickadd" data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const files = [...e.dataTransfer.files]; if (files.length) void takeFiles(files); else { const text = e.dataTransfer.getData("text/plain"); if (text) void add(text); } }}>
      <Icon name="plus" size={15} />
      <input className="egg-input" value={line} placeholder={c.placeholder ?? collection.name} data-egg-ref={`${s.address}/block:${c.id}/input`} data-egg-kind="quick-add" data-egg-label={collection.name}
        onChange={(e) => setLine(e.target.value)}
        onPaste={(e) => { const lines = e.clipboardData.getData("text/plain").split(/\r?\n/).map((l) => l.trim()).filter(Boolean); if (lines.length > 1) { e.preventDefault(); void (async () => { for (const l of lines.slice(0, 200)) await add(l); })(); } }}
        onKeyDown={(e) => { if (e.key === "Enter" && line.trim()) { void add(line.trim()); setLine(""); } }} />
    </div>
  );
}

/** One field of a form: its label and a quiet editor. */
function FormField({ field, collection, value, onChange }: { field: Field; collection: Collection; value: unknown; onChange: (v: unknown) => void }) {
  return (
    <label className="egg-prop">
      <span className="egg-label">{field.name}</span>
      {PICKS.includes(field.type) ? (
        <Popover trigger={(open) => <button type="button" className="egg-bare egg-value-rest" onClick={open}><Rest field={field} value={value} /></button>}>
          {(close) => <FieldEditor field={field} value={value} onChange={onChange} onDone={close} collectionId={collection.id} />}
        </Popover>
      ) : <FieldEditor key={String(value === undefined)} field={field} value={value} onChange={onChange} />}
    </label>
  );
}

function useDraft(collection: Collection | undefined) {
  const rt = useEgg();
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const set = (id: string, v: unknown) => setDraft((d) => ({ ...d, [id]: v }));
  const filled = Object.values(draft).some((v) => v !== null && v !== undefined && v !== "");
  const submit = async () => { if (!collection || !filled) return; await rt.ops([{ op: "record.create", collection: collection.id, data: draft }], `Add to ${collection.name}`); setDraft({}); };
  return { draft, set, filled, submit };
}

function Form({ c }: BlockProps<{ collection: string; fields: string[]; more?: string[]; submit?: string }>) {
  const rt = useEgg();
  const s = useSurface();
  const collection = rt.definition.collections[c.collection];
  const { draft, set, filled, submit } = useDraft(collection);
  const [more, setMore] = useState(false);
  if (!collection) return null;
  const list = (ids: string[]) => ids.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden);
  return (
    <form className="egg-form" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      {list(more && c.more ? c.more : c.fields).map((f) => <FormField key={f.id} field={f} collection={collection} value={draft[f.id]} onChange={(v) => set(f.id, v)} />)}
      <div className="egg-form-end">
        {c.more?.length ? <button type="button" className="egg-button" onClick={() => setMore(!more)}>{more ? "Less" : "More"}</button> : <span />}
        <button type="submit" className="egg-button" data-tone="accent" disabled={!filled}><EditText value={c.submit ?? "Add"} onCommit={(v) => s.patch(c.id, { submit: v }, "Rename a button")} disabled={!s.editable} /></button>
      </div>
    </form>
  );
}

function StepFlow({ c }: BlockProps<{ collection: string; steps: { label: string; fields: string[] }[]; submit?: string }>) {
  const rt = useEgg();
  const collection = rt.definition.collections[c.collection];
  const { draft, set, filled, submit } = useDraft(collection);
  const [at, setAt] = useState(0);
  if (!collection) return null;
  const step = c.steps[Math.min(at, c.steps.length - 1)]!;
  const last = at >= c.steps.length - 1;
  return (
    <form className="egg-form" onSubmit={(e) => { e.preventDefault(); if (last) void submit().then(() => setAt(0)); else setAt(at + 1); }}>
      <div className="egg-steps">{c.steps.map((st, i) => <button type="button" key={i} className="egg-step" aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)}><span>{i + 1}</span>{st.label}</button>)}</div>
      {step.fields.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden).map((f) => <FormField key={f.id} field={f} collection={collection} value={draft[f.id]} onChange={(v) => set(f.id, v)} />)}
      <div className="egg-form-end">
        {at > 0 ? <button type="button" className="egg-button" onClick={() => setAt(at - 1)}>Back</button> : <span />}
        <button type="submit" className="egg-button" data-tone="accent" disabled={last && !filled}>{last ? c.submit ?? "Add" : "Next"}</button>
      </div>
    </form>
  );
}

const WINDOWS = ["today", "this-week", "this-month", "next-7-days", "past"];
const pretty = (w: string) => w.replace(/-/g, " ").replace(/^\w/, (m) => m.toUpperCase());

function FilterBar({ c }: BlockProps<{ view: string; fields: string[] }>) {
  const rt = useEgg();
  const view = rt.definition.views[c.view];
  const collection = view && rt.definition.collections[view.collection];
  const state = useViewState(c.view);
  if (!collection) return null;
  const toggle = (cond: Condition) => {
    const same = (x: Condition) => x.field === cond.field && JSON.stringify(x) === JSON.stringify(cond);
    const others = state.filters.filter((x) => x.field !== cond.field);
    setViewState(c.view, { filters: state.filters.some(same) ? others : [...others, cond] });
  };
  const on = (cond: Condition) => state.filters.some((x) => JSON.stringify(x) === JSON.stringify(cond));
  return (
    <div className="egg-filterbar">
      {c.fields.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden).map((f) => (
        <span className="egg-filter" key={f.id}>
          {f.type === "select" || f.type === "multi-select" ? (f.options ?? []).map((o, i) => <button type="button" key={o.id} className="egg-chip egg-chip-button" data-tone={toneOf(o, i)} aria-pressed={on({ field: f.id, is: o.id })} onClick={() => toggle({ field: f.id, is: o.id })}>{o.name}</button>)
            : f.type === "date" || f.type === "date-range" ? WINDOWS.filter((w) => (DATE_WINDOWS as string[]).includes(w)).map((w) => <button type="button" key={w} className="egg-chip egg-chip-button" aria-pressed={on({ field: f.id, within: w })} onClick={() => toggle({ field: f.id, within: w })}>{pretty(w)}</button>)
            : f.type === "checkbox" ? <button type="button" className="egg-chip egg-chip-button" aria-pressed={on({ field: f.id, is: true })} onClick={() => toggle({ field: f.id, is: true })}>{f.name}</button>
            : <input className="egg-input egg-filter-text" placeholder={f.name} onChange={(e) => setViewState(c.view, { filters: [...state.filters.filter((x) => x.field !== f.id), ...(e.target.value ? [{ field: f.id, contains: e.target.value }] : [])] })} />}
        </span>
      ))}
    </div>
  );
}

function BulkEdit({ c }: BlockProps<{ view: string; field: string }>) {
  const rt = useEgg();
  const view = rt.definition.views[c.view];
  const collection = view && rt.definition.collections[view.collection];
  const all = rt.useRecords(view?.collection ?? "");
  const state = useViewState(c.view);
  const [value, setValue] = useState<unknown>(undefined);
  const field = collection && fieldOf(collection, c.field);
  if (!view || !collection || !field) return null;
  const spec = viewQuery(view, state.search);
  const result = runQuery({ ...spec, filter: state.filters.length ? { all: [...(spec.filter ? [spec.filter] : []), ...state.filters] } : spec.filter }, all, { collection, labelOf: rt.labelOf });
  const rows = result.kind === "rows" ? result.rows : [];
  const apply = () => { if (value !== undefined && rows.length) void rt.ops(rows.map((r) => ({ op: "record.update" as const, id: r.id, set: { [field.id]: value } })), `Set ${field.name} on ${rows.length}`); setValue(undefined); };
  return (
    <div className="egg-bulk">
      <span className="egg-label">{field.name}</span>
      {PICKS.includes(field.type)
        ? <Popover trigger={(open) => <button type="button" className="egg-bare egg-value-rest" onClick={open}>{field.type === "select" && typeof value === "string" ? <Chip field={field} id={value} /> : <Rest field={field} value={value} />}</button>}>{(close) => <FieldEditor field={field} value={value} onChange={setValue} onDone={close} collectionId={collection.id} />}</Popover>
        : <FieldEditor field={field} value={value} onChange={setValue} />}
      <button type="button" className="egg-button" disabled={value === undefined || !rows.length} onClick={apply}>Set {rows.length}</button>
    </div>
  );
}

function Button({ c }: BlockProps<{ label: string; action: never; tone?: string }>) {
  const rt = useEgg();
  const s = useSurface();
  return <button type="button" className="egg-button" data-tone={c.tone} onClick={() => runAction(c.action, rt, s)}>{c.label}</button>;
}

registerBlock("QuickAdd", QuickAdd);
registerBlock("Form", Form);
registerBlock("StepFlow", StepFlow);
registerBlock("FilterBar", FilterBar);
registerBlock("BulkEdit", BulkEdit);
registerBlock("Button", Button);

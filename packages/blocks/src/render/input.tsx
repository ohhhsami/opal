// Input flows. The app asks for as little as it can: one line is enough, pick instead of typing,
// and a form step shows at most five fields.
import { type Collection, type Field, fieldOf, runQuery, viewQuery, visibleFields } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { runAction } from "../core/actions.ts";
import { EditText } from "../core/edit-text.tsx";
import { Chip, FieldEditor, PICKS } from "../core/field-editor.tsx";
import { Rest } from "../core/field-value.tsx";
import { Icon } from "../core/icon.tsx";
import { Popover } from "../core/popover.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";
import { useViewState } from "../core/view-state.ts";
import { inlineInput, inputOf } from "../core/field-inputs.tsx";

function QuickAdd({ c }: BlockProps<{ collection: string; fields?: string[]; placeholder?: string }>) {
  const rt = useEgg();
  const s = useSurface();
  const [line, setLine] = useState("");
  const [over, setOver] = useState(false);
  // A picture waiting for the line it goes with, shown as a thumbnail in the bar.
  const [picture, setPicture] = useState<{ file: File; url: string } | null>(null);
  const pick = useRef<HTMLInputElement>(null);
  useEffect(() => () => { if (picture) URL.revokeObjectURL(picture.url); }, [picture]);
  const collection = rt.definition.collections[c.collection];
  if (!collection) return null;
  const visible = visibleFields(collection);
  const image = c.fields?.map((id) => fieldOf(collection, id)).find((f) => f?.type === "image") ?? visible.find((f) => f.type === "image");
  const add = (text: string, data?: Record<string, unknown>) => rt.quickAdd(collection.id, text, c.fields, data).catch((e: Error) => rt.toast(e.message));
  const named = (file: File) => file.name.replace(/\.[^.]+$/, "");
  /** Take anything: pasted lines become records, and so does a dropped file or link. */
  const takeFiles = async (files: File[]) => {
    const target = image ?? visible.find((f) => f.type === "file");
    for (const file of files) { const up = await rt.upload(file); await add(named(file), target ? { [target.id]: [up] } : undefined); }
  };
  const hold = (file: File | undefined) => { if (file?.type.startsWith("image/")) setPicture({ file, url: URL.createObjectURL(file) }); };
  const submit = async () => {
    const text = line.trim() || (picture ? named(picture.file) : "");
    if (!text) return;
    const held = picture;
    setLine("");
    setPicture(null);
    const data = held && image ? { [image.id]: [await rt.upload(held.file)] } : undefined;
    await add(text, data);
  };
  return (
    <div className="egg-quickadd" data-over={over || undefined}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const files = [...e.dataTransfer.files]; if (files.length) void takeFiles(files); else { const text = e.dataTransfer.getData("text/plain"); if (text) void add(text); } }}>
      {picture ? (
        <button type="button" className="egg-quickadd-thumb" aria-label="Remove picture" onClick={() => setPicture(null)}><img src={picture.url} alt="" draggable={false} /></button>
      ) : <Icon name="plus" size={15} />}
      <input className="egg-input" value={line} placeholder={c.placeholder ?? collection.name} data-egg-ref={`${s.address}/block:${c.id}/input`} data-egg-kind="quick-add" data-egg-label={collection.name}
        onChange={(e) => setLine(e.target.value)}
        onPaste={(e) => {
          const file = image && [...e.clipboardData.files].find((f) => f.type.startsWith("image/"));
          if (file) { e.preventDefault(); hold(file); return; }
          const lines = e.clipboardData.getData("text/plain").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
          if (lines.length > 1) { e.preventDefault(); void (async () => { for (const l of lines.slice(0, 200)) await add(l); })(); }
        }}
        onKeyDown={(e) => { if (e.key === "Enter" && (line.trim() || picture)) void submit(); }} />
      {image && !picture && <button type="button" className="egg-icon-button" aria-label={image.name} onClick={() => pick.current?.click()}><Icon name="image" size={15} /></button>}
      {image && <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => { hold(e.target.files?.[0]); e.target.value = ""; }} />}
    </div>
  );
}

/** One field of a form: its label and a quiet editor. */
function FormField({ field, collection, value, onChange }: { field: Field; collection: Collection; value: unknown; onChange: (v: unknown) => void }) {
  const inline = inlineInput(field, value, onChange, inputOf(field, true));
  return (
    <label className="egg-prop" data-input={inputOf(field, true)}>
      <span className="egg-label">{field.name}</span>
      {inline ?? (PICKS.includes(field.type) ? (
        <Popover trigger={(open) => <button type="button" className="egg-bare egg-value-rest" onClick={open}><Rest field={field} value={value} /></button>}>
          {(close) => <FieldEditor field={field} value={value} onChange={onChange} onDone={close} collectionId={collection.id} />}
        </Popover>
      ) : <FieldEditor key={String(value === undefined)} field={field} value={value} onChange={onChange} />)}
    </label>
  );
}

/** Tells whatever holds the form that a record was added: a dialog closes on it. */
const added = (form: HTMLFormElement) => form.dispatchEvent(new CustomEvent("egg:added", { bubbles: true }));

function useDraft(collection: Collection | undefined) {
  const rt = useEgg();
  const [draft, setDraft] = useState<Record<string, unknown>>({});
  const set = (id: string, v: unknown) => setDraft((d) => ({ ...d, [id]: v }));
  const filled = Object.values(draft).some((v) => v !== null && v !== undefined && v !== "");
  const submit = async () => { if (!collection || !filled) return false; await rt.ops([{ op: "record.create", collection: collection.id, data: draft }], `Add to ${collection.name}`); setDraft({}); return true; };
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
    <form className="egg-form" onSubmit={(e) => { e.preventDefault(); const form = e.currentTarget; void submit().then((ok) => { if (ok) added(form); }); }}>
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
    <form className="egg-form" onSubmit={(e) => { e.preventDefault(); if (last) { const form = e.currentTarget; void submit().then((ok) => { if (ok) { setAt(0); added(form); } }); } else setAt(at + 1); }}>
      <div className="egg-steps">{c.steps.map((st, i) => <button type="button" key={i} className="egg-step" aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)}><span>{i + 1}</span>{st.label}</button>)}</div>
      {step.fields.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden).map((f) => <FormField key={f.id} field={f} collection={collection} value={draft[f.id]} onChange={(v) => set(f.id, v)} />)}
      <div className="egg-form-end">
        {at > 0 ? <button type="button" className="egg-button" onClick={() => setAt(at - 1)}>Back</button> : <span />}
        <button type="submit" className="egg-button" data-tone="accent" disabled={last && !filled}>{last ? c.submit ?? "Add" : "Next"}</button>
      </div>
    </form>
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
registerBlock("BulkEdit", BulkEdit);
registerBlock("Button", Button);

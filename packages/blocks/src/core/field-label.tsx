// A field's name, with the same menu wherever the field appears: on a table column, a card, a record or a form.
// Click the name to rename it. Fixing fields is direct: preview first, one undo.
import { type Collection, type Field, FIELD_TYPES, INPUTS_FOR, type View, serialise } from "@egg/schema";
import { useState } from "react";
import { EditText } from "./edit-text.tsx";
import { Icon } from "./icon.tsx";
import { Menu, Popover } from "./popover.tsx";
import { type StructurePreview, useEgg } from "./runtime.ts";

type Pending = { action: Record<string, unknown>; preview: StructurePreview | null; names?: string[]; separator?: string };

const TYPE_NAMES: Record<string, string> = { text: "Text", number: "Number", money: "Money", date: "Date", "date-range": "Date range", select: "Options", "multi-select": "Several options", checkbox: "Checkbox", rating: "Rating", progress: "Progress", person: "Person", url: "Link", email: "Email", phone: "Phone", file: "Files", image: "Images", relation: "Relation", formula: "Formula" };

function Preview({ pending, onChange, onAccept, onCancel }: { pending: Pending; onChange: (p: Pending) => void; onAccept: () => void; onCancel: () => void }) {
  const p = pending.preview;
  const split = pending.action.action === "split";
  return (
    <div className="egg-preview">
      {split && (
        <div className="egg-preview-row">
          {(pending.names ?? []).map((n, i) => <input key={i} className="egg-input" defaultValue={n} onBlur={(e) => onChange({ ...pending, names: pending.names!.map((x, j) => (j === i ? e.target.value || x : x)) })} />)}
          <button type="button" className="egg-icon-button" onClick={() => onChange({ ...pending, names: [...pending.names!, `Part ${pending.names!.length + 1}`] })}><Icon name="plus" size={14} /></button>
        </div>
      )}
      {p && p.rows.length > 0 && (
        <table className="egg-preview-table">
          <thead><tr>{p.columns.before.map((c) => <th key={`b${c}`}>{c}</th>)}<th /><>{p.columns.after.map((c) => <th key={`a${c}`}>{c}</th>)}</></tr></thead>
          <tbody>{p.rows.map((r) => <tr key={r.id} data-attention={r.attention || undefined}>{r.before.map((v, i) => <td key={`b${i}`} className="egg-ink-2">{v}</td>)}<td className="egg-ink-3"><Icon name="chevron-right" size={12} /></td>{r.after.map((v, i) => <td key={`a${i}`}>{v}</td>)}</tr>)}</tbody>
        </table>
      )}
      <div className="egg-preview-row" data-end>
        <button type="button" className="egg-button" onClick={onCancel}>Cancel</button>
        <button type="button" className="egg-button" data-tone="accent" onClick={onAccept}>{p?.summary.split(" ")[0] ?? "Apply"}</button>
      </div>
    </div>
  );
}

const INPUT_NAMES: Record<string, string> = { menu: "List", segmented: "Segments", radio: "Radios", chips: "Chips", stepper: "Stepper", slider: "Slider", switch: "Switch", long: "Long" };
const NUMBERS = ["number", "formula", "rating", "progress"];

/** How a field looks: its unit, its places and how it is entered. None of it touches a record. */
function Look({ field, collection, done }: { field: Field; collection: Collection; done: () => void }) {
  const rt = useEgg();
  const save = (patch: Partial<Field>) => {
    const next = { ...field, ...patch } as Record<string, unknown>;
    for (const k of Object.keys(patch)) if (next[k] === undefined || next[k] === "") delete next[k];
    void rt.edit([{ path: `collections/${collection.id}.json`, content: serialise({ ...collection, fields: collection.fields.map((f) => (f.id === field.id ? next as Field : f)) }) }], `Look of ${field.name}`).catch((e: Error) => rt.toast(e.message.split("\n")[0]!));
  };
  const inputs = INPUTS_FOR[field.type] ?? [];
  return (
    <div className="egg-look" onKeyDown={(e) => { if (e.key === "Enter") done(); }}>
      {NUMBERS.includes(field.type) && <>
        <label className="egg-look-row"><span className="egg-label">Unit</span><input className="egg-input" maxLength={8} defaultValue={field.unit ?? ""} onBlur={(e) => { const unit = e.target.value.trim() || undefined; if (unit !== field.unit) save({ unit }); }} /></label>
        <div className="egg-look-row"><span className="egg-label">Places</span>
          <span className="egg-segmented">{[undefined, 0, 1, 2].map((d) => <button type="button" key={String(d)} aria-pressed={field.decimals === d} onClick={() => save({ decimals: d })}>{d === undefined ? "Auto" : d}</button>)}</span></div>
      </>}
      {inputs.length > 0 && <div className="egg-look-row"><span className="egg-label">Input</span>
        <span className="egg-segmented">{[undefined, ...inputs].map((i) => <button type="button" key={String(i)} aria-pressed={field.input === i} onClick={() => save({ input: i })}>{i ? INPUT_NAMES[i] : "Auto"}</button>)}</span></div>}
    </div>
  );
}

export function FieldLabel({ field, collection, view, className }: { field: Field; collection: Collection; view?: View; className?: string }) {
  const rt = useEgg();
  const [mode, setMode] = useState<"menu" | "type" | "merge" | "preview" | "look">("menu");
  const [pending, setPending] = useState<Pending | null>(null);
  const base = { collection: collection.id, field: field.id };
  const toAction = (p: Pending) => (p.action.action === "split" ? { ...p.action, names: p.names, separator: p.separator ?? " " } : p.action);
  const prepare = async (action: Record<string, unknown>, extra: Partial<Pending> = {}) => {
    const draft: Pending = { action, preview: null, ...extra };
    try {
      const preview = await rt.structure.preview(toAction(draft));
      const withHint = action.action === "split" && preview.suggestion?.separator && !extra.separator ? { ...draft, separator: preview.suggestion.separator } : draft;
      setPending({ ...withHint, preview: withHint === draft ? preview : await rt.structure.preview(toAction(withHint)) });
      setMode("preview");
    } catch (e) { rt.toast((e as Error).message); }
  };
  const rename = (name: string) => { if (name) void rt.structure.apply({ action: "rename", ...base, name }).catch((e: Error) => rt.toast(e.message)); };
  const hide = () => { if (view) void rt.edit([{ path: `views/${view.id}.json`, content: serialise({ ...view, fields: view.fields.filter((f) => f !== field.id) }) }], `Hide ${field.name}`); };
  const pick = (id: string, close: () => void) => {
    if (id === "type") return setMode("type");
    if (id === "merge") return setMode("merge");
    if (id === "look") return setMode("look");
    if (id === "split") return void prepare({ action: "split", ...base }, { names: [`${field.name} 1`, `${field.name} 2`] });
    if (id === "options") return void prepare({ action: "toOptions", ...base });
    if (id === "collection") return void prepare({ action: "toCollection", ...base, name: field.name });
    if (id === "delete") return void prepare({ action: "delete", ...base });
    if (id === "hide") { hide(); close(); }
  };
  const others = collection.fields.filter((f) => !f.hidden && f.id !== field.id && ["text", "person", "email", "phone", "url"].includes(f.type));
  const textual = ["text", "person"].includes(field.type);
  const optional = field.type === "select" || field.type === "multi-select";
  return (
    <span className={`egg-field-label ${className ?? ""}`}>
      <EditText className="egg-label" value={field.name} onCommit={rename} />
      <Popover onClose={() => { setMode("menu"); setPending(null); }} trigger={(open) => <button type="button" className="egg-icon-button egg-field-more" aria-label={field.name} onClick={open}><Icon name="chevron-down" size={12} /></button>}>
        {(close) => mode === "look" ? <Look field={field} collection={collection} done={close} /> : mode === "type" ? (
          <Menu onPick={(type) => void prepare({ action: "changeType", ...base, type })} items={FIELD_TYPES.filter((t) => t !== field.type && t !== "formula").map((t) => ({ id: t, label: TYPE_NAMES[t]! }))} />
        ) : mode === "merge" ? (
          <Menu onPick={(other) => void prepare({ action: "merge", collection: collection.id, fields: [field.id, other], name: field.name, joiner: " " })} items={others.map((f) => ({ id: f.id, label: f.name }))} />
        ) : mode === "preview" && pending ? (
          <Preview pending={pending} onCancel={close}
            onChange={(p) => { setPending(p); void rt.structure.preview(toAction(p)).then((preview) => setPending({ ...p, preview })).catch(() => undefined); }}
            onAccept={() => { void rt.structure.apply(toAction(pending)).catch((e: Error) => rt.toast(e.message)); close(); }} />
        ) : (
          <Menu onPick={(id) => pick(id, close)} items={[
            { id: "type", label: TYPE_NAMES[field.type] ?? field.type, icon: <Icon name="type" size={14} /> },
            NUMBERS.includes(field.type) || INPUTS_FOR[field.type] ? { id: "look", label: "Look", icon: <Icon name="hash" size={14} /> } : null,
            textual ? { id: "split", label: "Split", icon: <Icon name="split" size={14} /> } : null,
            others.length ? { id: "merge", label: "Merge with", icon: <Icon name="merge" size={14} /> } : null,
            textual ? { id: "options", label: "Turn into options", icon: <Icon name="list" size={14} /> } : null,
            optional ? { id: "collection", label: "Turn into a collection", icon: <Icon name="database" size={14} /> } : null,
            view ? { id: "hide", label: "Hide", icon: <Icon name="eye-off" size={14} /> } : null,
            collection.title !== field.id ? { id: "delete", label: "Delete", icon: <Icon name="trash-2" size={14} />, tone: "danger" as const } : null,
          ].filter((x, i, a) => x !== null || (i > 0 && a[i - 1] !== null)).filter(Boolean) as never} />
        )}
      </Popover>
    </span>
  );
}

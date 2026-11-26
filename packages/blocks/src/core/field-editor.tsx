// Editors for a single value, one per field type. Pick, do not type: options, dates, people and relations
// are chosen. Inputs have no box at rest.
import { type Field, type Option, toText } from "@egg/schema";
import { useState } from "react";
import { Icon } from "./icon.tsx";
import { useEgg } from "./runtime.ts";

export type EditorProps = { field: Field; value: unknown; onChange: (value: unknown) => void; onDone?: () => void; autoFocus?: boolean; collectionId?: string };

export const toneOf = (o: Option | undefined, index: number) => o?.tone ?? (["blue", "green", "amber", "violet", "red", "neutral"] as const)[index % 6]!;

export function Chip({ field, id }: { field: Field; id: string }) {
  const i = field.options?.findIndex((o) => o.id === id) ?? -1;
  const o = field.options?.[i];
  return <span className="egg-chip" data-tone={toneOf(o, i)}>{o?.name ?? id}</span>;
}

function PickList({ items, picked, onPick, many, onCreate }: { items: { id: string; label: string; tone?: string }[]; picked: string[]; onPick: (id: string) => void; many?: boolean; onCreate?: (label: string) => void }) {
  const [q, setQ] = useState("");
  const shown = items.filter((i) => i.label.toLowerCase().includes(q.toLowerCase())).slice(0, 40);
  return (
    <div className="egg-pick">
      {(items.length > 7 || onCreate) && <input className="egg-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && q.trim()) { const hit = shown[0]; if (hit) onPick(hit.id); else onCreate?.(q.trim()); setQ(""); } }} />}
      <div className="egg-pick-list">
        {shown.map((i) => (
          <button type="button" key={i.id} className="egg-menu-item" aria-pressed={picked.includes(i.id)} onClick={() => onPick(i.id)}>
            {i.tone ? <span className="egg-chip" data-tone={i.tone}>{i.label}</span> : <span>{i.label}</span>}
            {many && picked.includes(i.id) && <Icon name="check" size={14} />}
          </button>
        ))}
        {onCreate && q.trim() && !shown.some((i) => i.label.toLowerCase() === q.trim().toLowerCase()) && <button type="button" className="egg-menu-item" onClick={() => { onCreate(q.trim()); setQ(""); }}><Icon name="plus" size={14} /><span>{q.trim()}</span></button>}
      </div>
    </div>
  );
}

export function FieldEditor({ field, value, onChange, onDone, autoFocus, collectionId }: EditorProps) {
  const rt = useEgg();
  const related = rt.useRecords(field.type === "relation" ? field.to ?? "" : "");
  const peers = rt.useRecords(field.type === "person" ? collectionId ?? "" : "");
  const keys = (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); (e.target as HTMLElement).blur(); } };
  const text = (type: string, parse: (s: string) => unknown = (s) => s) => (
    <input className="egg-input" type={type} autoFocus={autoFocus} defaultValue={value === null || value === undefined ? "" : String(value)} onKeyDown={keys}
      onBlur={(e) => { const v = e.target.value; if (v !== String(value ?? "")) onChange(v === "" ? null : parse(v)); onDone?.(); }} />
  );
  switch (field.type) {
    case "number": case "money": case "progress": return field.unit ? <span className="egg-affix">{text("number", Number)}<span className="egg-unit">{field.unit}</span></span> : text("number", Number);
    case "date": return text("date");
    case "url": return text("url");
    case "email": return text("email");
    case "phone": return text("tel");
    case "date-range": {
      const v = (value ?? {}) as { start?: string; end?: string };
      return <span className="egg-range"><input className="egg-input" type="date" autoFocus={autoFocus} defaultValue={v.start ?? ""} onChange={(e) => onChange({ start: e.target.value, end: v.end && v.end >= e.target.value ? v.end : e.target.value })} />
        <input className="egg-input" type="date" defaultValue={v.end ?? ""} onChange={(e) => onChange({ start: v.start ?? e.target.value, end: e.target.value })} onBlur={onDone} /></span>;
    }
    case "checkbox": return <input type="checkbox" className="egg-check" checked={value === true} onChange={(e) => { onChange(e.target.checked); onDone?.(); }} />;
    case "rating": return <span className="egg-stars">{Array.from({ length: field.max ?? 5 }, (_, i) => <button type="button" key={i} aria-pressed={Number(value) > i} onClick={() => { onChange(Number(value) === i + 1 ? null : i + 1); onDone?.(); }}><Icon name="star" size={15} filled={Number(value) > i} /></button>)}</span>;
    case "select": return <PickList items={(field.options ?? []).map((o, i) => ({ id: o.id, label: o.name, tone: toneOf(o, i) }))} picked={value ? [String(value)] : []} onPick={(id) => { onChange(id === value ? null : id); onDone?.(); }} />;
    case "multi-select": { const list = Array.isArray(value) ? (value as string[]) : []; return <PickList many items={(field.options ?? []).map((o, i) => ({ id: o.id, label: o.name, tone: toneOf(o, i) }))} picked={list} onPick={(id) => onChange(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])} />; }
    case "relation": { const list = Array.isArray(value) ? (value as string[]) : []; return <PickList many items={related.map((r) => ({ id: r.id, label: rt.labelOf(r.id) }))} picked={list} onPick={(id) => onChange(list.includes(id) ? list.filter((x) => x !== id) : [...list, id])} />; }
    case "person": { const names = [...new Set(peers.map((r) => toText(r.data[field.id])).filter(Boolean))]; return <PickList items={names.map((n) => ({ id: n, label: n }))} picked={value ? [String(value)] : []} onPick={(n) => { onChange(n); onDone?.(); }} onCreate={(n) => { onChange(n); onDone?.(); }} />; }
    case "file": case "image": return <Drop field={field} value={value} onChange={onChange} onDone={onDone} />;
    case "formula": return <span className="egg-ink-2">{toText(value)}</span>;
    default:
      if (field.input === "long") return <textarea className="egg-input egg-long" autoFocus={autoFocus} rows={4} defaultValue={value === null || value === undefined ? "" : String(value)}
        onKeyDown={(e) => { if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) { e.preventDefault(); (e.target as HTMLElement).blur(); } }}
        onBlur={(e) => { const v = e.target.value; if (v !== String(value ?? "")) onChange(v === "" ? null : v); onDone?.(); }} />;
      return text("text");
  }
}

/** Files and images: press to pick, or drop them here. */
function Drop({ field, value, onChange, onDone }: Pick<EditorProps, "field" | "value" | "onChange" | "onDone">) {
  const rt = useEgg();
  const [over, setOver] = useState(false);
  const list = Array.isArray(value) ? (value as { id: string; name: string }[]) : [];
  const take = async (files: File[]) => { if (!files.length) return; const added = await Promise.all(files.map((f) => rt.upload(f))); onChange([...list, ...added]); onDone?.(); };
  return (
    <label className="egg-upload" data-over={over || undefined} aria-label={field.type === "image" ? "Add images" : "Add files"}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take([...e.dataTransfer.files]); }}>
      <Icon name="upload" size={14} />
      <input type="file" hidden multiple accept={field.type === "image" ? "image/*" : undefined} onChange={(e) => void take([...(e.target.files ?? [])])} />
    </label>
  );
}

/** Types whose editor is a list to pick from, shown in a popover instead of in place. */
export const PICKS = ["select", "multi-select", "relation", "person"];

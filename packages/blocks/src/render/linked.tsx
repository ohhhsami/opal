// Under a record: the records that point at it, one tab per collection. A trip shows its bookings and its
// places; picking one opens it, and a line adds one already linked to this record.
import { type Collection, display, type EggRecord, type Field, fieldOf, visibleFields } from "@egg/schema";
import { useState } from "react";
import { useEgg } from "../core/runtime.ts";

const SHOWN = 6;

type Source = { collection: Collection; field: Field };

export function linkedSources(collections: Record<string, Collection>, to: string): Source[] {
  const out: Source[] = [];
  for (const c of Object.values(collections)) for (const f of c.fields) if (!f.hidden && f.type === "relation" && f.to === to && c.id !== to) out.push({ collection: c, field: f });
  return out;
}

const pointsAt = (r: EggRecord, field: string, id: string) => { const v = r.data[field]; return Array.isArray(v) ? v.includes(id) : v === id; };

export function Linked({ record, collection }: { record: EggRecord; collection: Collection }) {
  const rt = useEgg();
  const sources = linkedSources(rt.definition.collections, collection.id);
  const [at, setAt] = useState(0);
  const source = sources[Math.min(at, sources.length - 1)];
  if (!source) return null;
  return (
    <div className="egg-tabs egg-linked">
      {sources.length > 1
        ? <div className="egg-tabs-strip" role="tablist">{sources.map((s, i) => <button type="button" key={`${s.collection.id}:${s.field.id}`} role="tab" aria-selected={s === source} className="egg-tab" onClick={() => setAt(i)}>{s.collection.name}</button>)}</div>
        : <div className="egg-label">{source.collection.name}</div>}
      <Rows key={`${source.collection.id}:${source.field.id}`} source={source} record={record} />
    </div>
  );
}

function Rows({ source, record }: { source: Source; record: EggRecord }) {
  const rt = useEgg();
  const [all, setAll] = useState(false);
  const [line, setLine] = useState("");
  const { collection, field } = source;
  const rows = rt.useRecords(collection.id).filter((r) => !r.deletedAt && pointsAt(r, field.id, record.id));
  const title = fieldOf(collection, collection.title);
  const extra = visibleFields(collection).filter((f) => f.id !== collection.title && f.id !== field.id && ["date", "date-range", "select", "money", "number"].includes(f.type)).slice(0, 2);
  const shown = all ? rows : rows.slice(0, SHOWN);
  const add = async () => {
    const text = line.trim();
    if (!text) return;
    setLine("");
    await rt.quickAdd(collection.id, text, undefined, { [field.id]: [record.id] });
  };
  return (
    <div className="egg-linked-rows">
      {shown.map((r) => (
        <button type="button" key={r.id} className="egg-bare egg-linked-row" onClick={() => rt.open({ record: r.id })}>
          <span className="egg-linked-title">{title ? display(r.data[title.id], title, rt.labelOf) || collection.name : collection.name}</span>
          {extra.map((f) => <span key={f.id} className="egg-linked-meta">{display(r.data[f.id], f, rt.labelOf)}</span>)}
        </button>
      ))}
      {!all && rows.length > SHOWN && <button type="button" className="egg-bare egg-linked-more" onClick={() => setAll(true)}>+{rows.length - SHOWN}</button>}
      <form className="egg-linked-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <input className="egg-linked-input" placeholder={`Add ${collection.name.toLowerCase()}`} value={line} onChange={(e) => setLine(e.target.value)} />
      </form>
    </div>
  );
}

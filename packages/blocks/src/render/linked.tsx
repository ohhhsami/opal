// What belongs to a record, as tables. Every collection linked to it, either way, is a tab: the records that
// point at it, and the records its own relation fields point to. Each tab is a small table edited in place, with a
// line that adds one already linked. A row unfolds its own links under it, so a table holds tables.
import { type Collection, type EggRecord, type Field, fieldOf, newId, visibleFields } from "@egg/schema";
import { Fragment, useState } from "react";
import { FieldValue } from "../core/field-value.tsx";
import { Icon } from "../core/icon.tsx";
import { useEgg } from "../core/runtime.ts";

/** Deeper than this, a row opens as a record instead of unfolding. */
const DEPTH = 3;
const SHOWN = 8;

/** in: records of `collection` whose `field` points at the record. out: records the record's own `field` points to. */
export type Source = { collection: Collection; field: Field; dir: "in" | "out" };

export function linkedSources(collections: Record<string, Collection>, to: string): Source[] {
  const out: Source[] = [];
  const own = collections[to];
  for (const c of Object.values(collections)) for (const f of c.fields) if (!f.hidden && f.type === "relation" && f.to === to && c.id !== to) out.push({ collection: c, field: f, dir: "in" });
  for (const f of own?.fields ?? []) {
    const target = f.type === "relation" && !f.hidden && f.to ? collections[f.to] : undefined;
    // A link both ways is shown once, from the side that points.
    if (target && !out.some((s) => s.collection.id === target.id && s.dir === "in" && target.fields.some((g) => g.id === s.field.id))) out.push({ collection: target, field: f, dir: "out" });
  }
  return out;
}

const pointsAt = (r: EggRecord, field: string, id: string) => { const v = r.data[field]; return Array.isArray(v) ? v.includes(id) : v === id; };
const keyOf = (s: Source) => `${s.dir}:${s.collection.id}:${s.field.id}`;
const nameOf = (s: Source, all: Source[]) => (s.dir === "out" ? s.field.name : all.filter((x) => x.collection.id === s.collection.id).length > 1 ? `${s.collection.name} · ${s.field.name}` : s.collection.name);

/** The few fields worth a column: dates, options and figures first. */
export function columnsFor(collection: Collection, skip: string[], ids?: string[]): Field[] {
  if (ids) return ids.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden && f.id !== collection.title);
  const rank = ["select", "date", "date-range", "money", "number", "formula", "checkbox", "progress", "person", "rating", "multi-select", "text"];
  return visibleFields(collection).filter((f) => f.id !== collection.title && !skip.includes(f.id) && rank.includes(f.type))
    .sort((a, b) => rank.indexOf(a.type) - rank.indexOf(b.type)).slice(0, 4);
}

/** The records a source holds for one record. A hook. */
export function useLinkedRows(source: Source, record: EggRecord): EggRecord[] {
  const rt = useEgg();
  const all = rt.useRecords(source.collection.id).filter((r) => !r.deletedAt);
  if (source.dir === "in") return all.filter((r) => pointsAt(r, source.field.id, record.id));
  const ids = Array.isArray(record.data[source.field.id]) ? (record.data[source.field.id] as string[]) : [];
  const byId = new Map(all.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is EggRecord => !!r);
}

/** Every linked collection of a record as tabs of tables. Nothing when nothing links. */
export function Linked({ record, collection, depth = 0, from }: { record: EggRecord; collection: Collection; depth?: number; from?: string }) {
  const rt = useEgg();
  const sources = linkedSources(rt.definition.collections, collection.id).filter((s) => s.collection.id !== from);
  const [at, setAt] = useState(0);
  const source = sources[Math.min(at, sources.length - 1)];
  if (!source) return null;
  return (
    <div className="egg-tabs egg-linked" data-depth={depth}>
      {sources.length > 1
        ? <div className="egg-tabs-strip" role="tablist">{sources.map((s, i) => <button type="button" key={keyOf(s)} role="tab" aria-selected={s === source} className="egg-tab" onClick={() => setAt(i)}>{nameOf(s, sources)}</button>)}</div>
        : <div className="egg-label">{nameOf(source, sources)}</div>}
      <LinkedRows key={keyOf(source)} source={source} record={record} depth={depth} />
    </div>
  );
}

/** One source's records as a table: the title, a few fields, a way in, and a line to add one. */
export function LinkedRows({ source, record, depth = 0, fields: ids, limit = SHOWN }: { source: Source; record: EggRecord; depth?: number; fields?: string[]; limit?: number }) {
  const rt = useEgg();
  const [all, setAll] = useState(false);
  const [line, setLine] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { collection, field } = source;
  const rows = useLinkedRows(source, record);
  const title = fieldOf(collection, collection.title);
  const cols = columnsFor(collection, source.dir === "in" ? [field.id] : [], ids);
  const deeper = depth + 1 < DEPTH && linkedSources(rt.definition.collections, collection.id).some((s) => s.collection.id !== record.collection);
  const shown = all ? rows : rows.slice(0, limit);
  const add = async () => {
    const text = line.trim();
    if (!text) return;
    setLine("");
    if (source.dir === "in") return rt.quickAdd(collection.id, text, undefined, { [field.id]: [record.id] });
    // The record's own relation points out: make the new one, then point at it.
    const id = newId("r");
    const now = Array.isArray(record.data[field.id]) ? (record.data[field.id] as string[]) : [];
    await rt.ops([{ op: "record.create", collection: collection.id, id, data: title ? { [title.id]: text } : {} }, { op: "record.update", id: record.id, set: { [field.id]: [...now, id] } }], `Add to ${field.name}`);
  };
  const address = `record:${record.id}/linked:${collection.id}`;
  return (
    <div className="egg-mini" style={{ ["--cols" as string]: cols.length }} data-nests={deeper || undefined}>
      {rows.length > 0 && (
        <div className="egg-mini-row egg-mini-head" role="row">
          {deeper && <span />}
          <span className="egg-label">{title?.name ?? collection.name}</span>
          {cols.map((f, i) => <span key={f.id} className="egg-label" data-col={i + 1}>{f.name}</span>)}
          <span />
        </div>
      )}
      <div className="egg-mini-body" data-all={all || undefined}>
        {shown.map((r) => (
          <Fragment key={r.id}>
            <div className="egg-mini-row" role="row" data-open={open === r.id || undefined}>
              {deeper && <button type="button" className="egg-icon-button egg-mini-fold" aria-label={open === r.id ? "Fold" : "Unfold"} aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}><Icon name="chevron-right" size={12} /></button>}
              <span className="egg-mini-title">{title ? <FieldValue field={title} record={r} collection={collection} address={address} /> : collection.name}</span>
              {cols.map((f, i) => <span key={f.id} className="egg-mini-cell" data-col={i + 1}><FieldValue field={f} record={r} collection={collection} address={address} /></span>)}
              <button type="button" className="egg-icon-button egg-mini-open" aria-label="Open" onClick={() => rt.open({ record: r.id })}><Icon name="maximize-2" size={12} /></button>
            </div>
            {open === r.id && <div className="egg-mini-nest"><Linked record={r} collection={collection} depth={depth + 1} from={record.collection} /></div>}
          </Fragment>
        ))}
      </div>
      {!all && rows.length > limit && <button type="button" className="egg-bare egg-linked-more" onClick={() => setAll(true)}>+{rows.length - limit}</button>}
      <form className="egg-linked-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <Icon name="plus" size={13} />
        <input className="egg-linked-input" placeholder={source.dir === "in" ? collection.name : field.name} value={line} onChange={(e) => setLine(e.target.value)} />
      </form>
    </div>
  );
}

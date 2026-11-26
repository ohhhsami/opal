// A record as a page: its title, its fields, then its body. And the field blocks, one per field type,
// each showing a single value of the record in context.
import { type Collection, type EggRecord, type Field, fieldOf, visibleFields } from "@egg/schema";
import { useLayoutEffect, useRef, useState } from "react";
import { FIELD_BLOCK } from "../defs/index.ts";
import { EditText } from "../core/edit-text.tsx";
import { FieldLabel } from "../core/field-label.tsx";
import { FieldValue } from "../core/field-value.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";
import { resolve } from "../core/surface-model.ts";
import { Linked, LinkedRows, type Source } from "./linked.tsx";
import { toneOf } from "../core/field-editor.tsx";
import { Icon } from "../core/icon.tsx";

const PER_COLUMN = 6;

/** How many columns of fields a box this wide holds: one when narrow, two when wide, three when full. */
function useColumns(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(1);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => { const w = e!.contentRect.width; setN(w >= 1040 ? 3 : w >= 600 ? 2 : 1); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, n];
}

export function Properties({ record, collection, fields, address, columns = 1 }: { record: EggRecord; collection: Collection; fields: Field[]; address: string; columns?: number }) {
  return (
    <div className="egg-props" data-columns={columns > 1 ? columns : undefined} style={{ ["--n" as string]: columns }}>
      {fields.map((f) => (
        <div className="egg-prop" key={f.id}>
          <FieldLabel field={f} collection={collection} />
          <FieldValue field={f} record={record} collection={collection} address={address} />
        </div>
      ))}
    </div>
  );
}

/** A record's title, its fields and its body. A record with many fields groups them into tabs. */
export function RecordBody({ record, collection, fieldIds, body = true, address }: { record: EggRecord; collection: Collection; fieldIds?: string[]; body?: boolean; address: string }) {
  const rt = useEgg();
  const [at, setAt] = useState(0);
  const [box, columns] = useColumns();
  const title = fieldOf(collection, collection.title);
  const fields = (fieldIds ? fieldIds.map((id) => fieldOf(collection, id)) : visibleFields(collection)).filter((f): f is Field => !!f && !f.hidden && f.id !== collection.title);
  const per = PER_COLUMN * columns;
  const groups: Field[][] = [];
  for (let i = 0; i < fields.length; i += per) groups.push(fields.slice(i, i + per));
  const notes = typeof record.body === "string" ? record.body : "";
  return (
    <div className="egg-record" ref={box}>
      {title && <FieldValue field={title} record={record} collection={collection} address={address} title />}
      <Properties record={record} collection={collection} fields={groups[Math.min(at, groups.length - 1)] ?? []} address={address} columns={Math.min(columns, Math.max(1, Math.ceil(fields.length / 3)))} />
      {groups.length > 1 && <div className="egg-dots" role="tablist">{groups.map((_, i) => <button type="button" key={i} role="tab" aria-selected={i === at} aria-label={`${i + 1}`} onClick={() => setAt(i)} />)}</div>}
      {body && <EditText className="egg-record-body" multiline value={notes} placeholder="Notes" onCommit={(text) => void rt.ops([{ op: "record.update", id: record.id, set: {}, body: text }])} />}
    </div>
  );
}

/** A whole record: its body, then everything linked to it as tables. */
export function RecordWhole({ record, collection, fieldIds, body = true, address }: { record: EggRecord; collection: Collection; fieldIds?: string[]; body?: boolean; address: string }) {
  return <div className="egg-record-whole"><RecordBody record={record} collection={collection} fieldIds={fieldIds} body={body} address={address} /><Linked record={record} collection={collection} /></div>;
}

function RecordPage({ c }: BlockProps<{ collection: string; fields?: string[]; body?: boolean }>) {
  const rt = useEgg();
  const s = useSurface();
  const collection = rt.definition.collections[c.collection];
  if (!s.record || !collection) return null;
  return <RecordWhole record={s.record} collection={collection} fieldIds={c.fields} body={c.body !== false} address={s.address} />;
}

function RecordPeek({ c }: BlockProps<{ collection: string; record: unknown; fields?: string[] }>) {
  const rt = useEgg();
  const s = useSurface();
  const record = rt.useRecord(resolve<string>(c.record, s.model));
  const collection = rt.definition.collections[c.collection];
  if (!record || !collection) return null;
  return <RecordBody record={record} collection={collection} fieldIds={c.fields ?? visibleFields(collection).slice(0, 5).map((f) => f.id)} body={false} address={s.address} />;
}

function PropertyList({ c }: BlockProps<{ collection: string; fields: string[]; columns?: "1" | "2" | "3" }>) {
  const rt = useEgg();
  const s = useSurface();
  const collection = rt.definition.collections[c.collection];
  if (!s.record || !collection) return null;
  return <Properties record={s.record} collection={collection} fields={c.fields.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden)} address={s.address} columns={Number(c.columns ?? 1)} />;
}

/** One linked collection of the record in context, as a table. The relation may sit on either side. */
function LinkedTable({ c }: BlockProps<{ collection: string; field: string; fields?: string[]; size?: "small" | "medium" | "large" }>) {
  const rt = useEgg();
  const s = useSurface();
  const other = rt.definition.collections[c.collection];
  const own = s.collection;
  if (!s.record || !other || !own) return null;
  const there = fieldOf(other, c.field);
  const here = fieldOf(own, c.field);
  const source: Source | null = there?.type === "relation" && there.to === own.id ? { collection: other, field: there, dir: "in" } : here?.type === "relation" && here.to === other.id ? { collection: other, field: here, dir: "out" } : null;
  if (!source) return null;
  return (
    <div className="egg-linked egg-linked-block" data-size={c.size ?? "medium"}>
      <div className="egg-label">{source.dir === "in" ? other.name : source.field.name}</div>
      <LinkedRows source={source} record={s.record} fields={c.fields} limit={{ small: 4, medium: 6, large: 10 }[c.size ?? "medium"]} />
    </div>
  );
}

/** A select field drawn as the line of its options: the current one filled, the ones before it ticked. */
function StatusPath({ c }: BlockProps<{ field: string }>) {
  const rt = useEgg();
  const s = useSurface();
  const field = s.collection && fieldOf(s.collection, c.field);
  if (!s.record || !field || field.type !== "select") return null;
  const record = s.record;
  const options = field.options ?? [];
  const at = options.findIndex((o) => o.id === record.data[field.id]);
  return (
    <div className="egg-path" role="radiogroup" aria-label={field.name}>
      {options.map((o, i) => (
        <button type="button" role="radio" key={o.id} className="egg-path-step" aria-checked={i === at} data-past={i < at || undefined} data-tone={toneOf(o, i)}
          onClick={() => void rt.ops([{ op: "record.update", id: record.id, set: { [field.id]: o.id } }], `${field.name}: ${o.name}`)}>
          <span className="egg-path-dot">{i < at && <Icon name="check" size={10} />}</span>
          <span>{o.name}</span>
        </button>
      ))}
    </div>
  );
}

function FieldBlock({ c }: BlockProps<{ value: { "@path": string }; label?: string }>) {
  const s = useSurface();
  const field = s.collection && fieldOf(s.collection, c.value["@path"].split("/")[2] ?? "");
  if (!s.record || !s.collection || !field || field.hidden) return null;
  return (
    <div className="egg-prop">
      {c.label !== undefined ? <EditText className="egg-label" value={c.label} onCommit={(label) => s.patch(c.id, { label }, "Rename a label")} disabled={!s.editable} /> : <FieldLabel field={field} collection={s.collection} />}
      <FieldValue field={field} record={s.record} collection={s.collection} address={s.address} />
    </div>
  );
}

registerBlock("RecordPage", RecordPage);
registerBlock("RecordPeek", RecordPeek);
registerBlock("PropertyList", PropertyList);
registerBlock("LinkedTable", LinkedTable);
registerBlock("StatusPath", StatusPath);
for (const name of Object.values(FIELD_BLOCK)) registerBlock(name, FieldBlock);

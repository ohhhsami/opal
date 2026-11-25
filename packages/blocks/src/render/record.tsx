// A record as a page: its title, its fields, then its body. And the field blocks, one per field type,
// each showing a single value of the record in context.
import { type Collection, type EggRecord, type Field, fieldOf, visibleFields } from "@egg/schema";
import { useState } from "react";
import { FIELD_BLOCK } from "../defs/index.ts";
import { EditText } from "../core/edit-text.tsx";
import { FieldLabel } from "../core/field-label.tsx";
import { FieldValue } from "../core/field-value.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { useEgg, useSurface } from "../core/runtime.ts";
import { resolve } from "../core/surface-model.ts";
import { Linked } from "./linked.tsx";

const PER_TAB = 6;

export function Properties({ record, collection, fields, address }: { record: EggRecord; collection: Collection; fields: Field[]; address: string }) {
  return (
    <div className="egg-props">
      {fields.map((f) => (
        <div className="egg-prop" key={f.id}>
          <FieldLabel field={f} collection={collection} />
          <FieldValue field={f} record={record} collection={collection} address={address} />
        </div>
      ))}
    </div>
  );
}

/** A record with many fields groups them into tabs. */
export function RecordBody({ record, collection, fieldIds, body = true, address }: { record: EggRecord; collection: Collection; fieldIds?: string[]; body?: boolean; address: string }) {
  const rt = useEgg();
  const [at, setAt] = useState(0);
  const title = fieldOf(collection, collection.title);
  const fields = (fieldIds ? fieldIds.map((id) => fieldOf(collection, id)) : visibleFields(collection)).filter((f): f is Field => !!f && !f.hidden && f.id !== collection.title);
  const groups: Field[][] = [];
  for (let i = 0; i < fields.length; i += PER_TAB) groups.push(fields.slice(i, i + PER_TAB));
  const notes = typeof record.body === "string" ? record.body : "";
  return (
    <div className="egg-record">
      {title && <FieldValue field={title} record={record} collection={collection} address={address} title />}
      <Properties record={record} collection={collection} fields={groups[Math.min(at, groups.length - 1)] ?? []} address={address} />
      {groups.length > 1 && <div className="egg-dots" role="tablist">{groups.map((_, i) => <button type="button" key={i} role="tab" aria-selected={i === at} aria-label={`${i + 1}`} onClick={() => setAt(i)} />)}</div>}
      {body && <EditText className="egg-record-body" multiline value={notes} onCommit={(text) => void rt.ops([{ op: "record.update", id: record.id, set: {}, body: text }])} />}
    </div>
  );
}

function RecordPage({ c }: BlockProps<{ collection: string; fields?: string[]; body?: boolean }>) {
  const rt = useEgg();
  const s = useSurface();
  const collection = rt.definition.collections[c.collection];
  if (!s.record || !collection) return null;
  return <><RecordBody record={s.record} collection={collection} fieldIds={c.fields} body={c.body !== false} address={s.address} /><Linked record={s.record} collection={collection} /></>;
}

function RecordPeek({ c }: BlockProps<{ collection: string; record: unknown; fields?: string[] }>) {
  const rt = useEgg();
  const s = useSurface();
  const record = rt.useRecord(resolve<string>(c.record, s.model));
  const collection = rt.definition.collections[c.collection];
  if (!record || !collection) return null;
  return <RecordBody record={record} collection={collection} fieldIds={c.fields ?? visibleFields(collection).slice(0, 5).map((f) => f.id)} body={false} address={s.address} />;
}

function PropertyList({ c }: BlockProps<{ collection: string; fields: string[] }>) {
  const rt = useEgg();
  const s = useSurface();
  const collection = rt.definition.collections[c.collection];
  if (!s.record || !collection) return null;
  return <Properties record={s.record} collection={collection} fields={c.fields.map((id) => fieldOf(collection, id)).filter((f): f is Field => !!f && !f.hidden)} address={s.address} />;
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
for (const name of Object.values(FIELD_BLOCK)) registerBlock(name, FieldBlock);

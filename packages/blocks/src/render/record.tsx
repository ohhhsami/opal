// A record as a page: its title, its fields, then its body. And the field blocks, one per field type,
// each showing a single value of the record in context.
import { type Collection, type Component, type Composition, compositionOf, type EggRecord, type Field, fieldOf, isLongText, notesOf, visibleFields, withNotes } from "@egg/schema";
import { useState } from "react";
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
import { Surface } from "../core/surface.tsx";
import { toneAt } from "./deck.tsx";
import { RecordPages } from "./record-pages.tsx";
import { Visual } from "./visual.tsx";

const PER_GROUP = 8;
/** A text field that reads as prose. */
export const isLong = isLongText;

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

/** A long text field as a section of the page: its name above, the text the full width below, edited as a block. */
export function LongField({ record, collection, field, address, label, paged }: { record: EggRecord; collection: Collection; field: Field; address: string; label?: React.ReactNode; paged?: boolean }) {
  return (
    <section className="egg-long-field">
      {label ?? <FieldLabel field={field} collection={collection} />}
      <FieldValue field={{ ...field, input: "long" }} record={record} collection={collection} address={address} wrapAcrossPages={paged} />
    </section>
  );
}

/** A record as a page: its title, its short fields as one list, its long text as sections, then its body. */
export function RecordBody({ record, collection, fieldIds, body = true, address, paged }: { record: EggRecord; collection: Collection; fieldIds?: string[]; body?: boolean; address: string; paged?: boolean }) {
  const rt = useEgg();
  const [at, setAt] = useState(0);
  const title = fieldOf(collection, collection.title);
  const design = compositionOf(record.body);
  const fields = (fieldIds ? fieldIds.map((id) => fieldOf(collection, id)) : visibleFields(collection)).filter((f): f is Field => !!f && !f.hidden && f.id !== collection.title);
  const long = fields.filter((f) => isLong(f, record.data[f.id]));
  // A delivered record's design replaces its long text, which stays in the data as the source.
  const short = fields.filter((f) => !long.includes(f));
  const groups: Field[][] = [];
  for (let i = 0; i < short.length; i += PER_GROUP) groups.push(short.slice(i, i + PER_GROUP));
  const notes = notesOf(record.body);
  const saveNotes = (text: string) => void rt.ops([{ op: "record.update", id: record.id, set: {}, body: withNotes(record.body, text) }]);
  const group = Math.min(at, groups.length - 1);
  const props = short.length > 0 && <Properties record={record} collection={collection} fields={groups[group] ?? []} address={address} />;
  const titleValue = title && <FieldValue field={title} record={record} collection={collection} address={address} title />;
  if (body && design?.format === "presentation") {
    const tone = toneAt(0);
    const cover = (
      <div className="egg-slide egg-cover-slide" data-tone={tone} data-art>
        <div className="egg-slide-face">
          <div className="egg-cover">{titleValue}{props}<span className="egg-cover-hint" aria-hidden><Icon name="chevron-down" size={18} /></span></div>
          <Visual kind="mesh" tone={tone} icon={collection.icon} />
        </div>
      </div>
    );
    return <div className="egg-record" data-format="presentation"><Delivered record={record} collection={collection} design={design} address={address} cover={cover} /></div>;
  }
  return (
    <div className="egg-record" data-format={body ? design?.format : undefined}>
      {titleValue}
      {groups.length <= 1 ? props : (
        <div className="egg-record-properties">
          {props}
          <div className="egg-dots" role="tablist" aria-label="Property groups">
            {groups.map((_, i) => <button type="button" key={i} role="tab" aria-selected={i === group} aria-label={`${i + 1}`} onClick={() => setAt(i)} />)}
          </div>
        </div>
      )}
      {design && body
        ? <Delivered record={record} collection={collection} design={design} address={address} paged={paged} />
        : long.map((f) => <LongField key={f.id} record={record} collection={collection} field={f} address={address} paged={paged} />)}
      {body && <EditText className="egg-record-body" multiline value={notes} placeholder="Notes" onCommit={saveNotes} />}
    </div>
  );
}

/** The design a hatchling made for a delivered record, drawn with Egg's blocks and edited in place into the record's body. */
function Delivered({ record, collection, design, address, cover, paged }: { record: EggRecord; collection: Collection; design: Composition; address: string; cover?: React.ReactNode; paged?: boolean }) {
  const rt = useEgg();
  const save = (components: Component[], reason: string) => void rt.ops([{ op: "record.update", id: record.id, set: {}, body: { ...design, components } }], reason);
  const flows = paged || design.format !== "action";
  return (
    <div className="egg-composed" data-format={design.format}>
      <Surface page={null} components={design.components as Component[]} data={{}} address={`${address}/design`} record={record} collection={collection} editable onChange={save}
        flow={flows} deck={design.format === "presentation" ? { fill: true, cover } : undefined} />
    </div>
  );
}

/** A whole record: its body, then everything linked to it as tables. */
export function RecordWhole({ record, collection, fieldIds, body = true, address }: { record: EggRecord; collection: Collection; fieldIds?: string[]; body?: boolean; address: string }) {
  const presents = body && compositionOf(record.body)?.format === "presentation";
  const paged = body && !presents;
  const contents = (
    <>
      <RecordBody key={record.id} record={record} collection={collection} fieldIds={fieldIds} body={body} address={address} paged={paged} />
      {!presents && <Linked record={record} collection={collection} />}
    </>
  );
  return (
    <div className="egg-record-whole" data-format={presents ? "presentation" : undefined} data-pageable={paged || undefined}>
      {paged ? <RecordPages key={record.id}>{contents}</RecordPages> : contents}
    </div>
  );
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
  const label = c.label !== undefined ? <EditText className="egg-label" value={c.label} onCommit={(label) => s.patch(c.id, { label }, "Rename a label")} disabled={!s.editable} /> : <FieldLabel field={field} collection={s.collection} />;
  if (isLong(field, s.record.data[field.id])) return <LongField record={s.record} collection={s.collection} field={field} address={s.address} label={label} />;
  return (
    <div className="egg-prop">
      {label}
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

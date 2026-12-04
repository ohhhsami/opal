// One value of one record. At rest it is plain text. Its edit affordance appears on hover and focus.
// Click to edit in place: no edit mode and no save button.
import { coerce, type Collection, display, type EggRecord, type Field, toText, valueOf } from "@egg/schema";
import { useState } from "react";
import { Addr } from "./addr.tsx";
import { Chip, FieldEditor, PICKS } from "./field-editor.tsx";
import { inlineInput, inputOf } from "./field-inputs.tsx";
import { Icon } from "./icon.tsx";
import { Popover } from "./popover.tsx";
import { useEgg } from "./runtime.ts";

export function Rest({ field, value }: { field: Field; value: unknown }) {
  const rt = useEgg();
  if (value === null || value === undefined || value === "" || (Array.isArray(value) && !value.length)) return <span className="egg-empty-value" />;
  switch (field.type) {
    case "select": return <Chip field={field} id={String(value)} />;
    case "multi-select": return <span className="egg-chips">{(value as string[]).map((id) => <Chip key={id} field={field} id={id} />)}</span>;
    case "checkbox": return <span className="egg-check-rest" data-on={value === true || undefined}>{value === true && <Icon name="check" size={12} />}</span>;
    case "rating": return <span className="egg-stars" data-rest>{Array.from({ length: field.max ?? 5 }, (_, i) => <span key={i} aria-pressed={Number(value) > i}><Icon name="star" size={13} filled={Number(value) > i} /></span>)}</span>;
    case "progress": return <span className="egg-progress"><span style={{ width: `${Math.max(0, Math.min(100, Number(value)))}%` }} /></span>;
    case "relation": return <span className="egg-chips">{(value as string[]).map((id) => <button type="button" key={id} className="egg-link" onClick={(e) => { e.stopPropagation(); rt.open({ record: id }); }}>{rt.labelOf(id)}</button>)}</span>;
    case "url": return <a className="egg-link" href={String(value)} target="_blank" rel="noreferrer noopener" onClick={(e) => e.stopPropagation()}>{String(value).replace(/^https?:\/\/(www\.)?/, "")}</a>;
    case "image": return <span className="egg-thumbs">{(value as { id: string; name: string }[]).map((f) => <img key={f.id} src={rt.fileUrl(f.id)} alt={f.name} />)}</span>;
    case "file": return <span className="egg-chips">{(value as { id: string; name: string }[]).map((f) => <a key={f.id} className="egg-link" href={rt.fileUrl(f.id)} target="_blank" rel="noreferrer">{f.name}</a>)}</span>;
    case "money": case "number": return <span className="egg-num">{display(value, field)}</span>;
    default: return <span data-long={field.input === "long" || undefined}>{display(value, field, rt.labelOf)}</span>;
  }
}

type Props = { field: Field; record: EggRecord; collection: Collection; address: string; title?: boolean; wrapAcrossPages?: boolean };

export function FieldValue({ field, record, collection, address, title, wrapAcrossPages }: Props) {
  const rt = useEgg();
  const [editing, setEditing] = useState(false);
  const raw = record.data[field.id];
  const coerced = coerce(raw, field);
  const value = field.type === "formula" ? valueOf(record, field, collection) : coerced.value;
  const save = (v: unknown) => void rt.ops([{ op: "record.update", id: record.id, set: { [field.id]: v } }]);
  const addr = `${address}/record:${record.id}/field:${field.id}`;
  const readOnly = field.type === "formula";
  const cls = `egg-value${title ? " egg-value-title" : ""}`;
  // A value that could not convert is kept as it was and marked. Nothing is dropped.
  const mark = coerced.attention ? <span className="egg-attention" title="" /> : null;

  // A field whose input is drawn in place is edited where it stands, with no popover.
  const inline = !readOnly && !coerced.attention ? inlineInput(field, value, save, inputOf(field, false)) : null;
  if (inline) return <Addr addr={addr} kind="field" label={field.name} why={field.why} className={`${cls} egg-value-inline`}>{inline}</Addr>;
  if (readOnly) return <Addr addr={addr} kind="field" label={field.name} why={field.why} className={cls}><Rest field={field} value={value} /></Addr>;
  if (field.type === "checkbox") {
    return <Addr addr={addr} kind="field" label={field.name} why={field.why} className={cls}><button type="button" className="egg-bare" onClick={() => save(value !== true)}><Rest field={field} value={value === true ? true : false} /></button></Addr>;
  }
  if (field.type === "rating") return <Addr addr={addr} kind="field" label={field.name} why={field.why} className={cls}><FieldEditor field={field} value={value} onChange={save} /></Addr>;
  if (PICKS.includes(field.type) || field.type === "file" || field.type === "image") {
    return (
      <Addr addr={addr} kind="field" label={field.name} why={field.why} className={cls}>
        <Popover trigger={(open) => <button type="button" className="egg-bare egg-value-rest" onClick={open}>{coerced.attention ? <span>{toText(raw)}</span> : <Rest field={field} value={value} />}{mark}</button>}>
          {(close) => field.type === "file" || field.type === "image"
            ? <div className="egg-pad"><Rest field={field} value={value} /><FieldEditor field={field} value={value} onChange={save} onDone={close} /></div>
            : <FieldEditor field={field} value={value} onChange={save} onDone={close} collectionId={collection.id} />}
        </Popover>
      </Addr>
    );
  }
  const resting = <>{coerced.attention ? <span>{toText(raw)}</span> : <Rest field={field} value={value} />}{mark}</>;
  return (
    <Addr addr={addr} kind="field" label={field.name} why={field.why} className={cls}>
      {editing
        ? <FieldEditor field={field} value={coerced.attention ? toText(raw) : value} onChange={save} onDone={() => setEditing(false)} autoFocus />
        // Chrome treats a native button as one piece, even if its text takes more than a page.
        : wrapAcrossPages ? <div className="egg-bare egg-value-rest" role="button" tabIndex={0} onClick={() => setEditing(true)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setEditing(true); } }}>{resting}</div>
          : <button type="button" className="egg-bare egg-value-rest" onClick={() => setEditing(true)}>{resting}</button>}
    </Addr>
  );
}

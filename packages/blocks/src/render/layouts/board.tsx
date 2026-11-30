// The board layout: one column per value of the grouping field, in the field's own order, and a column for
// records with no value. Dragging a card to another column sets the field.
import { type Collection, type EggRecord, type Field, fieldOf, groupKeys, groupLabel, GROUPABLE, valueOf } from "@egg/schema";
import { DragDropProvider, DragOverlay, useDraggable, useDroppable } from "@dnd-kit/react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef } from "react";
import { Addr } from "../../core/addr.tsx";
import { Chip } from "../../core/field-editor.tsx";
import { Rest } from "../../core/field-value.tsx";
import { type LayoutProps, useEgg } from "../../core/runtime.ts";
import { AddLine } from "./add.tsx";
import { onKeyOpen, restFields, titleField, titleOf } from "./shared.tsx";

const GAP = 8;
const PAD = 10;
const TITLE = 24;
const LINE = 24;

type Column = { key: string | null; label: string; records: EggRecord[] };
type DragData = { record: string; from: string | null };

/** The columns a field gives, before any record is placed: defined values first, so empty ones can be dropped on. */
function keysOf(field: Field, targets: EggRecord[]): string[] {
  if (field.type === "select" || field.type === "multi-select") return (field.options ?? []).map((o) => o.id);
  if (field.type === "checkbox") return ["false", "true"];
  if (field.type === "relation" && targets.length <= 24) return targets.map((r) => r.id);
  return [];
}

function columnsOf(field: Field, rows: EggRecord[], collection: Collection, targets: EggRecord[], labelOf: (id: string) => string): Column[] {
  const buckets = new Map<string | null, EggRecord[]>(keysOf(field, targets).map((k) => [k, []]));
  const empty: EggRecord[] = [];
  for (const r of rows) {
    for (const raw of groupKeys(r, field, collection)) {
      const key = raw === null && field.type === "checkbox" ? "false" : raw;
      if (key === null) empty.push(r);
      else buckets.set(key, [...(buckets.get(key) ?? []), r]);
    }
  }
  const columns = [...buckets].map(([key, records]) => ({ key, label: groupLabel(key, field, { collection, labelOf }), records }));
  if (field.type === "person") columns.sort((a, b) => a.label.localeCompare(b.label));
  // Records with no value get a column of their own, only while there are any.
  return field.type === "checkbox" || !empty.length ? columns : [...columns, { key: null, label: "Empty", records: empty }];
}

/** The field's new value when a card leaves one column for another. Lists swap the one entry and keep the rest. */
function valueAfter(field: Field, record: EggRecord, from: string | null, to: string | null): unknown {
  if (field.type === "checkbox") return to === "true";
  if (field.type === "multi-select" || field.type === "relation") {
    const list = Array.isArray(record.data[field.id]) ? (record.data[field.id] as string[]) : [];
    const kept = list.filter((x) => x !== from && x !== to);
    return to === null ? kept : [...kept, to];
  }
  return to;
}

const BLANK = { data: {} } as EggRecord;

type FaceProps = { record: EggRecord; collection: Collection; title: Field; shown: Field[] };

function Face({ record, collection, title, shown }: FaceProps) {
  const rt = useEgg();
  return (
    <div className="egg-card-text">
      <div className="egg-card-title">{titleOf(record, collection, rt.labelOf, title)}</div>
      {shown.map((f) => <div key={f.id} className="egg-card-line"><Rest field={f} value={valueOf(record, f, collection)} /></div>)}
    </div>
  );
}

function BoardCard({ id, from, address, top, height, ...face }: FaceProps & { id: string; from: string | null; address: string; top: number; height: number }) {
  const rt = useEgg();
  const { record, collection, title } = face;
  const { ref, isDragSource } = useDraggable<DragData>({ id, data: { record: record.id, from } });
  const open = () => rt.open({ record: record.id });
  return (
    <div ref={ref} className="egg-board-slot" style={{ height, transform: `translateY(${top}px)` }} data-dragging={isDragSource || undefined}>
      <Addr addr={`${address}/record:${record.id}`} kind="record" label={titleOf(record, collection, rt.labelOf, title)} className="egg-card">
        <div className="egg-card-hit" role="button" tabIndex={0} onClick={open} onKeyDown={onKeyOpen(open)}><Face {...face} /></div>
      </Addr>
    </div>
  );
}

function BoardColumn({ index, column, field, cardHeight, address, collection, title, shown }: Omit<FaceProps, "record"> & { index: number; column: Column; field: Field; cardHeight: number; address: string }) {
  "use no memo";
  const scroll = useRef<HTMLDivElement>(null);
  const { ref, isDropTarget } = useDroppable({ id: `column:${index}`, data: { key: column.key } });
  const virtualizer = useVirtualizer({ count: column.records.length, getScrollElement: () => scroll.current, estimateSize: () => cardHeight + GAP, getItemKey: (i) => column.records[i]!.id, overscan: 4 });
  return (
    <div ref={ref} className="egg-board-column" data-drop={isDropTarget || undefined} data-empty={!column.records.length || undefined}>
      <div className="egg-board-head">
        {column.key !== null && (field.type === "select" || field.type === "multi-select") ? <Chip field={field} id={column.key} /> : <span className="egg-chip">{column.label}</span>}
        <span className="egg-ink-3 egg-num">{column.records.length}</span>
      </div>
      <div className="egg-board-cards" ref={scroll}>
        <div style={{ height: Math.max(0, virtualizer.getTotalSize() - GAP), position: "relative" }}>
          {virtualizer.getVirtualItems().map((item) => {
            const record = column.records[item.index]!;
            return <BoardCard key={record.id} id={`${index}:${record.id}`} from={column.key} record={record} address={address} top={item.start} height={cardHeight} collection={collection} title={title} shown={shown} />;
          })}
        </div>
        {/* Each column takes a new card with its own value, right under its last one. */}
        <AddLine collection={collection} data={column.key === null ? undefined : { [field.id]: valueAfter(field, BLANK, null, column.key) }} className="egg-board-add" />
      </div>
    </div>
  );
}

export function Board({ view, collection, rows, fields, height, address }: LayoutProps) {
  const rt = useEgg();
  const chosen = view.layouts.board?.groupBy;
  const field = (chosen ? fieldOf(collection, chosen) : undefined) ?? collection.fields.find((f) => !f.hidden && GROUPABLE.includes(f.type));
  const targets = rt.useRecords(field?.type === "relation" ? field.to ?? "" : "");
  const columns = useMemo(() => (field ? columnsOf(field, rows, collection, targets, rt.labelOf) : []), [field, rows, collection, targets]);
  const title = titleField(collection);
  const shown = restFields(fields, title, 2, field?.id);
  const cardHeight = PAD * 2 + TITLE + shown.length * LINE;
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  if (!field) return <div className="egg-board" style={{ height }} />;

  const drop = (data: DragData, to: string | null) => {
    const record = byId.get(data.record);
    if (!record || data.from === to) return;
    rt.use("board:move");
    void rt.ops([{ op: "record.update", id: record.id, set: { [field.id]: valueAfter(field, record, data.from, to) } }]);
  };

  return (
    <DragDropProvider onDragEnd={(event) => {
      const { source, target } = event.operation;
      if (event.canceled || !source || !target) return;
      drop(source.data as DragData, (target.data as { key: string | null }).key);
    }}>
      <div className="egg-board" style={{ height }}>
        {columns.map((column, i) => <BoardColumn key={column.key ?? ""} index={i} column={column} field={field} cardHeight={cardHeight} address={address} collection={collection} title={title} shown={shown} />)}
      </div>
      <DragOverlay dropAnimation={null}>
        {(source) => {
          const record = byId.get((source.data as DragData).record);
          return record ? <div className="egg-card egg-board-lifted"><Face record={record} collection={collection} title={title} shown={shown} /></div> : null;
        }}
      </DragOverlay>
    </DragDropProvider>
  );
}

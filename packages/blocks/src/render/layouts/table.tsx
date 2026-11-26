// The table layout: rows and columns, edited in place. TanStack Table owns the column model and widths;
// TanStack Virtual draws only the rows on screen. Lines separate rows. There are no cell boxes.
import { aggregate, display, type EggRecord, type Field, type View } from "@egg/schema";
import { type ColumnDef, columnResizingFeature, columnSizingFeature, tableFeatures, useTable } from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Addr } from "../../core/addr.tsx";
import { FieldLabel } from "../../core/field-label.tsx";
import { FieldValue } from "../../core/field-value.tsx";
import { Icon } from "../../core/icon.tsx";
import { type LayoutProps, useEgg } from "../../core/runtime.ts";
import { titleField, titleOf, useBox } from "./shared.tsx";
import { Linked, linkedSources } from "../linked.tsx";

const features = tableFeatures({ columnSizingFeature, columnResizingFeature });
type Column = ColumnDef<typeof features, EggRecord, unknown>;

const WIDTH: Partial<Record<Field["type"], number>> = {
  checkbox: 84, number: 110, money: 120, rating: 124, progress: 148, date: 124, "date-range": 208, select: 140, "multi-select": 188,
  relation: 188, person: 140, url: 180, email: 200, phone: 140, file: 140, image: 120, formula: 120,
};
const FN: Record<string, string> = { count: "Count", sum: "Sum", avg: "Average", min: "Min", max: "Max" };

/** Click cycles a column through ascending, descending and unsorted. With shift it joins the existing sort. */
function nextSort(view: View, field: string, add: boolean): NonNullable<View["sort"]> {
  const current = view.sort ?? [];
  const mine = current.find((s) => s.field === field);
  const rest = add ? current.filter((s) => s.field !== field) : [];
  if (!mine) return [...rest, { field, dir: "asc" }];
  return mine.dir === "asc" ? [...rest, { field, dir: "desc" }] : rest;
}

export function Table({ view, collection, rows, fields, height, address, saveView }: LayoutProps) {
  "use no memo";
  const rt = useEgg();
  const [scroll, box] = useBox<HTMLDivElement>();
  const title = titleField(collection);
  const ordered = useMemo(() => [...fields.filter((f) => f.id === title.id), ...fields.filter((f) => f.id !== title.id)], [fields, title.id]);
  const byId = useMemo(() => new Map(ordered.map((f) => [f.id, f])), [ordered]);
  // Columns start at a width that suits their type, scaled down together so the table fits its panel.
  const natural = ordered.map((f, i) => (i === 0 ? 240 : WIDTH[f.type] ?? 180));
  const total = natural.reduce((a, b) => a + b, 0);
  const fit = box.width > 0 && total > box.width ? Math.max(0.55, box.width / total) : 1;
  const columns = useMemo<Column[]>(() => ordered.map((f, i) => ({
    id: f.id,
    accessorFn: (r: EggRecord) => r.data[f.id],
    size: Math.max(72, Math.floor(natural[i]! * fit)),
    minSize: 64,
    cell: ({ row }) => <FieldValue field={f} record={row.original} collection={collection} address={address} title={f.id === title.id} />,
  })), [ordered, collection, address, title.id, fit]);
  const table = useTable({ features, columns, data: rows, getRowId: (r) => r.id, columnResizeMode: "onChange" });

  const model = table.getRowModel().rows;
  const rowHeight = box.row + 6;
  const headHeight = box.row + 2;
  // A row whose collection has links unfolds them under it, one row at a time: a table inside the table.
  const nests = linkedSources(rt.definition.collections, collection.id).length > 0;
  const [open, setOpen] = useState<string | null>(null);
  const virtualizer = useVirtualizer({
    count: model.length,
    getScrollElement: () => scroll.current,
    estimateSize: (i) => rowHeight + (model[i]?.id === open ? 260 : 0),
    getItemKey: (i) => model[i]!.id,
    scrollMargin: headHeight,
    overscan: 8,
  });
  useLayoutEffect(() => virtualizer.measure(), [rowHeight, open]);

  // The click that ends a column drag is not a request to sort.
  const resizing = useRef(false);
  const resize = (start: (e: unknown) => void) => (e: unknown) => {
    resizing.current = true;
    const done = () => { setTimeout(() => { resizing.current = false; }, 0); window.removeEventListener("mouseup", done); window.removeEventListener("touchend", done); };
    window.addEventListener("mouseup", done);
    window.addEventListener("touchend", done);
    start(e);
  };
  const sortOf = (id: string) => view.sort?.find((s) => s.field === id)?.dir;
  const sort = (id: string, add: boolean) => { rt.use("table:sort"); saveView({ sort: nextSort(view, id, add) }, "Sort"); };
  const summary = Object.entries(view.summary ?? {}).filter(([id]) => byId.has(id));
  const width = table.getTotalSize();
  const headers = table.getHeaderGroups()[0]?.headers ?? [];

  return (
    <div className="egg-table" ref={scroll} style={{ height }} role="table" aria-rowcount={model.length}>
      <div className="egg-table-inner" style={{ width }}>
        <div className="egg-thead" role="row" style={{ height: headHeight }}>
          {headers.map((header, i) => {
            const field = byId.get(header.column.id)!;
            const dir = sortOf(field.id);
            return (
              <div key={header.id} className="egg-th" role="columnheader" data-first={i === 0 || undefined} aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined} style={{ width: header.getSize() }}
                onClick={(e) => { if (!resizing.current && !(e.target as HTMLElement).closest(".egg-field-label, .egg-col-resize")) sort(field.id, e.shiftKey); }}>
                <FieldLabel field={field} collection={collection} view={view} />
                <button type="button" className="egg-icon-button egg-th-sort" data-on={dir} aria-label="Sort" onClick={(e) => { e.stopPropagation(); sort(field.id, e.shiftKey); }}>
                  <Icon name={dir === "asc" ? "arrow-up" : dir === "desc" ? "arrow-down" : "arrow-up-down"} size={12} />
                </button>
                <span className="egg-col-resize" data-on={header.column.getIsResizing() || undefined} onMouseDown={resize(header.getResizeHandler())} onTouchStart={resize(header.getResizeHandler())} onDoubleClick={() => header.column.resetSize()} />
              </div>
            );
          })}
        </div>
        <div className="egg-tbody" role="rowgroup" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((item) => {
            const row = model[item.index]!;
            const record = row.original;
            const unfolded = open === record.id;
            return (
              <div key={row.id} className="egg-tr-slot" data-index={item.index} ref={virtualizer.measureElement} style={{ top: item.start - headHeight }} data-open={unfolded || undefined}>
                <Addr addr={`${address}/record:${record.id}`} kind="record" label={titleOf(record, collection, rt.labelOf, title)} className="egg-tr" style={{ height: rowHeight }}>
                  {row.getAllCells().map((cell, i) => (
                    <div key={cell.id} className="egg-td" role="cell" data-first={i === 0 || undefined} style={{ width: cell.column.getSize() }}>
                      {i === 0 && nests && <button type="button" className="egg-icon-button egg-row-fold" aria-label={unfolded ? "Fold" : "Unfold"} aria-expanded={unfolded} onClick={() => setOpen(unfolded ? null : record.id)}><Icon name="chevron-right" size={12} /></button>}
                      <table.FlexRender cell={cell} />
                      {i === 0 && <button type="button" className="egg-icon-button egg-row-open" aria-label="Open" onClick={() => rt.open({ record: record.id })}><Icon name="maximize-2" size={12} /></button>}
                    </div>
                  ))}
                </Addr>
                {unfolded && <div className="egg-tr-nest" style={{ width: box.width || undefined }}><Linked record={record} collection={collection} depth={1} /></div>}
              </div>
            );
          })}
        </div>
        {summary.length > 0 && (
          <div className="egg-tfoot" role="row" style={{ height: headHeight }}>
            {headers.map((header, i) => {
              const field = byId.get(header.column.id)!;
              const fn = view.summary?.[field.id];
              const value = fn ? aggregate(rows, fn, field, { collection, labelOf: rt.labelOf }) : null;
              return (
                <div key={header.id} className="egg-td" role="cell" data-first={i === 0 || undefined} style={{ width: header.getSize() }}>
                  {fn && <><span className="egg-label">{FN[fn]}</span><span className="egg-num">{value === null ? "" : fn === "count" ? new Intl.NumberFormat().format(value) : display(value, field)}</span></>}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

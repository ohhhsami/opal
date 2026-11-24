// The list layout: compact, one line per record. The title, then up to three values at rest.
import { valueOf } from "@egg/schema";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect } from "react";
import { Addr } from "../../core/addr.tsx";
import { Rest } from "../../core/field-value.tsx";
import { type LayoutProps, useEgg } from "../../core/runtime.ts";
import { onKeyOpen, restFields, titleField, titleOf, useBox } from "./shared.tsx";

export function List({ collection, rows, fields, height, address }: LayoutProps) {
  "use no memo";
  const rt = useEgg();
  const [scroll, box] = useBox<HTMLDivElement>();
  const title = titleField(collection);
  const shown = restFields(fields, title, box.width < 420 ? 1 : box.width < 640 ? 2 : 3);
  const rowHeight = box.row + 4;
  const virtualizer = useVirtualizer({ count: rows.length, getScrollElement: () => scroll.current, estimateSize: () => rowHeight, getItemKey: (i) => rows[i]!.id, overscan: 10 });
  useLayoutEffect(() => virtualizer.measure(), [rowHeight]);

  return (
    <div className="egg-list" ref={scroll} style={{ height }} role="list">
      <div className="egg-list-body" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((item) => {
          const record = rows[item.index]!;
          const open = () => rt.open({ record: record.id });
          return (
            <Addr key={record.id} addr={`${address}/record:${record.id}`} kind="record" label={titleOf(record, collection, rt.labelOf, title)} className="egg-list-row"
              style={{ height: item.size, top: item.start }}>
              <div className="egg-list-line" role="listitem" tabIndex={0} onClick={open} onKeyDown={onKeyOpen(open)}>
                <span className="egg-list-title">{titleOf(record, collection, rt.labelOf, title)}</span>
                {shown.map((f) => <span key={f.id} className="egg-list-value" data-type={f.type}><Rest field={f} value={valueOf(record, f, collection)} /></span>)}
              </div>
            </Addr>
          );
        })}
      </div>
    </div>
  );
}

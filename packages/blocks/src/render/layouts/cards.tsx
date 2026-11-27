// The cards layout: a grid of quiet cards, a title and a few values each. The grid draws only the rows of
// cards on screen. Gallery reuses the grid with a large cover.
import { type Field, fieldOf, valueOf } from "@egg/schema";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useLayoutEffect } from "react";
import { Addr } from "../../core/addr.tsx";
import { Rest } from "../../core/field-value.tsx";
import { type LayoutProps, useEgg } from "../../core/runtime.ts";
import { coverOf, onKeyOpen, restFields, titleField, titleOf, useBox } from "./shared.tsx";

const GAP = 12;
const PAD = 12;
const TITLE = 24;
const LINE = 24;

type GridProps = Pick<LayoutProps, "collection" | "rows" | "fields" | "height" | "address"> & { title: Field; cover: Field | undefined; large?: boolean; max: number };

export function CardGrid({ collection, rows, fields, height, address, title, cover, large, max }: GridProps) {
  "use no memo";
  const rt = useEgg();
  const [scroll, box] = useBox<HTMLDivElement>();
  const shown = restFields(fields, title, max, cover?.id);
  const cols = Math.max(1, Math.floor((box.width + GAP) / ((large ? 220 : 200) + GAP)));
  const cardWidth = Math.max(0, (box.width - GAP * (cols - 1)) / cols);
  const coverHeight = cover ? (large ? Math.round(cardWidth * 0.66) : 96) : 0;
  const cardHeight = coverHeight + PAD * 2 + TITLE + shown.length * LINE;
  const virtualizer = useVirtualizer({ count: Math.ceil(rows.length / cols), getScrollElement: () => scroll.current, estimateSize: () => cardHeight + GAP, overscan: 2 });
  useLayoutEffect(() => virtualizer.measure(), [cardHeight, cols]);

  return (
    <div className="egg-cards" ref={scroll} style={{ height }} data-large={large || undefined}>
      <div className="egg-cards-body" style={{ height: Math.max(0, virtualizer.getTotalSize() - GAP) }}>
        {box.width > 0 && virtualizer.getVirtualItems().map((item) => (
          <div key={item.key} className="egg-cards-row" style={{ transform: `translateY(${item.start}px)`, gap: GAP }}>
            {rows.slice(item.index * cols, item.index * cols + cols).map((record) => {
              const label = titleOf(record, collection, rt.labelOf, title);
              const image = coverOf(record, cover);
              const open = () => rt.open({ record: record.id });
              return (
                <Addr key={record.id} addr={`${address}/record:${record.id}`} kind="record" label={label} className="egg-card" style={{ width: cardWidth, height: cardHeight }}>
                  <div className="egg-card-hit" role="button" tabIndex={0} onClick={open} onKeyDown={onKeyOpen(open)}>
                    {cover && <div className="egg-card-cover" style={{ height: coverHeight }}>{image && <img src={rt.fileUrl(image.id)} alt={image.name} loading="lazy" draggable={false} />}</div>}
                    <div className="egg-card-text">
                      <div className="egg-card-title">{label}</div>
                      {shown.map((f) => <div key={f.id} className="egg-card-line"><Rest field={f} value={valueOf(record, f, collection)} /></div>)}
                    </div>
                  </div>
                </Addr>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Cards({ view, collection, rows, fields, height, address }: LayoutProps) {
  const settings = view.layouts.cards;
  // Unset means the first image field, as in the gallery. Null means the user chose no cover.
  const cover = settings?.cover === null ? undefined : (settings?.cover ? fieldOf(collection, settings.cover) : undefined) ?? collection.fields.find((f) => f.type === "image" && !f.hidden);
  return <CardGrid collection={collection} rows={rows} fields={fields} height={height} address={address} title={titleField(collection, settings?.title)} cover={cover?.type === "image" ? cover : undefined} max={4} />;
}

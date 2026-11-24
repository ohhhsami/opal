// What the collection layouts share: a record's title, its cover image, and the measured box they fit.
import { type Collection, display, type EggRecord, type Field, fieldOf, valueOf } from "@egg/schema";
import { type RefObject, useLayoutEffect, useRef, useState } from "react";

export const titleField = (collection: Collection, id?: string | null): Field =>
  (id ? fieldOf(collection, id) : undefined) ?? fieldOf(collection, collection.title) ?? collection.fields[0]!;

export function titleOf(record: EggRecord, collection: Collection, labelOf?: (id: string) => string, field: Field = titleField(collection)): string {
  return display(valueOf(record, field, collection), field, labelOf);
}

/** The fields shown beside the title, at most `max`. */
export const restFields = (fields: Field[], title: Field, max: number, skip?: string | null): Field[] =>
  fields.filter((f) => f.id !== title.id && f.id !== skip).slice(0, max);

/** The first image of a record's image field. */
export function coverOf(record: EggRecord, field: Field | undefined): { id: string; name: string } | undefined {
  const v = field ? record.data[field.id] : undefined;
  const first = Array.isArray(v) ? v[0] : undefined;
  return first && typeof first === "object" && "id" in first ? (first as { id: string; name: string }) : undefined;
}

export type Box = { width: number; row: number };

/** The element's live width, and the row height token in pixels. */
export function useBox<T extends HTMLElement>(): [RefObject<T | null>, Box] {
  const ref = useRef<T>(null);
  const [box, setBox] = useState<Box>({ width: 0, row: 30 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => {
      const row = Number.parseFloat(getComputedStyle(el).getPropertyValue("--egg-row")) || 30;
      const width = el.clientWidth;
      setBox((b) => (b.width === width && b.row === row ? b : { width, row }));
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, box];
}

/** Enter or space on a focused row acts like a click. */
export const onKeyOpen = (open: () => void) => (e: React.KeyboardEvent) => {
  if (e.target !== e.currentTarget) return;
  if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
};

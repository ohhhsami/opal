// Every view is a place to add to. A line to type one new record, under a table, a list or a board column,
// and what a view shows when there is nothing in it yet: the way in, never a blank box.
import { type Collection, fieldOf, findDate, iso } from "@egg/schema";
import { useRef, useState } from "react";
import { Icon } from "../../core/icon.tsx";
import { ICON_PATHS } from "../../core/icon-paths.ts";
import { useEgg } from "../../core/runtime.ts";

/** Adds one record from a typed line. `data` is what the place already says (a board column's value). `date`
 *  is the field a calendar or timeline places by: today, unless the line names a day. */
export function useAdd(collection: Collection, data?: Record<string, unknown>, date?: string) {
  const rt = useEgg();
  return async (line: string) => {
    const text = line.trim();
    if (!text) return;
    rt.use("view:add");
    const dated = date && !findDate(text) ? { [date]: iso(new Date()) } : {};
    await rt.quickAdd(collection.id, text, undefined, { ...dated, ...data }).catch((e: Error) => rt.toast(e.message.split("\n")[0]!));
  };
}

/** A quiet "New" that opens into a line. Enter adds and keeps the line open for the next one. */
export function AddLine({ collection, data, date, open: startOpen = false, className = "" }: { collection: Collection; data?: Record<string, unknown>; date?: string; open?: boolean; className?: string }) {
  const add = useAdd(collection, data, date);
  const [open, setOpen] = useState(startOpen);
  const [line, setLine] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const title = fieldOf(collection, collection.title);
  if (!open) {
    return (
      <button type="button" className={`egg-add ${className}`} onClick={() => setOpen(true)}>
        <Icon name="plus" size={14} /><span>New</span>
      </button>
    );
  }
  return (
    <form className={`egg-add egg-add-open ${className}`} onSubmit={(e) => { e.preventDefault(); const text = line; setLine(""); void add(text); input.current?.focus(); }}>
      <Icon name="plus" size={14} />
      <input ref={input} className="egg-add-input" autoFocus={!startOpen} value={line} placeholder={title?.name ?? collection.name} onChange={(e) => setLine(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") { setLine(""); if (!startOpen) setOpen(false); } }}
        onBlur={() => { if (!line.trim() && !startOpen) setOpen(false); }} />
    </form>
  );
}

/** Nothing here yet: the collection's mark, its name, and the line to add the first one. Nothing that
 *  explains (E16). A search or filter that finds nothing says so and offers to clear it. */
export function ViewEmpty({ collection, date, cleared }: { collection: Collection; date?: string; cleared?: () => void }) {
  if (cleared) {
    return (
      <div className="egg-view-empty" data-kind="none">
        <Icon name="search" size={18} />
        <span className="egg-view-empty-name">No matches</span>
        <button type="button" className="egg-button" onClick={cleared}>Clear</button>
      </div>
    );
  }
  return (
    <div className="egg-view-empty">
      <span className="egg-view-empty-mark"><Icon name={collection.icon && ICON_PATHS[collection.icon] ? collection.icon : "plus"} size={20} filled /></span>
      <span className="egg-view-empty-name">No {collection.name.toLowerCase()} yet</span>
      <AddLine collection={collection} date={date} open className="egg-add-well" />
    </div>
  );
}

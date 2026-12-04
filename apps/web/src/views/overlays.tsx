// Quiet sheets over the room: the search palette, the timeline and settings.
import { FilePreview, Icon, SearchBox, useEgg } from "@egg/blocks";
import type { TimelineEntry } from "@egg/schema";
import { type ReactNode, useEffect, useState } from "react";
import { get, post } from "../api.ts";
import { go, toast, useStore } from "../state.ts";

/** `after` sits below the sheet, outside it: room for the one action that matters most. */
export function Sheet({ children, wide, title, onClose, after }: { children: ReactNode; wide?: boolean; title?: string; onClose?: () => void; after?: ReactNode }) {
  const close = onClose ?? (() => go({ overlay: null }));
  return (
    <div className="sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet egg-surface" data-wide={wide || undefined} data-egg-panel role="dialog" aria-label={title}>
        {title && <header className="sheet-head"><h2 className="sheet-title">{title}</h2><button type="button" className="egg-icon-button" aria-label="Close" data-keys="esc" onClick={close}><Icon name="x" size={16} /></button></header>}
        {title ? <div className="sheet-body">{children}</div> : children}
      </div>
      {after && <div className="sheet-after">{after}</div>}
    </div>
  );
}

/** The shortcut as this computer writes it. */
const KEYS = /Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K";

/** One shortcut opens it. It searches pages, records, hatchlings and actions, and is the fastest way to move. */
export function Palette() {
  return <Sheet><SearchBox autoFocus keys={KEYS} onDone={() => go({ overlay: null })} /></Sheet>;
}

/** A kept file that no page or record shows, opened from search: the file as it is. */
export function FileSheet({ id }: { id: string }) {
  return <Sheet wide><FilePreview file={id} rows={18} /></Sheet>;
}

const when = (at: string) => {
  const d = new Date(at), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/** One timeline that merges both histories: what changed, who did it, and why. Undo is one step, and so is redo. */
export function Timeline() {
  const rt = useEgg();
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const commit = useStore((s) => s.commit);
  const load = () => void get<{ entries: TimelineEntry[] }>("/api/timeline").then((r) => setEntries(r.entries));
  useEffect(load, [commit]);
  const who = (actor: string) => (actor === "user" ? "You" : rt.definition.hatchlings[actor]?.name ?? (actor === "h_first" ? "Opal" : actor === "egg" ? "Opal" : actor));
  const turn = (id: string, way: "undo" | "redo") => void post(`/api/timeline/${id}/${way}`).then(load).catch((e: Error) => toast(e.message));
  return (
    <Sheet wide title="Timeline">
      <div className="timeline">
        {entries.map((e) => (
          <div className="timeline-row" key={e.id} data-undone={e.undone || undefined}>
            <span className="egg-ink-3 egg-num timeline-when">{when(e.at)}</span>
            <span className="timeline-what"><span>{e.summary}</span>{e.reason && e.reason !== e.summary && <span className="egg-ink-3">{e.reason}</span>}</span>
            <span className="egg-ink-2">{who(e.actor)}</span>
            {e.undone
              ? <button type="button" className="egg-icon-button" aria-label="Redo" onClick={() => turn(e.id, "redo")}><Icon name="redo-2" size={14} /></button>
              : <button type="button" className="egg-icon-button" aria-label="Undo" onClick={() => turn(e.id, "undo")}><Icon name="undo-2" size={14} /></button>}
          </div>
        ))}
      </div>
    </Sheet>
  );
}

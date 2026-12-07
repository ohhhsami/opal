// The frame around every block on an editable surface: its address, and the controls that appear when you
// reach for them. Insert, move, duplicate, delete, or ask a helper. Each is a patch to the component list.
import { assistantName, type Component, whyOf } from "@egg/schema";
import { type ReactNode, useRef, useState } from "react";
import { ExpandContext, OWN_BAR } from "./expand.ts";
import { Layer } from "./layer.tsx";
import { Addr } from "./addr.tsx";
import { Icon } from "./icon.tsx";
import { Menu, Popover } from "./popover.tsx";
import { useEgg, useSurface } from "./runtime.ts";
import { dropOnBlock, overBlock, startDrag } from "./block-drag.ts";
import { duplicate, insertables, insertAfter, move, parentOf, remove } from "./structure-edit.ts";
import { columnsOf, runsAcross } from "./structure-place.ts";

const labelOf = (c: Component) => String(c.label ?? c.title ?? (typeof c.text === "string" && c.text.length < 40 ? c.text : "") ?? "") || c.component;

export function InsertMenu({ afterId, close }: { afterId: string; close: () => void }) {
  const rt = useEgg();
  const s = useSurface();
  const [q, setQ] = useState("");
  const all = insertables(Object.values(rt.definition.collections), Object.values(rt.definition.views));
  const shown = all.filter((i) => `${i.label} ${i.family}`.toLowerCase().includes(q.toLowerCase())).slice(0, 14);
  const pick = (id: string) => {
    const made = all.find((i) => i.id === id)?.make();
    if (made) s.restructure(insertAfter([...s.components.values()], afterId, made.components), "Insert a block", made.files, made.data);
    close();
  };
  return (
    <div className="egg-pick">
      <input className="egg-input" autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && shown[0]) pick(shown[0].id); }} />
      <div className="egg-pick-list">{shown.map((i) => <button type="button" key={i.id} className="egg-menu-item" onClick={() => pick(i.id)}><span>{i.label}</span><span className="egg-ink-3">{i.family}</span></button>)}</div>
    </div>
  );
}

/** Blocks big enough to want the whole panel, and then the whole screen. */
const EXPANDS = new Set(["CollectionView", "Table", "Cards", "Board", "Calendar", "Timeline", "List", "Gallery", "Chart", "Sheet", "Diagram", "Reading", "LinkedTable", "Embed", "Tabs", "Split"]);

/** A big block can be made full: it fills its panel, over the other blocks, until Escape. Its place keeps its height.
 *  The control never sits on the block: a view puts it in its own bar, any other block in the gutter beside it. */
function Expandable({ c, children }: { c: Component; children: ReactNode }) {
  const [full, setFull] = useState<number | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  if (!EXPANDS.has(c.component)) return <>{children}</>;
  const expand = () => setFull(ref.current?.offsetHeight ?? 0);
  return (
    <div className="egg-expandable" ref={ref} data-full={full !== null || undefined}>
      {!OWN_BAR.has(c.component) && <button type="button" className="egg-icon-button egg-expand" aria-label="Full screen" onClick={expand}><Icon name="full-screen" size={13} /></button>}
      {full === null ? <ExpandContext.Provider value={expand}>{children}</ExpandContext.Provider> : <div style={{ height: full }} />}
      {full !== null && <Layer kind="full" title={labelOf(c) === c.component ? undefined : labelOf(c)} from={ref.current} onClose={() => setFull(null)}><div className="egg-full-block"><ExpandContext.Provider value={null}>{children}</ExpandContext.Provider></div></Layer>}
    </div>
  );
}

export function BlockFrame({ c, children: inner }: { c: Component; children: ReactNode }) {
  const rt = useEgg();
  const s = useSurface();
  const [inserting, setInserting] = useState(false);
  const addr = `${s.address}/block:${c.id}`;
  const isAssistant = c.component === "HatchlingChip";
  const kind = isAssistant ? "Assistant" : c.component;
  const label = isAssistant ? assistantName(rt.definition.hatchlings[String(c.hatchling)]) : labelOf(c);
  const list = () => [...s.components.values()];
  const inList = !!parentOf(list(), c.id);
  const children = <Expandable c={c}>{inner}</Expandable>;
  if (!s.editable || !inList) return <Addr addr={addr} kind={kind} label={label} why={whyOf(c)} className="egg-block" style={{ viewTransitionName: `${s.scope}b-${c.id}` }}>{children}</Addr>;
  const act = (id: string) => {
    if (id === "up") s.restructure(move(list(), c.id, -1), "Move a block");
    if (id === "down") s.restructure(move(list(), c.id, 1), "Move a block");
    if (id === "copy") s.restructure(duplicate(list(), c.id), "Duplicate a block");
    if (id === "delete") s.restructure(remove(list(), c.id), "Delete a block");
    if (id === "ask") rt.ask(isAssistant ? `About ${label} on this page: ` : `About the ${kind} "${label}" on this page: `, `The user is pointing at ${addr}.`);
    if (id === "insert") setInserting(true);
    if (id === "widths" && row) s.patch(row.id, { ratio: row.ratio === "fit" ? "equal" : "fit" }, "Change a row's widths");
  };
  const across = runsAcross(list(), c.id);
  const row = columnsOf(list(), c.id);
  return (
    <Addr addr={addr} kind={kind} label={label} why={whyOf(c)} className="egg-block egg-block-edit">
      <div className="egg-block-handle" draggable onDragStart={(e) => { e.stopPropagation(); startDrag(e, c.id); }}>
        <Popover onClose={() => setInserting(false)} trigger={(open) => <button type="button" className="egg-icon-button" aria-label={isAssistant ? label : kind} onClick={open}><Icon name="grip-vertical" size={14} /></button>}>
          {(close) => inserting ? <InsertMenu afterId={c.id} close={close} /> : (
            <Menu onPick={(id) => { act(id); if (id !== "insert") close(); }} items={[
              { id: "insert", label: "Insert below", icon: <Icon name="plus" size={14} /> },
              { id: "up", label: across ? "Move left" : "Move up", icon: <Icon name={across ? "chevron-left" : "arrow-up"} size={14} /> },
              { id: "down", label: across ? "Move right" : "Move down", icon: <Icon name={across ? "chevron-right" : "arrow-down"} size={14} /> },
              ...(row ? [{ id: "widths", label: row.ratio === "fit" ? "Equal widths" : "Own widths", icon: <Icon name="columns-3" size={14} /> }] : []),
              { id: "copy", label: "Duplicate", icon: <Icon name="copy" size={14} /> },
              { id: "ask", label: "Ask", icon: <Icon name="sparkles" size={14} /> },
              null,
              { id: "delete", label: "Delete", icon: <Icon name="trash-2" size={14} />, tone: "danger" },
            ]} />
          )}
        </Popover>
      </div>
      <div className="egg-block-body" onDragOver={(e) => overBlock(e, list(), c.id)}
        onDrop={(e) => { const next = dropOnBlock(e, list(), c.id); if (next) s.restructure(next, "Move a block"); }}>
        {children}
      </div>
    </Addr>
  );
}

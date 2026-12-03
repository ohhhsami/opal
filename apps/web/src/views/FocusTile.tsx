// One module's tile in the room: what wants the user now, the few figures they move, and the actions they take
// most. No counts of what is in it.
import { formatNumber, Icon, Marker } from "@egg/blocks";
import { type Collection, type Definition, type EggRecord, fieldOf, type FocusItem, focusItems, focusMetrics, inferFocus, type MetricValue, type ModuleFocus, needsPlace, newId, type Page, type Proposal, type QuickAction, quickData } from "@egg/schema";
import { type CSSProperties, useMemo, useState } from "react";
import { go, talkTo, toast, useStore } from "../state.ts";
import { ops } from "../sync.ts";
import "./focus-tile.css";

const SHOWN = 5;
const LANE_ICON = { ask: "mail", todo: "circle", idea: "sparkles" } as const;
const INLINE = ["text", "number", "money", "url", "email", "phone", "person"];

type Module = { id: string; name: string; icon?: string; color: string; focus?: ModuleFocus; collections: string[]; home: Page };

export function FocusTile({ m, all, proposals, style }: { m: Module; all: EggRecord[]; proposals: Proposal[]; style?: CSSProperties }) {
  const definition = useStore((s) => s.definition);
  const focus = useMemo(() => m.focus ?? inferFocus(m.collections.map((id) => definition.collections[id]!).filter(Boolean)), [m, definition]);
  const items = useMemo(() => focusItems(focus, definition.collections, all), [focus, definition, all]);
  const metrics = useMemo(() => focusMetrics(focus, m.home, definition.collections, all), [focus, m.home, definition, all]);
  const [quick, setQuick] = useState<QuickAction | null>(null);
  const open = (record?: string) => go({ room: false, page: m.home.id, record: record ?? null });
  const rows = [...proposals.map((p) => ({ kind: "proposal" as const, p })), ...items.map((i) => ({ kind: "item" as const, i }))];
  const more = rows.length - SHOWN;
  return (
    <div className="home-tile focus-tile egg-surface" style={style}>
      <div className="home-tile-name">
        <button type="button" className="egg-bare module-chip" style={{ "--swatch": m.color } as CSSProperties} aria-label="Colour and icon" onClick={() => go({ overlay: "module", subject: m.id })}><Icon name={m.icon ?? "box"} size={22} /></button>
        <button type="button" className="egg-bare home-tile-open" onClick={() => open()}><span>{m.name}</span></button>
        <Marker subject={m.id} size={18} />
      </div>
      {metrics.length > 0 && <div className="focus-metrics">{metrics.map((x) => <Metric key={x.label} m={x} onOpen={() => open()} />)}</div>}
      {rows.length > 0 && (
        <ul className="focus-rows">
          {rows.slice(0, SHOWN).map((row) => row.kind === "proposal"
            ? <li key={row.p.id}><span className="focus-mark" data-lane="ask"><Icon name="mail" size={17} /></span><button type="button" className="egg-bare focus-title" onClick={() => talkTo(row.p.hatchling)}>{row.p.title}</button></li>
            : <ItemRow key={`${row.i.lane}:${row.i.record.id}`} item={row.i} onOpen={() => open(row.i.record.id)} />)}
          {more > 0 && <li className="focus-more"><button type="button" className="egg-bare" onClick={() => open()}>+{more}</button></li>}
        </ul>
      )}
      {quick
        ? <QuickForm action={quick} collection={definition.collections[quick.collection]} onDone={(id) => { setQuick(null); if (id) open(id); }} />
        : focus.quick.length > 0 && (
          <div className="focus-quick">
            {focus.quick.map((a) => <button type="button" key={a.label} className="focus-chip" onClick={() => void act(a, definition, setQuick, open)}><Icon name={a.icon ?? "plus"} size={16} />{a.label}</button>)}
          </div>
        )}
    </div>
  );
}

/** One figure, against its goal as a bar when it has one. It opens the overview, where it can be changed. */
function Metric({ m, onOpen }: { m: MetricValue; onOpen: () => void }) {
  const value = m.value ?? 0;
  return (
    <button type="button" className="egg-bare focus-metric" onClick={onOpen}>
      <span className="focus-metric-value egg-num">{formatNumber(value, m.format, m.currency)}{m.max !== undefined && <span> / {formatNumber(m.max, m.format, m.currency)}</span>}</span>
      {m.max !== undefined && <span className="egg-meter"><span style={{ width: `${Math.max(0, Math.min(100, (value / m.max) * 100))}%` }} /></span>}
      <small>{m.label}</small>
    </button>
  );
}

function ItemRow({ item, onOpen }: { item: FocusItem; onOpen: () => void }) {
  const check = item.lane === "todo" && item.done;
  const mark = <Icon name={LANE_ICON[item.lane]} size={17} />;
  return (
    <li>
      {check
        ? <button type="button" className="egg-bare focus-mark focus-check" data-lane="todo" aria-label="Done" onClick={() => void ops([{ op: "record.update", id: item.record.id, set: { [item.done!.field]: item.done!.value } }], `Done: ${item.title}`)}>{mark}</button>
        : <span className="focus-mark" data-lane={item.lane}>{mark}</span>}
      <button type="button" className="egg-bare focus-title" onClick={onOpen}>{item.title}</button>
      {item.due && <small className="focus-due" data-late={item.late || undefined}>{short(item.due)}</small>}
    </li>
  );
}

/** "Today", "Tomorrow", else a short date. */
function short(day: string): string {
  const d = new Date(`${day}T00:00:00`), t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

const place = () => new Promise<string | null>((resolve) => {
  if (!navigator.geolocation) return resolve(null);
  navigator.geolocation.getCurrentPosition((p) => resolve(`${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`), () => resolve(null), { timeout: 8000, maximumAge: 60_000 });
});

/** A quick action with nothing to ask adds the record at once and opens it; otherwise it asks in the tile. */
async function act(a: QuickAction, def: Definition, ask: (a: QuickAction) => void, open: (id: string) => void) {
  const c = def.collections[a.collection];
  if (!c) return;
  if (a.ask.some((id) => INLINE.includes(fieldOf(c, id)?.type ?? ""))) return ask(a);
  const id = await add(a, c, {});
  if (id) open(id);
}

async function add(a: QuickAction, c: Collection, asked: Record<string, unknown>): Promise<string | null> {
  const here = needsPlace(a) ? await place() : null;
  if (needsPlace(a) && !here) toast("Place unknown");
  const id = newId("r");
  await ops([{ op: "record.create", collection: c.id, id, data: { ...quickData(a, c, here), ...asked } }], a.label);
  return id;
}

function QuickForm({ action, collection, onDone }: { action: QuickAction; collection: Collection | undefined; onDone: (opened: string | null) => void }) {
  const [draft, setDraft] = useState<Record<string, string>>({});
  if (!collection) return null;
  const fields = action.ask.map((id) => fieldOf(collection, id)).filter((f) => f && INLINE.includes(f.type));
  const rest = action.ask.length > fields.length;
  const submit = async () => {
    if (!Object.values(draft).some((v) => v.trim())) return onDone(null);
    const asked = Object.fromEntries(fields.map((f) => [f!.id, ["number", "money"].includes(f!.type) ? Number(draft[f!.id]) || null : draft[f!.id]?.trim() || null]).filter(([, v]) => v !== null));
    const id = await add(action, collection, asked);
    onDone(rest ? id : null);
  };
  return (
    <form className="focus-form" onSubmit={(e) => { e.preventDefault(); void submit(); }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onDone(null); } }}>
      {fields.map((f, i) => (
        <input key={f!.id} className="focus-input" autoFocus={i === 0} placeholder={f!.name} inputMode={["number", "money"].includes(f!.type) ? "decimal" : undefined}
          value={draft[f!.id] ?? ""} onChange={(e) => setDraft({ ...draft, [f!.id]: e.target.value })} />
      ))}
      <button type="submit" className="focus-chip" data-tone="accent" aria-label={action.label}><Icon name="check" size={16} /></button>
    </form>
  );
}

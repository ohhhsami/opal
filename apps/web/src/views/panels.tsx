// What sits inside the room's panels: a page, a record. Content stays flat and quiet; depth belongs to the room.
import { EditText, Icon, Marker, RecordBody, Surface, useEgg } from "@egg/blocks";
import { type Page, pageModule, serialise } from "@egg/schema";
import { go, useStore } from "../state.ts";
import { setPin } from "../pins.ts";
import { lookOf } from "./Look.tsx";

export function PagePanel({ page, live }: { page: Page; live: boolean }) {
  const rt = useEgg();
  const subject = pageModule(rt.definition, page) ?? null;
  const look = lookOf(rt.definition, page);
  return (
    <div className="panel egg-surface" data-egg-panel inert={!live || undefined} data-kind={page.kind}>
      <header className="panel-head">
        <button type="button" className="panel-icon" aria-label={look.module ? "Colour and icon" : "Icon"} disabled={!live} style={look.colour ? { color: look.colour } : undefined} onClick={() => go(look.module ? { overlay: "module", subject: look.module } : { overlay: "page", subject: page.id })}><Icon name={look.icon} size={30} /></button>
        <EditText className="panel-title" value={page.title} disabled={!live} onCommit={(title) => { if (title) void rt.edit([{ path: `pages/${page.id}.json`, content: serialise({ ...page, title }) }], `Rename ${page.title}`).catch((e: Error) => rt.toast(e.message)); }} />
        {subject && rt.growth[subject] && <Marker subject={subject} />}
      </header>
      <div className="panel-body"><Surface page={page} components={page.components} data={page.data} address={`page:${page.id}`} editable={live} /></div>
    </div>
  );
}

/** A record opened as a page: the collection's own record page if a hatchling built one, else its fields and body. */
export function RecordPanel({ id }: { id: string }) {
  const rt = useEgg();
  const record = rt.useRecord(id);
  const definition = useStore((s) => s.definition);
  const collection = record && definition.collections[record.collection];
  const pinned = useStore((s) => s.pins.some((p) => p.page === id && p.by === "user"));
  if (!record || !collection) return <div className="panel egg-surface panel-record" data-egg-panel />;
  const page = Object.values(definition.pages).find((p) => p.kind === "record" && p.collection === collection.id);
  return (
    <div className="panel egg-surface panel-record" data-egg-panel>
      <header className="panel-head">
        <span className="egg-ink-3 panel-kind">{collection.name}</span>
        <span className="panel-head-end">
          <button type="button" className="egg-icon-button" aria-label={pinned ? "Unpin" : "Pin"} aria-pressed={pinned} onClick={() => setPin(id, !pinned)}><Icon name="pin" size={14} filled={pinned} /></button>
          <button type="button" className="egg-icon-button" aria-label="Delete" onClick={() => { void rt.ops([{ op: "record.delete", id }], "Delete a record"); go({ record: null }); }}><Icon name="trash-2" size={14} /></button>
          <button type="button" className="egg-icon-button" aria-label="Close" onClick={() => go({ record: null })}><Icon name="x" size={15} /></button>
        </span>
      </header>
      <div className="panel-body">
        {page ? <Surface page={page} components={page.components} data={page.data} address={`page:${page.id}`} record={record} collection={collection} editable />
          : <RecordBody record={record} collection={collection} address={`record:${id}`} />}
      </div>
    </div>
  );
}

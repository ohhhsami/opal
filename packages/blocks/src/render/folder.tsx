// A file browser over anything in the egg. Folders sit inside folders as deep as the owner likes; each holds
// references to pages, views, records of any collection and files, so one thing can sit in several folders.
// The items are one flat list, each naming the folder it is in, the way pages name their parent.
import { startTransition, useRef, useState, ViewTransition } from "react";
import { Icon } from "../core/icon.tsx";
import { EditText } from "../core/edit-text.tsx";
import { Layer } from "../core/layer.tsx";
import { Popover } from "../core/popover.tsx";
import { type BlockProps, registerBlock } from "../core/registry.ts";
import { type SearchHit, useEgg, useSurface } from "../core/runtime.ts";
import { shortId } from "@egg/schema";
import { ViewBody } from "./collection.tsx";

type Kind = "folder" | "page" | "view" | "record" | "file";
type Item = { kind: Kind; ref: string; label?: string; in?: string };
const DRAG = "application/x-egg-item";

/** The folders an item sits under, from the top down. */
function pathOf(items: Item[], at: string | null): Item[] {
  const out: Item[] = [];
  for (let ref = at, n = 0; ref && n < 64; n++) {
    const f = items.find((i) => i.kind === "folder" && i.ref === ref);
    if (!f) break;
    out.unshift(f);
    ref = f.in ?? null;
  }
  return out;
}

/** Is `ref` the folder `within`, or inside it at any depth? */
const inside = (items: Item[], ref: string, within: string) => pathOf(items, ref).some((f) => f.ref === within);

function useNames() {
  const rt = useEgg();
  const d = rt.definition;
  const name = (i: Item) => i.label ?? (i.kind === "page" ? d.pages[i.ref]?.title : i.kind === "view" ? d.views[i.ref]?.name ?? d.collections[d.views[i.ref]?.collection ?? ""]?.name : i.kind === "record" ? rt.labelOf(i.ref) : i.ref) ?? i.ref;
  const icon = (i: Item, rec?: string) => i.kind === "folder" ? "folder" : i.kind === "page" ? d.pages[i.ref]?.icon ?? "file-text" : i.kind === "view" ? "table" : i.kind === "file" ? "file" : d.collections[rec ?? ""]?.icon ?? "circle-dot";
  return { name, icon };
}

function Row({ item, items, look, editable, onOpen, onDrop, onRemove, onRename }: { item: Item; items: Item[]; look: "list" | "grid"; editable: boolean; onOpen: () => void; onDrop: (e: React.DragEvent) => void; onRemove: () => void; onRename: (label: string) => void }) {
  const rt = useEgg();
  const record = rt.useRecord(item.kind === "record" ? item.ref : null);
  const { name, icon } = useNames();
  const [over, setOver] = useState(false);
  const folder = item.kind === "folder";
  const count = folder ? items.filter((i) => i.in === item.ref).length : 0;
  const kind = folder ? `${count}` : item.kind === "record" ? rt.definition.collections[record?.collection ?? ""]?.name ?? "Record" : item.kind === "page" ? "Page" : item.kind === "view" ? "View" : "File";
  return (
    <div className="egg-entry" data-look={look} data-kind={item.kind} data-over={over || undefined} draggable={editable}
      onDragStart={(e) => { e.dataTransfer.setData(DRAG, JSON.stringify(item)); e.dataTransfer.effectAllowed = "move"; }}
      onDragOver={(e) => { if (folder && e.dataTransfer.types.includes(DRAG)) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)} onDrop={(e) => { setOver(false); if (folder) onDrop(e); }}>
      <button type="button" className="egg-bare egg-entry-open" onClick={onOpen}>
        <span className="egg-entry-icon"><Icon name={icon(item, record?.collection)} size={look === "grid" ? 26 : 16} filled={folder} /></span>
        {folder && editable ? <EditText className="egg-entry-name" value={name(item)} onCommit={(l) => { if (l) onRename(l); }} /> : <span className="egg-entry-name">{name(item)}</span>}
      </button>
      <span className="egg-entry-kind">{kind}</span>
      {editable && <button type="button" className="egg-icon-button egg-entry-remove" aria-label="Remove" onClick={onRemove}><Icon name="x" size={12} /></button>}
    </div>
  );
}

/** The folders as a tree beside the files, for moving around and dropping onto. */
function Tree({ items, parent, at, depth, go, drop }: { items: Item[]; parent: string | undefined; at: string | null; depth: number; go: (ref: string | null) => void; drop: (e: React.DragEvent, to: string | null) => void }) {
  const { name } = useNames();
  const folders = items.filter((i) => i.kind === "folder" && i.in === parent).sort((a, b) => name(a).localeCompare(name(b)));
  const [over, setOver] = useState<string | null>(null);
  return (
    <>
      {folders.map((f) => {
        const open = at === f.ref || (at !== null && inside(items, at, f.ref));
        const has = items.some((i) => i.kind === "folder" && i.in === f.ref);
        return (
          <div key={f.ref}>
            <button type="button" className="egg-bare egg-tree-folder" aria-current={at === f.ref || undefined} data-over={over === f.ref || undefined} style={{ paddingLeft: 6 + depth * 14 }}
              onClick={() => go(f.ref)} onDragOver={(e) => { e.preventDefault(); setOver(f.ref); }} onDragLeave={() => setOver(null)} onDrop={(e) => { setOver(null); drop(e, f.ref); }}>
              <Icon name={has ? (open ? "chevron-down" : "chevron-right") : "minus"} size={11} />
              <Icon name="folder" size={14} filled={at === f.ref} />
              <span>{name(f)}</span>
            </button>
            {open && has && <Tree items={items} parent={f.ref} at={at} depth={depth + 1} go={go} drop={drop} />}
          </div>
        );
      })}
    </>
  );
}

function AddMenu({ onPick, onFiles }: { onPick: (h: SearchHit) => void; onFiles: (files: File[]) => void }) {
  const rt = useEgg();
  const [hits, setHits] = useState<SearchHit[]>([]);
  return (
    <div className="egg-pick">
      <input className="egg-input" autoFocus aria-label="Find" onChange={(e) => void rt.search(e.target.value).then((h) => setHits(h.filter((x) => ["page", "record", "collection"].includes(x.kind))))} />
      <div className="egg-pick-list">
        {hits.slice(0, 8).map((h) => <button type="button" key={h.ref} className="egg-menu-item" onClick={() => onPick(h)}><Icon name={h.kind === "page" ? "file-text" : h.kind === "collection" ? "table" : "circle-dot"} size={14} /><span>{h.title}</span></button>)}
        <label className="egg-menu-item"><Icon name="upload" size={14} /><span>Files</span><input type="file" hidden multiple onChange={(e) => onFiles([...(e.target.files ?? [])])} /></label>
      </div>
    </div>
  );
}

function FolderView({ c }: BlockProps<{ items: Item[]; look?: "list" | "grid" }>) {
  const rt = useEgg();
  const s = useSurface();
  const { name } = useNames();
  const [at, setAt] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  const [overFiles, setOverFiles] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const items = c.items;
  const look = c.look ?? "list";
  const save = (next: Item[], reason = "Arrange a folder") => s.patch(c.id, { items: next.map((i) => Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined))) }, reason);
  const here = at ?? undefined;
  const shown = items.map((item, index) => ({ item, index })).filter(({ item }) => item.in === here)
    .sort((a, b) => (a.item.kind === "folder" ? 0 : 1) - (b.item.kind === "folder" ? 0 : 1) || (a.item.kind === "folder" && b.item.kind === "folder" ? name(a.item).localeCompare(name(b.item)) : a.index - b.index));
  const path = pathOf(items, at);
  const go = (ref: string | null) => startTransition(() => setAt(ref));
  const open = (i: Item) => {
    if (i.kind === "folder") return go(i.ref);
    if (i.kind === "page") rt.open({ page: i.ref });
    else if (i.kind === "record") rt.open({ record: i.ref });
    else if (i.kind === "view") setView(i.ref);
    else window.open(rt.fileUrl(i.ref), "_blank", "noopener");
  };
  const move = (raw: string, to: string | null) => {
    const moving = JSON.parse(raw) as Item;
    if (moving.kind === "folder" && to && (to === moving.ref || inside(items, to, moving.ref))) return;
    const i = items.findIndex((x) => x.kind === moving.kind && x.ref === moving.ref && x.in === moving.in);
    if (i < 0 || (items[i]!.in ?? null) === to) return;
    save(items.map((x, j) => (j === i ? { ...x, in: to ?? undefined } : x)), "Move into a folder");
  };
  const drop = (e: React.DragEvent, to: string | null) => {
    e.preventDefault();
    e.stopPropagation();
    const raw = e.dataTransfer.getData(DRAG);
    if (raw) return move(raw, to);
    if (e.dataTransfer.files.length) void upload([...e.dataTransfer.files], to);
  };
  const upload = async (files: File[], to: string | null) => {
    if (!files.length) return;
    const added = await Promise.all(files.map((f) => rt.upload(f)));
    save([...items, ...added.map((f): Item => ({ kind: "file", ref: f.id, label: f.name.slice(0, 40), in: to ?? undefined }))], "Add files");
  };
  const add = (h: SearchHit) => {
    const firstView = h.kind === "collection" ? Object.values(rt.definition.views).find((v) => v.collection === h.ref) : undefined;
    const item: Item | null = h.kind === "page" || h.kind === "record" ? { kind: h.kind, ref: h.ref } : firstView ? { kind: "view", ref: firstView.id } : null;
    if (item) save([...items, { ...item, in: here }]);
  };
  const folder = () => save([...items, { kind: "folder", ref: `d_${shortId(6)}`, label: "New folder", in: here }], "New folder");
  // A folder taken away leaves what it held one level up: only references go, never the things.
  const remove = (index: number) => {
    const gone = items[index]!;
    save(items.filter((_, j) => j !== index).map((x) => (gone.kind === "folder" && x.in === gone.ref ? { ...x, in: gone.in } : x)), "Remove from a folder");
  };
  const openView = view ? rt.definition.views[view] : undefined;
  const viewCollection = openView && rt.definition.collections[openView.collection];
  const catalog = s.page && Array.isArray(s.page.components.find(b=>b.id===c.id)?.items) && rt.catalogFolder?.(s.page.id,c.id);
  if (catalog) return <>{catalog}</>;
  return (
    <div className="egg-files" ref={box} data-over={overFiles || undefined}
      onDragOver={(e) => { if (s.editable && e.dataTransfer.types.includes("Files")) { e.preventDefault(); setOverFiles(true); } }} onDragLeave={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) setOverFiles(false); }}
      onDrop={(e) => { setOverFiles(false); if (s.editable && e.dataTransfer.files.length) drop(e, at); }}>
      <nav className="egg-files-tree" aria-label="Folders">
        <button type="button" className="egg-bare egg-tree-folder" aria-current={at === null || undefined} onClick={() => go(null)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, null)}><Icon name="home" size={14} filled={at === null} /><span>All</span></button>
        <Tree items={items} parent={undefined} at={at} depth={0} go={go} drop={drop} />
      </nav>
      <div className="egg-files-main">
        <div className="egg-files-bar">
          <span className="egg-files-path">
            <button type="button" className="egg-bare" onClick={() => go(null)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, null)}>All</button>
            {path.map((f) => <span key={f.ref} className="egg-files-step"><Icon name="chevron-right" size={11} /><button type="button" className="egg-bare" onClick={() => go(f.ref)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, f.ref)}>{name(f)}</button></span>)}
          </span>
          <span className="egg-files-end">
            <span className="egg-switcher" role="tablist">
              {(["list", "grid"] as const).map((l) => <button type="button" key={l} role="tab" className="egg-icon-button" aria-label={l === "list" ? "List" : "Grid"} aria-pressed={look === l} onClick={() => s.editable ? s.patch(c.id, { look: l }, "Change a folder's look") : undefined}><Icon name={l === "list" ? "list" : "layout-grid"} size={14} filled={look === l} /></button>)}
            </span>
            {s.editable && <button type="button" className="egg-icon-button" aria-label="New folder" onClick={folder}><Icon name="folder" size={15} /></button>}
            {s.editable && <Popover align="end" trigger={(o) => <button type="button" className="egg-icon-button" aria-label="Add" onClick={o}><Icon name="plus" size={15} /></button>}>
              {(close) => <AddMenu onPick={(h) => { add(h); close(); }} onFiles={(f) => { void upload(f, at); close(); }} />}
            </Popover>}
          </span>
        </div>
        <ViewTransition>
        <div className="egg-files-list" data-look={look}>
          {shown.map(({ item, index }) => (
            <Row key={`${item.kind}:${item.ref}:${index}`} item={item} items={items} look={look} editable={s.editable} onOpen={() => open(item)}
              onDrop={(e) => drop(e, item.ref)} onRemove={() => remove(index)} onRename={(label) => save(items.map((x, j) => (j === index ? { ...x, label } : x)), "Rename a folder")} />
          ))}
          {!shown.length && <div className="egg-files-empty"><Icon name="folder" size={22} /></div>}
        </div>
        </ViewTransition>
      </div>
      {openView && viewCollection && <Layer kind="drawer" size="large" title={openView.name ?? viewCollection.name} from={box.current} onClose={() => setView(null)}><ViewBody view={openView} collection={viewCollection} address={s.address} rows="fill" /></Layer>}
    </div>
  );
}

registerBlock("FolderView", FolderView);

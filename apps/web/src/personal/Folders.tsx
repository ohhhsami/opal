import { Icon } from "@egg/blocks";
import { type CatalogItem, type Folder, type ItemRef } from "@egg/schema";
import { useEffect, useState } from "react";
import { get, post } from "../api.ts";
import { toast, useStore } from "../state.ts";
import { setPin } from "../pins.ts";
import { invalidate, linkedView, openOriginal, usePersonal } from "./store.ts";

type Data = { folders: Folder[]; items: CatalogItem[]; placements: { folder: string; ref: string }[]; revision: number };
const key = (i: ItemRef) => i.kind + ":" + i.id;
export function Folders({ root = "", initial = root }: { root?: string; initial?: string }) {
  const [data, setData] = useState<Data>();
  const [grid, setGrid] = useState(() => linkedView("folders") !== "list");
  const [dragging, drag] = useState(false);
  const [folder, go] = useState(initial),
    [query, search] = useState(""),
    [page, paging] = useState(0);
  const [selected, select] = useState<CatalogItem>(),
    [to, dest] = useState(""),
    [name, rename] = useState(""),
    [editing, edit] = useState<"new" | "rename" | null>(null);
  const s = usePersonal(),
    definition = useStore((s) => s.definition),
    pins = useStore((s) => s.pins);
  useEffect(() => {
    let active = true;
    get<Data>("/api/personal/folders")
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e: Error) => toast(e.message));
    return () => {
      active = false;
    };
  }, [s.version]);
  useEffect(() => {
    paging(0);
    select(undefined);
    edit(null);
  }, [folder, query]);
  if (!data) return <span role="status">Loading folders…</span>;
  const current = data.folders.find((f) => f.id === folder);
  const change = (op: string, values: Record<string, unknown> = {}) =>
    void post("/api/personal/folders", { op, folder, revision: data.revision, ...values })
      .then(() => {
        select(undefined);
        edit(null);
        rename("");
        invalidate();
      })
      .catch((e: Error) => {
        toast(e.message);
        invalidate();
      });
  const home = folder === root,
    real = home || !!current;
  const children = data.folders.filter((f) => f.parent === folder);
  const localFolders = children.filter((f) => f.name.toLowerCase().includes(query.toLowerCase()));
  const placed = new Set(data.placements.map((p) => p.ref));
  const here = new Set(data.placements.filter((p) => p.folder === folder).map((p) => p.ref));
  const entries = data.items.filter((i) => {
    if (!i.title.toLowerCase().includes(query.toLowerCase())) return false;
    if (folder === "all") return true;
    if (folder === "unfiled") return !placed.has(key(i));
    if (folder.startsWith("module:")) return i.module === folder.slice(7) && i.kind === "page";
    return here.has(key(i));
  });
  const pages = Math.max(1, Math.ceil(entries.length / 10)),
    shown = Math.min(page, pages - 1);
  const drop = (e: React.DragEvent, target: string) => {
    e.preventDefault();
    if (target === "all" || target === "modules" || target.startsWith("module:")) return;
    try {
      const d = JSON.parse(e.dataTransfer.getData("application/opal-placement"));
      if (target === "unfiled") {
        if (!d.sub && d.from) change("unlink", { folder: d.from, item: d.item });
      } else change(d.sub ? "reparent" : "move", { folder: d.sub ?? d.from, item: d.item, to: target });
    } catch {
      /* another drag type */
    }
  };
  const breadcrumb = (id: string) => {
    const parts: string[] = [],
      seen = new Set<string>();
    for (let at = id; at && !seen.has(at); ) {
      seen.add(at);
      const f = data.folders.find((x) => x.id === at);
      if (!f) break;
      parts.unshift(f.name);
      at = f.parent;
    }
    return parts.join(" › ");
  };
  const folderButton = (id: string, label: string, draggable = false) => (
    <button
      key={id}
      className="egg-bare pw-folder"
      draggable={draggable}
      onDragStart={(e) => e.dataTransfer.setData("application/opal-placement", JSON.stringify({ sub: id }))}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => drop(e, id)}
      onClick={() => go(id)}
    >
      <Icon name="folder" size={17} />
      <span>{label}</span>
      <Icon name="chevron-right" size={13} />
    </button>
  );
  return (
    <section className="pw-folders" onDragStart={() => drag(true)} onDragEnd={() => drag(false)}>
      {dragging && (
        <div className="pw-drop-folders">
          {data.folders.filter((f) => f.id !== folder).map((f) => folderButton(f.id, breadcrumb(f.id)))}
          {folderButton("unfiled", "Unfiled")}
        </div>
      )}
      <div className="pw-toolbar">
        {!home && (
          <button
            className="egg-icon-button"
            aria-label="Parent folder"
            onClick={() => go(current?.parent ?? (folder.startsWith("module:") ? "modules" : root))}
          >
            <Icon name="chevron-left" size={16} />
          </button>
        )}
        <strong>
          {home && !root
            ? ""
            : current
              ? breadcrumb(current.id)
              : ({ unfiled: "Unfiled", modules: "By module", all: "All items" }[folder] ??
                definition.egg.modules.find((m) => "module:" + m.id === folder)?.name ??
                "Folders")}
        </strong>
        <div role="group" aria-label="Folder view" className="egg-segmented pw-switch">
          {(["Grid", "List"] as const).map((label) => (
            <button type="button" key={label} aria-pressed={grid === (label === "Grid")} onClick={() => setGrid(label === "Grid")}>
              {label}
            </button>
          ))}
        </div>
        {real && (
          <button
            className="egg-button"
            onClick={() => {
              edit("new");
              rename("");
            }}
          >
            New folder
          </button>
        )}
        {current && (
          <button
            className="egg-button"
            onClick={() => {
              edit("rename");
              rename(current.name);
            }}
          >
            Edit folder
          </button>
        )}
      </div>
      {editing && (
        <form
          className="pw-controls"
          onSubmit={(e) => {
            e.preventDefault();
            change(editing === "new" ? "create" : "rename", { name });
          }}
        >
          <input autoFocus className="egg-input" aria-label="Folder name" value={name} onChange={(e) => rename(e.target.value)} />
          <button className="egg-button" disabled={!name.trim()}>
            Save
          </button>
          {editing === "rename" && (
            <>
              <select aria-label="Move folder to" value={to} onChange={(e) => dest(e.target.value)}>
                <option value="">Folders</option>
                {data.folders
                  .filter((f) => f.id !== folder)
                  .map((f) => (
                    <option key={f.id} value={f.id}>
                      {breadcrumb(f.id)}
                    </option>
                  ))}
              </select>
              <button type="button" className="egg-button" onClick={() => change("reparent", { to })}>
                Move
              </button>
              <button
                type="button"
                className="egg-button"
                onClick={() => {
                  change("remove");
                  go(current?.parent ?? root);
                }}
              >
                Remove folder
              </button>
            </>
          )}
        </form>
      )}
      {home && !root && (
        <div className="pw-folder-places" data-grid={grid || undefined}>
          {folderButton("unfiled", "Unfiled")}
          {folderButton("modules", "By module")}
          {folderButton("all", "All items")}
        </div>
      )}
      {folder === "modules" ? (
        <div className="pw-folder-places" data-grid={grid || undefined}>
          {definition.egg.modules.map((m) => folderButton("module:" + m.id, m.name))}
        </div>
      ) : (
        <>
          <div className="pw-folder-places" data-grid={grid || undefined}>
            {localFolders.map((f) => folderButton(f.id, f.name, true))}
          </div>
          {(entries.length > 0 || children.length > 3 || query || !real) && (
            <input
              type="search"
              className="egg-input pw-search"
              placeholder="Find an item"
              aria-label="Find an item"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          )}
          <div className="pw-file-items" data-grid={grid || undefined}>
            {entries.slice(shown * 10, shown * 10 + 10).map((i) => (
              <div
                className="egg-entry"
                data-kind={i.kind}
                data-look={grid ? "grid" : "list"}
                key={key(i)}
                draggable={real || folder === "unfiled"}
                onDragStart={(e) =>
                  e.dataTransfer.setData("application/opal-placement", JSON.stringify({ item: i, from: real ? folder : "" }))
                }
              >
                <button className="egg-bare egg-entry-open" onClick={() => openOriginal(i, i.title)}>
                  <span className="egg-entry-icon">
                    <Icon
                      name={
                        i.kind === "thread"
                          ? "mail"
                          : i.kind === "record"
                            ? "circle-dot"
                            : i.kind === "view"
                              ? "table"
                              : i.kind === "publication"
                                ? "globe"
                                : "file-text"
                      }
                      size={16}
                    />
                  </span>
                  <span className="egg-entry-name">{i.title}</span>
                  <small className="egg-entry-kind">{i.kind}</small>
                </button>
                {["page", "record"].includes(i.kind) && (
                  <button
                    className="egg-icon-button"
                    aria-label={"Pin " + i.title}
                    aria-pressed={pins.some((p) => p.page === i.id)}
                    onClick={() => setPin(i.id, !pins.some((p) => p.page === i.id))}
                  >
                    <Icon name="pin" size={14} />
                  </button>
                )}
                <button
                  className="egg-icon-button"
                  aria-label={"File " + i.title}
                  onClick={() => {
                    select(i);
                    dest(data.folders.find((f) => f.id !== folder)?.id ?? "");
                  }}
                >
                  <Icon name="folder" size={15} />
                </button>
              </div>
            ))}
          </div>
          {!entries.length && !data.folders.some((f) => f.parent === folder) && !home && (
            <p className="pw-empty">{query ? "No matching items" : "No items here yet"}</p>
          )}
          {pages > 1 && (
            <div className="pw-controls">
              <button disabled={!shown} onClick={() => paging(shown - 1)}>
                Previous
              </button>
              {shown + 1} / {pages}
              <button disabled={shown + 1 === pages} onClick={() => paging(shown + 1)}>
                Next
              </button>
            </div>
          )}
          {selected && (
            <div className="pw-controls">
              <select aria-label="Destination folder" value={to} onChange={(e) => dest(e.target.value)}>
                <option value="">Folders</option>
                {data.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {breadcrumb(f.id)}
                  </option>
                ))}
              </select>
              <button className="egg-button" onClick={() => change("add", { item: selected, to, folder: real ? folder : "" })}>
                Add to folder
              </button>
              {real && (
                <>
                  <button className="egg-button" onClick={() => change("move", { item: selected, to })}>
                    Move
                  </button>
                  <button className="egg-button" onClick={() => change("unlink", { item: selected })}>
                    Remove placement
                  </button>
                </>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}

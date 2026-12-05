import { Icon } from "@egg/blocks";
import type { CatalogItem, Folder, ItemRef } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { get, post, upload } from "../api.ts";
import { toast, useStore } from "../state.ts";
import { setPin } from "../pins.ts";
import { FolderActions, type FolderAction } from "./FolderActions.tsx";
import { invalidate, linkedView, openOriginal, usePersonal } from "./store.ts";
import { DesktopSurface, type DesktopItem, type DesktopSettings, type Point } from "./DesktopSurface.tsx";
import { DesktopMenu, DesktopIconPicker, type MenuAction } from "./DesktopMenu.tsx";
import "./folders.css";

type Data = {
  folders: Folder[];
  items: CatalogItem[];
  placements: { folder: string; ref: string }[];
  revision: number;
  workspace: string;
  desktop: DesktopSettings;
};
const key = (i: ItemRef) => i.kind + ":" + i.id;
const locations: Record<string, string> = { "": "Folders", unfiled: "Unfiled", all: "All items", modules: "By module" };
const glyphs: Record<CatalogItem["kind"], string> = {
  page: "layout-dashboard",
  view: "table",
  file: "file-text",
  record: "circle-dot",
  publication: "globe",
  thread: "mail",
  conversation: "message-circle",
  curio: "sparkles",
};

export function Folders({ root = "", initial = root }: { root?: string; initial?: string }) {
  const [data, setData] = useState<Data>(),
    [grid, setGrid] = useState(() => linkedView("folders") !== "list");
  const [folder, go] = useState(initial),
    [query, search] = useState(""),
    [limit, show] = useState(80);
  const [action, edit] = useState<FolderAction>(),
    [busy, working] = useState(false);
  const [reveal, revealItem] = useState("");
  const [selected, select] = useState(""),
    [iconItem, pickIcon] = useState<DesktopItem>();
  const [menu, showMenu] = useState<{ screen: Point; point?: Point; item?: DesktopItem }>();
  const [createAt, setCreateAt] = useState<Point>();
  const input = useRef<HTMLInputElement>(null),
    pictures = useRef<HTMLInputElement>(null),
    sentinel = useRef<HTMLDivElement>(null);
  const uploadAt = useRef<Point | undefined>(undefined),
    imageFor = useRef<string | undefined>(undefined);
  const personal = usePersonal(),
    definition = useStore((s) => s.definition),
    pins = useStore((s) => s.pins);
  useEffect(() => {
    let active = true;
    get<Data>("/api/personal/folders?folder=" + encodeURIComponent(folder))
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e: Error) => {
        if (active) toast(e.message);
      });
    return () => {
      active = false;
    };
  }, [personal.version, folder]);
  useEffect(() => {
    show(80);
  }, [folder, query]);
  useEffect(() => {
    if (!sentinel.current) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) show((n) => n + 80);
    });
    observer.observe(sentinel.current);
    return () => observer.disconnect();
  }, [limit, folder, query, data]);
  if (!data || data.desktop.folder !== folder) return <span role="status">Loading folders…</span>;
  const label = (id: string) =>
    data.folders.find((f) => f.id === id)?.name ??
    locations[id] ??
    definition.egg.modules.find((m) => "module:" + m.id === id)?.name ??
    "Folders";
  const parentOf = (id: string) => data.folders.find((f) => f.id === id)?.parent ?? (id.startsWith("module:") ? "modules" : "");
  const trail = (id: string) => {
    const ids: string[] = [];
    while (id && !ids.includes(id)) {
      ids.unshift(id);
      if (id === root) break;
      id = parentOf(id);
    }
    if (!root) ids.unshift("");
    return ids;
  };
  const path = (id: string) => trail(id).map(label).join(" › ") || "Folders";
  const open = (id: string) => {
    revealItem("");
    select("");
    showMenu(undefined);
    go(id);
    search("");
    edit(undefined);
  };
  const change = async (op: string, values: Record<string, unknown> = {}) => {
    try {
      const { created } = await post<{ created?: string }>("/api/personal/folders", {
        op,
        folder,
        revision: data.revision,
        workspace: data.workspace,
        ...(op === "create" && createAt ? { point: createAt } : {}),
        ...values,
      });
      if (created) {
        search("");
        revealItem("folder:" + created);
      }
    } finally {
      invalidate();
    }
  };
  const fileHere = async (file: File, where = folder, point?: Point) => {
    const saved = await upload(file, {
      folder: where,
      workspace: data.workspace,
      ...(point ? { x: String(point.x), y: String(point.y) } : {}),
    });
    if (where === folder) {
      search("");
      revealItem("file:" + saved.id);
    }
    invalidate();
  };
  const importFiles = async (files: File[], where: string, point?: Point) => {
    working(true);
    try {
      for (const [index, file] of files.entries())
        await fileHere(file, where, point && { x: point.x + index * 20, y: point.y + index * 20 });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      working(false);
    }
  };
  const placed = new Set(data.placements.map((p) => p.ref)),
    here = new Set(data.placements.filter((p) => p.folder === folder).map((p) => p.ref));
  const matches = (name: string) => name.toLowerCase().includes(query.trim().toLowerCase());
  const entries = data.items
    .filter(
      (i) =>
        matches(i.title) &&
        (here.has(key(i)) ||
          folder === "all" ||
          (folder === "unfiled" && !placed.has(key(i))) ||
          (folder.startsWith("module:") && i.kind === "page" && i.module === folder.slice(7))),
    )
    .sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
  const revealIndex = reveal ? entries.findIndex((i) => key(i) === reveal) : -1;
  const visibleCount = Math.max(limit, revealIndex + 1);
  const childFolders = data.folders.filter((f) => f.parent === folder && matches(f.name));
  const shortcuts =
    folder === "" ? ["unfiled", "modules", "all"] : folder === "modules" ? definition.egg.modules.map((m) => "module:" + m.id) : [];
  const folders = [...shortcuts.filter((id) => matches(label(id))), ...childFolders.map((f) => f.id)];
  const items: DesktopItem[] = [
    ...folders.map((id) => ({ ref: "folder:" + id, name: label(id), kind: "Folder", glyph: "folder", folder: id })),
    ...entries
      .slice(0, visibleCount)
      .map((i) => ({
        ref: key(i),
        name: i.title,
        kind: i.kind,
        glyph: (i.kind === "page" && definition.pages[i.id]?.icon) || glyphs[i.kind],
        preview:
          i.kind === "file" && /\.(png|jpe?g|webp|gif|avif|bmp|ico)$/i.test(i.title) ? "/api/files/" + encodeURIComponent(i.id) : undefined,
      })),
  ];
  const original = (item: DesktopItem) => data.items.find((i) => key(i) === item.ref);
  const openItem = (item: DesktopItem) => {
    if (item.folder !== undefined) open(item.folder);
    else {
      const source = original(item);
      if (source) openOriginal(source, source.title);
    }
  };
  const report = (e: unknown) => toast((e as Error).message);
  const desktop = async (edit: Record<string, unknown>) => {
    await post("/api/personal/desktop", { workspace: data.workspace, folder, edit });
    invalidate();
  };
  const move = (item: DesktopItem, point: Point, into?: string) => {
    if (into === undefined) {
      if (!grid) return;
      setData({ ...data, desktop: { ...data.desktop, positions: { ...data.desktop.positions, [item.ref]: point } } });
      void desktop({ op: "position", ref: item.ref, point }).catch((e) => {
        report(e);
        invalidate();
      });
    } else if (item.folder !== undefined) {
      if (data.folders.some((f) => f.id === item.folder)) void change("reparent", { folder: item.folder, to: into }).catch(report);
    } else if (into !== "all") {
      const source = original(item);
      if (!source) return;
      const filed = here.has(item.ref);
      if (into === "unfiled" && !filed) return;
      void change(into === "unfiled" ? "unlink" : filed ? "move" : "add", { item: source, to: into }).catch(report);
    }
  };
  const create = (kind: "new" | "text", point?: Point) => {
    setCreateAt(point);
    edit({ kind });
  };
  const chooseUpload = (point?: Point) => {
    uploadAt.current = point;
    input.current?.click();
  };
  const chooseImage = (ref?: string) => {
    imageFor.current = ref;
    pictures.current?.click();
  };
  const uploadImage = async (file: File) => {
    const ref = imageFor.current;
    try {
      await upload(file, { folder, workspace: data.workspace, appearance: ref ? "icon" : "background", ...(ref ? { ref } : {}) });
      pickIcon(undefined);
      invalidate();
    } catch (e) {
      report(e);
    }
  };
  const menuActions: MenuAction[] = [];
  const add = (label: string, glyph: string, run: () => void) => menuActions.push({ label, glyph, run });
  if (menu?.item) {
    const item = menu.item,
      source = original(item);
    add("Open", "folder", () => openItem(item));
    add("Change icon…", "image", () => pickIcon(item));
    if (source) {
      add("Add to folder…", "folder", () => edit({ kind: "organize", item: source }));
      if (item.preview) add("Use as background", "image", () => void desktop({ op: "background", image: source.id }).catch(report));
      if (source.kind === "page" || source.kind === "record") {
        const pinned = pins.some((p) => p.page === source.id);
        add(pinned ? "Unpin" : "Pin", "pin", () => setPin(source.id, !pinned));
      }
    }
    if (item.folder !== undefined && data.folders.some((f) => f.id === item.folder))
      add("Edit folder…", "pen", () => {
        open(item.folder!);
        edit({ kind: "edit" });
      });
  } else if (menu) {
    const point = grid ? menu.point : undefined;
    add("New folder", "folder", () => create("new", point));
    add("New file", "file-text", () => create("text", point));
    add("Upload files…", "upload", () => chooseUpload(point));
    add("Set background image…", "image", () => chooseImage());
    if (data.desktop.background) add("Clear background", "x", () => void desktop({ op: "background", image: null }).catch(report));
  }
  return (
    <section className="fb-browser">
      <header className="fb-tools">
        <nav className="fb-path" aria-label="Folder path">
          {trail(folder).map((id, i) => (
            <span key={id}>
              {i > 0 && <Icon name="chevron-right" size={12} />}
              <button className="egg-bare" aria-current={id === folder ? "location" : undefined} onClick={() => open(id)}>
                {label(id)}
              </button>
            </span>
          ))}
        </nav>
        <div className="egg-segmented pw-switch" role="group" aria-label="Folder view">
          {["Grid", "List"].map((v) => (
            <button key={v} type="button" aria-pressed={grid === (v === "Grid")} onClick={() => setGrid(v === "Grid")}>
              {v}
            </button>
          ))}
        </div>
        <div className="fb-create">
          <button className="egg-button" onClick={() => create("new")}>
            <Icon name="folder" size={15} />
            New folder
          </button>
          <button className="egg-button" onClick={() => create("text")}>
            <Icon name="file-text" size={15} />
            New file
          </button>
          <button className="egg-button" disabled={busy} onClick={() => chooseUpload()}>
            <Icon name="upload" size={15} />
            {busy ? "Uploading…" : "Upload"}
          </button>
          <button
            className="egg-icon-button"
            aria-label="Desktop actions"
            aria-haspopup="menu"
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              showMenu({ screen: { x: r.left, y: r.bottom } });
            }}
          >
            <Icon name="more-horizontal" size={16} />
          </button>
          {selected && (
            <button
              className="egg-icon-button"
              aria-label="Selected item actions"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                showMenu({ screen: { x: r.left, y: r.bottom }, item: items.find((i) => i.ref === selected) });
              }}
            >
              <Icon name="pen" size={15} />
            </button>
          )}
          <input
            type="file"
            hidden
            ref={input}
            aria-label="Upload files"
            multiple
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              void importFiles(files, folder, uploadAt.current);
            }}
          />
          <input
            type="file"
            hidden
            ref={pictures}
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif,image/bmp,image/x-icon"
            aria-label="Choose image"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void uploadImage(file);
            }}
          />
        </div>
        <label className="fb-search">
          <Icon name="search" size={14} />
          <input
            type="search"
            className="egg-input"
            placeholder="Search this folder"
            aria-label="Find an item"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </header>
      <DesktopSurface
        more={() => {
          if (entries.length > visibleCount) show(visibleCount + 80);
        }}
        items={items}
        grid={grid}
        settings={data.desktop}
        selected={selected}
        reveal={reveal}
        select={select}
        open={openItem}
        move={move}
        files={(files, point, into) => void importFiles(files, into ?? folder, grid && into === undefined ? point : undefined)}
        menu={(screen, point, item) => showMenu({ screen, point, item })}
      />
      {menu && <DesktopMenu point={menu.screen} actions={menuActions} close={() => showMenu(undefined)} />}
      {iconItem && (
        <DesktopIconPicker
          name={iconItem.name}
          close={() => pickIcon(undefined)}
          choose={(icon) => {
            void desktop({ op: "icon", ref: iconItem.ref, icon, image: null })
              .then(() => pickIcon(undefined))
              .catch(report);
          }}
          reset={() => {
            void desktop({ op: "icon", ref: iconItem.ref, icon: null, image: null })
              .then(() => pickIcon(undefined))
              .catch(report);
          }}
          image={() => chooseImage(iconItem.ref)}
        />
      )}
      {entries.length > visibleCount && (
        <div ref={sentinel}>
          <button className="egg-button" onClick={() => show((n) => n + 80)}>
            Show more items
          </button>
        </div>
      )}
      {!entries.length && !childFolders.length && !shortcuts.some((id) => matches(label(id))) && (
        <p className="pw-empty">{query ? "No matching items" : "Empty folder"}</p>
      )}
      {action && (
        <FolderActions
          action={action}
          folder={folder}
          folders={data.folders}
          title={label(folder)}
          path={path}
          writablePlacement={action.kind === "organize" && here.has(key(action.item))}
          close={() => edit(undefined)}
          parent={() => open(parentOf(folder))}
          createFile={(f) => fileHere(f, folder, createAt)}
          change={change}
        />
      )}
    </section>
  );
}

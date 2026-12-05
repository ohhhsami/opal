import type { Definition, CatalogItem, Folder, ItemRef } from "@egg/schema";
import { randomUUID } from "node:crypto";
import type { WorkspaceIndex } from "./index.ts";
import { signature } from "./index.ts";
import { HttpError } from "../http/router.ts";

export const refKey = (r: ItemRef) => r.kind + ":" + r.id;
export type FolderEdit = {
  op: "create" | "rename" | "remove" | "reparent" | "add" | "move" | "unlink";
  folder: string;
  to?: string;
  name?: string;
  item?: ItemRef;
  revision: number;
};
export class Catalog {
  readonly index: WorkspaceIndex;
  private definition?: Definition;
  private account: () => string | null;
  constructor(index: WorkspaceIndex, account: () => string | null = () => null) {
    this.index = index;
    this.account = account;
  }
  get db() {
    return this.index.db;
  }
  get revision() {
    return Number(this.db.meta("folders:revision") ?? 0);
  }
  roots() {
    return this.db.all<Folder>("SELECT * FROM personal_folders ORDER BY name COLLATE NOCASE,id");
  }
  imports() {
    if (this.definition === this.index.egg.definition) return;
    this.db.transaction(() => {
      // Keep the owner's files and folders reachable if their module is removed.
      const modules = new Set(this.index.egg.definition.egg.modules.map(m => "module:" + m.id));
      const used = this.db.all<{ location: string }>(
        "SELECT parent AS location FROM personal_folders WHERE parent LIKE 'module:%' UNION SELECT folder FROM personal_placements WHERE folder LIKE 'module:%'",
      );
      for (const { location } of used) {
        if (modules.has(location)) continue;
        this.db.run("UPDATE personal_folders SET parent='',revision=revision+1 WHERE parent=?", location);
        this.db.run("INSERT OR IGNORE INTO personal_placements(folder,ref,origin,position,revision) SELECT '',ref,origin,position,revision+1 FROM personal_placements WHERE folder=?", location);
        this.db.run("DELETE FROM personal_placements WHERE folder=?", location);
        this.db.setMeta("folders:revision", String(this.revision + 1));
      }
      for (const p of Object.values(this.index.egg.definition.pages))
        for (const b of p.components) {
          if (b.component !== "FolderView" || !Array.isArray(b.items)) continue;
          const key = JSON.stringify([p.id, b.id]);
          if (this.db.get("SELECT 1 FROM personal_imports WHERE block=?", key)) continue;
          const root = "import-" + signature(key);
          const child = (id: unknown) => (id ? root + "-" + signature(id) : root);
          this.db.run("INSERT INTO personal_folders(id,parent,name) VALUES(?,'',?)", root, p.title);
          for (const [position, i] of b.items.entries()) {
            if (!i || typeof i.ref !== "string") continue;
            if (i.kind === "folder")
              this.db.run(
                "INSERT OR IGNORE INTO personal_folders(id,parent,name) VALUES(?,?,?)",
                child(i.ref),
                child(i.in),
                i.label ?? "Folder",
              );
            else if (["page", "view", "record", "file"].includes(i.kind))
              this.db.run(
                "INSERT OR IGNORE INTO personal_placements(folder,ref,origin,position) VALUES(?,?,?,?)",
                child(i.in),
                refKey({ kind: i.kind, id: i.ref }),
                "import",
                position,
              );
          }
          this.db.run("INSERT INTO personal_imports VALUES(?,?)", key, root);
          this.db.setMeta("folders:revision", String(this.revision + 1));
        }
    });
    this.definition = this.index.egg.definition;
  }
  hasPublications() {
    return !!this.db.get("SELECT 1 FROM personal_publications WHERE account=? LIMIT 1", this.account());
  }
  items(): CatalogItem[] {
    const def = this.index.egg.definition;
    const records = this.db.all<{ id: string; collection: string; data: string }>(
      "SELECT id,collection,data FROM records WHERE deleted_at IS NULL",
    );
    return [
      ...this.db
        .all<{
          id: string;
          title: string; preview?: string;
        }>(`SELECT id,json_extract(json,'$.title') AS title,json_extract(json,'$.image') AS preview FROM curio_library WHERE NOT EXISTS(SELECT 1 FROM personal_state WHERE key='curio:'||curio_library.id AND facet='hidden') GROUP BY id`)
        .map((r) => ({ ...r, kind: "curio" as const })),
      ...Object.values(def.pages)
        .filter((p) => p.kind !== "record")
        .map((p) => ({ kind: "page" as const, id: p.id, title: p.title, module: p.module })),
      ...Object.values(def.views)
        .filter((v) => def.collections[v.collection])
        .map((v) => ({
          kind: "view" as const,
          id: v.id,
          title: v.name ?? def.collections[v.collection].name,
          module: def.collections[v.collection].module,
        })),
      ...this.db
        .all<{ id: string; title: string; publishedKind?: "site" | "document" }>("SELECT p.id,p.title,k.kind AS publishedKind FROM personal_publications p LEFT JOIN personal_publication_kinds k USING(account,id) WHERE p.account=?", this.account())
        .map((p) => ({ ...p, kind: "publication" as const })),
      ...records.flatMap((r) => {
        const c = def.collections[r.collection];
        return c ? [{ kind: "record" as const, id: r.id, title: String(JSON.parse(r.data)[c.title] ?? c.name), module: c.module }] : [];
      }),
      ...this.db
        .all<{ id: string; name: string; mime: string }>("SELECT id,name,mime FROM files WHERE coalesce(source,'')<>'appearance'")
        .map((f) => ({ kind: "file" as const, id: f.id, title: f.name, mime: f.mime })),
      ...this.db
        .all<{ thread: string; sender: string }>("SELECT thread,sender FROM personal_messages GROUP BY thread")
        .map((m) => ({ kind: "thread" as const, id: m.thread, title: m.sender })),
    ];
  }
  placements() {
    return this.db.all<{ folder: string; ref: string }>("SELECT folder,ref FROM personal_placements ORDER BY position,rowid");
  }
  isLocation(id: string, folders = this.roots()) {
    return ["", "all", "unfiled", "modules"].includes(id) || folders.some((f) => f.id === id) ||
      this.index.egg.definition.egg.modules.some((m) => "module:" + m.id === id);
  }
  placeUploadedFile(id: string, folder: string) {
    if (!this.isLocation(folder)) throw new HttpError(404, "Folder removed");
    if (folder === "unfiled" || folder === "all") return;
    const ref = refKey({ kind: "file", id });
    this.db.run(
      "INSERT INTO personal_placements(folder,ref,origin,revision,position) SELECT ?,?,'user',?,coalesce(max(position)+1,0) FROM personal_placements WHERE folder=?",
      folder, ref, this.revision + 1, folder,
    );
    this.index.remember(ref, "filed", "1");
    this.db.setMeta("folders:revision", String(this.revision + 1));
  }
  edit(edit: FolderEdit, origin = "user") {
    this.imports();
    const { op, folder, to = "", item } = edit;
    return this.db.transaction(() => {
      const folders = this.roots();
      const roots = new Map(folders.map((f) => [f.id, f]));
      if (edit.revision !== this.revision) throw new HttpError(409, "Folders changed. Try again.");
      if (!this.isLocation(folder, folders) || !this.isLocation(to, folders)) throw new HttpError(404, "Folder removed");
      if (["rename", "remove", "reparent"].includes(op) && !roots.has(folder)) throw new HttpError(400, "Choose a folder");
      let created: string | undefined;
      const name = edit.name?.trim().slice(0, 80);
      if (op === "create" || op === "rename") {
        if (!name) throw new HttpError(400, "Name the folder");
        if (op === "create") {
          created = randomUUID();
          this.db.run("INSERT INTO personal_folders(id,parent,name) VALUES(?,?,?)", created, folder, name);
        }
        else this.db.run("UPDATE personal_folders SET name=?,revision=revision+1 WHERE id=?", name, folder);
      } else if (op === "reparent") {
        const seen = new Set([folder]);
        for (let at = to; at; at = roots.get(at)?.parent ?? "") {
          if (seen.has(at)) throw new HttpError(409, "A folder cannot contain itself");
          seen.add(at);
        }
        this.db.run("UPDATE personal_folders SET parent=?,revision=revision+1 WHERE id=?", to, folder);
      } else if (op === "remove") {
        const parent = roots.get(folder)?.parent;
        if (parent === undefined) throw new HttpError(400, "Choose a folder");
        this.db.run("UPDATE personal_folders SET parent=?,revision=revision+1 WHERE parent=?", parent, folder);
        if (parent !== "unfiled" && parent !== "all") this.db.run(
          "INSERT OR IGNORE INTO personal_placements(folder,ref,origin,position,revision) SELECT ?,ref,origin,position,revision+1 FROM personal_placements WHERE folder=?",
          parent,
          folder,
        );
        this.db.run("INSERT OR REPLACE INTO personal_state SELECT ref,'filed','1' FROM personal_placements WHERE folder=?", folder);
        this.db.run("DELETE FROM personal_placements WHERE folder=?", folder);
        this.db.run("UPDATE personal_imports SET root=? WHERE root=?", parent, folder);
        this.db.run("DELETE FROM desktop_backgrounds WHERE folder=?", folder);
        this.db.run("DELETE FROM desktop_positions WHERE folder=? OR ref=?", folder, "folder:"+folder);
        this.db.run("DELETE FROM desktop_icons WHERE ref=?", "folder:"+folder);
        this.db.run("DELETE FROM personal_folders WHERE id=?", folder);
      } else {
        if (!item || !this.items().some((i) => refKey(i) === refKey(item))) throw new HttpError(404, "Item unavailable");
        const key = refKey(item);
        if (origin !== "user" && this.db.get("SELECT 1 FROM personal_state WHERE key=? AND facet='filed'", key)) return;
        if (op === "move" || op === "unlink") this.db.run("DELETE FROM personal_placements WHERE folder=? AND ref=?", folder, key);
        if (op !== "unlink" && to !== "unfiled" && to !== "all")
          this.db.run(
            "INSERT OR IGNORE INTO personal_placements(folder,ref,origin,revision,position) SELECT ?,?,?,?,coalesce(max(position)+1,0) FROM personal_placements WHERE folder=?",
            to,
            key,
            origin,
            this.revision + 1,
            to,
          );
        if (origin === "user") this.index.remember(key, "filed", "1");
      }
      this.db.setMeta("folders:revision", String(this.revision + 1));
      return created;
    });
  }
}

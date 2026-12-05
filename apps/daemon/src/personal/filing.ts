import { scopeAllows } from "@egg/schema";
import type { Services } from "../services.ts";

// Delivery may follow the owner's explicit folder name or a single already-filed source record.
export function fileDelivery(s: Services, helper: string, file: string, run: string, request?: string | null) {
  const db = s.egg.db,
    catalog = s.personal.catalog;
  const asked =
    (request && db.get<{ text: string }>("SELECT text FROM requests WHERE id=?", request)?.text) ||
    db.get<{ request: string }>("SELECT request FROM runs WHERE id=? AND origin='chat'", run)?.request;
  if (!asked) return;
  catalog.imports();
  const folders = catalog.roots();
  const pattern = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const names = folders.filter((f) =>
    new RegExp("(?:folder\\s+[\"“']?" + pattern(f.name) + "(?:[\"”']|\\b)|\\b" + pattern(f.name) + "[\"”']?\\s+folder\\b)", "i").test(
      asked,
    ),
  );
  const links = new Set(names.map((f) => f.id));
  const h = s.egg.definition.hatchlings[helper];
  if (!h) return;
  if (!links.size)
    for (const id of asked.match(/\br_[a-z0-9_]+\b/g) ?? []) {
      const record = s.personal.index.active(id);
      if (record && scopeAllows(h.scope.read, record.collection))
        for (const p of catalog.placements()) if (p.ref === "record:" + id && p.folder) links.add(p.folder);
    }
  if (links.size !== 1) return;
  catalog.edit({ op: "add", folder: "", to: [...links][0], item: { kind: "file", id: file }, revision: catalog.revision }, helper);
}

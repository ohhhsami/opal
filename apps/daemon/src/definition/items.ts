// Record titles by collection, for the checker's one-page-per-item rule and the tidy list. A few hundred each is
// plenty: a page named after an item matches one of the records the user has.
import type { ItemTitles } from "@egg/checker";
import type { Definition } from "@egg/schema";
import type { Db } from "../data/db.ts";

const PER_COLLECTION = 300;

export function itemTitles(db: Db, def: Definition): ItemTitles {
  const out: ItemTitles = {};
  for (const c of Object.values(def.collections)) {
    const rows = db.all<{ data: string }>("SELECT data FROM records WHERE collection = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT ?", c.id, PER_COLLECTION);
    out[c.id] = rows.map((r) => { try { return (JSON.parse(r.data) as Record<string, unknown>)[c.title]; } catch { return undefined; } }).filter((t): t is string => typeof t === "string" && t.trim().length > 0);
  }
  return out;
}

// What search can find, written the moment the thing itself is written: a record with its fields and its design,
// a page with every tab, section, slide and line on it, a website with every page of it. Nothing is crawled and no
// model reads anything: each indexer reads the structure of what it indexes (plan/02-data-model.md).
import { placesOf } from "@egg/blocks/defs";
import { assistantName, type Collection, type Component, compositionOf, type Definition, display, type EggRecord, type HitPlace, htmlText, notesOf, valueOf, visibleFields } from "@egg/schema";
import type { Db } from "./db.ts";
import { allRecords } from "./records.ts";
import { indexFilesSoon } from "./search-files.ts";
import { put, type Src, stamped, stampOf } from "./search-rows.ts";
import { indexSites } from "./search-sites.ts";

/** Raised when what is indexed, or how, changes: every egg then rebuilds its index once, on opening. */
export const INDEX_VERSION = "2";

const crumbOf = (parts: string[]) => parts.filter(Boolean).join(" › ");

/** One row per place on a surface. Embeds and files are handed back: their text is not in the component list. */
function putPlaces(db: Db, components: Component[], home: string, at: HitPlace, name: string, src: Src) {
  const places = placesOf(components);
  places.forEach((p, i) => {
    if (p.component === "Embed" || p.component === "File") return;
    // A page's own title as a heading on it says nothing its page row does not.
    if (!p.trail.length && !p.text && p.title.toLowerCase() === name.toLowerCase()) return;
    put(db, { ref: `${home}#${i}`, kind: "place", title: p.title, text: p.text, home, place: { ...at, block: p.block }, crumb: crumbOf([name, ...p.trail]), src });
  });
  return places;
}

/** HTML written into a page as one block: its headings and text, each a place that opens the page at that block. */
function putHtml(db: Db, html: string, home: string, at: HitPlace, name: string, src: Src, key: string): void {
  const read = htmlText(html);
  read.sections.forEach((s, i) => {
    if (!s.head && !s.text) return;
    put(db, { ref: `${key}#${i}`, kind: "place", title: s.head || read.title || name, text: s.text, home, place: at, crumb: crumbOf([name, s.head && read.title && read.title !== name ? read.title : ""]), src });
  });
}

export function indexRecord(db: Db, record: EggRecord, collection: Collection | undefined): void {
  db.run("DELETE FROM search WHERE home = ?", record.id);
  if (!collection || record.deletedAt) return;
  const title = collection.fields.find((f) => f.id === collection.title);
  const name = title ? display(valueOf(record, title, collection), title) : record.id;
  const fields = visibleFields(collection).filter((f) => f.type !== "relation").map((f) => display(valueOf(record, f, collection), f)).filter(Boolean).join(" · ");
  put(db, { ref: record.id, kind: "record", collection: collection.id, title: name, text: [fields, notesOf(record.body)].filter(Boolean).join(" · "), home: record.id, src: "record" });
  // A delivered record carries a design: each slide, section and point of it is a place of its own.
  const design = compositionOf(record.body);
  if (design) putPlaces(db, design.components as Component[], record.id, { record: record.id }, name, "record");
}

/** Pages, collections, hatchlings and websites are indexed again whenever the definition reloads. */
export function indexDefinition(db: Db, def: Definition, dir?: string): void {
  db.transaction(() => {
    db.run("DELETE FROM search WHERE src = 'def'");
    /** Which page shows each website, and in which block. */
    const sites = new Map<string, { page: string; block: string; name: string }>();
    const modules = new Map(def.egg.modules.map((m) => [m.id, m.name]));
    for (const p of Object.values(def.pages)) {
      put(db, { ref: p.id, kind: "page", title: p.title, text: (p.module && modules.get(p.module)) ?? p.module ?? "", home: p.id, src: "def" });
      for (const place of putPlaces(db, p.components as Component[], p.id, { page: p.id }, p.title, "def")) {
        if (place.site && !sites.has(place.site)) sites.set(place.site, { page: p.id, block: place.block, name: p.title });
        if (!place.html) continue;
        // What the embed said of itself when it was last shown stands until its HTML changes.
        const key = `seen:${p.id}/${place.block}`;
        if (stamped(db, key) === stampOf(place.html)) continue;
        db.run("DELETE FROM search WHERE src = 'seen' AND home = ? AND ref LIKE ?", p.id, `${key}#%`);
        db.run("DELETE FROM indexed WHERE key = ?", key);
        putHtml(db, place.html, p.id, { page: p.id, block: place.block }, p.title, "def", `${p.id}/${place.block}`);
      }
    }
    for (const c of Object.values(def.collections)) put(db, { ref: c.id, kind: "collection", collection: c.id, title: c.name, text: c.fields.map((f) => f.name).join(" "), home: c.id, src: "def" });
    for (const h of Object.values(def.hatchlings)) put(db, { ref: h.id, kind: "hatchling", title: assistantName(h), text: h.job, home: h.id, src: "def" });
    if (dir) indexSites(db, dir, sites);
  });
}

/** After an update that changed the index, every record and file is indexed again, once. */
export function ensureIndex(db: Db, def: Definition, eggDir: string): void {
  if (db.meta("search") !== INDEX_VERSION) {
    db.transaction(() => {
      db.run("DELETE FROM search WHERE src IN ('record', 'file')");
      db.run("DELETE FROM indexed WHERE key LIKE 'file:%'");
      for (const r of allRecords(db)) { try { indexRecord(db, r, def.collections[r.collection]); } catch { /* one record that cannot be read does not stop the rest */ } }
      db.setMeta("search", INDEX_VERSION);
    });
  }
  indexFilesSoon(db, eggDir);
}

// Websites and embeds in the index. A website's files are read as they are written; what its scripts write once it
// runs is told by the page itself, through the bridge, when it is shown, or read in Chrome behind the scenes when a
// page is built by script and has never been shown (plan/02-data-model.md).
import { type Definition, htmlText, type HtmlText, type SeenPage, seenSections } from "@egg/schema";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "./db.ts";
import { put, type Src, stamp as setStamp, stamped, stampOf } from "./search-rows.ts";

type Holder = { page: string; block: string; name: string };
const MAX_FILES = 300;
const MAX_BYTES = 3 * 1024 * 1024;
/** A page with scripts and less text than this in its file is taken to be built by them. */
const THIN = 400;

/** Every HTML file of a website, as paths from its folder. */
function htmlFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (at: string, rel: string) => {
    let names: string[] = [];
    try { names = readdirSync(at).sort(); } catch { return; }
    for (const name of names) {
      if (out.length >= MAX_FILES || name.startsWith(".") || name === "node_modules") continue;
      const full = join(at, name);
      try {
        const st = statSync(full);
        if (st.isDirectory()) walk(full, `${rel}${name}/`);
        else if (/\.html?$/i.test(name) && st.size <= MAX_BYTES) out.push(rel + name);
      } catch { /* gone while reading */ }
    }
  };
  walk(root, "");
  return out;
}

function putSections(db: Db, key: string, file: string, holder: Holder, title: string, sections: HtmlText["sections"], src: Src): number {
  const place = { page: holder.page, block: holder.block, file };
  const name = title && title.toLowerCase() !== holder.name.toLowerCase() ? title : "";
  let chars = 0;
  // The page of the website itself, by its own title: a way in, like a tab.
  if (name && !sections.some((s) => s.head.toLowerCase() === name.toLowerCase())) put(db, { ref: `${key}#t`, kind: "place", title: name, home: key, place, crumb: holder.name, src });
  sections.forEach((s, i) => {
    chars += s.head.length + s.text.length;
    put(db, { ref: `${key}#${i}`, kind: "place", title: s.head || name || holder.name, text: s.text, home: key, place, crumb: [holder.name, s.head ? name : ""].filter(Boolean).join(" › "), src });
  });
  return chars;
}

let reader: ((site: string, file: string) => Promise<SeenPage | null>) | null = null;
/** The daemon gives a way to read a page as Chrome renders it. Without one, such pages are read when first shown. */
export function setSiteReader(read: typeof reader): void { reader = read; }

const waiting: (() => Promise<void>)[] = [];
let reading = false;
async function drain(): Promise<void> {
  if (reading) return;
  reading = true;
  try { for (let job = waiting.shift(); job; job = waiting.shift()) await job().catch(() => undefined); } finally { reading = false; }
}

/** Indexes each website shown on a page, file by file, leaving alone a file that has not changed. */
export function indexSites(db: Db, dir: string, sites: Map<string, Holder>): void {
  const live = new Set<string>();
  for (const [site, holder] of sites) {
    const root = join(dir, "sites", site);
    if (!existsSync(root)) continue;
    for (const file of htmlFiles(root)) {
      const key = `site:${site}/${file}`;
      live.add(key);
      let stamp = "";
      let html = "";
      try { const st = statSync(join(root, file)); stamp = `${st.mtimeMs}:${st.size}:${holder.page}:${holder.block}`; } catch { continue; }
      if (stamped(db, key) === stamp) continue;
      try { html = readFileSync(join(root, file), "utf8"); } catch { continue; }
      db.run("DELETE FROM search WHERE home = ?", key);
      db.run("DELETE FROM indexed WHERE key = ?", `seen:${key}`);
      const read = htmlText(html);
      const chars = putSections(db, key, file, holder, read.title, read.sections, "site");
      setStamp(db, key, stamp);
      if (reader && read.scripted && chars < THIN) {
        const use = reader;
        waiting.push(async () => {
          const seen = await use(site, file);
          // Only if the file is still the one that was read, and the page has not said more of itself since.
          try { if (seen && stamped(db, key) === stamp) putSeen(db, key, file, holder, seen); } catch { /* the egg was closed meanwhile */ }
        });
      }
    }
  }
  for (const { key } of db.all<{ key: string }>("SELECT key FROM indexed WHERE key LIKE 'site:%'")) {
    if (live.has(key)) continue;
    db.run("DELETE FROM search WHERE home = ?", key);
    db.run("DELETE FROM indexed WHERE key = ? OR key = ?", key, `seen:${key}`);
  }
  if (waiting.length) setTimeout(() => void drain(), 200).unref();
}

const clean = (seen: SeenPage): SeenPage => ({
  file: String(seen.file ?? "").slice(0, 300), title: String(seen.title ?? "").slice(0, 200),
  heads: (Array.isArray(seen.heads) ? seen.heads : []).slice(0, 200).map((h) => String(h).slice(0, 200)), text: String(seen.text ?? "").slice(0, 400_000),
});

function putSeen(db: Db, key: string, file: string, holder: Holder, seen: SeenPage): void {
  const stamp = stampOf(`${seen.title}\n${seen.text}`);
  if (stamped(db, `seen:${key}`) === stamp) return;
  db.transaction(() => {
    db.run("DELETE FROM search WHERE home = ?", key);
    putSections(db, key, file, holder, seen.title, seenSections(seen), "seen");
    setStamp(db, `seen:${key}`, stamp);
  });
}

/**
 * What an embed or a website said of itself when it was shown: every word on it, the ones its scripts wrote
 * included. It replaces what was read from the file, until the file changes.
 */
export function indexSeen(db: Db, def: Definition, dir: string, at: { page: string; block: string }, said: SeenPage): void {
  const page = def.pages[at.page];
  const embed = page?.components.find((c) => c.id === at.block && c.component === "Embed");
  if (!page || !embed) return;
  const seen = clean(said);
  if (!seen.text.trim() && !seen.heads.length) return;
  const holder = { page: page.id, block: embed.id, name: page.title };
  if (typeof embed.site === "string") {
    // The frame says where it is: /api/site/<folder>/<file>. Anything else is not this website.
    let rest: string | undefined;
    try { rest = decodeURIComponent(seen.file).split(`/api/site/${embed.site}/`)[1]?.split(/[?#]/)[0]; } catch { /* not an address */ }
    if (rest === undefined) return;
    const root = join(dir, "sites", embed.site);
    // A website that is a document has no index: its one file is served in its place.
    const file = (rest && rest !== "index.html" ? [rest] : ["index.html", "document.html"]).find((f) => /^[A-Za-z0-9_.\-/]+$/.test(f) && !f.split("/").includes("..") && existsSync(join(root, f)));
    if (!file) return;
    putSeen(db, `site:${embed.site}/${file}`, file, holder, seen);
    return;
  }
  if (typeof embed.html !== "string") return;
  const key = `seen:${page.id}/${embed.id}`;
  const stamp = stampOf(embed.html);
  db.transaction(() => {
    db.run("DELETE FROM search WHERE home = ? AND (ref LIKE ? OR ref LIKE ?)", page.id, `${page.id}/${embed.id}#%`, `${key}#%`);
    seenSections(seen).forEach((s, i) => put(db, { ref: `${key}#${i}`, kind: "place", title: s.head || seen.title || page.title, text: s.text, home: page.id, place: { page: page.id, block: embed.id }, crumb: page.title, src: "seen" }));
    setStamp(db, key, stamp);
  });
}

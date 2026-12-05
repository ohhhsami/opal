// What in an egg can be put online, and its files when it is: a website page, an HTML page written inline,
// an HTML file, or a text file as a document. The source's name is what keeps its address when published again.
import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { DOCUMENT_FILE, LEGACY_SITE_MANIFEST_FILE, lookOf, SITE_LIMITS, SITE_MANIFEST_FILE, SiteManifest, type Page, type VisitorCheck, type GameRules } from "@egg/schema";
import { query } from "../data/query.ts";
import type { Egg } from "../egg.ts";
import { documentPage, markdownToHtml } from "./markdown.ts";

export type Candidate = { source: string; title: string; kind: "site" | "document"; together: boolean; login: "none" | "egg"; page?: string; file?: string };
export type Gathered = Candidate & { gameRules?: GameRules; verify?: VisitorCheck; about: string; topics?: string[]; files: { path: string; bytes: () => Buffer; size: number }[]; data?: unknown };

type Block = { id: string; component: string; site?: string; html?: string; file?: string; children?: string[] };
/** The one Embed a page is, if that is all it is. */
function embedOf(page: Page): Block | null {
  const blocks = page.components as unknown as Block[];
  const embeds = blocks.filter((b) => b.component === "Embed" && (b.site || b.html));
  return embeds.length === 1 && blocks.length <= 2 ? embeds[0]! : null;
}

// Read pre-Opal sites in place. Neither settings file belongs in the visitor's package.
const manifestNames = [SITE_MANIFEST_FILE, LEGACY_SITE_MANIFEST_FILE];

function manifestIn(dir: string): SiteManifest {
  const file = manifestNames.map(name => join(dir, name)).find(path => existsSync(path));
  return SiteManifest.parse(file ? JSON.parse(readFileSync(file, "utf8")) : {});
}

/** Every file under a folder, as paths with forward slashes. Links are not followed: a site is its own files. */
function walk(dir: string, base = dir, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const path = join(dir, name);
    const stat = lstatSync(path);
    if (stat.isDirectory()) walk(path, base, out);
    else if (stat.isFile()) out.push(relative(base, path).split(sep).join("/"));
  }
  return out;
}

type FileRow = { id: string; name: string; mime: string | null; size: number };
const publishableFile = (row: FileRow): "site" | "document" | null => {
  const look = lookOf(row.name, row.mime);
  return look === "html" ? "site" : look === "markdown" || (look === "text" && /\.txt$/i.test(row.name)) ? "document" : null;
};
const titleOf = (name: string): string => name.replace(/\.[A-Za-z0-9]+$/, "").replace(/[-_]+/g, " ").trim().slice(0, 120) || "Untitled";

/** `roots` are where a site's folder may be: a run's own tree first, so a hatchling can publish what it just wrote. */
export function candidates(egg: Egg, roots: string[] = [egg.store.dir]): Candidate[] {
  const out: Candidate[] = [];
  for (const page of Object.values(egg.definition.pages)) {
    const embed = embedOf(page);
    if (!embed) continue;
    const dir = embed.site ? roots.map((r) => join(r, "sites", embed.site!)).find((d) => existsSync(join(d, "index.html")) || existsSync(join(d, DOCUMENT_FILE))) : null;
    if (embed.site && !dir) continue;
    const m = dir ? manifestIn(dir) : SiteManifest.parse({});
    out.push({ source: `page:${page.id}`, title: m.title ?? page.title, kind: m.kind, together: m.together, login: m.login, page: page.id });
  }
  for (const row of egg.db.all<FileRow>("SELECT id, name, mime, size FROM files ORDER BY at DESC LIMIT 200")) {
    const kind = publishableFile(row);
    if (kind && row.size <= SITE_LIMITS.file) out.push({ source: `file:${row.id}`, title: titleOf(row.name), kind, together: false, login: "none", file: row.id });
  }
  return out;
}

export function gather(egg: Egg, source: string, roots: string[] = [egg.store.dir]): Gathered {
  const found = candidates(egg, roots).find((c) => c.source === source);
  if (!found) throw new Error("That cannot be published");
  if (found.file) {
    const row = egg.db.get<FileRow>("SELECT id, name, mime, size FROM files WHERE id = ?", found.file)!;
    const bytes = (): Buffer => readFileSync(join(egg.dir, "files", row.id));
    if (found.kind === "site") return { ...found, about: "", files: [{ path: "index.html", bytes, size: row.size }] };
    const text = bytes().toString("utf8");
    const html = Buffer.from(documentPage(found.title, /\.txt$/i.test(row.name) ? markdownToHtml(text.replace(/^(#|>|\s*[-*+]\s|\s*\d+[.)]\s)/gm, "\\$1")) : markdownToHtml(text)));
    return { ...found, about: "", files: [{ path: DOCUMENT_FILE, bytes: () => html, size: html.length }] };
  }
  const page = egg.definition.pages[found.page!]!;
  const embed = embedOf(page)!;
  // The page's own queries, as they are now: egg.data on the published site.
  const data = Object.fromEntries(Object.entries(page.data ?? {}).map(([name, spec]) => { try { return [name, query(egg.db, egg.definition, spec)]; } catch { return [name, { kind: "rows", rows: [] }]; } }));
  if (!embed.site) {
    const html = Buffer.from(embed.html ?? "");
    return { ...found, about: "", data, files: [{ path: "index.html", bytes: () => html, size: html.length }] };
  }
  const dir = roots.map((r) => join(r, "sites", embed.site!)).find((d) => existsSync(d))!;
  const paths = walk(dir).filter((p) => !manifestNames.includes(p));
  if (paths.length > SITE_LIMITS.files) throw new Error(`A site holds up to ${SITE_LIMITS.files} files`);
  const files = paths.map((path) => ({ path, bytes: () => readFileSync(join(dir, path)), size: lstatSync(join(dir, path)).size }));
  const total = files.reduce((n, f) => n + f.size, 0);
  if (total > SITE_LIMITS.bytes || files.some((f) => f.size > SITE_LIMITS.file)) throw new Error("That site is too large to publish");
  const frozen = files.map(f => {
    const bytes = f.bytes();
    if (bytes.length !== f.size) throw new Error("Site files changed while packaging");
    return { ...f, bytes: () => bytes };
  });
  const manifest = manifestIn(dir);
  return { ...found, verify: manifest.verify, gameRules: manifest.gameRules, about: manifest.about ?? "", topics: manifest.topics, data, files: frozen };
}

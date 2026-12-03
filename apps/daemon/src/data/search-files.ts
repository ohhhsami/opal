// The words inside a kept file, for search: PDF, Word, slides, sheets, HTML, Markdown and plain text. Read once per
// file, a moment after it is kept, so nothing waits on it. A picture, a film or a sound has no words and is left out.
import { htmlText, lookOf } from "@egg/schema";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import type { Db } from "./db.ts";
import { put, stamp, stamped } from "./search-rows.ts";

const MAX_BYTES = 60 * 1024 * 1024;
const MAX_CHARS = 600_000;
/** A long file is several rows, so a hit shows the lines around the match and no row is cut short. */
const PART = 8000;

/** The named members of a zip file (a .docx or .pptx is one), inflated. No zip64: such a file is not a document. */
export function unzip(bytes: Buffer, want: (name: string) => boolean): { name: string; data: Buffer }[] {
  const out: { name: string; data: Buffer }[] = [];
  let end = bytes.length - 22;
  while (end >= 0 && bytes.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) return out;
  let at = bytes.readUInt32LE(end + 16);
  for (let n = bytes.readUInt16LE(end + 10); n > 0 && at + 46 <= bytes.length && bytes.readUInt32LE(at) === 0x02014b50; n--) {
    const method = bytes.readUInt16LE(at + 10);
    const size = bytes.readUInt32LE(at + 20);
    const nameLen = bytes.readUInt16LE(at + 28);
    const local = bytes.readUInt32LE(at + 42);
    const name = bytes.subarray(at + 46, at + 46 + nameLen).toString("utf8");
    at += 46 + nameLen + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
    if (!want(name) || local + 30 > bytes.length) continue;
    const from = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const raw = bytes.subarray(from, from + size);
    try { out.push({ name, data: method === 0 ? raw : inflateRawSync(raw) }); } catch { /* a member that cannot be read is skipped */ }
  }
  return out;
}

const xmlText = (xml: string, tag: string, breakAt: string) => xml.replace(new RegExp(`</${breakAt}>`, "g"), "\n").replace(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>|<[^>]+>`, "g"), (_, t?: string) => t ?? "")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const order = (name: string) => Number(/(\d+)\.xml$/.exec(name)?.[1] ?? 0);

async function pdfText(bytes: Buffer): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  try {
    const pdf = await task.promise;
    const pages: string[] = [];
    for (let i = 1, chars = 0; i <= Math.min(pdf.numPages, 400) && chars < MAX_CHARS; i++) {
      const content = await (await pdf.getPage(i)).getTextContent();
      const text = content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "")).join("");
      pages.push(text);
      chars += text.length;
    }
    return pages.join("\n");
  } finally { await task.destroy().catch(() => undefined); }
}

async function sheetText(bytes: Buffer): Promise<string> {
  const XLSX = await import("xlsx");
  const book = XLSX.read(bytes, { type: "buffer", dense: true });
  return book.SheetNames.slice(0, 20).map((name) => `${name}\n${XLSX.utils.sheet_to_csv(book.Sheets[name]!, { FS: " · ", blankrows: false })}`).join("\n");
}

/** The text of a file, or "" when it holds none Egg can read. */
export async function fileText(path: string, name: string, mime?: string | null): Promise<string> {
  const look = lookOf(name, mime);
  if (!["pdf", "word", "sheet", "slides", "html", "markdown", "text"].includes(look) || statSync(path).size > MAX_BYTES) return "";
  const bytes = readFileSync(path);
  if (look === "pdf") return pdfText(bytes);
  if (look === "sheet") return /\.(csv|tsv)$/i.test(name) ? bytes.toString("utf8") : sheetText(bytes);
  if (look === "word") return unzip(bytes, (n) => n === "word/document.xml" || /^word\/(footnotes|endnotes)\.xml$/.test(n)).map((m) => xmlText(m.data.toString("utf8"), "w:t", "w:p")).join("\n");
  if (look === "slides") return unzip(bytes, (n) => /^ppt\/(slides|notesSlides)\/[A-Za-z]+\d+\.xml$/.test(n)).sort((a, b) => order(a.name) - order(b.name)).map((m) => xmlText(m.data.toString("utf8"), "a:t", "a:p")).join("\n");
  if (look === "html") { const read = htmlText(bytes.toString("utf8")); return [read.title, ...read.sections.flatMap((s) => [s.head, s.text])].filter(Boolean).join("\n"); }
  return bytes.toString("utf8");
}

/** Cuts at a line or a sentence near each part's end, so no word is split. */
function parts(text: string): string[] {
  const out: string[] = [];
  for (let at = 0; at < text.length && out.length < MAX_CHARS / PART;) {
    let end = Math.min(text.length, at + PART);
    if (end < text.length) { const cut = Math.max(text.lastIndexOf("\n", end), text.lastIndexOf(". ", end)); if (cut > at + PART / 2) end = cut + 1; }
    out.push(text.slice(at, end));
    at = end;
  }
  return out;
}

export async function indexFile(db: Db, eggDir: string, file: { id: string; name: string; mime: string | null }): Promise<void> {
  const key = `file:${file.id}`;
  const path = join(eggDir, "files", file.id.replace(/[^A-Za-z0-9_]/g, ""));
  let text = "";
  try { if (existsSync(path)) text = (await fileText(path, file.name, file.mime)).replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim().slice(0, MAX_CHARS); } catch { /* a file that cannot be read is found by its name */ }
  const media = ["image", "video", "audio", "lottie"].includes(lookOf(file.name, file.mime));
  db.transaction(() => {
    db.run("DELETE FROM search WHERE home = ?", key);
    // A picture is found on the page or the record that shows it, not by a file name nobody chose.
    if (!media) {
      const cut = parts(text);
      put(db, { ref: key, kind: "file", title: file.name, text: cut[0] ?? "", home: key, place: { doc: file.id }, src: "file" });
      cut.slice(1).forEach((part, i) => put(db, { ref: `${key}#${i + 1}`, kind: "file", title: file.name, text: part, home: key, place: { doc: file.id }, src: "file" }));
    }
    stamp(db, key, "1");
  });
}

const timers = new WeakMap<Db, NodeJS.Timeout>();
const busy = new WeakSet<Db>();

/** Indexes every kept file not yet indexed, shortly. Called whenever a file is kept; many calls make one pass. */
export function indexFilesSoon(db: Db, eggDir: string): void {
  if (timers.has(db)) return;
  const timer = setTimeout(() => { timers.delete(db); void indexFiles(db, eggDir).catch(() => undefined); }, 250);
  timer.unref();
  timers.set(db, timer);
}

export async function indexFiles(db: Db, eggDir: string): Promise<void> {
  if (busy.has(db)) { indexFilesSoon(db, eggDir); return; }
  busy.add(db);
  try {
    const todo = db.all<{ id: string; name: string; mime: string | null }>("SELECT id, name, mime FROM files WHERE ('file:' || id) NOT IN (SELECT key FROM indexed WHERE key LIKE 'file:%') ORDER BY at LIMIT 500");
    for (const file of todo) await indexFile(db, eggDir, file);
  } catch { /* the egg was closed meanwhile */ } finally { busy.delete(db); }
}

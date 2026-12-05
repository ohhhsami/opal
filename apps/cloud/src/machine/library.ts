// The Library: what a hatchling produced, under /workspace/library. Listed from the machine, kept in R2 once proposed.
import type { LibraryFile } from "@egg/schema";
import { getMeta, setMeta, type Sql } from "../store/sql.ts";
import { LIBRARY } from "./env.ts";
import type { Machine } from "./machine.ts";

const MIME: Record<string, string> = {
  pdf: "application/pdf", json: "application/json", csv: "text/csv", md: "text/markdown", txt: "text/plain", html: "text/html",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml",
  zip: "application/zip", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", mp4: "video/mp4",
};
const MAX_R2_COPY = 512 * 1024 * 1024;

export const mimeOf = (name: string): string | undefined => MIME[name.slice(name.lastIndexOf(".") + 1).toLowerCase()];
export const r2Key = (hatchling: string, key: string): string => `h/${hatchling}/files/${key}`;

/** Reads `find -printf '%P\t%s\t%T@\n'` output. */
export function parseListing(out: string): LibraryFile[] {
  const files: LibraryFile[] = [];
  for (const line of out.split("\n")) {
    const [key, size, seconds] = line.split("\t");
    if (!key || size === undefined || seconds === undefined) continue;
    const name = key.slice(key.lastIndexOf("/") + 1);
    const mime = mimeOf(name);
    files.push({ key, name, size: Number(size), at: new Date(Number(seconds) * 1000).toISOString(), ...(mime ? { mime } : {}) });
  }
  return files.sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** Lists from the machine when it is awake and remembers the answer, so the Library still shows while it sleeps. */
export async function listLibrary(machine: Machine, sql: Sql): Promise<LibraryFile[]> {
  if (!machine.running) return getMeta<LibraryFile[]>(sql, "library") ?? [];
  const found = await machine.run(["find", LIBRARY, "-type", "f", "-printf", "%P\\t%s\\t%T@\\n"]);
  const files = parseListing(found.out).slice(0, 2000);
  setMeta(sql, "library", files);
  return files;
}

/** Copies one Library file to R2 so the local half can fetch it without waking the machine. */
export async function keepInR2(machine: Machine, bucket: R2Bucket, hatchling: string, key: string, snapshot?: string): Promise<{ size: number; mime?: string }> {
  const path = `${LIBRARY}/${key}`;
  const stat = await machine.stat(path);
  if (!stat?.file) throw new Error(`${key} is not a file in the Library`);
  const size = stat.size;
  const mime = mimeOf(key);
  if (snapshot && size > MAX_R2_COPY) throw new Error("File exceeds the snapshot limit");
  if (size <= MAX_R2_COPY) {
    const body = await machine.read(path);
    const destination = r2Key(hatchling, snapshot ?? key);
    const stored = await bucket.put(destination, body.pipeThrough(new FixedLengthStream(size)), {
      ...(snapshot ? { onlyIf: { etagDoesNotMatch: "*" } } : {}), httpMetadata: mime ? { contentType: mime } : undefined });
    if (snapshot && stored === null) {
      const previous = await bucket.head(destination);
      if (!previous) throw new Error("The snapshot was unavailable");
      return { size: previous.size, ...(mime ? {mime} : {}) };
    }
  }
  return { size, ...(mime ? { mime } : {}) };
}

export class MissingLibraryFile extends Error {}

/** The bytes: from R2 if kept there, else straight from the machine, which is woken for it. */
export async function serveFile(machine: Machine, bucket: R2Bucket, hatchling: string, key: string, name?: string): Promise<Response> {
  const kept = await bucket.get(r2Key(hatchling, key));
  const headers = new Headers({ "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name ?? key.slice(key.lastIndexOf("/") + 1))}`, "cache-control": "private, no-store" });
  const mime = mimeOf(name ?? key);
  if (mime) headers.set("content-type", mime);
  if (kept) {
    headers.set("content-length", String(kept.size));
    return new Response(kept.body, { headers });
  }
  if (/^snapshots\/k_[0-9a-f]{24}$/.test(key)) throw new MissingLibraryFile("Original snapshot unavailable");
  await machine.wake();
  machine.touch();
  const path = `${LIBRARY}/${key}`;
  const stat = await machine.stat(path);
  if (!stat?.file) throw new MissingLibraryFile("The file is missing from the helper’s Library.");
  headers.set("content-length", String(stat.size));
  return new Response(await machine.read(path), { headers });
}

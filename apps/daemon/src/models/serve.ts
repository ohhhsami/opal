// A kept model file over HTTP: whole or a range of it, from Egg's folder or as it comes in (store.ts).
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { MODELS_DIR } from "../config.ts";
import { ModelStore } from "./store.ts";

const TYPES: Record<string, string> = { ".json": "application/json", ".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm", ".txt": "text/plain" };

let store: ModelStore | null = null;
const kept = () => (store ??= new ModelStore(MODELS_DIR));

/** `bytes=a-b`, `bytes=a-` or `bytes=-n` against a known length. Null when there is no range, false when it cannot be met. */
export function rangeOf(header: string | undefined, total: number): { start: number; end: number } | null | false {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? "");
  if (!m || (!m[1] && !m[2])) return null;
  const start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  return start > end || start >= total ? false : { start, end };
}

/** Only Egg's own page may have a file fetched. A browser says where an ask came from; another site's is refused. */
export const fromEgg = (headers: IncomingMessage["headers"]): boolean => { const site = headers["sec-fetch-site"]; return !site || site === "same-origin"; };

export async function serveKept(host: string, path: string, req: IncomingMessage, res: ServerResponse, from: ModelStore = kept()): Promise<void> {
  if (!fromEgg(req.headers)) { res.writeHead(403).end(); return; }
  const file = await from.open(host, path);
  if (!file) { res.writeHead(400).end(); return; }
  if (file.kind === "none") { res.writeHead(file.status).end(); return; }
  // The page keeps no second copy of a model: Egg has it. The runtime's own files are named by their version.
  const head: Record<string, string | number> = { "content-type": TYPES[extname(path)] ?? "application/octet-stream", "cache-control": host === "huggingface.co" ? "no-store" : "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" };
  let start = 0;
  let end = Number.POSITIVE_INFINITY;
  if (file.total === null) res.writeHead(200, head);
  else {
    const range = rangeOf(req.headers.range, file.total);
    if (range === false) { res.writeHead(416, { "content-range": `bytes */${file.total}` }).end(); return; }
    start = range?.start ?? 0;
    end = range?.end ?? file.total - 1;
    res.writeHead(range ? 206 : 200, { ...head, "accept-ranges": "bytes", "content-length": end - start + 1, ...(range ? { "content-range": `bytes ${start}-${end}/${file.total}` } : {}) });
  }
  if (req.method === "HEAD" || end < start) { res.end(); return; }
  // The page going away ends the reading, not the fetch: what is coming in keeps coming.
  await pipeline(Readable.from(file.read(start, end)), res).catch(() => res.destroy());
}

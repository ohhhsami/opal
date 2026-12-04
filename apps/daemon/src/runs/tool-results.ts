// Large read-only results stay in the workspace. Each handle refers to one immutable result in one agent memory.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { EggTool } from "./driver.ts";

const INLINE = 6_000;
const PREVIEW = 800;
const PAGE = 4_000;
const DAY = 86_400_000;
const KEEP_DAYS = 7;
const HANDLE = /^(\d{1,8})-([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/;
const missing = "Result unavailable. Repeat the original lookup for a fresh result.";
const searchTerm = z.string().min(1).max(240).optional();

// JS offsets, echoed as cursors. Keep surrogate pairs together at a page boundary.
function boundary(text: string, index: number): number {
  const code = text.charCodeAt(index);
  const previous = text.charCodeAt(index - 1);
  return code >= 0xdc00 && code <= 0xdfff && previous >= 0xd800 && previous <= 0xdbff ? index - 1 : index;
}

function excerpt(text: string, handle: string, offset: number, find?: string, source?: string): string {
  let start = Math.min(offset, text.length);
  let match: number | undefined;
  let nextMatch: number | undefined;
  if (find) {
    match = text.indexOf(find, start);
    if (match === -1) return JSON.stringify({ handle, source, total: text.length, match: null });
    start = Math.max(0, match - 160);
    if (text.indexOf(find, match + 1) !== -1) nextMatch = match + 1;
  }
  start = boundary(text, start);
  const end = boundary(text, Math.min(text.length, start + PREVIEW));
  return JSON.stringify({ handle, source, total: text.length, offset: start, next: end < text.length ? end : null,
    ...(find ? { match, nextMatch: nextMatch ?? null } : {}), text: text.slice(start, end) });
}

// UTF-16 snapshots let a cursor seek straight to its page, even in the middle of a long one-line JSON result.
async function readPage(file: string, handle: string, offset: number): Promise<string> {
  const fd = await open(file, "r");
  try {
    const total = (await fd.stat()).size / 2;
    if (offset >= total) return JSON.stringify({ handle, total, offset: total, next: null, text: "" });
    const base = Math.max(0, offset - 1);
    const end = Math.min(total, offset + PAGE + 1);
    const buffer = Buffer.alloc((end - base) * 2);
    let used = 0;
    while (used < buffer.length) {
      const { bytesRead } = await fd.read(buffer, used, buffer.length - used, base * 2 + used);
      if (!bytesRead) throw new Error("Incomplete saved result. Repeat the lookup.");
      used += bytesRead;
    }
    const window = buffer.toString("utf16le");
    const start = boundary(window, offset - base);
    const stop = boundary(window, Math.min(window.length, start + PAGE));
    const next = base + stop;
    return JSON.stringify({ handle, total, offset: base + start, next: next < total ? next : null, text: window.slice(start, stop) });
  } finally { await fd.close(); }
}

export function resultTools(workspace: string, memory: string) {
  const root = join(workspace, "runs", "results");
  const owner = createHash("sha256").update(memory).digest("hex");
  const today = () => Math.floor(Date.now() / DAY);
  const path = (day: number, handle: string) => join(root, String(day), owner + "-" + handle + ".txt");

  const reader: EggTool = {
    name: "read_result", readOnly: true, label: () => "reading a result",
    description: "Page a saved lookup with offset=next. For literal case-sensitive search pass find, then offset=nextMatch for later hits. A null cursor ends that list. Use full only when the entire result is needed.",
    shape: { handle: z.string().regex(HANDLE), offset: z.number().int().nonnegative().optional(), find: searchTerm, full: z.boolean().optional() },
    handler: async (args) => {
      const handle = String(args.handle);
      const match = HANDLE.exec(handle);
      if (!match) return missing;
      const day = Number(match[1]);
      if (day <= today() - KEEP_DAYS || day > today()) return missing;
      try {
        const file = path(day, handle);
        const offset = Number(args.offset ?? 0);
        if (!args.find && !args.full) return await readPage(file, handle, offset);
        const text = await readFile(file, "utf16le");
        return args.full ? text : excerpt(text, handle, offset, args.find as string);
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return missing;
        throw error;
      }
    },
  };

  function page(tool: EggTool, searchable = false): EggTool {
    return {
      ...tool,
      description: tool.description + (searchable ? " For long results, find previews the first literal match." : "") + " Large results continue with read_result.",
      shape: searchable ? { ...tool.shape, find: searchTerm } : tool.shape,
      handler: async (args) => {
        const text = await tool.handler(args);
        if (text.length <= INLINE) return text;
        const day = today();
        const handle = day + "-" + randomUUID();
        try {
          await mkdir(join(root, String(day)), { recursive: true, mode: 0o700 });
          await writeFile(path(day, handle), text, { encoding: "utf16le", flag: "wx", mode: 0o600 });
        } catch {
          // If the workspace cannot store a snapshot, the original lookup is still usable.
          return text;
        }
        const buckets = await readdir(root, { withFileTypes: true }).catch(() => []);
        for (const bucket of buckets) {
          if (bucket.isDirectory() && /^\d{1,8}$/.test(bucket.name) && Number(bucket.name) <= day - KEEP_DAYS) {
            await rm(join(root, bucket.name), { recursive: true, force: true }).catch(() => undefined);
          }
        }
        return excerpt(text, handle, 0, searchable ? args.find as string | undefined : undefined, tool.name);
      },
    };
  }
  return { reader, page };
}

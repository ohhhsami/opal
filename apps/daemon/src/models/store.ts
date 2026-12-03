// What the voice on this computer runs on, kept by Egg: each file is fetched from outside once, into Egg's own
// folder, and served to the page from there. Any browser and any address then has it, and a fetch that was cut
// goes on from where it stopped (plan/25-local-ears.md, Kept models).
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { type FileHandle, open } from "node:fs/promises";
import { dirname, join } from "node:path";

/** Where the page's libraries fetch from. Nothing else is fetched for it. */
export const KEPT_HOSTS = ["huggingface.co", "cdn.jsdelivr.net"];

const PART = ".egg-part";
const META = ".egg-part.json";
const MISSING = ".egg-missing";
const SEGMENT = /^[A-Za-z0-9@._+-]+$/;
/** Tries in a row that bring nothing before a fetch gives up. The next ask goes on from what is there. */
const TRIES = 5;
const READ = 256 * 1024;

export type Fetcher = (url: string, init: { headers: Record<string, string>; redirect: "follow" }) => Promise<Response>;

/** A file as the page gets it. `total` is null only when outside never said how long it is. */
export type Kept =
  | { kind: "file"; total: number | null; read(start: number, end: number): AsyncGenerator<Buffer> }
  | { kind: "none"; status: number };

/** Outside answered, and the answer is no. Trying again would not change it. */
class Refused extends Error {
  status: number;
  constructor(status: number) { super(`outside said ${status}`); this.status = status; }
}

/** The file outside is not the one a part was kept of. What was read of it so far cannot be gone on from. */
class Changed extends Error {}

/** One file on its way in. Many can read it while it comes. */
class Coming {
  total: number | null = null;
  have = 0;
  done = false;
  failed: Error | null = null;
  refused: number | null = null;
  /** Readers may have been given bytes. */
  told = false;
  /** Settles when the length is known, or it is known there is no file. */
  readonly known: Promise<void>;
  private tell!: () => void;
  private waiting = new Set<() => void>();
  constructor() { this.known = new Promise((r) => { this.tell = r; }); }
  change(known = false): void { if (known) { this.told = true; this.tell(); } for (const w of this.waiting) w(); this.waiting.clear(); }
  next(): Promise<void> { return new Promise((r) => this.waiting.add(r)); }
}

/** Null when the path is not one a library would ask for. */
export function keptPath(host: string, path: string): string | null {
  if (!KEPT_HOSTS.includes(host)) return null;
  const parts = path.split("/");
  if (!parts.length || parts.some((p) => !SEGMENT.test(p) || p === "." || p === "..")) return null;
  if ([PART, META, MISSING].some((s) => path.endsWith(s))) return null;
  return join(host, ...parts);
}

export class ModelStore {
  private coming = new Map<string, Coming>();
  private dir: string;
  private fetcher: Fetcher;
  private pause: (ms: number) => Promise<void>;

  constructor(dir: string, fetcher: Fetcher = (url, init) => fetch(url, init), pause: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))) {
    this.dir = dir;
    this.fetcher = fetcher;
    this.pause = pause;
  }

  /** The file, from Egg's folder if it is there, else as it comes in from outside. Null for a path that is refused. */
  async open(host: string, path: string): Promise<Kept | null> {
    const rel = keptPath(host, path);
    if (!rel) return null;
    const file = join(this.dir, rel);
    if (existsSync(file) && statSync(file).isFile()) return whole(file);
    // Libraries ask for files a model may not have. That it has none is kept too, so no start asks outside again.
    if (existsSync(file + MISSING)) return { kind: "none", status: 404 };
    let c = this.coming.get(rel);
    if (!c) {
      c = new Coming();
      this.coming.set(rel, c);
      // Whatever stops it (a folder that cannot be made, a full disk) is a failed file, told to whoever waits.
      const coming = c;
      void this.bring(c, file, `https://${host}/${path}`).catch((e: Error) => { coming.failed = e; coming.change(true); }).finally(() => this.coming.delete(rel));
    }
    await c.known;
    if (c.refused !== null) return { kind: "none", status: c.refused };
    if (c.failed && c.total === null && !c.have) return { kind: "none", status: 502 };
    if (c.done) return whole(file);
    const coming = c;
    return { kind: "file", total: c.total, read: (start, end) => follow(coming, file, start, end) };
  }

  /** Fetches until the file is whole. A cut connection goes on from the last byte kept. */
  private async bring(c: Coming, file: string, url: string): Promise<void> {
    mkdirSync(dirname(file), { recursive: true });
    let tries = 0;
    for (;;) {
      const before = c.have;
      try {
        await this.pull(c, file, url);
        c.done = true;
        c.change(true);
        return;
      } catch (e) {
        if (e instanceof Refused) {
          if (e.status === 404) { try { writeFileSync(file + MISSING, ""); } catch { /* asked for again next time */ } }
          c.refused = e.status;
          c.change(true);
          return;
        }
        if (e instanceof Changed) { c.failed = e; c.change(true); return; }
        tries = c.have > before ? 1 : tries + 1;
        if (tries >= TRIES) { c.failed = e as Error; c.change(true); return; }
        await this.pause(Math.min(30_000, 500 * 2 ** tries));
      }
    }
  }

  private async pull(c: Coming, file: string, url: string): Promise<void> {
    const part = file + PART;
    const meta = readMeta(file + META);
    let have = meta && existsSync(part) ? statSync(part).size : 0;
    const headers: Record<string, string> = { "accept-encoding": "identity" };
    if (have) { headers.range = `bytes=${have}-`; if (meta?.etag) headers["if-range"] = meta.etag; }
    const res = await this.fetcher(url, { headers, redirect: "follow" });
    // Everything asked for was already here: the last fetch was cut after its final byte.
    if (res.status === 416 && have && meta?.total === have) { await res.body?.cancel().catch(() => undefined); c.total = have; c.have = have; return finish(file); }
    // What is kept is not a part of what is outside now: it is let go, and the next try starts clean.
    if (res.status === 416 && have) { await res.body?.cancel().catch(() => undefined); drop(file); throw c.told ? new Changed("the file changed outside") : new Error("the part did not fit"); }
    if (res.status === 404 || res.status === 401 || res.status === 403 || res.status === 410) { await res.body?.cancel().catch(() => undefined); throw new Refused(res.status); }
    if (!res.ok || !res.body) { await res.body?.cancel().catch(() => undefined); throw new Error(`outside said ${res.status}`); }
    let total: number | null;
    if (res.status === 206) total = Number(/\/(\d+)\s*$/.exec(res.headers.get("content-range") ?? "")?.[1] ?? Number.NaN);
    else {
      // The whole file came, not the rest of it. Readers already given the old bytes cannot be given these after them.
      if (have && c.told) { await res.body.cancel().catch(() => undefined); drop(file); throw new Changed("the file changed outside"); }
      have = 0;
      total = Number(res.headers.get("content-length") ?? Number.NaN);
    }
    if (!Number.isFinite(total)) total = null;
    writeFileSync(file + META, JSON.stringify({ total, etag: res.headers.get("etag") }));
    let out: FileHandle | null = await open(part, have ? "a" : "w");
    try {
      c.total = total;
      c.have = have;
      c.change(true);
      for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
        await out.write(chunk);
        c.have += chunk.length;
        c.change();
      }
      await out.close();
      out = null;
    } finally {
      await out?.close().catch(() => undefined);
    }
    if (total !== null && c.have !== total) throw new Error("the fetch was cut");
    c.total = c.have;
    finish(file);
  }
}

function finish(file: string): void {
  renameSync(file + PART, file);
  rmSync(file + META, { force: true });
}

function drop(file: string): void {
  rmSync(file + PART, { force: true });
  rmSync(file + META, { force: true });
}

function readMeta(path: string): { total: number | null; etag: string | null } | null {
  try { return JSON.parse(readFileSync(path, "utf8")) as { total: number | null; etag: string | null }; } catch { return null; }
}

function whole(file: string): Kept {
  const total = statSync(file).size;
  return {
    kind: "file", total,
    async *read(start, end) {
      const from = await open(file, "r");
      try {
        for (let at = start; at <= end;) {
          const { bytesRead, buffer } = await from.read(Buffer.allocUnsafe(Math.min(READ, end - at + 1)), 0, Math.min(READ, end - at + 1), at);
          if (!bytesRead) return;
          at += bytesRead;
          yield buffer.subarray(0, bytesRead);
        }
      } finally { await from.close(); }
    },
  };
}

/** Reads a file that is still coming in: what is here at once, the rest as it arrives. */
async function* follow(c: Coming, file: string, start: number, end: number): AsyncGenerator<Buffer> {
  // The part becomes the file when the last byte lands. Whichever is there is the same bytes.
  const from = await open(file + PART, "r").catch(() => open(file, "r"));
  try {
    for (let at = start; at <= end;) {
      const upto = Math.min(c.have, end + 1);
      if (at < upto) {
        const want = Math.min(READ, upto - at);
        const { bytesRead, buffer } = await from.read(Buffer.allocUnsafe(want), 0, want, at);
        at += bytesRead;
        yield buffer.subarray(0, bytesRead);
      } else if (c.done) return;
      else if (c.failed) throw c.failed;
      else if (c.refused !== null) throw new Error(`refused (${c.refused})`);
      else await c.next();
    }
  } finally { await from.close(); }
}

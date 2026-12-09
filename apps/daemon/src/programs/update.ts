// Keeping the agent programs current (plan/58-kept-programs.md): a look shortly after start, then hourly, and when
// the owner asks. A new version is fetched, checked against its checksum, unpacked and asked its version before
// runs start it. Runs under way keep the copy they started, and the one before stays to go back to.
import { execFile } from "node:child_process";
import { chmodSync, existsSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { type Program, type ProgramId, PROGRAMS, programOf } from "./catalog.ts";
import { newestRelease } from "./github.ts";
import { download, type Found, type Get, newest, unpack } from "./npm.ts";
import { changeKept, older, programsHome, readState } from "./store.ts";

export type Checked = { id: ProgramId; status: "new" | "current" | "shipped" | "failed"; version?: string; error?: string };
/** `wants` says whether an optional program is wanted now; unset, none is. */
export type CheckOptions = { dir?: string | null; get?: Get; idle?: () => boolean; wants?: (id: ProgramId) => boolean; platform?: string; arch?: string };

const FIRST_MS = 2 * 60_000;
const EVERY_MS = 60 * 60_000;

/** What the program says its version is. Empty if it does not start. */
export const saysVersion = (file: string, env: Record<string, string> = {}): Promise<string> => new Promise((resolve) => {
  execFile(file, ["--version"], { timeout: 30_000, env: { ...process.env, DISABLE_AUTOUPDATER: "1", ...env } }, (e, out, err) => resolve(e ? "" : `${out}\n${err}`));
});

const find = (p: Program, o: CheckOptions, platform: string, arch: string): Promise<Found> =>
  (p.source.kind === "github" ? newestRelease : newest)(p, o.get, platform, arch);

/** Removes every kept version but the one in use and the one before it. */
function prune(dir: string, id: ProgramId): void {
  const k = readState(dir)[id];
  const keep = new Set([k?.version, k?.previous?.version].filter(Boolean));
  let names: string[] = [];
  try { names = readdirSync(join(dir, id)); } catch { return; }
  for (const name of names) if (!keep.has(name)) rmSync(join(dir, id, name), { recursive: true, force: true });
}

async function check(p: Program, o: CheckOptions): Promise<Checked> {
  const dir = o.dir === undefined ? programsHome() : o.dir;
  if (!dir) return { id: p.id, status: "failed", error: "No folder to keep programs in" };
  const platform = o.platform ?? process.platform, arch = o.arch ?? process.arch;
  const now = Date.now();
  try {
    const found = await find(p, o, platform, arch);
    const was = changeKept(dir, p.id, (k) => (k ? { ...k, checked: now, newest: found.version, failed: undefined } : undefined));
    const shipped = p.shipped();
    if (shipped && !older(shipped.version, found.version)) return { id: p.id, status: "shipped", version: shipped.version };
    if (was && was.version === found.version && existsSync(was.file)) return { id: p.id, status: "current", version: found.version };
    if (was?.bad?.includes(found.version)) return { id: p.id, status: "failed", version: found.version, error: "Passed over" };
    const folder = join(dir, p.id, found.version);
    const archive = join(dir, p.id, `${found.version}.tgz`);
    await download(found, archive, o.get);
    try { await unpack(archive, folder); } finally { rmSync(archive, { force: true }); }
    const file = join(folder, p.inside(platform, arch, found.version));
    if (!existsSync(file)) throw new Error(`${p.name} ${found.version} has no program where it should be`);
    chmodSync(file, 0o755);
    if (!(await saysVersion(file, p.env)).includes(found.version)) {
      rmSync(folder, { recursive: true, force: true });
      changeKept(dir, p.id, (k) => (k ? { ...k, bad: [...(k.bad ?? []), found.version] } : k));
      throw new Error(`${p.name} ${found.version} did not start`);
    }
    changeKept(dir, p.id, (k) => ({
      version: found.version, file, at: now, checked: now, newest: found.version,
      ...(k && existsSync(k.file) ? { previous: { version: k.version, file: k.file } } : {}),
      ...(k?.bad ? { bad: k.bad } : {}),
    }));
    if (!o.idle || o.idle()) prune(dir, p.id);
    return { id: p.id, status: "new", version: found.version };
  } catch (e) {
    const error = (e as Error).message;
    changeKept(dir, p.id, (k) => (k ? { ...k, checked: now, failed: error } : k));
    return { id: p.id, status: "failed", error };
  }
}

const going = new Map<ProgramId, Promise<Checked>>();
/** One look at a time per program; asking again while one is under way waits for it. */
export function checkProgram(p: Program, o: CheckOptions = {}): Promise<Checked> {
  const on = going.get(p.id);
  if (on) return on;
  const next = check(p, o).finally(() => going.delete(p.id));
  going.set(p.id, next);
  return next;
}
/** Every program, the optional ones only while wanted. */
export const checkPrograms = (o: CheckOptions = {}): Promise<Checked[]> =>
  Promise.all(PROGRAMS.filter((p) => !p.optional || o.wants?.(p.id)).map((p) => checkProgram(p, o)));

/** Back to the version before, which is then never fetched again. False if there is none. */
export function goBack(id: string, dir: string | null = programsHome()): boolean {
  const p = programOf(id);
  if (!p || !dir) return false;
  const k = readState(dir)[p.id];
  if (!k?.previous || !existsSync(k.previous.file)) return false;
  changeKept(dir, p.id, () => ({ ...k, version: k.previous!.version, file: k.previous!.file, previous: undefined, at: Date.now(), bad: [...(k.bad ?? []), k.version] }));
  return true;
}

/** Looks soon after start, then every hour. Returns a stop. */
export function keepProgramsCurrent(idle: () => boolean, wants: (id: ProgramId) => boolean = () => false): () => void {
  const look = () => { void checkPrograms({ idle, wants }); };
  const first = setTimeout(look, FIRST_MS);
  const every = setInterval(look, EVERY_MS);
  first.unref(); every.unref();
  return () => { clearTimeout(first); clearInterval(every); };
}

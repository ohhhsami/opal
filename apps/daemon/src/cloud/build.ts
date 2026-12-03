// Which build of the cloud worker this copy of Egg carries, and whether the worker in the cloud is the same one
// (plan/09-cloud-halves.md, "Updating the worker"). A build is a hash of the files the worker is made from, so it
// changes exactly when a deploy would change the worker. The deploy script asks this file for it and hands it to
// the worker, which says it back on GET /keys.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { loadKeys, type Keys } from "../config.ts";

const ROOT = join(import.meta.dirname, "..", "..", "..", "..");
const IMPORT = /(?:\bfrom|\bimport)\s*\(?\s*["']([^"']+)["']/g;
const SKIP = /\.test\.ts$|\.d\.ts$|^tsconfig\.json$|^\./;

/**
 * Every file the worker is made from: its own folders, and whatever those import from the rest of Egg, followed
 * file by file. Paths are from the root, so both copies of Egg name the same build the same way.
 */
export function cloudFiles(root: string = ROOT): Map<string, Buffer> {
  const cloud = join(root, "apps", "cloud");
  const found = new Map<string, Buffer>();
  const queue: string[] = [];
  const add = (file: string): boolean => {
    if (found.has(file)) return true;
    if (!existsSync(file) || !statSync(file).isFile()) return false;
    found.set(file, readFileSync(file));
    queue.push(file);
    return true;
  };
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.test(entry.name) || entry.name === "node_modules") continue;
      if (entry.isDirectory()) walk(join(dir, entry.name));
      else add(join(dir, entry.name));
    }
  };
  /** `@egg/schema/world` is the file its package names for it. A package that names none is taken whole. */
  const packaged = (spec: string): void => {
    const [, name, sub] = /^@egg\/([^/]+)(?:\/(.+))?$/.exec(spec) ?? [];
    if (!name) return;
    const dir = join(root, "packages", name);
    let target: unknown;
    try { target = (JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { exports?: Record<string, unknown> }).exports?.[sub ? `./${sub}` : "."]; } catch { return; }
    if (typeof target !== "string" || !add(join(dir, target))) walk(join(dir, "src"));
  };
  for (const dir of ["src", "container", "frame", "world"]) walk(join(cloud, dir));
  for (const file of ["wrangler.jsonc", "package.json", join("scripts", "frame.ts")]) add(join(cloud, file));
  while (queue.length) {
    const file = queue.pop()!;
    if (!/\.(ts|tsx|js|mjs)$/.test(file)) continue;
    for (const [, spec] of found.get(file)!.toString("utf8").matchAll(IMPORT)) {
      if (spec!.startsWith("@egg/")) packaged(spec!);
      else if (spec!.startsWith(".")) { const at = resolve(dirname(file), spec!); if (!add(at) && !add(`${at}.ts`)) add(join(at, "index.ts")); }
    }
  }
  return new Map([...found].map(([file, bytes]) => [relative(root, file).split(sep).join("/"), bytes] as const).sort(([a], [b]) => (a < b ? -1 : 1)));
}

/** The build this copy of Egg carries: twelve letters that change whenever a file of the worker does. */
export function cloudBuild(root: string = ROOT): string {
  const hash = createHash("sha256");
  for (const [path, bytes] of cloudFiles(root)) hash.update(path).update("\0").update(bytes).update("\0");
  return hash.digest("hex").slice(0, 12);
}

/**
 * Whether the worker should be deployed again, from what it answered on GET /keys. A worker from before builds
 * were reported answers without one: that is another build too. An answer that is not the worker's says nothing.
 */
export function needsUpdate(mine: string, answer: unknown): boolean | null {
  const a = answer as { providers?: unknown; build?: unknown } | null;
  if (!a || typeof a !== "object" || !Array.isArray(a.providers)) return null;
  return a.build !== mine;
}

export type CloudBuildOptions = { keys?: () => Keys; fetcher?: typeof fetch; mine?: () => string };

/** Asks the connected worker which build it is, and remembers whether it differs from this copy's. */
export class CloudBuild {
  /** Null until the worker has answered: nothing is offered on a guess. */
  update: boolean | null = null;
  private keys: () => Keys;
  private fetcher: typeof fetch;
  private mine: () => string;
  constructor(options: CloudBuildOptions = {}) {
    this.keys = options.keys ?? loadKeys;
    this.fetcher = options.fetcher ?? fetch;
    this.mine = options.mine ?? (() => cloudBuild());
  }

  get connected(): boolean { const k = this.keys(); return !!(k.cloudUrl && k.cloudToken); }

  forget(): void { this.update = null; }

  async check(): Promise<boolean | null> {
    const { cloudUrl, cloudToken } = this.keys();
    if (!cloudUrl || !cloudToken) return (this.update = null);
    try {
      const res = await this.fetcher(`${cloudUrl.replace(/\/$/, "")}/keys`, { headers: { authorization: `Bearer ${cloudToken}` }, signal: AbortSignal.timeout(8000) });
      this.update = res.ok ? needsUpdate(this.mine(), await res.json()) : null;
    } catch { this.update = null; }
    return this.update;
  }
}

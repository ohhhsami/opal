// New versions from the npm registry: the newest version under a tag, its build for this computer (an optional
// dependency, which may be an alias of the same package). Fetching and unpacking serve every source: the download is
// checked against the checksum its source gave (sha512 or sha256), and a cut or wrong one leaves nothing behind.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, mkdirSync, renameSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Program } from "./catalog.ts";

export type Get = (url: string, init?: { signal?: AbortSignal; headers?: Record<string, string> }) => Promise<Response>;
export type Found = { version: string; tarball: string; integrity: string };

const REGISTRY = "https://registry.npmjs.org";
const ASK_MS = 30_000;
const FETCH_MS = 20 * 60_000;

export async function json(url: string, get: Get, headers?: Record<string, string>): Promise<unknown> {
  const res = await get(url, { signal: AbortSignal.timeout(ASK_MS), ...(headers ? { headers } : {}) });
  if (!res.ok) throw new Error(`${url} said ${res.status}`);
  return res.json();
}

/** `npm:@openai/codex@0.175.0-darwin-arm64` names another package; a bare version names the dependency itself. */
export function spec(name: string, value: string): { name: string; version: string } {
  if (!value.startsWith("npm:")) return { name, version: value };
  const rest = value.slice(4);
  const at = rest.lastIndexOf("@");
  return { name: rest.slice(0, at), version: rest.slice(at + 1) };
}

/** The newest version of a program for this computer. */
export async function newest(p: Program, get: Get = fetch, platform: string = process.platform, arch: string = process.arch): Promise<Found> {
  const build = p.build(platform, arch);
  if (!build || p.source.kind !== "npm") throw new Error(`No ${p.name} for ${platform}-${arch}`);
  const main = (await json(`${REGISTRY}/${p.source.pkg}/${p.source.tag}`, get)) as Record<string, unknown>;
  const deps = (main.optionalDependencies ?? {}) as Record<string, string>;
  if (!deps[build]) throw new Error(`No ${p.name} for ${platform}-${arch}`);
  const { name, version } = spec(build, deps[build]);
  const dist = ((await json(`${REGISTRY}/${name}/${version}`, get)) as Record<string, unknown>).dist as { tarball?: string; integrity?: string } | undefined;
  if (!dist?.tarball || !dist.integrity?.startsWith("sha512-")) throw new Error(`${name}@${version} has no checked download`);
  return { version: String(main.version), tarball: dist.tarball, integrity: dist.integrity };
}

/** Fetches into `to`, checking the checksum the source gave (`sha512-` or `sha256-`, base64). Throws, leaving nothing, if it does not match. */
export async function download(found: Found, to: string, get: Get = fetch): Promise<void> {
  mkdirSync(dirname(to), { recursive: true });
  const part = `${to}.part`;
  try {
    const res = await get(found.tarball, { signal: AbortSignal.timeout(FETCH_MS) });
    if (!res.ok || !res.body) throw new Error(`${found.tarball} said ${res.status}`);
    const algorithm = /^(sha512|sha256)-/.exec(found.integrity)?.[1];
    if (!algorithm) throw new Error("The download has no checksum to check");
    const hash = createHash(algorithm);
    const count = new Transform({ transform(chunk: Buffer, _e, done) { hash.update(chunk); done(null, chunk); } });
    await pipeline(Readable.fromWeb(res.body as never), count, createWriteStream(part));
    if (`${algorithm}-${hash.digest("base64")}` !== found.integrity) throw new Error("The download does not match its checksum");
    renameSync(part, to);
  } catch (e) {
    rmSync(part, { force: true });
    throw e;
  }
}

/** Unpacks a .tgz into `dir`, whole or not at all. */
export async function unpack(archive: string, dir: string): Promise<void> {
  const part = `${dir}.part`;
  rmSync(part, { recursive: true, force: true });
  mkdirSync(part, { recursive: true });
  try {
    await new Promise<void>((resolve, reject) => execFile(process.platform === "darwin" ? "/usr/bin/tar" : "tar", ["-xzf", archive, "-C", part], { timeout: 5 * 60_000 }, (e) => (e ? reject(e) : resolve())));
    rmSync(dir, { recursive: true, force: true });
    renameSync(part, dir);
  } catch (e) {
    rmSync(part, { recursive: true, force: true });
    throw e;
  }
}

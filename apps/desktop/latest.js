// Node, pnpm and git as fetched by Opal itself (plan/53-mac-app.md): always the newest at the time, never a version
// fixed when the app was packed. Each lives in `<rt>/<kind>-<version>`, and `<rt>/<kind>` points at the one in use,
// so a newer one is put beside the old and switched to in one step. Hashes come from each piece's own site.
import { existsSync, readdirSync, readlinkSync, statSync } from "node:fs";
import { mkdir, rename, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fetchPiece } from "./fetch.js";

export const KINDS = ["node", "pnpm", "git"];
const DAY = 24 * 3600 * 1000;

const json = async (get, url) => {
  const r = await get(url, { headers: { "user-agent": "opal-setup", accept: "application/json" } });
  if (!r.ok) throw new Error(`${new URL(url).host} answered ${r.status}`);
  return r.json();
};

/** The version of each kind in use in `rt`, or null. */
export function inUse(rt) {
  return Object.fromEntries(KINDS.map((k) => {
    try { return [k, readlinkSync(join(rt, k)).replace(`${k}-`, "")]; } catch { return [k, null]; }
  }));
}

/** The newest stable Node of at least `majors.node`, pnpm's newest of `majors.pnpm` (the one Opal's lockfile is written for), and GitHub Desktop's newest portable git. */
const resolvers = {
  async node(get, arch, majors) {
    const all = await json(get, "https://nodejs.org/dist/index.json");
    const r = all.find((x) => !x.version.includes("-") && Number(x.version.slice(1).split(".")[0]) >= majors.node && x.files.includes(`osx-${arch}-tar`));
    if (!r) throw new Error(`No Node ${majors.node} for this Mac`);
    const name = `node-${r.version}-darwin-${arch}.tar.gz`;
    const sums = await (await get(`https://nodejs.org/dist/${r.version}/SHASUMS256.txt`)).text();
    const sha256 = sums.split("\n").find((l) => l.endsWith(`  ${name}`))?.split(" ")[0];
    if (!sha256) throw new Error(`No hash for ${name}`);
    return { version: r.version.slice(1), url: `https://nodejs.org/dist/${r.version}/${name}`, check: { sha256 }, strip: 1 };
  },
  async pnpm(get, _arch, majors) {
    const r = await json(get, `https://registry.npmjs.org/pnpm/latest-${majors.pnpm}`);
    return { version: r.version, url: r.dist.tarball, check: { integrity: r.dist.integrity }, strip: 1 };
  },
  async git(get, arch) {
    const r = await json(get, "https://api.github.com/repos/desktop/dugite-native/releases/latest");
    const a = r.assets.find((x) => x.name.endsWith(`-macOS-${arch}.tar.gz`));
    if (!a?.digest?.startsWith("sha256:")) throw new Error(`No git for this Mac in ${r.tag_name}`);
    return { version: r.tag_name.replace(/^v/, ""), url: a.browser_download_url, check: { sha256: a.digest.slice(7) }, strip: 0 };
  },
};

/** What is newest now, for each of `kinds`. o: get (fetch), arch, majors. */
export async function latest(kinds, o) {
  const arch = o.arch ?? process.arch;
  return Object.fromEntries(await Promise.all(kinds.map(async (k) => [k, await resolvers[k](o.get ?? fetch, arch, o.majors)])));
}

/** `rt/bin/pnpm`, so pnpm runs as a command for whoever has `rt/bin` on their PATH. */
async function pnpmCommand(rt) {
  await mkdir(join(rt, "bin"), { recursive: true });
  await writeFile(join(rt, "bin", "pnpm"), '#!/bin/sh\nexec node "$(dirname "$0")/../pnpm/bin/pnpm.cjs" "$@"\n', { mode: 0o755 });
}

/** Fetches one piece beside the one in use and switches to it. */
export async function take(rt, kind, piece, onPart, get) {
  const dir = join(rt, `${kind}-${piece.version}`);
  if (!existsSync(dir)) await fetchPiece({ url: piece.url, check: piece.check, dir, strip: piece.strip, tmp: join(rt, "downloads"), onPart, get });
  const link = join(rt, `.${kind}.link`);
  await rm(link, { force: true });
  await symlink(`${kind}-${piece.version}`, link);
  await rename(link, join(rt, kind));
  if (kind === "pnpm") await pnpmCommand(rt);
  onPart(1);
}

/** Removes the versions no longer in use. Only while nothing runs from `rt`. */
export async function prune(rt) {
  if (!existsSync(rt)) return;
  const used = inUse(rt);
  for (const name of readdirSync(rt)) {
    const [, kind, version] = name.match(/^(node|pnpm|git)-(.+)$/) ?? [];
    if (kind && used[kind] !== version) await rm(join(rt, name), { recursive: true, force: true });
  }
}

/**
 * Once a day, while Opal runs: anything in `rt` that has a newer version is fetched beside it, and used from the
 * next start. Quiet on failure (offline, a site down): the next day tries again. Returns what was taken.
 */
export async function refresh(rt, o) {
  const stamp = join(rt, "checked");
  try { if (Date.now() - statSync(stamp).mtimeMs < DAY) return []; } catch { /* never checked */ }
  const now = inUse(rt);
  const kinds = KINDS.filter((k) => now[k]);
  if (!kinds.length) return [];
  const news = await latest(kinds, o);
  const taken = [];
  for (const k of kinds) {
    if (news[k].version === now[k]) continue;
    await take(rt, k, news[k], () => {}, o.get);
    taken.push(`${k} ${news[k].version}`);
  }
  await writeFile(stamp, new Date().toISOString());
  return taken;
}

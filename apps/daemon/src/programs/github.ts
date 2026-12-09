// New versions from a GitHub repository's releases (plan/58-kept-programs.md): the newest release whose tag starts
// with the program's prefix, and its archive for this computer, with the sha256 GitHub records for every file.
// Some projects mark every release a pre-release, so those count; drafts never do.
import type { Program } from "./catalog.ts";
import { type Found, type Get, json } from "./npm.ts";

const API = "https://api.github.com";
type Release = { tag_name: string; draft: boolean; assets: { name: string; browser_download_url: string; digest?: string | null }[] };

/** `sha256:<hex>`, as GitHub gives it, in the form `download` checks. */
export const integrityOf = (digest: string | null | undefined): string | null => {
  const hex = /^sha256:([0-9a-f]{64})$/i.exec(digest ?? "")?.[1];
  return hex ? `sha256-${Buffer.from(hex, "hex").toString("base64")}` : null;
};

export async function newestRelease(p: Program, get: Get = fetch, platform: string = process.platform, arch: string = process.arch): Promise<Found> {
  const build = p.build(platform, arch);
  if (!build || p.source.kind !== "github") throw new Error(`No ${p.name} for ${platform}-${arch}`);
  const { repo, prefix, asset } = p.source;
  const releases = (await json(`${API}/repos/${repo}/releases?per_page=100`, get, { accept: "application/vnd.github+json" })) as Release[];
  const release = releases.find((r) => !r.draft && r.tag_name.startsWith(prefix));
  if (!release) throw new Error(`No ${p.name} release`);
  const version = release.tag_name.slice(prefix.length);
  const file = release.assets.find((a) => a.name === asset(version, build));
  if (!file) throw new Error(`No ${p.name} ${version} for ${platform}-${arch}`);
  const integrity = integrityOf(file.digest);
  if (!integrity) throw new Error(`${file.name} has no checked download`);
  return { version, tarball: file.browser_download_url, integrity };
}

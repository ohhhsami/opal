import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";

/** Every definition file under a tree, as path to text. Skips git's own folder and the websites in sites/. */
export function readTree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      if (name === ".git" || name === ".DS_Store") continue;
      const full = join(at, name);
      // A website's own files are free: any file, any size, never checked as definition.
      if (at === dir && name === "sites") continue;
      // Where a file is made: scripts, drafts and test frames, never part of the egg (plan/33-files.md).
      if (at === dir && name === ".make") continue;
      // A link that leads nowhere, or a file that cannot be read, is left out: it must not end every reload.
      try {
        if (statSync(full).isDirectory()) walk(full);
        else if (/\.(json|md)$/.test(name)) out[relative(dir, full).split(sep).join("/")] = readFileSync(full, "utf8");
      } catch { /* not there to read */ }
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

export function writeFiles(dir: string, changes: { path: string; content: string | null }[]): void {
  for (const { path, content } of changes) {
    const full = join(dir, safePath(path));
    if (content === null) rmSync(full, { force: true });
    else { mkdirSync(dirname(full), { recursive: true }); writeFileSync(full, content); }
  }
}

/** A definition path is relative, forward-slashed, and never climbs out. */
export function safePath(path: string): string {
  if (!/^[A-Za-z0-9_.\-/]+$/.test(path) || path.startsWith("/") || path.split("/").some((p) => p === ".." || p === ".git" || p === "")) throw new Error(`Not a definition path: ${path}`);
  return path;
}

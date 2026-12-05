// A file a hatchling made, kept in the egg beside the owner's uploads, so a card or a page can show it.
// It must come from the run's own folder or the temporary folder: never a path that reaches the rest of the computer.
import { lookOf, mimeOf, newId, type FileLook } from "@egg/schema";
import { copyFileSync, mkdirSync, realpathSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve, sep } from "node:path";
import { indexFilesSoon } from "../data/search-files.ts";
import type { Egg } from "../egg.ts";

export const MAX_FILE_BYTES = 1024 * 1024 * 1024;

const real = (p: string) => { try { return realpathSync(p); } catch { return resolve(p); } };

/** The real path of `path` when it lies inside one of the places the run may hand files from. */
export function madePath(path: string, cwd: string): string | null {
  const full = real(resolve(cwd, path));
  const roots = [cwd, tmpdir(), "/tmp", "/private/tmp"].map(real);
  return roots.some((root) => full === root || full.startsWith(root + sep)) ? full : null;
}

export type KeptFile = { id: string; name: string; mime: string; size: number; look: FileLook };

/** Copies the file into the egg's files and records it. `source` says who made it. */
export function keepFile(egg: Egg, path: string, source: string, name = basename(path)): KeptFile {
  const size = statSync(path).size;
  if (!statSync(path).isFile()) throw new Error("Not a file");
  if (size > MAX_FILE_BYTES) throw new Error("Larger than 1 GB");
  const id = newId("file");
  const clean = name.replace(/[/\\]/g, "-").slice(0, 200) || basename(path);
  const mime = mimeOf(clean);
  mkdirSync(join(egg.dir, "files"), { recursive: true });
  copyFileSync(path, join(egg.dir, "files", id));
  egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES (?, ?, ?, ?, ?, ?)", id, clean, mime, size, new Date().toISOString(), source.slice(0, 500));
  indexFilesSoon(egg.db, egg.dir);
  egg.stream.emit({ type: "personal" });
  return { id, name: clean, mime, size, look: lookOf(clean, mime) };
}

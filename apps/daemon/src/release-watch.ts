// A release moves the code under a running daemon. The daemon notices, and starts itself again on the new code.
import { readFileSync } from "node:fs";

/** The release a folder is on, from the `release.json` a release writes last. Null in staging, and mid-write. */
export const releaseOf = (file: string): string | null => {
  try { return (JSON.parse(readFileSync(file, "utf8")) as { tag?: string }).tag ?? null; } catch { return null; }
};

/**
 * Calls `restart` once, when the release in `file` is no longer the one this daemon started on.
 * It waits until `idle`, so a hatchling at work is never cut off. Returns how to stop watching.
 */
export function onRelease(file: string, idle: () => boolean, restart: () => void, every = 2000): () => void {
  const started = releaseOf(file);
  const timer = setInterval(() => {
    const now = releaseOf(file);
    if (now === null || now === started || !idle()) return;
    clearInterval(timer);
    restart();
  }, every);
  timer.unref();
  return () => clearInterval(timer);
}

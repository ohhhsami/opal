// Downloads for setting up (plan/53-mac-app.md). Each file is counted as it comes, checked against the hash its own
// site publishes beside it, and unpacked by the Mac's own tar into a folder that appears only when it is whole.
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";

export const run = promisify(execFile);

/** Nothing for this long and the download is given up. */
const STALL_MS = 60_000;

/**
 * Downloads `url` to `to`. `check` is `{ sha256: hex }` or `{ integrity: "sha512-<base64>" }`, or null for a file
 * checked another way (Chrome, by its signature). `onPart` gets 0 to 1.
 */
export async function download(url, to, check, onPart = () => {}, get = globalThis.fetch) {
  const stop = new AbortController();
  let timer = setTimeout(() => stop.abort(), STALL_MS);
  try {
    const res = await get(url, { signal: stop.signal });
    if (!res.ok || !res.body) throw new Error(`${new URL(url).host} answered ${res.status}`);
    const total = Number(res.headers.get("content-length")) || 0;
    const [algo, want] = check?.integrity ? ["sha512", check.integrity.replace(/^sha512-/, "")] : ["sha256", check?.sha256];
    const hash = createHash(algo);
    let got = 0;
    const count = new Transform({
      transform(chunk, _enc, done) {
        clearTimeout(timer);
        timer = setTimeout(() => stop.abort(), STALL_MS);
        hash.update(chunk);
        got += chunk.length;
        if (total) onPart(got / total);
        done(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body), count, createWriteStream(to));
    if (check && hash.digest(algo === "sha512" ? "base64" : "hex") !== want) throw new Error(`${url.split("/").pop()} is not the file expected`);
    onPart(1);
  } catch (e) {
    await rm(to, { force: true });
    throw stop.signal.aborted ? new Error(`${new URL(url).host} stopped sending`) : e;
  } finally {
    clearTimeout(timer);
  }
}

/** Unpacks an archive into `dir`, which appears only when the whole of it is there. */
export async function unpack(archive, dir, strip = 0) {
  const part = `${dir}.part`;
  await rm(part, { recursive: true, force: true });
  await mkdir(part, { recursive: true });
  await run("/usr/bin/tar", ["-xf", archive, "-C", part, ...(strip ? ["--strip-components", String(strip)] : [])], { maxBuffer: 16 * 1024 * 1024 });
  await rm(dir, { recursive: true, force: true });
  await rename(part, dir);
}

/** Downloads and unpacks one piece of the runtime, unless it is there already. */
export async function fetchPiece({ url, check, dir, strip, tmp, onPart, get }) {
  if (existsSync(dir)) return onPart(1);
  await mkdir(tmp, { recursive: true });
  const file = `${tmp}/${url.split("/").pop()}`;
  await download(url, file, check, (f) => onPart(f * 0.85), get);
  await unpack(file, dir, strip);
  await rm(file, { force: true });
  onPart(1);
}

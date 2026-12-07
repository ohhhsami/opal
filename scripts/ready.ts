// The check Opal.command runs before Opal starts (plan/53-mac-app.md): what Opal needs and this Mac lacks is named,
// then fetched with one bar, the newest of each, into .runtime. Opal does not start until all of it is there.
//   node scripts/ready.ts            check, fetch, and write .runtime/env.sh for the daemon
//   node scripts/ready.ts --refresh  once a day: a newer Node, pnpm or git beside the ones in .runtime
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
// @ts-expect-error plain JS, shared with the Mac app
import { refresh } from "../apps/desktop/latest.js";
// @ts-expect-error plain JS, shared with the Mac app
import { majorsOf, missing, needed, prepare } from "../apps/desktop/setup.js";

const ROOT = resolve(import.meta.dirname, "..");
const rt = join(ROOT, ".runtime");
mkdirSync(rt, { recursive: true });
const log = createWriteStream(join(rt, "setup.log"), { flags: "a" });
const stamp = () => new Date().toISOString();
const o = {
  root: ROOT, rt, path: process.env.PATH ?? "", majors: majorsOf(ROOT), prune: true, log,
  bare: !!process.env.OPAL_SETUP_BARE, chromeDir: process.env.OPAL_CHROME_DIR,
};

if (process.argv.includes("--refresh")) {
  try {
    const taken: string[] = await refresh(rt, o);
    if (taken.length) log.write(`${stamp()} newer: ${taken.join(", ")}\n`);
  } catch (e) { log.write(`${stamp()} no check for newer: ${(e as Error).message}\n`); }
  process.exit(0);
}

const WIDTH = 24;
let shown = -1;
function bar(f: number): void {
  const pct = Math.floor(f * 100);
  if (pct <= shown) return;
  shown = pct;
  const w = Math.round((pct / 100) * WIDTH);
  process.stdout.write(`\rSetting up  ${"█".repeat(w)}${"░".repeat(WIDTH - w)}  ${String(pct).padStart(3)}%`);
}

/** One short line: offline reads as offline, the rest as what the step said. */
function reason(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/ENOTFOUND|ENETUNREACH|ECONNREFUSED|EAI_AGAIN|stopped sending|fetch failed/.test(m)) return "no connection";
  if (/ENOSPC/.test(m)) return "the disk is full";
  return m;
}

const n = await needed(o);
const names: string[] = missing(n);
let env: Record<string, string>;
if (names.length) {
  log.write(`${stamp()} needs ${names.join(", ")}\n`);
  console.log(`Missing  ${names.join(" · ")}`);
  try {
    env = await prepare(o, n, bar);
    process.stdout.write("\n");
  } catch (e) {
    log.write(`${stamp()} ${(e as Error).stack ?? e}\n`);
    const still: string[] = missing(await needed(o));
    console.log(`\n\nCould not set up: ${reason(e)}`);
    if (still.length) console.log(`Still missing  ${still.join(" · ")}`);
    console.log("Opal did not start. Open Opal.command again to try again.");
    process.exit(1);
  }
  // Chrome is the one piece Opal runs without; it says so rather than stopping.
  const left: string[] = missing(await needed(o));
  if (left.length) console.log(`Not installed  ${left.join(" · ")}  (log: .runtime/setup.log)`);
} else {
  env = await prepare(o, n);
}

const quote = (v: string) => `'${v.replaceAll("'", `'\\''`)}'`;
writeFileSync(join(rt, "env.sh"), Object.entries({ ...env, OPAL_NODE: n.node }).map(([k, v]) => `export ${k}=${quote(String(v))}`).join("\n") + "\n");
log.end();

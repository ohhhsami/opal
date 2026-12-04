// The last line of defence. Something going wrong in one corner of the daemon (a pipe that broke, a promise
// nobody waited for) is written down and the daemon goes on: every hatchling's work would end with it otherwise.
import { appendFileSync, mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

type Proc = { on(event: "uncaughtException" | "unhandledRejection", listener: (e: unknown) => void): unknown };

const MAX_LOG = 1024 * 1024;

/**
 * Each failure is one entry in `file`, and one line in the terminal. A daemon that fails over and over is not
 * running: past `limit` failures within `within` milliseconds, `giveUp` is called, which ends it.
 */
export function keepRunning(file: string, o: { proc?: Proc; limit?: number; within?: number; giveUp?: () => void; say?: (line: string) => void } = {}): void {
  const proc = o.proc ?? (process as Proc);
  const limit = o.limit ?? 30;
  const within = o.within ?? 10_000;
  const say = o.say ?? ((line: string) => console.error(line));
  const recent: number[] = [];
  const note = (what: string, e: unknown) => {
    const text = e instanceof Error ? e.stack ?? e.message : String(e);
    say(`Opal kept running past this (${what}): ${text.split("\n")[0]}`);
    try {
      mkdirSync(dirname(file), { recursive: true });
      let size = 0;
      try { size = statSync(file).size; } catch { /* the first entry */ }
      const entry = `${new Date().toISOString()} ${what}\n${text}\n\n`;
      if (size > MAX_LOG) writeFileSync(file, entry); else appendFileSync(file, entry);
    } catch { /* Not being able to write it down is no reason to stop either. */ }
    const now = Date.now();
    recent.push(now);
    while (recent.length && now - recent[0]! > within) recent.shift();
    if (recent.length > limit) { say("Opal is failing over and over, and stops."); (o.giveUp ?? (() => process.exit(1)))(); }
  };
  proc.on("uncaughtException", (e) => note("an error nothing caught", e));
  proc.on("unhandledRejection", (e) => note("a promise nothing waited for", e));
}

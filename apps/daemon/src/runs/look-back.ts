// Look back: a minute after everything the owner asked in a conversation has ended, the hatchling reads the
// conversation again, checks the egg for anything missed or left unfinished, and finishes it (plan/26-several-at-once.md).
// The owner asked for it on 2026-11-30, so a hatchling knows when it really missed something. It says nothing
// unless it finished something.
import type { Services } from "../services.ts";

export const LOOK_AFTER_MS = 60_000;
export const LOOK_REQUEST = "Look back";
const NOTHING = "Nothing missed.";

/** Who looks back, at which conversation. A thread with Opal is its to look at, whoever did the work. */
export type Spot = { hatchling: string; talk?: string; thread: string };

/** Whether a look's last words say it found nothing. */
export const missedNothing = (text: string) => /(^|[.!?]\s+)nothing missed\.?$/i.test(text.trim());

export function lookNote(conversation: string): string {
  return [
    "A minute ago you finished all the work the user asked for in this conversation. Look back at it before they move on.",
    "Read the whole conversation below again. For everything the user asked, every detail they gave, every change they asked for, and everything you said you would do, check that it is really there now: look at the map, the pages and the records, and call other_work for what other runs did. Do not trust earlier replies, yours or other work's: look.",
    "Finish anything missed or left unfinished now, the way it was asked. Do not redo, change or improve what is done, and add nothing that was not asked for. What waits on the user's answer or choice, and what they stopped, cancelled or dropped, is not missed.",
    `If nothing was missed, change nothing and end with exactly: "${NOTHING}" Otherwise end with one short sentence saying what you had missed and have now finished.`,
    conversation ? `The conversation:\n${conversation}` : "",
  ].filter(Boolean).join("\n\n");
}

export class LookBack {
  /** How long after the last work ends. Tests make it short. */
  after = LOOK_AFTER_MS;
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private looks = new Set<string>();
  private s: Services;
  constructor(services: Services) { this.s = services; }

  /** Work the owner asked for ended: the look waits a minute from the last of it. Stopped by the owner, it does not look. */
  ended(spot: Spot, cancelled = false): void {
    const key = `${spot.hatchling}|${spot.thread}`;
    clearTimeout(this.timers.get(key));
    this.timers.delete(key);
    if (cancelled) return;
    this.timers.set(key, setTimeout(() => { this.timers.delete(key); void this.look(spot).catch(() => undefined); }, this.after).unref());
  }

  /** The owner turns to a hatchling: its look waits for the next pause, and a look in flight stops. */
  /** Undefined when no look is in flight, so a turn is not held up by a moment. */
  yieldTo(hatchling: string): Promise<unknown> | undefined {
    for (const [key, t] of this.timers) if (key.startsWith(`${hatchling}|`)) { clearTimeout(t); this.timers.delete(key); }
    const mine = this.s.runs.running(hatchling).filter((r) => this.looks.has(r.id));
    return mine.length ? Promise.all(mine.map((r) => this.s.runs.stopRun(r.id))) : undefined;
  }

  stop(): void { for (const t of this.timers.values()) clearTimeout(t); this.timers.clear(); }

  /** When the owner last spoke in a conversation. */
  private lastWords(thread: string): string {
    return this.s.stage.dialogue(thread, 1, "user")[0]?.at ?? "";
  }

  private async look({ hatchling, talk, thread }: Spot): Promise<void> {
    const { s } = this;
    if (!s.egg.definition.hatchlings[hatchling] || s.runs.busyIn(thread) || s.runs.running(hatchling).length) return;
    // Only the conversation in front: a thread put away is looked at after it is next worked in.
    if (!talk && thread !== s.stage.thread) return;
    // Once for each time the owner spoke: a look, and what it hands out, never sets off another.
    const key = `looked:${hatchling}:${thread}`;
    const last = this.lastWords(thread);
    if (!last || last <= (s.egg.db.meta(key) ?? "")) return;
    s.egg.db.setMeta(key, last);
    const pending = s.runs.requests.reminder(thread, hatchling, "", hatchling === "h_first");
    const going = s.runs.start({ hatchling, request: LOOK_REQUEST, origin: "review", talk, silent: true, effort: "high", extra: [lookNote(s.runs.lastSaid(talk ?? thread, hatchling)), pending].filter(Boolean).join("\n\n") });
    // The run is in flight as soon as it starts: nothing else is in flight here to wait for.
    const run = s.runs.running(hatchling).find((r) => r.request === LOOK_REQUEST);
    if (run) this.looks.add(run.id);
    const out = await going.finally(() => { if (run) this.looks.delete(run.id); });
    const text = out?.run.status === "done" ? out.text.trim() : "";
    if (text && !missedNothing(text)) s.speak(text, hatchling, out!.run.id, talk, undefined, false, undefined, thread);
  }
}

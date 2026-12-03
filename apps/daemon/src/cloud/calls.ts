// Who is in a phone booth in the room now (plan/30-reaching-others.md, "In the room"). A hatchling is in one while
// a message it wrote waits for the owner, a little after it went, and a little after someone wrote to it through a
// channel. The app gets the whole list whenever it changes, and draws the booths and their bubbles.
import { CALL_LIMITS, PHONE_HATCHLING, type ChannelCall, type ChannelName, type People } from "@egg/schema";
import type { Services } from "../services.ts";

/** How long a booth stays after the last line, and the longest one waits on the owner's yes. */
export const CALL_MS = { after: 30_000, waiting: 5 * 60_000 };

/** `message` is a booth for a message to someone: it ends at once if the owner turns the message down. */
type Held = { call: ChannelCall; until: number; message: boolean; live?: boolean };

export class Calls {
  private s: Services;
  private held = new Map<string, Held>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private sent = "";
  private now: () => number;
  constructor(services: Services, now: () => number = Date.now) { this.s = services; this.now = now; }

  list(): ChannelCall[] {
    return [...this.held.values()].map((h) => h.call).sort((a, b) => (a.at < b.at ? -1 : 1));
  }

  /** A line through a channel. One booth per hatchling and person: a new line replaces the last. */
  line(call: Omit<ChannelCall, "id" | "at"> & { at?: string }, ms = CALL_MS.after, message = false): void {
    const id = `${call.hatchling}|${call.channel}|${call.name}`;
    const at = call.at ?? new Date(this.now()).toISOString();
    const was = this.held.get(id);
    // An older line never replaces a newer one.
    if (was && was.call.at > at) return;
    // On a real phone call the booth stays for the call, whatever the lines.
    this.held.set(id, { call: { ...call, id, at }, until: Math.max(was?.live || (was && was.call.at === at) ? was.until : 0, Date.parse(at) + ms), message, ...(was?.live ? { live: true } : {}) });
    this.changed();
  }

  /** The owner on a real phone call with the first hatchling (plan/40-calls.md), or null when no call is live. */
  phone(on: { name: string; dir: ChannelCall["dir"] } | null): void {
    const now = this.now();
    const id = on ? `${PHONE_HATCHLING}|call|${on.name}` : null;
    for (const [key, h] of this.held) {
      if (!h.live || key === id) continue;
      // The call ended: the booth goes a little after, like any line.
      h.live = false;
      h.until = Math.min(h.until, now + CALL_MS.after);
    }
    if (on && id) {
      const was = this.held.get(id);
      const call = was?.call ?? { id, hatchling: PHONE_HATCHLING, channel: "call" as const, name: on.name, picture: null, dir: on.dir, text: "", at: new Date(now).toISOString() };
      this.held.set(id, { call, until: now + CALL_LIMITS.ownerMs + CALL_MS.after, message: false, live: true });
    }
    this.changed();
  }

  /** What the worker says now: messages waiting for the owner, those just sent, and replies. `fresh` is replies new since the last look. */
  people(p: People, fresh: Set<string>): void {
    for (const m of p.waiting) {
      const contact = p.contacts.find((c) => c.id === m.contact);
      this.line({ hatchling: m.hatchling, channel: m.channel, name: m.name, picture: contact?.picture ?? null, dir: "out", text: m.text, at: m.at }, CALL_MS.waiting, true);
    }
    for (const m of p.recent) {
      const contact = p.contacts.find((c) => c.id === m.contact);
      this.line({ hatchling: m.hatchling, channel: m.channel, name: m.name, picture: contact?.picture ?? null, dir: "out", text: m.text, at: m.doneAt ?? m.at }, CALL_MS.after, true);
    }
    // A message no longer waiting and not just sent was turned down or ran out: its booth goes now.
    const live = new Set([...p.waiting, ...p.recent].map((m) => `${m.hatchling}|${m.channel}|${m.name}`));
    for (const [id, h] of this.held) if (h.message && !live.has(id)) this.held.delete(id);
    // Someone wrote back: the first hatchling answers the phone.
    for (const c of p.contacts) if (fresh.has(c.id) && c.last?.dir === "in") this.line({ hatchling: PHONE_HATCHLING, channel: c.channel, name: c.name, picture: c.picture, dir: "in", text: c.last.text, at: c.last.at });
    this.changed();
  }

  /** The owner writing to the first hatchling from their phone, and its answer going back. */
  owner(p?: People | null): string {
    return (p ?? this.s.phone.people.last)?.owner || "You";
  }
  ownerLine(channel: ChannelName, dir: ChannelCall["dir"], text: string): void {
    this.line({ hatchling: PHONE_HATCHLING, channel, name: this.owner(), picture: null, dir, text });
  }

  /** Drops what has ended, sends the list if it changed, and wakes again when the next one ends. */
  private changed(): void {
    const now = this.now();
    for (const [id, h] of this.held) if (h.until <= now) this.held.delete(id);
    const calls = this.list();
    const key = JSON.stringify(calls);
    if (key !== this.sent) {
      this.sent = key;
      this.s.egg.stream.emit({ type: "calls", calls });
    }
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const next = Math.min(...[...this.held.values()].map((h) => h.until));
    if (Number.isFinite(next)) {
      this.timer = setTimeout(() => this.changed(), Math.max(50, next - now));
      this.timer.unref?.();
    }
  }

  close(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

// What waits for the owner can stop mattering as the talk goes on. After each exchange a small model reads what was
// said since the waiting proposals and offers were raised, and takes back the ones the talk has left behind.
// It is the agent the hatchlings already think with, on its small model, with no tools: no key of its own.
// When it is unsure, fails or says nothing readable, everything stays waiting.
import type { Bubble } from "@egg/schema";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Services } from "../services.ts";

/** The talk settles before it is read: one read per exchange, not one per bubble. */
const QUIET_MS = 4000;
/** Only the small piece of the talk the question is about. */
const LAST = 16;
const CLIP = 400;
const MAX_TOKENS = 30_000;

const BRIEF = `You keep a short list of things waiting for the user's yes or no in a personal app. You are given the list and what was said after the oldest of them was raised.
Decide which waiting items the conversation has left behind: the user said they no longer want it, changed their mind to something that replaces it, or it has plainly been done or settled another way.
Read in context. A waiting item the user has not addressed stays. An item the user is still discussing, or might still want, stays. When in doubt, it stays.
Answer with one JSON object and nothing else: {"withdraw": ["<id>", ...]}. Use only ids from the list. An empty list is the usual answer.`;

type Item = { key: string; title: string; detail: string; at: string; by: string; drop: () => Promise<void> | void };

export class Withdraw {
  private s: Services;
  private timer: NodeJS.Timeout | null = null;
  private busy = false;
  /** The last bubble each item was judged against, so the same talk is never paid for twice. */
  private judged = new Map<string, string>();
  constructor(services: Services) { this.s = services; }

  /** From now on, every exchange is followed by a check. */
  listen(): void {
    this.s.egg.stream.subscribe((ev) => { if (ev.type === "bubble" && ev.bubble.text && !ev.bubble.mark) this.soon(); });
  }

  private soon(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.check().catch(() => undefined); }, QUIET_MS);
    this.timer.unref();
  }

  stop(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }

  private items(): Item[] {
    const { stage, proposals } = this.s;
    return [
      // Built work held for the owner (a clash, a change that waits for a yes) is never taken back for them.
      ...proposals.list("waiting").filter((p) => p.kind !== "conflict" && p.kind !== "definition").map((p): Item => ({ key: p.id, title: p.title, detail: p.why, at: p.at, by: p.hatchling, drop: async () => { await proposals.withdraw(p.id); } })),
      ...stage.offers().filter((o) => o.thread === stage.thread).map((o): Item => ({ key: o.askId, title: o.question, detail: o.options.join(", "), at: o.at, by: o.by, drop: () => stage.dropOffer(o.askId) })),
    ];
  }

  /** Reads the waiting items against the talk since they were raised. Returns the titles it took back. */
  async check(): Promise<string[]> {
    if (this.busy) return [];
    this.busy = true;
    const gone: string[] = [];
    try {
      const { stage } = this.s;
      // Only the user's own words can leave something behind, so an item with none since is not asked about,
      // and the same talk is never read twice for the same item.
      const due = this.items().flatMap((item) => {
        const said = stage.since(item.at, [stage.thread, stage.helperTalk(item.by)]);
        const last = said.at(-1);
        return last && said.some((b) => b.who === "user") && this.judged.get(item.key) !== last.id ? [{ item, said, last: last.id }] : [];
      });
      if (!due.length) return [];
      for (const d of due) this.judged.set(d.item.key, d.last);
      const oldest = due.reduce((a, b) => (a.item.at <= b.item.at ? a : b));
      const ids = await this.read(due.map((d) => d.item), oldest.said);
      for (const { item } of due) {
        if (!ids.includes(item.key)) continue;
        await item.drop();
        this.judged.delete(item.key);
        gone.push(item.title);
        this.s.egg.stream.emit({ type: "notice", text: `Withdrawn: ${item.title}`.slice(0, 120) });
      }
    } finally { this.busy = false; }
    return gone;
  }

  /** One short turn of the agent, with no tools and nothing to write. Its answer is a list of ids, or nothing. */
  private async read(items: Item[], said: Bubble[]): Promise<string[]> {
    const { driver, settings, egg, spend } = this.s;
    const cwd = join(egg.dir, "runs", "scratch", "reader");
    mkdirSync(cwd, { recursive: true });
    const model = settings.models.reader ?? (driver.name === "claude" ? "haiku" : null);
    const result = await driver.drive({ run: "reader", cwd, brief: BRIEF, prompt: state(items, said), tools: [], model, effort: "low", resume: null, signal: new AbortController().signal, writes: false, network: [], sandbox: settings.sandbox, maxTokens: MAX_TOKENS, onEvent: () => undefined });
    for (const u of result.usage ?? []) spend.add({ kind: "check", ...u });
    if (!result.ok) return [];
    try {
      const parsed = JSON.parse(result.text.slice(result.text.indexOf("{"), result.text.lastIndexOf("}") + 1)) as { withdraw?: unknown };
      return Array.isArray(parsed.withdraw) ? parsed.withdraw.filter((x): x is string => typeof x === "string") : [];
    } catch { return []; }
  }
}

function state(items: Item[], said: Bubble[]): string {
  const clip = (t: string) => (t.length > CLIP ? `${t.slice(0, CLIP)}…` : t);
  const waiting = items.map((i) => `- id ${i.key}, raised ${i.at}: ${i.title}${i.detail ? ` (${clip(i.detail)})` : ""}`);
  const lines = said.slice(-LAST).map((b) => `[${b.at}] ${b.who === "user" ? "User" : "Hatchling"}: ${clip(b.text)}`);
  return ["Waiting:", ...waiting, "", "Said since:", ...lines].join("\n");
}

// What waits for the owner can stop mattering as the talk goes on. After each exchange a judge reads what was said
// since a waiting proposal or offer was raised, and takes back the ones the talk has left behind.
// The judge is the cheap one. With none configured, or when it is unsure or fails, everything stays waiting.
import { type Bubble, judgeBand, type JudgeQuestion } from "@egg/schema";
import type { Services } from "../services.ts";

/** The talk settles before it is read: one check per exchange, not one per bubble. */
const QUIET_MS = 4000;
/** Only the small piece of state the question is about. */
const LAST = 12;
const CLIP = 300;

const QUESTIONS: JudgeQuestion[] = [
  { type: "yesno", name: "unwanted", instructions: "What was said since shows the user no longer wants the waiting item." },
  { type: "yesno", name: "done", instructions: "What was said since shows the waiting item was already done or settled another way." },
];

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
      ...proposals.list("waiting").map((p): Item => ({ key: p.id, title: p.title, detail: p.why, at: p.at, by: p.hatchling, drop: async () => { await proposals.withdraw(p.id); } })),
      ...stage.offers().filter((o) => o.thread === stage.thread).map((o): Item => ({ key: o.askId, title: o.question, detail: o.options.join(", "), at: o.at, by: o.by, drop: () => stage.dropOffer(o.askId) })),
    ];
  }

  /** Reads each waiting item against the talk since it was raised. Returns the titles it took back. */
  async check(): Promise<string[]> {
    if (this.busy) return [];
    this.busy = true;
    const gone: string[] = [];
    try {
      for (const item of this.items()) {
        const said = this.s.stage.since(item.at, [this.s.stage.thread, this.s.stage.helperTalk(item.by)]);
        // Only the user's own words can leave something behind, so with none since there is nothing to ask.
        const last = said.at(-1);
        if (!last || !said.some((b) => b.who === "user") || this.judged.get(item.key) === last.id) continue;
        this.judged.set(item.key, last.id);
        const answers = await this.s.judge(state(item, said), QUESTIONS);
        if (!answers?.some((a) => a.type === "yesno" && judgeBand(a.probability) === "act")) continue;
        await item.drop();
        this.judged.delete(item.key);
        gone.push(item.title);
        this.s.egg.stream.emit({ type: "notice", text: `Withdrawn: ${item.title}`.slice(0, 120) });
      }
    } finally { this.busy = false; }
    return gone;
  }
}

function state(item: Item, said: Bubble[]): string {
  const lines = said.slice(-LAST).map((b) => `${b.who === "user" ? "User" : "Hatchling"}: ${b.text.length > CLIP ? `${b.text.slice(0, CLIP)}…` : b.text}`);
  return [`Waiting item: ${item.title}`, item.detail && `About it: ${item.detail.slice(0, CLIP)}`, "Said since:", ...lines].filter(Boolean).join("\n");
}

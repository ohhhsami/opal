// The one line the first hatchling greets the owner with at home. It reads what the egg knows about the hours just
// gone and just ahead (a workout planned this morning, a trip tomorrow, a meal just logged) and says one sentence
// about it, the way someone who knows the owner's day would. It is the agent the hatchlings think with, on its small
// model, with no tools. Kept until the day moves on or what it read changes; when it fails, the app says hello itself.
import { type Collection, type Definition, doneMark, type EggRecord, titleOf } from "@egg/schema";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { allRecords } from "../data/records.ts";
import type { Services } from "../services.ts";
import { ownerName } from "../you.ts";

const MAX_TOKENS = 20_000;
/** What it reads: things dated this close to now, and things added or changed this recently. */
const AROUND_MS = 36 * 3600_000;
const LINES = 18;
/** Even when what it read changes, a new line waits this long: a greeting is not a live feed. */
const SETTLE_MS = 40 * 60_000;

const BRIEF = `You are the user's hatchling in their personal app: you know their day from what they keep in it. Write the one line that greets them as they open the app right now.
One short, simple sentence of at most 8 words: a single clause. Never join two thoughts: no and, but, or, so, because, while, then, no semicolons, colons or dashes, and no second sentence. Plain and warm, like a friend who knows their schedule, never a butler or a coach. The whole line is that one sentence: no hello or name in front of it, then another sentence. Often the best is a very simple, casual question. Good: Happy Friday! Good: How's your work today? Good: How was the workout, Theo? Good: Tokyo in two days. Bad: Good morning, Theo, it's Friday, so the week is nearly done. Bad: Good morning, Theo. How did the workout go?
Be specific to now. Something planned earlier today or last night has most likely happened, whether or not it was ticked off: ask how it went. If something is coming up soon, nod to it. If nothing fits, greet them for the time of day or the weather. Pick one thing only. Never remind or nag.
Use their name at most once, and only if it reads naturally. Never invent anything the notes do not say. No emoji, no quotation marks, no more than one exclamation mark, no mention of the app or of being an AI.
Answer with the sentence and nothing else.`;

export function partOfDay(hour: number): "morning" | "afternoon" | "evening" | "night" {
  if (hour < 5 || hour >= 22) return "night";
  if (hour < 12) return "morning";
  return hour < 18 ? "afternoon" : "evening";
}

const when = (d: Date) => d.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const day = (s: string) => new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

/** The date a record is about, by its first dated field: a day, a moment, or a range's start. */
function datedOf(r: EggRecord, c: Collection): { at: Date; timed: boolean; text: string } | null {
  for (const f of c.fields) {
    if (f.hidden || (f.type !== "date" && f.type !== "date-range")) continue;
    const v = r.data[f.id];
    const raw = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { start?: unknown }).start === "string" ? (v as { start: string }).start : null;
    if (!raw || !/^\d{4}-\d{2}-\d{2}/.test(raw)) continue;
    const timed = raw.length > 10;
    const at = timed ? new Date(raw) : new Date(`${raw.slice(0, 10)}T12:00:00`);
    if (Number.isNaN(at.getTime())) continue;
    return { at, timed, text: `${f.name.toLowerCase()} ${timed ? when(at) : day(raw)}` };
  }
  return null;
}

/** Where a date sits from now, in the words a person would use: earlier today, tomorrow, in 2 days. */
export function relative(at: Date, now: Date, timed: boolean): string {
  const days = Math.round((new Date(at).setHours(12, 0, 0, 0) - new Date(now).setHours(12, 0, 0, 0)) / 86_400_000);
  if (days === 0) return !timed ? "today" : at < now ? "earlier today" : "later today";
  if (days === -1) return "yesterday";
  if (days === 1) return "tomorrow";
  return days < 0 ? `${-days} days ago` : `in ${days} days`;
}

function isDone(r: EggRecord, c: Collection): boolean | null {
  const mark = doneMark(c);
  if (!mark) return null;
  return r.data[mark.field] === mark.value;
}

/** What the hatchling reads: who, when, the sky, and the records around now. Pure, so it can be tested. */
export function greetingNotes(d: Definition, records: EggRecord[], now: Date, name: string | null, sky: string | null): string[] {
  const near: { gap: number; line: string }[] = [];
  for (const r of records) {
    const c = d.collections[r.collection];
    if (!c) continue;
    const title = titleOf(r, c);
    const dated = datedOf(r, c);
    const done = isDone(r, c);
    // Not being ticked off says little: people do the thing and forget the box. Only a tick is told.
    const state = done ? ", done" : "";
    if (dated && Math.abs(dated.at.getTime() - now.getTime()) <= AROUND_MS) {
      near.push({ gap: Math.abs(dated.at.getTime() - now.getTime()), line: `${c.name}: ${title} (${dated.text}, ${relative(dated.at, now, dated.timed)}${state})` });
      continue;
    }
    const touched = new Date(r.updatedAt);
    if (now.getTime() - touched.getTime() <= AROUND_MS) {
      const verb = r.updatedAt === r.createdAt ? "added" : "changed";
      near.push({ gap: now.getTime() - touched.getTime(), line: `${c.name}: ${title} (${verb} ${when(touched)}${state})` });
    }
  }
  near.sort((a, b) => a.gap - b.gap);
  return [
    `Now: ${now.toLocaleString("en-GB", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}, ${partOfDay(now.getHours())}.`,
    name ? `Their name: ${name}.` : "Their name is not known.",
    ...(sky ? [`Outside: ${sky}.`] : []),
    near.length ? "Around now, nearest first:" : "Nothing in the app is dated near now.",
    ...near.slice(0, LINES).map((n) => `- ${n.line}`),
  ];
}

type Kept = { key: string; text: string; at: number; part: string };

export class Greeting {
  private s: Services;
  private kept: Kept | null = null;
  private pending: Promise<string | null> | null = null;
  constructor(services: Services) {
    this.s = services;
    try { this.kept = JSON.parse(readFileSync(this.file(), "utf8")) as Kept; } catch { /* none yet */ }
    // A line kept from before the rules for it changed is let go.
    if (this.kept && !clean(this.kept.text)) this.kept = null;
  }

  private file(): string { return join(this.s.egg.dir, "data", "greeting.json"); }

  /** The line for now. A kept one stands while the part of the day is the same and either nothing it read has changed or it is still recent. */
  async line(sky: string | null, now = new Date()): Promise<string | null> {
    const name = await ownerName();
    const notes = greetingNotes(this.s.egg.definition, allRecords(this.s.egg.db), now, name, sky);
    // The clock line changes every minute; the rest is what the line depends on.
    const key = createHash("sha256").update(notes.slice(1).join("\n")).digest("hex").slice(0, 16);
    const part = partOfDay(now.getHours());
    const k = this.kept;
    if (k && k.part === part && (k.key === key || now.getTime() - k.at < SETTLE_MS) && now.getTime() - k.at < 6 * 3600_000) return k.text;
    this.pending ??= this.write(notes).then((text) => {
      if (text) {
        this.kept = { key, text, at: now.getTime(), part };
        try { mkdirSync(join(this.s.egg.dir, "data"), { recursive: true }); writeFileSync(this.file(), JSON.stringify(this.kept)); } catch { /* kept in memory */ }
      }
      return text ?? (k?.part === part ? k.text : null);
    }).finally(() => { this.pending = null; });
    return this.pending;
  }

  private async write(notes: string[]): Promise<string | null> {
    const { driver, settings, egg, spend } = this.s;
    const cwd = join(egg.dir, "runs", "scratch", "greeting");
    mkdirSync(cwd, { recursive: true });
    const model = settings.models.reader ?? (driver.name === "claude" ? "haiku" : null);
    // A line that comes back joined or long is refused; it gets one more try before the plain hello stands in.
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await driver.drive({ run: "greeting", cwd, brief: BRIEF, prompt: notes.join("\n"), tools: [], model, effort: "low", resume: null, signal: AbortSignal.timeout(60_000), writes: false, network: [], sandbox: settings.sandbox, maxTokens: MAX_TOKENS, onEvent: () => undefined });
        for (const u of result.usage ?? []) spend.add({ kind: "check", ...u });
        if (!result.ok) return null;
        const line = clean(result.text);
        if (line) return line;
      } catch { return null; }
    }
    return null;
  }
}

/** Words that join two thoughts into one sentence. A greeting holds one. */
const JOINS = /\b(and|but|or|so|because|while|whilst|though|although|yet|then|since|as well)\b/i;
const MAX_WORDS = 9;

/** A hello in front of the real sentence ("Good morning, Theo! How was the workout?") is let go: the line is the one sentence. */
const HELLO = /^(?:happy \w+|good (?:morning|afternoon|evening|night)|morning|afternoon|evening|hey|hi|hello)(?:,? [A-Z][\w'-]*)?/i;
export function unhello(line: string): string {
  const sentences = line.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [];
  let out = sentences.length > 1 && HELLO.test(sentences[0]!) && sentences[0]!.replace(HELLO, "").replace(/[\s,.!?]/g, "") === "" ? sentences.slice(1).join(" ") : line;
  // "Morning, Theo, how is the day going?" keeps what follows the hello.
  const lead = out.match(new RegExp(`${HELLO.source},\\s+(.+)$`, "i"));
  if (lead?.[1] && lead[1].split(/\s+/).length >= 2) out = lead[1][0]!.toUpperCase() + lead[1].slice(1);
  return out;
}

/** One short, simple sentence, as said: no quotes around it, nothing joined, nothing long. Anything else is refused. */
export function clean(text: string): string | null {
  const line = unhello(text.trim().split("\n").map((l) => l.trim()).find(Boolean)?.replace(/^["'“‘]+|["'”’]+$/g, "").trim() ?? "");
  if (!line || /\p{Extended_Pictographic}/u.test(line)) return null;
  if (line.split(/\s+/).length > MAX_WORDS || JOINS.test(line)) return null;
  if ((line.match(/,/g) ?? []).length > 1 || /[;:—–]| - /.test(line) || /[.!?]\s+\S/.test(line)) return null;
  return line;
}

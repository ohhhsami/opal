// The heartbeat (plan/32-heartbeat.md): every 15 minutes while the app is open, the workspace is glanced over on the
// agents' small model, with no tools, for every hatchling at once. It says nothing, or raises up to three nudges
// on home: something the owner needs to do, or something a hatchling could improve, each naming the hatchlings it
// concerns. A beat with nothing
// changed since the last costs nothing: there is no look.
import { type Collection, type Definition, doneMark, type EggRecord, MAX_NUDGES, routinesOf, STAGE_NAMES, stripEmoji, titleOf } from "@egg/schema";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { allRecords } from "../data/records.ts";
import type { Services } from "../services.ts";
import { profilePriorities } from "../personal/profile.ts";
import { HeartbeatApps } from "./heartbeat-apps.ts";
import { greetingNotes } from "./greeting.ts";
import { type NudgeDraft, standingFailures } from "./nudges.ts";
import { small } from "../runs/small.ts";

export const BEAT_MS = 15 * 60_000;
/** While the owner is talking, the beat waits: a hatchling is already with them. */
const TALKING_MS = 3 * 60_000;
const OVERDUE_DAYS = 14;
const MAX_TOKENS = 30_000;
const LAST = "heartbeat:last";
const KEY = "heartbeat:key";

export const BRIEF = `You glance over the user's personal app every 15 minutes for Opal and the helpers that each look after part of the workspace. Most glances find nothing worth the user's attention: that is the right answer.
Raise something only when it is clearly worth interrupting for, either:
- do: something the user needs to do soon. Overdue, due today, a change or question waiting for them, a run that failed.
- improve: a clear improvement a helper could make. A gap the growth review found, a page never opened, data that looks wrong or missing.
Raise at most ${MAX_NUDGES}, the most useful first. Never raise what is listed as already raised. Never invent anything the notes do not say. Never nag about something minor.
For each, name the assistants it concerns by id, the one that should act first. Pick the helper whose job or module it is; Opal for anything else.
Say whose step the button is:
- The user's own (answering what waits for them, looking at a page): set opens to its id from the notes. The button brings that up, with its own answers, and no helper runs. The label is the user's step: Answer, Open launch items. No task.
- A helper's: leave opens out. The label is that helper's step, a verb first: it shows after its name, as in Coshani review launch items. The task is what it does.
Write the detail as one short, complete sentence about the most relevant fact in the notes. Say what happened. For a view with zero recorded opens, say that nobody has opened it yet. If a comparison gets cramped, leave out the less relevant count.
Answer with one JSON object and nothing else.
Nothing worth raising: {"nudges": []}
Otherwise: {"nudges": [{"kind": "do" | "improve", "title": "<at most 6 words>", "detail": "<one complete sentence, up to 20 words>", "who": ["<helper id>", ...], "label": "<the button, 1 to 3 words>", "opens": "<id from the notes, only when the step is the user's>", "task": "<what the first of them does when the user presses it, written to it, one or two sentences; none with opens>", "runs": ["<id of each failed run it rests on, if any>"]}]}
No emoji, no quotation marks inside the strings, no exclamation marks.`;

/** A page the collection shows on, for a nudge that opens it: the first that names it or one of its views. */
function shownOn(d: Definition, collection: string): string | null {
  const views = Object.values(d.views).filter((v) => v.collection === collection).map((v) => v.id);
  const page = Object.values(d.pages).find((p) => p.kind !== "record" && [collection, ...views].some((id) => JSON.stringify(p).includes(`"${id}"`)));
  return page?.id ?? null;
}

/** The date a record is about, for overdue things: its first dated field. */
function dueOf(r: EggRecord, c: Collection): string | null {
  for (const f of c.fields) {
    if (f.hidden || (f.type !== "date" && f.type !== "date-range")) continue;
    const v = r.data[f.id];
    const raw = typeof v === "string" ? v : v && typeof v === "object" && typeof (v as { start?: unknown }).start === "string" ? (v as { start: string }).start : null;
    if (raw && /^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  }
  return null;
}

const plain = (x: unknown, words: number, chars: number): string | null => {
  if (typeof x !== "string") return null;
  const t = stripEmoji(x).replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
  return t && t.length <= chars && t.split(" ").length <= words ? t : null;
};

/** Reads the model's answer. Anything unreadable, long or without a task is left out. */
export function readBeat(text: string): NudgeDraft[] {
  try {
    const o = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { nudges?: unknown };
    if (!Array.isArray(o.nudges)) return [];
    return o.nudges.slice(0, MAX_NUDGES).flatMap((n: Record<string, unknown>) => {
      const title = plain(n.title, 9, 60);
      const task = typeof n.task === "string" ? n.task.trim().slice(0, 600) : "";
      const target = typeof n.opens === "string" && n.opens.trim() ? n.opens.trim().slice(0, 80) : undefined;
      const who = Array.isArray(n.who) ? n.who.filter((x): x is string => typeof x === "string").slice(0, 4) : [];
      if (!title || (!task && !target)) return [];
      const runs = Array.isArray(n.runs) ? n.runs.filter((x): x is string => typeof x === "string" && x.startsWith("run_")).slice(0, 8) : [];
      return [{ kind: n.kind === "do" ? "do" as const : "improve" as const, title, detail: plain(n.detail, 20, 200) ?? "", hatchlings: who.length ? who : ["h_first"], label: plain(n.label, 4, 24) ?? (target ? "Open" : "Do it"), task: target ? "" : task, ...(target ? { target } : {}), ...(runs.length ? { runs } : {}) }];
    });
  } catch { return []; }
}

const dayBefore = (now: Date) => new Date(now.getTime() - 24 * 3600_000).toISOString();

/**
 * Keeps each nudge's failed runs to those that still stand. One that reads as a failure but names none is tied to
 * the standing failures of the hatchlings it names, so it still goes once they are got past.
 */
export function tieToFailures(drafts: NudgeDraft[], standing: { id: string; hatchling: string }[]): NudgeDraft[] {
  const ids = new Set(standing.map((f) => f.id));
  return drafts.map(({ runs, ...d }) => {
    const named = (runs ?? []).filter((r) => ids.has(r));
    const guessed = named.length || !FAILURE.test(`${d.title} ${d.detail} ${d.task}`) ? [] : standing.filter((f) => d.hatchlings.includes(f.hatchling)).map((f) => f.id);
    const tied = named.length ? named : guessed;
    return tied.length ? { ...d, runs: tied } : d;
  });
}
const FAILURE = /\b(fail(ed|s|ure)?|re-?run|retry|limit|quota)\b/i;

const norm = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

export class Heartbeat {
  private s: Services;
  private busy = false;
  readonly apps: HeartbeatApps;
  constructor(services: Services) { this.s = services; this.apps = new HeartbeatApps(services); }

  private get db() { return this.s.egg.db; }

  /** Whether a beat is due: on, its time come, Opal there, the owner not mid-talk, and room for another nudge. */
  due(now = new Date()): boolean {
    if (this.s.settings.heartbeat === false || this.busy || !this.s.egg.definition.hatchlings.h_first) return false;
    const last = Number(this.db.meta(LAST) ?? 0);
    if (!last) { this.db.setMeta(LAST, String(now.getTime())); return false; }
    if (now.getTime() - last < BEAT_MS) return false;
    const spoke = this.db.get<{ at: string | null }>("SELECT MAX(at) AS at FROM stage WHERE kind = 'bubble' AND json LIKE '%\"who\":\"user\"%'")?.at;
    if (spoke && now.getTime() - new Date(spoke).getTime() < TALKING_MS) return false;
    return this.s.nudges.list(now).length < MAX_NUDGES;
  }

  /** Everything it glances at, short. Pure reads: nothing here costs a token. */
  notes(now = new Date()): string[] {
    const { egg, proposals, stage, growth, cloud, nudges } = this.s;
    const d = egg.definition;
    const records = allRecords(egg.db);
    const today = now.toISOString().slice(0, 10);
    const since = new Date(now.getTime() - OVERDUE_DAYS * 86_400_000).toISOString().slice(0, 10);
    const moduleName = (id?: string) => (id ? d.egg.modules.find((m) => m.id === id)?.name ?? id : null);
    const hatchlings = Object.values(d.hatchlings).map((h) => {
      const routines = routinesOf(h).filter((r) => !r.paused).map((r) => r.name ?? r.id);
      return `- ${h.id} ${h.name ?? (h.id === "h_first" ? "Opal" : h.kind)}: ${h.job.slice(0, 120)}${h.module ? `. Module: ${moduleName(h.module)}` : ""}${routines.length ? `. Routines: ${routines.join(", ")}` : ""}${h.runs === "cloud+local" ? ". Has a cloud computer" : ""}`;
    });
    const overdue = records.flatMap((r) => {
      const c = d.collections[r.collection];
      const mark = c && doneMark(c);
      const due = c && mark ? dueOf(r, c) : null;
      const page = c && shownOn(d, c.id);
      return c && mark && due && due < today && due >= since && r.data[mark.field] !== mark.value ? [`- ${c.name}${c.module ? ` (${moduleName(c.module)})` : ""}: ${titleOf(r, c)}, due ${due}${page ? `, on page ${page}` : ""}`] : [];
    });
    const counts = new Map<string, number>();
    for (const r of records) counts.set(r.collection, (counts.get(r.collection) ?? 0) + 1);
    const empty = Object.values(d.collections).filter((c) => !counts.get(c.id)).map((c) => c.name);
    // A failure a later run of the same hatchling got past is not news: the limit lifted, the sign-in came back.
    const failed = standingFailures(egg.db, dayBefore(now)).slice(0, 5);
    const waiting = proposals.list("waiting");
    const offers = stage.offers();
    const approvals = Object.entries(cloud.approvals).flatMap(([h, list]) => list.filter((a) => a.status === "waiting").map((a) => `- ${a.id} ${a.action.slice(0, 80)} (from ${h})`));
    const grown = growth.all().map((g) => {
      const name = moduleName(d.egg.modules.some((m) => m.id === g.subject) ? g.subject : undefined) ?? d.hatchlings[g.subject]?.name ?? g.subject;
      const paths = g.paths.filter((p) => p.status === "suggested").map((p) => p.title);
      return `- ${g.subject} ${name}: ${STAGE_NAMES[g.stage]}${g.missing.length ? `. Missing: ${g.missing.slice(0, 2).map((m) => m.what).join("; ")}` : ""}${paths.length ? `. Could grow: ${paths.slice(0, 2).join("; ")}` : ""}`;
    });
    const raised = nudges.recent(now).filter(x => !x.appUrl).map((x) => `- ${x.title} (${x.status === "open" ? "still open" : x.status})`);
    return [
      ...greetingNotes(d, records, now, null, null).filter((l) => !l.startsWith("Their name")),
      `Helpers:\n${hatchlings.join("\n")}`,
      overdue.length ? `Overdue and not done:\n${overdue.slice(0, 8).join("\n")}` : "Nothing overdue.",
      // What waits for a yes or no, by id: a nudge about one opens it, with its own answers, and sets no helper to work.
      waiting.length ? `Waiting for the user's yes or no:\n${waiting.slice(0, 5).map((p) => `- ${p.id} ${p.title} (from ${p.hatchling})`).join("\n")}` : "",
      offers.length ? `Offers waiting for the user's pick:\n${offers.slice(0, 5).map((o) => `- ${o.askId} ${o.question} (from ${o.by})`).join("\n")}` : "",
      approvals.length ? `Cloud approvals waiting:\n${approvals.slice(0, 5).join("\n")}` : "",
      failed.length ? `Runs that failed today:\n${failed.map((f) => `- ${f.id} ${f.hatchling}: ${f.request.slice(0, 80)}${f.note ? ` (${f.note.slice(0, 240)})` : ""}`).join("\n")}` : "",
      egg.store.problems.length ? `Problems in the app's definition: ${egg.store.problems.length}` : "",
      empty.length ? `Collections with no records yet: ${empty.slice(0, 6).join(", ")}` : "",
      grown.length ? `Growth review:\n${grown.slice(0, 8).join("\n")}` : "",
      growth.usageNotes(),
      raised.length ? `Already raised today, never again:\n${raised.join("\n")}` : "",
    ].filter(Boolean);
  }

  /** One beat. Returns the nudges it raised: none, most of the time. */
  async beat(now = new Date()): Promise<NudgeDraft[]> {
    if (this.s.settings.heartbeat === false || this.busy) return [];
    this.busy = true;
    try {
      this.db.setMeta(LAST, String(now.getTime()));
      const priorities = profilePriorities(this.db, now);
      const appDrafts = (await this.apps.check(now, priorities).catch(() => [])).slice(0, 1);
      const appRaised = this.s.nudges.raise(appDrafts, now);
      const fromApps = appDrafts.slice(0, appRaised.length);
      const notes = this.notes(now);
      if (priorities.length) notes.push("Owner priorities, for ranking existing facts only: " + JSON.stringify(priorities));
      // The clock line changes every minute; the rest is what a beat depends on. Unchanged, there is no look.
      const key = createHash("sha256").update(notes.slice(1).join("\n")).digest("hex").slice(0, 16);
      if (this.db.meta(KEY) === key || this.s.nudges.list(now).length >= MAX_NUDGES) return fromApps;
      this.db.setMeta(KEY, key);
      const recent = this.s.nudges.recent(now);
      const seen = new Set(recent.map((x) => norm(x.title)));
      const raisedRuns = new Set(recent.flatMap((x) => x.runs));
      const found = tieToFailures(await this.look(notes), standingFailures(this.db, dayBefore(now)))
        // Failures already raised are not raised again under other words.
        .filter((n) => !seen.has(norm(n.title)) && !(n.runs?.length && n.runs.every((r) => raisedRuns.has(r))));
      const raised = this.s.nudges.raise(found, now);
      return [...fromApps, ...found.filter((f) => raised.some((r) => r.title === f.title))];
    } finally { this.busy = false; }
  }

  /** One short turn of the agent on its small model: no tools, nothing written, no memory. */
  private async look(notes: string[]): Promise<NudgeDraft[]> {
    const { settings, egg, spend } = this.s;
    const cwd = join(egg.dir, "runs", "scratch", "heartbeat");
    mkdirSync(cwd, { recursive: true });
    try {
      const result = await small(this.s, settings.models.reader, "low", { run: "heartbeat", cwd, brief: BRIEF, prompt: notes.join("\n"), tools: [], effort: "low", resume: null, signal: AbortSignal.timeout(90_000), writes: false, network: [], sandbox: settings.sandbox, maxTokens: MAX_TOKENS, onEvent: () => undefined });
      for (const u of result.usage ?? []) spend.add({ kind: "check", ...u });
      return result.ok ? readBeat(result.text) : [];
    } catch { return []; }
  }
}

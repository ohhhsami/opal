// Step two of the review (plan/10-maturity-and-growth.md): one look by the agent's model over every subject that
// has done something, writing ideas that fit what each one is for. No tools, nothing written, no memory. A look
// whose notes have not changed since the last costs nothing: there is none.
import { type GrowthPath, type GrowthRecord, nextStage, PART_NAMES, slug, STAGE_NAMES, stripEmoji } from "@egg/schema";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chiefModel } from "../runs/models.ts";
import type { Services } from "../services.ts";
import { COST, WRITTEN } from "./ideas.ts";
import type { Evidence } from "./signals.ts";

export type Reviewed = { record: GrowthRecord; evidence: Evidence; name: string; changed: boolean };

const KEY = "growth:look";
const MAX_TOKENS = 40_000;
const PER_SUBJECT = 2;
const NEEDS = ["user-input", "new-hatchling", "cloud", "new-block"] as const;

export const BRIEF = `You review how the parts of a user's personal app could grow. The parts are its hatchlings (Opal, who talks with the user and builds the app, and helpers that each do one job) and its modules. Each part is at a stage. The notes say what the next stage takes and what is known about the part.
For each part listed, write one or two ideas: a concrete next thing that would make it better at its own job, or widen that job in a way the user would want. Rest every idea on the notes: the job, what it has done, what falls short. An idea names what this part would actually do. Nothing generic, nothing that fits any helper.
Never repeat an idea listed as already there, and never bring back a declined one.
"by" says who does it when the user presses Build. "self": the helper does it within its job as it is, as a task it runs now. "chief": its job, routines or reach, or the app's pages and data, have to change. For a module, always "chief".
"needs" lists any of: "user-input" (the user must answer something first), "new-hatchling", "cloud" (a computer of its own), "new-block". Often none.
Answer with one JSON object and nothing else:
{"ideas": [{"subject": "<the part's id>", "title": "<at most 6 words>", "why": "<at most 12 words: what in the notes it rests on>", "unlocks": "<the concrete benefit to the owner, distinct from the title>", "task": "<the specific steps taken on Build, written to the one who does it, one or two sentences>", "check": "<one sentence naming the maturity measure and the observed result the review will count; never promise a stage>", "by": "self" | "chief", "cost": "small" | "medium" | "large", "needs": []}]}
No emoji, no quotation marks inside the strings, no exclamation marks.`;

const plain = (x: unknown, words: number, chars: number): string | null => {
  if (typeof x !== "string") return null;
  const t = stripEmoji(x).replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
  return t && t.split(" ").length <= words ? t.slice(0, chars) : null;
};

/** Reads the model's answer. Anything unreadable, long, without a task or about a part not asked for is left out. */
export function readIdeas(text: string, hatchlings: Set<string>, modules: Set<string>): Map<string, GrowthPath[]> {
  const out = new Map<string, GrowthPath[]>();
  try {
    const o = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)) as { ideas?: unknown };
    if (!Array.isArray(o.ideas)) return out;
    for (const i of o.ideas as Record<string, unknown>[]) {
      const subject = typeof i.subject === "string" ? i.subject : "";
      const title = plain(i.title, 9, 60);
      const task = typeof i.task === "string" ? stripEmoji(i.task).trim().slice(0, 600) : "";
      if (!title || !task || !(hatchlings.has(subject) || modules.has(subject))) continue;
      const list = out.get(subject) ?? [];
      if (list.length >= PER_SUBJECT) continue;
      const why = plain(i.why, 18, 240);
      const unlocks = plain(i.unlocks, 30, 160);
      const check = plain(i.check, 40, 240);
      if (!why || !unlocks || unlocks.toLowerCase() === title.toLowerCase() || !check) continue;
      list.push({
        id: `${WRITTEN}${slug(title)}`, title, why, unlocks, check, task, status: "suggested",
        estTokens: COST[i.cost as keyof typeof COST] ?? COST.medium,
        needs: Array.isArray(i.needs) ? NEEDS.filter((n) => (i.needs as unknown[]).includes(n)) : [],
        by: i.by === "self" && hatchlings.has(subject) ? "self" : "chief",
      });
      out.set(subject, list);
    }
  } catch { /* an answer that is not JSON says nothing */ }
  return out;
}

/** What the model is told about one part: short, and only what the egg already knows. */
function note(s: Services, r: Reviewed): string {
  const { record: g, evidence: e } = r;
  const h = s.egg.definition.hatchlings[g.subject];
  const next = nextStage(g.scores, e.built);
  const parts = PART_NAMES[g.subjectKind];
  const runs = h ? s.egg.db.all<{ request: string; status: string }>("SELECT request, status FROM runs WHERE hatchling = ? ORDER BY started_at DESC LIMIT 5", g.subject) : [];
  const d = s.egg.definition;
  const holds = h ? [] : Object.values(d.collections).filter((c) => (g.subject === "egg" ? !c.module : c.module === g.subject)).map((c) => c.name);
  return [
    `- ${g.subject} ${r.name} (${h ? (h.kind === "first" ? "Opal" : "helper") : "module"}), at ${STAGE_NAMES[g.stage]}${next ? `. ${STAGE_NAMES[next.stage]} takes more: ${next.gaps.map((x) => parts[x.part]).join(", ") || "of the same"}` : ""}`,
    h ? `  Job: ${h.job}` : holds.length ? `  Holds: ${holds.slice(0, 8).join(", ")}` : "",
    h ? "  Measures: Finishes counts successful runs; Used counts accepted proposals; Reach counts access; Taught counts notes and routines; On its own counts active triggers; Fresh tracks recent activity; Reliable counts failures." :
      "  Measures: Fit checks coverage of the request; Data counts filled fields; Views counts layouts and opened views; Input counts collections with entry controls; Automation counts assigned helpers and schedules; Fresh tracks record edits; Reliable counts checker failures.",
    e.facts.length ? `  Known: ${e.facts.slice(0, 5).join(". ")}` : "",
    runs.length ? `  Last runs: ${runs.map((x) => `${x.request.replace(/\s+/g, " ").slice(0, 70)} (${x.status})`).join("; ")}` : "",
    e.comments.length ? `  The user said: ${e.comments.slice(-3).join(" / ")}` : "",
    g.paths.length ? `  Ideas already there: ${g.paths.map((p) => `${p.title} (${p.status})`).join("; ")}` : "",
  ].filter(Boolean).join("\n");
}

/** A part gets a look once it has done something, when its review changed or it has no written idea waiting. */
const wants = (r: Reviewed) => {
  const active = r.evidence.kind === "hatchling" ? (r.evidence.numbers.runs ?? 0) + (r.evidence.numbers.talks ?? 0) > 0 : r.evidence.built;
  return active && r.record.stage !== "soaring" && (r.changed || !r.record.paths.some((p) => p.id.startsWith(WRITTEN) && p.status === "suggested" && p.check));
};

/** Returns the ideas written, by subject. None when nothing wants a look, nothing changed, or the model said nothing readable. */
export async function look(s: Services, reviewed: Reviewed[]): Promise<Map<string, GrowthPath[]>> {
  const todo = reviewed.filter(wants);
  if (!todo.length) return new Map();
  const notes = todo.map((r) => note(s, r)).join("\n");
  const key = createHash("sha256").update(BRIEF).update(notes).digest("hex").slice(0, 16);
  if (s.egg.db.meta(KEY) === key) return new Map();
  s.egg.db.setMeta(KEY, key);
  const cwd = join(s.egg.dir, "runs", "scratch", "growth");
  mkdirSync(cwd, { recursive: true });
  try {
    const result = await s.driver.drive({ run: "growth", cwd, brief: BRIEF, prompt: `Write ideas for:\n${notes}`, tools: [], model: chiefModel(s.driver.name, null, s.settings.models.thinker), effort: "low", resume: null, signal: AbortSignal.timeout(120_000), writes: false, network: [], sandbox: s.settings.sandbox, maxTokens: MAX_TOKENS, onEvent: () => undefined });
    for (const u of result.usage ?? []) s.spend.add({ kind: "check", ...u });
    if (!result.ok) return new Map();
    const ids = (kind: string) => new Set(todo.filter((r) => r.record.subjectKind === kind).map((r) => r.record.subject));
    return readIdeas(result.text, ids("hatchling"), ids("module"));
  } catch { return new Map(); }
}

/** A record with what the look wrote for it: new written ideas take the place of the ones still only suggested. */
export function withWritten(record: GrowthRecord, written: GrowthPath[]): GrowthRecord {
  const kept = record.paths.filter((p) => !(p.id.startsWith(WRITTEN) && p.status === "suggested"));
  const titles = new Set(kept.map((p) => p.title.toLowerCase()));
  const fresh = written.filter((p) => !kept.some((k) => k.id === p.id) && !titles.has(p.title.toLowerCase()));
  if (!fresh.length) return record;
  const open = (p: GrowthPath) => p.status === "suggested" || p.status === "approved";
  const all = [...kept, ...fresh];
  return { ...record, paths: [...all.filter(open), ...all.filter((p) => !open(p))].slice(0, 8), fresh: true };
}

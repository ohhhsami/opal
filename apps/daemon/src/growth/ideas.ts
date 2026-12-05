// Ideas: what a subject could do next. Rules read them from the evidence, so a hatchling short of the last stage
// always has one. Ideas written by the model's look (look.ts) are kept beside them until the next look.
import { type GrowthPath, nextStage, type Scores, slug } from "@egg/schema";
import type { Evidence } from "./signals.ts";

export const COST = { small: 20_000, medium: 60_000, large: 150_000 } as const;
/** The id of an idea the model wrote starts with this. */
export const WRITTEN = "gp_x_";
/** Doing these once does not close them: the same thing helps again. */
const AGAIN = new Set(["gp_run_now", "gp_look_over"]);
/** Ideas that end in finished work, which is what Finishes is read from. */
const WORK = new Set(["gp_run_now", "gp_look_over", "gp_first_task", "gp_first_build", "gp_fix_failures"]);

type Draft = Pick<GrowthPath, "id" | "title" | "why" | "unlocks" | "estTokens"> & Partial<Pick<GrowthPath, "needs" | "by" | "task">>;
const idea = (d: Draft): GrowthPath => ({ needs: [], by: "chief", ...d, status: "suggested" });

function moduleIdeas(e: Evidence): GrowthPath[] {
  const out: GrowthPath[] = [];
  for (const d of e.deferred) out.push(idea({ id: `gp_${slug(d.what)}`, title: d.what.slice(0, 60), why: d.why.slice(0, 240), unlocks: d.what.slice(0, 160), estTokens: COST[d.cost as keyof typeof COST] ?? COST.medium }));
  for (const b of e.missingBlocks) out.push(idea({ id: `gp_block_${slug(b.wanted)}`, title: b.wanted.slice(0, 60), why: `Shown with ${b.used} for now`, unlocks: b.wanted.slice(0, 160), estTokens: 0, needs: ["new-block"] }));
  if (e.numbers.helpers === 0 && e.numbers.records! >= 5) out.push(idea({ id: "gp_tidier", title: "A helper that keeps this tidy", why: "No helper looks after this module", unlocks: "Duplicates and loose values get cleaned up", estTokens: 30_000, needs: ["new-hatchling"] }));
  if (e.numbers.collections! > 0 && e.numbers.inputCover! < 1) out.push(idea({ id: "gp_input", title: "A quicker way to add", why: e.facts.find((f) => f.includes("no way to add")) ?? "Some collections have no input", unlocks: "One line adds a record", estTokens: 15_000 }));
  return out;
}

/** One idea for each thing that holds a hatchling back. */
function hatchlingIdeas(e: Evidence): GrowthPath[] {
  const n = e.numbers;
  const name = e.name ?? "it";
  const ended = n.done! + n.failed!;
  const out: GrowthPath[] = [];
  if (e.first && !n.built) out.push(idea({ id: "gp_first_build", title: "Build a first page", why: "Nothing is built yet", unlocks: "Something to open, fill and grow", estTokens: COST.medium, needs: ["user-input"], by: "self", task: "Nothing is built in this workspace yet. Ask the owner what they most want to keep track of or get done, in one short question, then build the first page for it." }));
  if (!e.first && !n.runs) out.push(idea({ id: "gp_first_task", title: "Give it a first task", why: "It has not run yet", unlocks: "A first result to judge it by", estTokens: n.budget ?? COST.small, by: "self", task: `Do your job once now, start to finish: ${e.job}` }));
  if (n.runs! > 0 && !ended) out.push(idea({ id: "gp_run_now", title: "Run its job to the end", why: `Runs started: ${n.runs}. Finished results: 0.`, unlocks: "You get the result of the assigned job and can check whether it meets your needs.", estTokens: n.budget ?? COST.small, by: "self", task: `Carry out this job once: ${e.job}. Save the result and report what you completed.` }));
  if (n.failed) out.push(idea({ id: "gp_fix_failures", title: "Fix what makes it fail", why: `${n.failed} of its last ${n.runs} runs failed`, unlocks: "Runs that finish", estTokens: 30_000, task: `Look at the runs of ${name} (${e.subject}) that failed, find the cause, and change its job, reach, budget or routine so they finish.` }));
  if (n.declined && n.declined >= n.accepted!) out.push(idea({ id: "gp_proposals", title: "Propose what you accept", why: `You declined ${n.declined} of its proposals`, unlocks: "Proposals worth a yes", estTokens: COST.small, needs: ["user-input"], by: "self", task: "The owner declined most of what you proposed. Ask them in one short question what was wrong with it, and keep the answer in your notes." }));
  for (const d of e.deferred) out.push(idea({ id: `gp_${slug(d.what)}`, title: d.what.slice(0, 60), why: d.why.slice(0, 240), unlocks: d.what.slice(0, 160), estTokens: COST[d.cost as keyof typeof COST] ?? COST.medium, by: "self", task: `You left this for later: ${d.what}. Do it now.` }));
  if (!e.first && !n.scheduled) out.push(idea({ id: "gp_schedule", title: "Run on a schedule", why: "It only runs when asked", unlocks: "The helper repeats its job at the agreed time, so you can stop starting each run by hand.", estTokens: 0, needs: ["user-input"], task: `Set up a timed routine for ${name} to do this job: ${e.job}. Ask how often if needed, then save the routine with its trigger enabled.` }));
  if (!n.notes && (n.runs || n.talks)) out.push(idea({ id: "gp_teach", title: "Tell it how you like it done", why: "It keeps no notes about you yet", unlocks: "Future runs can follow your preferences without asking you to repeat them.", estTokens: COST.small, needs: ["user-input"], by: "self", task: `Ask what a good result looks like for this job: ${e.job}. Clarify any preferences for format or timing and save the answers in your notes.` }));
  if (e.first && n.built && !n.helpers) out.push(idea({ id: "gp_helper", title: "Bring in a helper", why: "Opal does everything alone", unlocks: "Work that goes on without being asked", estTokens: 30_000, needs: ["new-hatchling"], by: "self", task: "Look at what the owner does by hand in this workspace most often and bring in one helper that takes it over on a schedule." }));
  if (ended && Number.isFinite(n.days) && n.days! > 7) out.push(idea({ id: "gp_run_now", title: "Run its job now", why: `It last worked ${Math.round(n.days!)} days ago`, unlocks: "Fresh results", estTokens: n.budget ?? COST.small, by: "self", task: `Do your job now: ${e.job}` }));
  return out;
}

/** What is offered when nothing else is: more of the work the next stage is read from. */
function fallback(e: Evidence): GrowthPath {
  const why = `The recent run history shows ${e.numbers.done} finished and ${e.numbers.failed} failed.`;
  return e.first
    ? idea({ id: "gp_look_over", title: "Look over the app for gaps", why, unlocks: "The most useful gap closed", estTokens: COST.medium, by: "self", task: "Look over the whole workspace: what is built, what is used and what is left for later. Pick the one improvement that helps the owner most and build it." })
    : idea({ id: "gp_run_now", title: "Run its job now", why, unlocks: "Another result to judge it by", estTokens: e.numbers.budget ?? COST.small, by: "self", task: `Do your job now: ${e.job}` });
}

const open = (p: GrowthPath) => p.status === "suggested" || p.status === "approved";

/**
 * The ideas after a review. A declined idea is not suggested again, an approved or built one keeps its status, and
 * what the model wrote stays until its next look. A hatchling with a stage ahead of it never ends up with none.
 */
export function pathsFrom(e: Evidence, previous: GrowthPath[], scores: Scores): GrowthPath[] {
  const seen = new Map(previous.map((p) => [p.id, p]));
  const carry = (d: GrowthPath): GrowthPath => { const was = seen.get(d.id); return was && !(AGAIN.has(d.id) && was.status === "built") ? { ...d, status: was.status, issue: was.issue } : d; };
  const drafts = e.kind === "hatchling" ? hatchlingIdeas(e) : moduleIdeas(e);
  const out = drafts.filter((d, i) => drafts.findIndex((x) => x.id === d.id) === i).map(carry);
  for (const p of previous) if (!out.some((d) => d.id === p.id) && (p.status !== "suggested" || p.issue || p.id.startsWith(WRITTEN))) out.push(p);
  // With nothing else open, or when the next stage waits on finished work that no other idea brings, more of its work.
  const next = nextStage(scores, e.built);
  const works = (p: GrowthPath) => open(p) && WORK.has(p.id);
  if (e.kind === "hatchling" && next && (!out.some(open) || (next.gaps.some((g) => g.part === "purposeFit") && !out.some(works)))) {
    const more = carry(fallback(e));
    const at = out.findIndex((p) => p.id === more.id);
    if (at < 0) out.unshift(more); else out[at] = more;
  }
  return [...out.filter(open), ...out.filter((p) => !open(p))].slice(0, 8);
}

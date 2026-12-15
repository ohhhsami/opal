// One hatchling per job. A need an existing hatchling could meet grows that one instead of bringing another:
// a wider reach is a card for the owner, a new job wording is saved at once. Two hatchlings that do the same job,
// in the same place, merge into one: the one that stays takes over the other's routines, reach and notes.
import { randomBytes } from "node:crypto";
import { assistantName, type Definition, Hatchling, mergeCharters, type Proposal, type Routine, routinesOf, type Scope, scopeWithin, serialise, withRoutines } from "@egg/schema";
import { computerLimit } from "../runs/setup-queue.ts";
import type { Services } from "../services.ts";
import { save } from "./profile.ts";

const union = <T>(a: T[], b: T[]): T[] => [...new Set([...a, ...b])];
/** What leaves this Mac, as an arrival card says it: what it reads, from a computer in the cloud; or only its web reads. */
const leaves = (h: Hatchling) => (h.runs === "cloud+local" ? h.scope.read : h.scope.internet !== false ? [] : null);

/** The module whose collections hold all of a scope's reach, or undefined when it spans several, everything or none. */
export function moduleOfScope(def: Definition, scope: Scope): string | undefined {
  const cols = union(scope.read, scope.write).map((r) => r.split(".")[0]!);
  if (!cols.length || cols.includes("*")) return undefined;
  const mods = new Set(cols.map((c) => def.collections[c]?.module));
  return mods.size === 1 ? [...mods][0] : undefined;
}

/** Where a hatchling works: its module, the one module its reach lies in, or the whole egg. */
const placeOf = (def: Definition, h: Hatchling) => h.module ?? moduleOfScope(def, h.scope) ?? "egg";

/** Do these two do the same job? The same kind in the same place, or one is the keeper of the module the other works in. */
export function twins(def: Definition, a: Hatchling, b: Hatchling): boolean {
  if (a.id === b.id || a.kind === "first" || b.kind === "first") return false;
  const pa = placeOf(def, a), pb = placeOf(def, b);
  if (a.kind === b.kind) return pa === pb;
  return (a.kind === "keeper" && a.module === pb) || (b.kind === "keeper" && b.module === pa);
}

/** The hatchling already doing this job, among those in the egg and those on their way. */
export function twinOf(def: Definition, h: Hatchling, coming: Hatchling[] = []): Hatchling | undefined {
  return [...Object.values(def.hatchlings), ...coming].find((x) => twins(def, x, h));
}

export type Growth = { job?: string; read?: string[]; write?: string[]; internet?: boolean | string[] };

function widened(h: Hatchling, g: Growth): Hatchling {
  const internet = g.internet === undefined ? h.scope.internet
    : g.internet === true || h.scope.internet === true ? true
    : Array.isArray(g.internet) ? union(Array.isArray(h.scope.internet) ? h.scope.internet : [], g.internet) : h.scope.internet;
  return { ...h, job: g.job?.trim().slice(0, 120) || h.job, scope: { ...h.scope, read: union(h.scope.read, g.read ?? []), write: union(h.scope.write, g.write ?? []), internet } };
}

/** A keeper never reaches another module. */
function keepsToModule(def: Definition, h: Hatchling): void {
  if (h.kind !== "keeper") return;
  const outside = union(h.scope.read, h.scope.write).map((r) => r.split(".")[0]!).filter((c) => c === "*" || def.collections[c]?.module !== h.module);
  if (outside.length) throw new Error(`${assistantName(h)} looks after one module and never reaches another`);
}

/**
 * Opal grows an existing hatchling. A new job wording alone is saved at once.
 * More reach always asks the owner: it raises a card and returns it.
 */
export async function grow(s: Services, requester: Hatchling, target: Hatchling, g: Growth, why: string, run?: string): Promise<Proposal | Hatchling> {
  if (target.kind === "first") throw new Error("Opal grows by building, not by this");
  const next = Hatchling.parse(widened(target, g));
  if (!scopeWithin(next.scope, requester.scope)) throw new Error("That reach is wider than yours. Narrow it");
  keepsToModule(s.egg.definition, next);
  const wider = JSON.stringify(next.scope) !== JSON.stringify(target.scope);
  if (!wider) return next.job === target.job ? target : save(s, next, `${assistantName(target)} now: ${next.job}`, requester.id);
  const reach = (list: string[], before: string[]) => list.filter((r) => !before.includes(r));
  return s.proposals.create({
    hatchling: target.id, run, kind: "grow", title: `${assistantName(target)} does more`.slice(0, 80), why: why.slice(0, 200) || next.job,
    payload: g,
    preview: { name: assistantName(target), job: next.job, reads: reach(next.scope.read, target.scope.read), changes: reach(next.scope.write, target.scope.write), dataLeaves: JSON.stringify(next.scope.internet) !== JSON.stringify(target.scope.internet) ? leaves(next) : null },
  });
}

/** The owner said yes to more reach. It is laid on the file as it is now, so edits made since are kept. */
export async function applyGrow(s: Services, target: Hatchling, g: Growth): Promise<Hatchling> {
  const next = Hatchling.parse(widened(target, g));
  keepsToModule(s.egg.definition, next);
  return save(s, next, `${assistantName(target)} does more: ${next.job}`);
}

/** One hatchling made of two. The one that stays keeps its name, creature, place and history. */
export function merged(def: Definition, into: Hatchling, from: Hatchling, job?: string): Hatchling {
  const mine = routinesOf(into);
  if (mine.length + routinesOf(from).length > 12) throw new Error("Together they would have more than 12 routines");
  const ids = new Set(mine.map((r) => r.id)), names = new Set(mine.map((r) => r.name));
  const theirs: Routine[] = routinesOf(from).map((r) => ({
    ...r,
    id: ids.has(r.id) ? `r_${randomBytes(5).toString("hex")}` : r.id,
    name: names.has(r.name) ? `${r.name} · ${assistantName(from)}`.slice(0, 40) : r.name,
  }));
  const internet = into.scope.internet === true || from.scope.internet === true ? true
    : union(Array.isArray(into.scope.internet) ? into.scope.internet : [], Array.isArray(from.scope.internet) ? from.scope.internet : []);
  const defs = (x: Scope) => (x.definition === true ? true : x.definition || []);
  const di = defs(into.scope), df = defs(from.scope);
  const ask = union(into.approval.ask, from.approval.ask);
  const next = withRoutines({
    ...into,
    job: job?.trim().slice(0, 120) || into.job,
    runs: into.runs === "cloud+local" || from.runs === "cloud+local" ? "cloud+local" : "local",
    scope: {
      read: union(into.scope.read, from.scope.read), write: union(into.scope.write, from.scope.write),
      definition: di === true || df === true ? true : union(di, df), internet: internet === true ? true : internet.length ? internet : false,
    },
    approval: { auto: union(into.approval.auto, from.approval.auto).filter((k) => !ask.includes(k)), ask },
    charter: mergeCharters(into, from),
    budget: { tokensPerRun: Math.max(into.budget.tokensPerRun, from.budget.tokensPerRun), runsPerDay: into.budget.runsPerDay + from.budget.runsPerDay },
  }, [...mine, ...theirs]);
  const parsed = Hatchling.parse(next);
  keepsToModule(def, parsed);
  return parsed;
}

/** The one of a pair that stays: a module's keeper, else the one with more routines, else the one that has run more. */
function stays(s: Services, a: Hatchling, b: Hatchling): [Hatchling, Hatchling] {
  if (a.kind === "keeper" || b.kind === "keeper") return a.kind === "keeper" ? [a, b] : [b, a];
  const runs = (h: Hatchling) => s.egg.db.get<{ n: number }>("SELECT COUNT(*) AS n FROM runs WHERE hatchling = ?", h.id)?.n ?? 0;
  const score = (h: Hatchling) => routinesOf(h).length * 1e6 + runs(h);
  return score(b) > score(a) ? [b, a] : [a, b];
}

/** What the card says: who stays, what it will do, the reach it gains and the routines it takes over. */
export function mergeCard(s: Services, into: Hatchling, from: Hatchling, job: string | undefined, why: string, run?: string): Proposal {
  const next = merged(s.egg.definition, into, from, job);
  return s.proposals.create({
    hatchling: into.id, run, kind: "merge", title: `${assistantName(into)} takes over ${assistantName(from)}'s work`.slice(0, 80), why: why.slice(0, 200) || from.job,
    payload: { into: into.id, from: from.id, job: next.job },
    preview: {
      name: assistantName(into), job: next.job, routines: routinesOf(next).map((r) => r.name),
      reads: next.scope.read.filter((r) => !into.scope.read.includes(r)), changes: next.scope.write.filter((r) => !into.scope.write.includes(r)),
      dataLeaves: leaves(next),
    },
  });
}

/** Preview an owner-selected pair through the same approval as a suggested merge (E7). */
export function reviewMerge(s: Services, into: Hatchling, from: Hatchling): Proposal {
  if (into.id === from.id || into.kind === "first" || from.kind === "first") throw new Error("Choose two different helpers");
  const pending = s.proposals.list("waiting").find(p => p.kind === "merge" && p.hatchling === into.id && (p.payload as { from: string }).from === from.id);
  if (pending) return pending;
  const job = [into.job, from.job].join(" · ");
  return mergeCard(s, into, from, job.length <= 120 ? job : into.job, `${assistantName(from)}: ${from.job}`);
}

/** The owner said yes: one file takes in the other's routines, reach and notes, and the other leaves the egg. */
export async function applyMerge(s: Services, intoId: string, fromId: string, job?: string): Promise<Hatchling> {
  const def = s.egg.definition;
  const into = def.hatchlings[intoId], from = def.hatchlings[fromId];
  if (!into || !from) throw new Error("One of them has already left");
  const next = merged(def, into, from, job);
  const notes = [def.notes[into.id]?.trim(), def.notes[from.id]?.trim() && `From ${assistantName(from)}:\n${def.notes[from.id]!.trim()}`].filter(Boolean).join("\n\n");
  await s.runs.stop(from.id);
  await s.egg.store.userEdit([
    { path: `hatchlings/${into.id}.json`, content: serialise(next) },
    { path: `hatchlings/${into.id}.notes.md`, content: notes ? `${notes}\n` : "" },
    { path: `hatchlings/${from.id}.json`, content: null },
    { path: `hatchlings/${from.id}.notes.md`, content: null },
  ], `${assistantName(into)} takes over ${assistantName(from)}'s work`);
  await s.egg.store.flush();
  s.scheduler.register(next);
  if (from.runs === "cloud+local" && s.reach.computers) await s.inStep.reconcile();
  if (next.runs === "cloud+local") await s.cloud.provision(next).catch((e: Error) => {
    if (!computerLimit(e)) s.egg.stream.emit({ type: "notice", text: `Cloud half not set up: ${e.message.slice(0, 80)}` });
  });
  return next;
}

/**
 * Hatchlings that already do the same job, from before one hatchling per job: a merge card for each pair,
 * once. A card waiting or declined is not raised again.
 */
export function ensureMerges(s: Services): Proposal[] {
  const def = s.egg.definition;
  const asked = new Set([...s.proposals.list("waiting"), ...s.proposals.list("declined"), ...s.proposals.list("stale")]
    .filter((p) => p.kind === "merge").map((p) => { const m = p.payload as { into: string; from: string }; return [m.into, m.from].sort().join(" "); }));
  const all = Object.values(def.hatchlings).filter((h) => h.kind !== "first");
  const gone = new Set<string>();
  const raised: Proposal[] = [];
  for (const [i, a] of all.entries()) {
    for (const b of all.slice(i + 1)) {
      if (gone.has(a.id) || gone.has(b.id) || !twins(def, a, b) || asked.has([a.id, b.id].sort().join(" "))) continue;
      const [into, from] = stays(s, a, b);
      const job = into.kind === "keeper" ? into.job : `${into.job}, and ${from.job.charAt(0).toLowerCase()}${from.job.slice(1)}`.length <= 120 ? `${into.job}, and ${from.job.charAt(0).toLowerCase()}${from.job.slice(1)}` : into.job;
      try { raised.push(mergeCard(s, into, from, job, `${assistantName(from)}: ${from.job}`)); gone.add(from.id); }
      catch { /* They cannot be one (a keeper's module, too many routines): both stay. */ }
    }
  }
  return raised;
}

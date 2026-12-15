// Evidence the egg already collects. The review reads it; nothing here needs extra work from a hatchling
// beyond logging what it deferred.
import { blockOf } from "@egg/blocks/defs";
import { type Component, type Definition, modulesOf, routinesOf, runsOnItsOwn, visibleFields } from "@egg/schema";
import { recordsOf } from "../data/records.ts";
import type { Egg } from "../egg.ts";

export type Evidence = {
  subject: string;
  kind: "module" | "hatchling";
  built: boolean;
  facts: string[];
  deferred: { what: string; why: string; cost: string }[];
  missingBlocks: { wanted: string; used: string }[];
  comments: string[];
  numbers: Record<string, number>;
  /** A hatchling's own: what it is called, what it is for and whether it is Opal. */
  name?: string; job?: string; first?: boolean;
};

const signals = <T>(egg: Egg, kind: string, subject: string | null): T[] =>
  egg.db.all<{ json: string }>(`SELECT json FROM signals WHERE kind = ? AND ${subject === null ? "subject IS NULL" : "subject = ?"} ORDER BY id DESC LIMIT 60`, ...(subject === null ? [kind] : [kind, subject])).map((r) => JSON.parse(r.json) as T);

const uses = (egg: Egg, key: string) => egg.db.get<{ count: number }>("SELECT count FROM usage WHERE key = ?", key)?.count ?? 0;

/** Modules named in egg.json, the egg itself only while it holds something outside every module, then the hatchlings. */
export function subjectsOf(def: Definition): { id: string; name: string; kind: "module" | "hatchling" }[] {
  const modules = modulesOf(def).map((m) => ({ id: m.id, name: m.name, kind: "module" as const }));
  const loose = Object.values(def.collections).some((c) => !c.module) || Object.values(def.pages).some((p) => !p.module);
  const all = loose ? [...modules, { id: "egg", name: def.egg.name, kind: "module" as const }] : modules;
  return [...all, ...Object.values(def.hatchlings).map((h) => ({ id: h.id, name: h.name ?? (h.kind === "first" ? "Opal" : "Helper"), kind: "hatchling" as const }))];
}

type Deferred = { what: string; why: string; cost: string; hatchling?: string };
const helperOf = (def: Definition, id?: string) => (id && def.hatchlings[id]?.kind !== "first" ? def.hatchlings[id] : undefined);

export function moduleEvidence(egg: Egg, moduleId: string, comments: string[]): Evidence {
  const def = egg.definition;
  const mine = <T extends { module?: string }>(x: T) => (moduleId === "egg" ? !x.module : x.module === moduleId);
  const collections = Object.values(def.collections).filter(mine);
  const pages = Object.values(def.pages).filter(mine);
  const facts: string[] = [];
  let filled = 0, cells = 0, records = 0, newest = "";
  for (const c of collections) {
    const rows = recordsOf(egg.db, c.id);
    records += rows.length;
    for (const r of rows) if (r.updatedAt > newest) newest = r.updatedAt;
    for (const f of visibleFields(c).filter((f) => f.type !== "formula")) {
      const n = rows.filter((r) => { const v = r.data[f.id]; return v !== null && v !== undefined && v !== "" && !(Array.isArray(v) && !v.length); }).length;
      filled += n; cells += rows.length;
      if (rows.length >= 3 && n === 0) facts.push(`${c.name} › ${f.name} is empty in all ${rows.length} records`);
    }
    if (!rows.length) facts.push(`${c.name} has no records yet`);
  }
  const components = pages.flatMap((p) => p.components as Component[]);
  const inputs = new Set(components.filter((c) => ["QuickAdd", "Form", "StepFlow"].includes(c.component)).map((c) => String(c.collection)));
  const noInput = collections.filter((c) => !inputs.has(c.id));
  for (const c of noInput) facts.push(`${c.name} has no way to add records on any page`);
  const views = Object.values(def.views).filter((v) => collections.some((c) => c.id === v.collection));
  const unopened = views.filter((v) => !uses(egg, `view:${v.id}`));
  if (views.length && unopened.length === views.length && records > 0) facts.push("No view of this module has been opened");
  const layouts = views.reduce((n, v) => n + 1 + Object.keys(v.layouts).length, 0);
  const helpers = Object.values(def.hatchlings).filter((h) => h.kind !== "first" && (h.module === moduleId || h.scope.read.some((r) => collections.some((c) => r === c.id || r.startsWith(`${c.id}.`)))));
  if (!helpers.length && records >= 5) facts.push("No helper looks after this module");
  // What a helper left for later is its own to grow by: it shows with the helper, not here.
  const deferred = signals<Deferred>(egg, "deferred", moduleId === "egg" ? null : moduleId).filter((d) => !helperOf(def, d.hatchling));
  const missingBlocks = signals<{ wanted: string; used: string }>(egg, "no-block-fits", moduleId === "egg" ? null : moduleId);
  const fallbacks = signals(egg, "checker-fallback", moduleId === "egg" ? null : moduleId).length;
  if (fallbacks) facts.push(`${fallbacks} build${fallbacks > 1 ? "s" : ""} failed the checker`);
  const embeds = components.filter((c) => blockOf(c.component)?.tags?.includes("embed")).length;
  if (embeds) facts.push(`${embeds} embed${embeds > 1 ? "s" : ""} stand in for missing blocks`);
  const emptySearches = signals(egg, "search-empty", null).length;
  const days = newest ? (Date.now() - new Date(newest).getTime()) / 86400000 : Infinity;
  if (records && days > 30) facts.push(`Nothing here has changed in ${Math.round(days)} days`);
  return {
    subject: moduleId, kind: "module", built: collections.length + pages.length > 0, facts, deferred, missingBlocks, comments,
    numbers: {
      collections: collections.length, pages: pages.length, records, fill: cells ? filled / cells : 0, inputCover: collections.length ? 1 - noInput.length / collections.length : 0,
      layouts: views.length ? Math.min(1, layouts / (views.length * 3)) : 0, viewsOpened: views.length ? 1 - unopened.length / views.length : 0,
      helpers: helpers.length, scheduled: helpers.filter(runsOnItsOwn).length, days, fallbacks, deferred: deferred.length, emptySearches,
    },
  };
}

export function hatchlingEvidence(egg: Egg, id: string, comments: string[]): Evidence {
  const def = egg.definition;
  const h = def.hatchlings[id]!;
  const first = h.kind === "first";
  const runs = egg.db.all<{ status: string; started_at: string }>("SELECT status, started_at FROM runs WHERE hatchling = ? ORDER BY started_at DESC LIMIT 40", id);
  const done = runs.filter((r) => r.status === "done").length;
  const failed = runs.filter((r) => r.status === "failed" || r.status === "over-budget").length;
  // Talking is doing something too: Opal mostly talks, and a helper can answer before it ever runs.
  const said = egg.db.get<{ n: number; at: string | null }>("SELECT COUNT(*) AS n, MAX(at) AS at FROM stage WHERE kind = 'bubble' AND json_extract(json, '$.who') = 'hatchling' AND json_extract(json, '$.mark') IS NULL AND COALESCE(json_extract(json, '$.hatchling'), 'h_first') = ?", id) ?? { n: 0, at: null };
  // Its work put to the owner. A card about who is in the egg (an arrival, more reach, two becoming one) is not its work.
  const proposals = egg.db.all<{ status: string }>("SELECT status FROM proposals WHERE json_extract(json, '$.hatchling') = ? AND json_extract(json, '$.kind') IN ('data-ops', 'definition', 'structure')", id);
  const accepted = proposals.filter((p) => p.status === "accepted").length;
  const declined = proposals.filter((p) => p.status === "declined").length;
  const routines = routinesOf(h);
  const built = Object.keys(def.collections).length + Object.keys(def.pages).length;
  const helpers = Object.values(def.hatchlings).filter((x) => x.kind !== "first");
  const facts: string[] = [];
  if (!runs.length && !said.n) facts.push("It has not done anything yet");
  else if (!runs.length && !first) facts.push("It has not run yet");
  if (first && !built) facts.push("Nothing is built yet");
  if (failed) facts.push(`${failed} of its last ${runs.length} runs failed`);
  if (declined) facts.push(`You declined ${declined} of its proposals`);
  if (!runsOnItsOwn(h) && !first) facts.push("It only runs when asked");
  const last = [runs[0]?.started_at, said.at].filter((x): x is string => !!x).sort().pop();
  const days = last ? (Date.now() - new Date(last).getTime()) / 86400000 : Infinity;
  const deferred = first ? [] : egg.db.all<{ json: string }>("SELECT json FROM signals WHERE kind = 'deferred' AND json_extract(json, '$.hatchling') = ? ORDER BY id DESC LIMIT 20", id).map((r) => JSON.parse(r.json) as Deferred);
  return {
    subject: id, kind: "hatchling", built: true, facts, deferred, missingBlocks: [], comments,
    name: h.name ?? (first ? "Opal" : "Helper"), job: h.job, first,
    numbers: {
      runs: runs.length, done, failed, accepted, declined, talks: said.n, days, wide: h.scope.definition ? 1 : 0,
      scheduled: routines.filter((r) => !r.paused && r.when.some(t => t.kind !== "app")).length,
      // What it can work with: something to read, and a computer of its own or the internet.
      reach: 0.4 + (h.scope.read.length || h.scope.definition ? 0.3 : 0) + (h.runs === "cloud+local" || h.scope.internet ? 0.3 : 0),
      // What it has been told: notes kept for it, and a routine that says what to do.
      taught: 0.3 + (def.notes[id]?.trim() ? 0.35 : 0) + (routines.length ? 0.35 : 0),
      notes: def.notes[id]?.trim() ? 1 : 0, budget: h.budget.tokensPerRun, built, helpers: helpers.length, helpersOnTheirOwn: helpers.filter(runsOnItsOwn).length,
    },
  };
}

// Every module has a keeper: a hatchling of its own that tidies it, studies how it is used, researches when it
// has a cloud half, and offers something better. Egg sends the bus for one when a module first has a collection.
// The user still approves the arrival; a declined keeper is not asked for again.
import { assistantName, DEFAULT_TASK, type Hatchling, modulesOf, type Proposal, routinesOf, scopeAllows, stepsOf, withRoutines } from "@egg/schema";
import type { Services } from "../services.ts";
import { save } from "./profile.ts";

type Module = ReturnType<typeof modulesOf>[number];

export function keeperFor(m: Module, cloud: boolean, taken: Set<string>): Hatchling {
  const base = `h_${m.id.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40) || "module"}`;
  const id = taken.has(base) ? `${base}_keeper` : base;
  return {
    id, name: null, kind: "keeper", module: m.id,
    job: `Look after ${m.name}: tidy it, study its use, offer something better`.slice(0, 120),
    runs: cloud ? "cloud+local" : "local",
    schedule: "manual",
    scope: { read: m.collections, write: m.collections, definition: ["pages", "views"], internet: cloud },
    routines: [
      { id: "r_daily", name: "Daily care", do: DEFAULT_TASK.keeper!, steps: stepsOf({ kind: "keeper", runs: cloud ? "cloud+local" : "local" }), when: [{ id: "w_daily", kind: "time", every: "daily 09:00" }] },
      { id: "r_new", name: "Tidy what is new", do: "Look at the records that just changed: fix stray values and duplicates among them. Nothing to do: say so in one sentence.", when: [{ id: "w_records", kind: "records", collections: m.collections }] },
    ],
    approval: { auto: ["record.update", "link.set"], ask: ["record.delete"] },
    budget: { tokensPerRun: 80000, runsPerDay: 2 },
    createdBy: "h_first",
    why: "Every module has a keeper",
  };
}

export class Keepers {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  /** Raises an arrival card for each module that has a collection, no keeper and no keeper waiting or declined. */
  ensure(): Proposal[] {
    const def = this.s.egg.definition;
    const first = def.hatchlings.h_first;
    if (!first) return [];
    const kept = new Set(Object.values(def.hatchlings).filter((h) => h.kind === "keeper").map((h) => h.module));
    for (const p of [...this.s.proposals.list("waiting"), ...this.s.proposals.list("declined")]) {
      const h = p.kind === "bus" ? (p.payload as { hatchling?: Hatchling }).hatchling : undefined;
      if (h?.kind === "keeper") kept.add(h.module);
    }
    // Keepers get computers on the owner's own cloud only: on the shared one an account has few (plan/50-shared-reach.md).
    const cloud = this.s.cloud.own;
    const taken = new Set(Object.keys(def.hatchlings));
    const raised: Proposal[] = [];
    for (const m of modulesOf(def)) {
      const keeper = Object.values(def.hatchlings).find((h) => h.kind === "keeper" && h.module === m.id);
      if (keeper) { const p = this.widen(keeper, m); if (p) raised.push(p); continue; }
      if (kept.has(m.id) || m.collections.length === 0) continue;
      try { raised.push(this.s.bus.request(keeperFor(m, cloud, taken), first)); }
      catch (e) { this.s.egg.stream.emit({ type: "notice", text: `Keeper for ${m.name}: ${(e as Error).message.slice(0, 80)}` }); }
    }
    return raised;
  }

  /**
   * A collection added to a module after its keeper arrived. Changing a hatchling's reach always asks the owner,
   * so it gets a card; a card already waiting or declined is not raised again.
   */
  private widen(keeper: Hatchling, m: Module): Proposal | null {
    const asked = new Set([...this.s.proposals.list("waiting"), ...this.s.proposals.list("declined")]
      .filter((p) => p.kind === "scope" && p.hatchling === keeper.id).flatMap((p) => (p.payload as { collections?: string[] }).collections ?? []));
    const missing = m.collections.filter((c) => !scopeAllows(keeper.scope.read, c) && !asked.has(c));
    if (!missing.length) return null;
    const names = missing.map((c) => this.s.egg.definition.collections[c]?.name ?? c).join(", ");
    return this.s.proposals.create({ hatchling: keeper.id, kind: "scope", title: `${keeper.name ?? "Keeper"} looks after ${names}`.slice(0, 80), why: `New in ${m.name}`, payload: { collections: missing } });
  }
}

/** The owner let a keeper look after more of its module: it reads, changes and watches those collections too. */
export async function widenScope(s: Services, h: Hatchling, collections: string[]): Promise<Hatchling> {
  const add = (list: string[]) => [...list, ...collections.filter((c) => !list.includes(c))];
  const routines = routinesOf(h).map((r) => ({ ...r, when: r.when.map((t) => (t.kind === "records" && t.collections?.length ? { ...t, collections: add(t.collections) } : t)) }));
  const next = withRoutines({ ...h, scope: { ...h.scope, read: add(h.scope.read), write: add(h.scope.write) } }, routines);
  return save(s, next, `${assistantName(h)} looks after more of its module`);
}

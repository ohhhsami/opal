// Every module has a keeper: a hatchling of its own that tidies it, studies how it is used, researches when it
// has a cloud half, and offers something better. Egg asks the stork for one when a module first has a collection.
// The user still approves the arrival; a declined keeper is not asked for again.
import { DEFAULT_TASK, type Hatchling, modulesOf, type Proposal, stepsOf } from "@egg/schema";
import type { Services } from "../services.ts";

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
      const h = p.kind === "stork" ? (p.payload as { hatchling?: Hatchling }).hatchling : undefined;
      if (h?.kind === "keeper") kept.add(h.module);
    }
    const cloud = !!(this.s.keys.cloudUrl && this.s.keys.cloudToken);
    const taken = new Set(Object.keys(def.hatchlings));
    const raised: Proposal[] = [];
    for (const m of modulesOf(def)) {
      if (kept.has(m.id) || m.collections.length === 0) continue;
      try { raised.push(this.s.stork.request(keeperFor(m, cloud, taken), first)); }
      catch (e) { this.s.egg.stream.emit({ type: "notice", text: `Keeper for ${m.name}: ${(e as Error).message.slice(0, 80)}` }); }
    }
    return raised;
  }
}

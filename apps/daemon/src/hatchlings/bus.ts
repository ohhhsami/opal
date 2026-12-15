// The bus: what brings a new hatchling. A provisioning routine, not an agent: a hatchling sends for a newcomer and
// this sets it up. The room shows it as a bus driving in (plan/06-hatchlings-and-bus.md, The bus).
// Adding a hatchling always asks the user.
import { accessWithin, ACCESS_ROWS, charterOf, type Definition, fieldOf, Hatchling, type Proposal, routinesOf, scopeWithin, serialise } from "@egg/schema";
import { budgetOn } from "../config.ts";
import { computerLimit } from "../runs/setup-queue.ts";
import { appProblem, type AppWork } from "../runs/app-handoff.ts";
import type { Services } from "../services.ts";
import { twinOf } from "./grow.ts";
import { askedName, newName, type Rng, topicNames } from "./names.ts";
import { helperTopics } from "./topics.ts";

export class Bus {
  private s: Services;
  private arriving = new Set<Hatchling>();
  /** What a newcomer's name is drawn with. A test sets its own, to know the name in advance. */
  rng: Rng = Math.random;
  constructor(services: Services) { this.s = services; }

  /**
   * Validates a proposed hatchling file and raises the arrival card. The bus names the newcomer itself, new each
   * time; a name in the file is kept only when it is in `said`, the owner's own words that asked for it.
   */
  request(file: unknown, requester: Hatchling, run?: string, said?: string, topics: readonly string[] = [], work: AppWork = {}): Proposal {
    const def = this.s.egg.definition;
    const parsed = Hatchling.safeParse(file);
    if (!parsed.success) throw new Error(`Not a valid helper file: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    const h = parsed.data;
    if (def.hatchlings[h.id]) throw new Error(`${h.id} already exists`);
    if (h.kind === "first") throw new Error("A workspace has one Opal");
    const problem = appProblem(h, work, this.s.cloud.connected);
    if (problem) throw new Error(problem);
    if (!scopeWithin(h.scope, requester.scope) || h.scope.definition === true) throw new Error("Its scope is wider than yours. Narrow it");
    const wider = accessWithin(charterOf(h).levels, charterOf(requester).levels);
    if (wider.length) throw new Error(`Its access is freer than yours for ${wider.map((r) => ACCESS_ROWS[r].label.toLowerCase()).join(", ")}. Narrow it`);
    // One hatchling per job: one of each kind in each place, and none beside a module's keeper in its module.
    // A need an existing one could meet grows that one (grow, merge, a routine) instead.
    const coming = this.s.proposals.list("waiting").filter((p) => p.kind === "bus").flatMap((p) => { const x = (p.payload as { hatchling?: Hatchling }).hatchling; return x ? [x] : []; });
    coming.push(...this.arriving);
    const twin = twinOf(def, h, coming);
    if (twin) throw new Error(`${twin.name ?? twin.id} already does this job: "${twin.job}". ${def.hatchlings[twin.id] ? `Grow it instead: a routine on it, or grow for more reach` : "It is on its way"}`);
    // Names on arrival cards and in accepted arrivals still on their way are taken too.
    const taken = [...Object.values(def.hatchlings), ...coming].map((x) => x.name);
    const name = askedName(h.name, said, taken) ?? topicNames(helperTopics(h, def, topics), taken, this.rng)[0] ?? newName(taken, this.rng);
    const named: Hatchling = { ...h, name, createdBy: requester.id };
    const leaves = named.runs === "cloud+local" || named.scope.internet !== false;
    return this.s.proposals.create({
      hatchling: requester.id, run, kind: "bus", title: `${named.name} would like to join`, why: named.why, payload: { hatchling: named },
      preview: {
        name: named.name, job: named.job, kind: named.kind, routines: routinesOf(named).map((r) => r.name), runs: named.runs,
        reads: named.scope.read, changes: named.scope.write, definition: named.scope.definition,
        dataLeaves: leaves ? (named.runs === "cloud+local" ? named.scope.read : []) : null,
        ...(budgetOn(this.s.settings) ? { tokensPerDay: named.budget.tokensPerRun * named.budget.runsPerDay } : {}),
      },
    });
  }

  /** After approval: write the file, provision the cloud half, register the schedule, start an introduction run. */
  /** `busy`: it was brought in for a job and starts on that, so it skips introducing itself. */
  async arrive(file: unknown, busy = false, after?: Promise<unknown>): Promise<Hatchling> {
    const proposed = Hatchling.parse(file);
    this.arriving.add(proposed);
    try {
      if (after) await after;
      return await this.provision(proposed, busy);
    } finally {
      this.arriving.delete(proposed);
    }
  }

  private async provision(proposed: Hatchling, busy: boolean): Promise<Hatchling> {
    const egg = this.s.egg;
    const h = withoutUnbuilt(proposed, egg.definition);
    await egg.store.userEdit([
      { path: `hatchlings/${h.id}.json`, content: serialise(h) },
      { path: `hatchlings/${h.id}.notes.md`, content: "" },
    ], `${h.name} arrived`, "user", () => {
      // Reserve its ride before the live definition can put its body in the play area.
      egg.stream.emit({ type: "arrival", hatchling: h.id });
    });
    await egg.store.flush();
    if (h.runs === "cloud+local") await this.s.cloud.provision(h).catch((e: Error) => {
      if (!computerLimit(e)) egg.stream.emit({ type: "notice", text: `Cloud half not set up: ${e.message.slice(0, 80)}` });
    });
    this.s.scheduler.register(h);
    if (h.runs === "local" && !busy) void this.s.runs.start({ hatchling: h.id, request: "Introduce yourself: take a first look at what you are responsible for and report what you found in one sentence.", origin: "bus" }).catch(() => undefined);
    return h;
  }
}

/**
 * A helper brought in to build a new module names the collections it will make, and they do not exist yet when
 * Opal only delegates. Those names are dropped on arrival so the file is valid: on this Mac it reaches
 * every collection anyway (onThisMac), and the names only ever said what may leave the Mac.
 */
export function withoutUnbuilt(h: Hatchling, def: Definition): Hatchling {
  const built = (ref: string) => { if (ref === "*") return true; const [c, f] = ref.split("."); const col = def.collections[c!]; return !!col && (!f || !!fieldOf(col, f)); };
  return { ...h, scope: { ...h.scope, read: h.scope.read.filter(built), write: h.scope.write.filter(built) } };
}


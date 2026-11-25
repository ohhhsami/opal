// The stork: a provisioning routine, not an agent. A hatchling requests a newcomer and the stork sets it up.
// Adding a hatchling always asks the user.
import { Hatchling, type Proposal, routinesOf, scopeWithin, serialise } from "@egg/schema";
import type { Services } from "../services.ts";

const NAMES = ["Pip", "Wren", "Kit", "Juno", "Fig", "Moss", "Nib", "Tuck", "Bea", "Otis", "Lark", "Sol", "Dot", "Quill", "Rue", "Finn", "Io", "Peck"];

const tokens = (s: string) => new Set(s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3));
function similar(a: string, b: string): boolean {
  const x = tokens(a), y = tokens(b);
  const shared = [...x].filter((w) => y.has(w)).length;
  return shared > 0 && shared / Math.min(x.size, y.size) >= 0.75;
}

export class Stork {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  /** Validates a proposed hatchling file and raises the arrival card. */
  request(file: unknown, requester: Hatchling, run?: string): Proposal {
    const def = this.s.egg.definition;
    const parsed = Hatchling.safeParse(file);
    if (!parsed.success) throw new Error(`Not a valid hatchling file: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
    const h = parsed.data;
    if (def.hatchlings[h.id]) throw new Error(`${h.id} already exists`);
    if (h.kind === "first") throw new Error("An egg has one first hatchling");
    if (!scopeWithin(h.scope, requester.scope) || h.scope.definition === true) throw new Error("Its scope is wider than yours. Narrow it");
    // Hatchlings of different modules never duplicate each other. A module has one keeper.
    const twin = Object.values(def.hatchlings).find((x) => x.kind === h.kind && x.module === h.module && (h.kind === "keeper" || similar(x.job, h.job)));
    if (twin) throw new Error(`${twin.name ?? twin.id} already does this job: "${twin.job}"`);
    // Names on arrival cards still waiting are taken too, so two newcomers never share one.
    const waiting = this.s.proposals.list("waiting").filter((p) => p.kind === "stork").map((p) => (p.payload as { hatchling?: Hatchling }).hatchling?.name);
    const taken = new Set([...Object.values(def.hatchlings).map((x) => x.name), ...waiting]);
    const named: Hatchling = { ...h, name: h.name ?? NAMES.find((n) => !taken.has(n)) ?? `H${Object.keys(def.hatchlings).length}`, createdBy: requester.id };
    const leaves = named.runs === "cloud+local" || named.scope.internet !== false;
    return this.s.proposals.create({
      hatchling: requester.id, run, kind: "stork", title: `${named.name} would like to join`, why: named.why, payload: { hatchling: named },
      preview: {
        name: named.name, job: named.job, kind: named.kind, routines: routinesOf(named).map((r) => r.name), runs: named.runs,
        reads: named.scope.read, changes: named.scope.write, definition: named.scope.definition,
        dataLeaves: leaves ? (named.runs === "cloud+local" ? named.scope.read : []) : null,
        tokensPerDay: named.budget.tokensPerRun * named.budget.runsPerDay,
      },
    });
  }

  /** After approval: write the file, provision the cloud half, register the schedule, start an introduction run. */
  async arrive(file: unknown): Promise<Hatchling> {
    const h = Hatchling.parse(file);
    const egg = this.s.egg;
    await egg.store.userEdit([
      { path: `hatchlings/${h.id}.json`, content: serialise(h) },
      { path: `hatchlings/${h.id}.notes.md`, content: "" },
    ], `${h.name} arrived`, "user");
    await egg.store.flush();
    if (h.runs === "cloud+local") await this.s.cloud.provision(h).catch((e: Error) => egg.stream.emit({ type: "notice", text: `Cloud half not set up: ${e.message.slice(0, 80)}` }));
    this.s.scheduler.register(h);
    egg.stream.emit({ type: "arrival", hatchling: h.id });
    if (h.runs === "local") void this.s.runs.start({ hatchling: h.id, request: "Introduce yourself: take a first look at what you are responsible for and report what you found in one sentence.", origin: "stork" });
    return h;
  }
}

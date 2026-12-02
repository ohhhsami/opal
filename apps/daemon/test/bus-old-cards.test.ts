// An egg from before the bus: its waiting arrival cards and its past runs were kept under the old name, "stork".
// They are written here as that code wrote them, and must still open and be answered.
import { describe, expect, it } from "vitest";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { first, newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const OLD = "stork";
const tidier = { id: "h_tidy", name: "Pip", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: ["c_orders"], write: ["c_orders"], definition: false, internet: false }, approval: { auto: ["record.update"], ask: ["record.delete"] }, budget: { tokensPerRun: 50_000, runsPerDay: 4 }, createdBy: "h_first", why: "Duplicates keep appearing" };

const oldEgg = async () => {
  const egg = await newEgg(true);
  const card = { id: "pr_old", at: "2026-11-30T09:00:00.000Z", status: "waiting", hatchling: "h_first", run: null, kind: OLD, title: "Pip would like to join", why: tidier.why, payload: { hatchling: tidier }, preview: { name: "Pip", job: tidier.job, kind: "tidier", routines: [], runs: "local", reads: ["c_orders"], changes: ["c_orders"], definition: false, dataLeaves: null } };
  egg.db.run("INSERT INTO proposals (id, at, status, json) VALUES (?, ?, 'waiting', ?)", card.id, card.at, JSON.stringify(card));
  egg.db.run("INSERT INTO runs (id, hatchling, request, status, started_at, origin) VALUES ('run_old', 'h_first', 'Introduce yourself', 'done', ?, ?)", new Date().toISOString(), OLD);
  return { egg, s: new Services(egg, { driver: new FakeDriver([{ say: "I am here." }]), settings, keys: {} }) };
};

describe("arrival cards kept before the bus", () => {
  it("open as bus cards, and the newcomer arrives on a yes", async () => {
    const { egg, s } = await oldEgg();
    const [card] = s.proposals.list("waiting");
    expect(card).toMatchObject({ id: "pr_old", kind: "bus", title: "Pip would like to join" });
    expect(s.proposals.get("pr_old")?.kind).toBe("bus");
    // Still on its way: a twin is refused while the old card waits.
    expect(() => s.bus.request({ ...tidier, id: "h_tidy2", name: null }, first(egg))).toThrow(/on its way/);
    const done = await s.proposals.decide("pr_old", true);
    expect(done.status).toBe("accepted");
    expect(done.failed).toBeUndefined();
    expect(egg.definition.hatchlings.h_tidy?.name).toBe("Pip");
    expect(s.proposals.list("accepted").map((p) => p.kind)).toEqual(["bus"]);
  });

  it("can be declined, and a first job added to one is kept", async () => {
    const { egg, s } = await oldEgg();
    s.proposals.attach("pr_old", { task: "Merge the duplicates" });
    expect(s.proposals.get("pr_old")).toMatchObject({ kind: "bus", payload: { task: "Merge the duplicates" } });
    expect((await s.proposals.decide("pr_old", false)).status).toBe("declined");
    expect(egg.definition.hatchlings.h_tidy).toBeUndefined();
  });

  it("a past run that began with an arrival still counts as one nobody asked for", async () => {
    const { s } = await oldEgg();
    expect(s.runs.get("run_old")).toMatchObject({ id: "run_old", status: "done" });
    expect((s.runs as unknown as { runsToday(hatchling: string): number }).runsToday("h_first")).toBe(1);
  });
});

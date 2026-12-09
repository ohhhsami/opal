import { charterOf, type Hatchling, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { applyOps } from "../src/data/ops.ts";
import { recordsOf } from "../src/data/records.ts";
import { structureRefused, structureWaived } from "../src/hatchlings/approvals.ts";
import { FakeDriver, type FakeStep } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false } as never;
// A helper whose file lets it do nothing on its own: on this Mac, records still apply at once.
const tidier: Hatchling = { id: "h_tidy", name: "Pip", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: ["c_orders"], write: ["c_orders"], definition: false, internet: false }, approval: { auto: [], ask: ["record.delete"] }, budget: { tokensPerRun: 30000, runsPerDay: 20 }, createdBy: "h_first", why: "x" };
const ops = (...list: unknown[]): FakeStep => ({ calls: [{ tool: "ops", args: { reason: "test", ops: list } }], say: "Done." });

async function setup(steps: FakeStep[], helper: Hatchling = tidier) {
  const egg = await newEgg();
  await egg.store.userEdit([{ path: "hatchlings/h_tidy.json", content: serialise(helper) }], "A helper");
  await egg.store.flush();
  applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_orders", id: "r_a", data: { f_name: "Chairs", f_total: 40 } }] });
  const s = new Services(egg, { driver: new FakeDriver(steps), settings, keys: {} });
  const run = (request = "Go", origin: "chat" | "schedule" = "chat") => s.runs.start({ hatchling: "h_tidy", request, origin });
  const held = () => s.proposals.list("waiting").filter((p) => p.kind === "data-ops");
  return { egg, s, run, held };
}

describe("what a helper asks", { timeout: 30_000 }, () => {
  it("adds and changes records at once; asks before a removal or a money change", async () => {
    const { egg, run, held } = await setup([
      ops({ op: "record.create", collection: "c_orders", data: { f_name: "Desks" } }, { op: "record.update", id: "r_a", set: { f_name: "Chairs, oak" } }),
      ops({ op: "record.delete", id: "r_a" }),
      ops({ op: "record.update", id: "r_a", set: { f_total: 55 } }),
    ]);
    await run();
    expect(recordsOf(egg.db, "c_orders").map((r) => r.data.f_name).sort()).toEqual(["Chairs, oak", "Desks"]);
    expect(held()).toEqual([]);
    await run();
    await run();
    expect(held().map((p) => (p.payload as { asks: string[] }).asks).sort()).toEqual([["money"], ["records.remove"]]);
    expect(recordsOf(egg.db, "c_orders")).toHaveLength(2);
  });

  it("stops asking once the owner says Always", async () => {
    const { egg, s, run, held } = await setup([ops({ op: "record.delete", id: "r_a" }), ops({ op: "record.restore", id: "r_a" }), ops({ op: "record.delete", id: "r_a" })]);
    await run();
    await s.proposals.decide(held()[0]!.id, true, undefined, true);
    expect(charterOf(egg.definition.hatchlings.h_tidy!).levels["records.remove"]).toBe("do");
    expect(egg.definition.hatchlings.h_tidy!.approval.ask).not.toContain("record.delete");
    await run();
    await run();
    expect(held()).toEqual([]);
    expect(recordsOf(egg.db, "c_orders")).toHaveLength(0);
  });

  it("stops asking when the owner says so in words, and only then", async () => {
    const asking = (ask: boolean): FakeStep => ({ calls: [{ tool: "asking", args: { about: ["money"], ask } }], say: "Noted." });
    const { egg, run } = await setup([asking(false), asking(false), asking(true)]);
    const money = () => charterOf(egg.definition.hatchlings.h_tidy!).levels.money;
    await run("No need to ask about money any more", "schedule");
    expect(money()).toBe("ask");
    await run("No need to ask about money any more");
    expect(money()).toBe("do");
    await run("Ask me about money again");
    expect(money()).toBe("ask");
  });

  it("lets a removed field through once structure is waived, but a hatchling change still asks", () => {
    const reasons = ["Removes the field Total from Orders", "Adds a hatchling"];
    expect(structureWaived(tidier, reasons)).toEqual(reasons);
    expect(structureWaived({ ...tidier, approval: { auto: ["structure"], ask: [] } }, reasons)).toEqual(["Adds a hatchling"]);
    expect(structureWaived({ ...tidier, charter: { levels: { structure: "do" } } }, reasons)).toEqual(["Adds a hatchling"]);
  });

  it("refuses what its access says never to, and applies nothing of that batch", async () => {
    const never: Hatchling = { ...tidier, approval: { auto: [], ask: [] }, charter: { levels: { "records.remove": "never" } } };
    const { egg, run, held } = await setup([ops({ op: "record.update", id: "r_a", set: { f_name: "Stools" } }, { op: "record.delete", id: "r_a" })], never);
    const reasons = ["Removes the field Total from Orders"];
    expect(structureRefused(never, reasons)).toBe(false);
    expect(structureRefused({ ...never, charter: { levels: { structure: "never" } } }, reasons)).toBe(true);
    await run();
    expect(recordsOf(egg.db, "c_orders").map((r) => r.data.f_name)).toEqual(["Chairs"]);
    expect(held()).toEqual([]);
  });
});

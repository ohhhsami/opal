import { type Hatchling, onThisMac, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { recordsOf } from "../src/data/records.ts";
import { keeperFor } from "../src/hatchlings/keepers.ts";
import { buildBrief } from "../src/runs/brief.ts";
import { FakeDriver, type FakeStep } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false } as never;
const weights = { ...orders, id: "c_weigh", name: "Weight", module: "health" };
const trips = { ...orders, id: "c_trips", name: "Trips", module: "travel" };
const lifts = { ...orders, id: "c_lifts", name: "Lifts", module: "health" };
const modules = [{ id: "health", name: "Health", icon: "heart" }, { id: "travel", name: "Travel", icon: "plane" }];
// A keeper whose file names only its module's data, and pages and views.
const keeper: Hatchling = { ...keeperFor({ id: "health", name: "Health", collections: ["c_weigh"], pages: [] }, false, new Set()), name: "Pip" };

async function eggWithKeeper(steps: FakeStep[]) {
  const egg = await newEgg(false);
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules }) },
    { path: "collections/c_weigh.json", content: serialise(weights) },
    { path: "collections/c_trips.json", content: serialise(trips) },
    { path: `hatchlings/${keeper.id}.json`, content: serialise(keeper) },
  ], "Two modules and a keeper");
  await egg.store.flush();
  return { egg, s: new Services(egg, { driver: new FakeDriver(steps), settings, keys: {} }) };
}

describe("a helper on this Mac", () => {
  it("may change anything; what leaves the Mac still follows its file", () => {
    const wide = onThisMac({ ...keeper, scope: { ...keeper.scope, internet: false } });
    expect(wide.scope.read).toEqual(["*"]);
    expect(wide.scope.write).toEqual(["*"]);
    expect(wide.scope.definition).toContain("collections");
    expect(wide.scope.internet).toBe(false);
  });

  it("adds a collection in its module, changes another module, and writes data anywhere", async () => {
    const { egg, s } = await eggWithKeeper([{
      files: { "collections/c_lifts.json": lifts, "collections/c_trips.json": { ...trips, name: "Journeys" } },
      calls: [{ tool: "ops", args: { reason: "test", ops: [{ op: "record.update", id: "r_trip", set: { f_name: "York" } }] } }],
      say: "Done.",
    }]);
    const { applyOps } = await import("../src/data/ops.ts");
    applyOps(egg.data, { actor: "user", ops: [{ op: "record.create", collection: "c_trips", id: "r_trip", data: { f_name: "Geylang" } }] });
    const out = await s.runs.start({ hatchling: keeper.id, request: "Add a lift log", origin: "chat" });
    expect(out?.run.status).toBe("done");
    expect(egg.definition.collections.c_lifts?.module).toBe("health");
    expect(egg.definition.collections.c_trips?.name).toBe("Journeys");
    expect(recordsOf(egg.db, "c_trips").map((r) => r.data.f_name)).toEqual(["York"]);
  });

  it("is told its module is its concern, not a fence", async () => {
    const { egg } = await eggWithKeeper([]);
    const brief = buildBrief(onThisMac(keeper), egg.definition, "");
    expect(brief).toMatch(/any module/);
    expect(brief).toMatch(/You may edit: collections\//);
  });
});

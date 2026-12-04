import { serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };
const trips = { ...orders, id: "c_trips", name: "Trips", module: "travel" };
const weights = { ...orders, id: "c_weigh", name: "Weight", module: "health" };

async function twoModules() {
  const egg = await newEgg(false);
  const s = new Services(egg, { driver: new FakeDriver(), settings, keys: {} });
  const modules = [{ id: "health", name: "Health", icon: "heart" }, { id: "travel", name: "Travel", icon: "plane" }];
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules }) },
    { path: "collections/c_weigh.json", content: serialise(weights) },
    { path: "collections/c_trips.json", content: serialise(trips) },
  ], "Two modules");
  await egg.store.flush();
  await new Promise((r) => setTimeout(r, 20));
  return { egg, s };
}
const keeperCards = (s: Services) => s.proposals.list("waiting").filter((p) => p.kind === "bus");

describe("keepers", () => {
  it("every module with a collection gets its own keeper, each asked for once", async () => {
    const { egg, s } = await twoModules();
    const cards = keeperCards(s);
    expect(cards.map((p) => (p.payload as { hatchling: { module: string } }).hatchling.module).sort()).toEqual(["health", "travel"]);
    expect(s.keepers.ensure()).toEqual([]);
    for (const p of cards) await s.proposals.decide(p.id, true);
    const keepers = Object.values(egg.definition.hatchlings).filter((h) => h.kind === "keeper");
    expect(keepers.map((h) => [h.module, h.scope.read]).sort()).toEqual([["health", ["c_weigh"]], ["travel", ["c_trips"]]]);
    expect(keepers.find((h) => h.module === "health")?.name).toMatch(/^(Hea|Wel)[a-z]+$/);
    expect(keepers.find((h) => h.module === "travel")?.name).toMatch(/^(Tra|Tri|Jou)[a-z]+$/);
    expect(new Set(keepers.map((h) => h.name)).size).toBe(2);
    expect(s.keepers.ensure()).toEqual([]);
  });

  it("does not ask again for a keeper the user declined", async () => {
    const { s } = await twoModules();
    for (const p of keeperCards(s)) await s.proposals.decide(p.id, false);
    expect(s.keepers.ensure()).toEqual([]);
  });

  it("the bus refuses a second keeper, or anyone beside a keeper in its module, and brings one for the whole egg", async () => {
    const { egg, s } = await twoModules();
    const first = egg.definition.hatchlings.h_first!;
    const [health] = keeperCards(s).filter((p) => (p.payload as { hatchling: { module: string } }).hatchling.module === "health");
    await s.proposals.decide(health!.id, true);
    const keeper = Object.values(egg.definition.hatchlings).find((h) => h.module === "health")!;
    expect(() => s.bus.request({ ...keeper, id: "h_health_2", name: null }, first)).toThrow(/already does/);
    const analyst = { ...keeper, kind: "analyst" as const, job: "Review the Health module weekly and report what it finds", name: null };
    expect(() => s.bus.request({ ...analyst, id: "h_a1" }, first)).toThrow(/already does.*Grow it/);
    const { module: _m, ...wide } = { ...analyst, job: "Review how the whole week went", scope: { ...analyst.scope, read: ["c_weigh", "c_trips"], write: [] } };
    expect(() => s.bus.request({ ...wide, id: "h_a2" }, first)).not.toThrow();
    expect(() => s.bus.request({ ...wide, id: "h_a3", job: "Something else entirely" }, first)).toThrow(/on its way/);
  });
});

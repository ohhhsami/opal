import { routinesOf, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { ensureMerges, grow } from "../src/hatchlings/grow.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false } as never;
const meals = { ...orders, id: "c_meals", name: "Meals" };
const base = { name: null, runs: "local", schedule: "manual", approval: { auto: ["record.update"], ask: ["record.delete"] }, budget: { tokensPerRun: 30000, runsPerDay: 2 }, createdBy: "h_first", why: "Asked for" };
const analyst = { ...base, id: "h_week", kind: "analyst", job: "Review the week", scope: { read: ["c_orders"], write: [], definition: false, internet: false }, routines: [{ id: "r_week", name: "Weekly look", do: "Look at the week", when: [{ id: "w_week", kind: "time", every: "weekly mon 09:00" }] }] };
const analyst2 = { ...base, id: "h_meals", kind: "analyst", job: "Check how I eat", scope: { read: ["c_meals"], write: [], definition: false, internet: false }, routines: [{ id: "r_week", name: "Weekly look", do: "Look at the meals", when: [] }] };

const mergeCards = (s: Services) => s.proposals.list("waiting").filter((p) => p.kind === "merge");

async function start() {
  const egg = await newEgg(false);
  const s = new Services(egg, { driver: new FakeDriver(), settings, keys: {} });
  await egg.store.userEdit([{ path: "collections/c_orders.json", content: serialise(orders) }, { path: "collections/c_meals.json", content: serialise(meals) }], "Two collections");
  await egg.store.flush();
  return { egg, s, first: egg.definition.hatchlings.h_first! };
}

describe("one hatchling per job", () => {
  it("the stork sends a second analyst back to grow the first, whatever its job is called", async () => {
    const { s, first } = await start();
    await s.stork.arrive({ ...analyst, name: "Wren" });
    expect(() => s.stork.request(analyst2, first)).toThrow(/Wren already does this job.*Grow it/);
  });

  it("refuses one that is already on its way", async () => {
    const { s, first } = await start();
    s.stork.request(analyst, first);
    expect(() => s.stork.request(analyst2, first)).toThrow(/on its way/);
  });

  it("grows a hatchling: a new job at once, more reach on a card the user decides", async () => {
    const { egg, s, first } = await start();
    const wren = await s.stork.arrive({ ...analyst, name: "Wren" });
    await grow(s, first, wren, { job: "Review the week and the meals" }, "Meals too");
    expect(egg.definition.hatchlings.h_week?.job).toBe("Review the week and the meals");
    expect(s.proposals.list("waiting").filter((p) => p.kind === "grow")).toHaveLength(0);
    const card = await grow(s, first, egg.definition.hatchlings.h_week!, { read: ["c_meals"] }, "Meals too");
    expect("kind" in card && card.kind).toBe("grow");
    expect(egg.definition.hatchlings.h_week?.scope.read).toEqual(["c_orders"]);
    await s.proposals.decide((card as { id: string }).id, true);
    expect(egg.definition.hatchlings.h_week?.scope.read).toEqual(["c_orders", "c_meals"]);
  });

  it("two analysts from before become one: routines, reach and notes go to the one that stays", async () => {
    const { egg, s } = await start();
    // Written straight into the egg, as an older Egg let them in.
    await egg.store.userEdit([
      { path: "hatchlings/h_week.json", content: serialise({ ...analyst, name: "Wren" }) },
      { path: "hatchlings/h_meals.json", content: serialise({ ...analyst2, name: "Kit" }) },
      { path: "hatchlings/h_meals.notes.md", content: "Eats late.\n" },
    ], "Twins");
    await egg.store.flush();
    // Egg raises the card itself when the egg changes, and only once.
    await new Promise((r) => setTimeout(r, 20));
    const cards = mergeCards(s);
    expect(cards).toHaveLength(1);
    // Neither has more routines or runs, so the first in the egg stays.
    expect(cards[0]!.title).toBe("Kit takes over Wren's work");
    expect(ensureMerges(s)).toEqual([]);
    await s.proposals.decide(cards[0]!.id, true);
    const kit = egg.definition.hatchlings.h_meals!;
    expect(egg.definition.hatchlings.h_week).toBeUndefined();
    expect(kit.job).toBe("Check how I eat, and review the week");
    expect(kit.scope.read).toEqual(["c_meals", "c_orders"]);
    expect(routinesOf(kit).map((r) => r.name)).toEqual(["Weekly look", "Weekly look · Wren"]);
    expect(new Set(routinesOf(kit).map((r) => r.id)).size).toBe(2);
    expect(kit.budget.runsPerDay).toBe(4);
    expect(egg.definition.notes.h_meals).toContain("Eats late.");
  });

  it("a declined merge is not asked again", async () => {
    const { egg, s } = await start();
    await egg.store.userEdit([
      { path: "hatchlings/h_week.json", content: serialise({ ...analyst, name: "Wren" }) },
      { path: "hatchlings/h_meals.json", content: serialise({ ...analyst2, name: "Kit" }) },
    ], "Twins");
    await egg.store.flush();
    await new Promise((r) => setTimeout(r, 20));
    const [card] = mergeCards(s);
    await s.proposals.decide(card!.id, false);
    expect(ensureMerges(s)).toEqual([]);
    expect(Object.keys(egg.definition.hatchlings).sort()).toEqual(["h_first", "h_meals", "h_week"]);
  });
});

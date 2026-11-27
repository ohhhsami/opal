import { compositionOf } from "@egg/schema";
import { describe, expect, it, vi } from "vitest";
import { designProblem } from "../src/data/design.ts";
import { applyOps } from "../src/data/ops.ts";
import { getRecord } from "../src/data/records.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { files, newEgg } from "./fixture.ts";

const readings = { id: "c_readings", name: "Readings", icon: "moon", title: "f_name", why: "the daily reading", present: "presentation", fields: [{ id: "f_name", name: "Reading", type: "text" }, { id: "f_text", name: "Text", type: "text" }] };
const wall = "Horoscope: The Sun is in Sagittarius, passing over your Sagittarius Moon. Feelings run warm and restless; you want room and something new to aim at. A good day to set one clear goal for the month ahead and say it out loud.";
const design = { format: "presentation", components: [
  { id: "root", component: "Page", children: ["deck"] },
  { id: "deck", component: "Deck", children: ["s1"] },
  { id: "s1", component: "Slide", title: "The day", children: ["p"] },
  { id: "p", component: "Points", items: [{ label: "Set one clear goal", icon: "target", tone: "green" }] },
] };
const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

async function eggWithReadings() {
  const egg = await newEgg(false);
  await egg.store.userEdit(files({ "collections/c_readings.json": readings }), "Seed");
  await egg.store.flush();
  return egg;
}

describe("delivered records", () => {
  it("are refused as a wall of text, and taken with a design that checks", async () => {
    const egg = await eggWithReadings();
    const create = (body?: unknown) => [{ op: "record.create" as const, collection: "c_readings", data: { f_name: "27 Nov", f_text: wall }, ...(body ? { body } : {}) }];
    expect(designProblem(create(), egg.db, egg.definition)).toMatch(/delivered as a presentation/);
    expect(designProblem(create(design), egg.db, egg.definition)).toBeNull();
    expect(designProblem(create({ ...design, components: [{ id: "root", component: "Page", children: [] }] }), egg.db, egg.definition)).toMatch(/does not check/);
    // A short value is a value, not a wall.
    expect(designProblem([{ op: "record.create", collection: "c_readings", data: { f_name: "27 Nov" } }], egg.db, egg.definition)).toBeNull();
  });

  it("from the cloud half are designed by the local half", async () => {
    const egg = await eggWithReadings();
    const item = { seq: 1, key: "key-1-abcdef", hatchling: "h_reader", run: "run_c1", at: new Date().toISOString(), baseCommit: null, kind: "data-ops", risk: "auto",
      payload: { ops: [{ op: "record.create", collection: "c_readings", id: "r_today", data: { f_name: "27 Nov", f_text: wall } }] }, why: "Today's reading", sources: [] };
    const fetcher = (async (url: string) => {
      const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
      if (url.includes("/inbox")) return json({ items: Number(new URL(url).searchParams.get("after")) < 1 ? [item] : [], cursor: 1 });
      return json({});
    }) as typeof fetch;
    const s = new Services(egg, { driver: new FakeDriver(), settings, keys: { cloudUrl: "https://cloud.test", cloudToken: "t" }, fetcher });
    await s.stork.arrive({ id: "h_reader", name: "Wren", job: "A reading each morning", kind: "researcher", runs: "cloud+local", schedule: "manual", scope: { read: ["c_readings"], write: ["c_readings"], definition: false, internet: true }, approval: { auto: ["record.create", "record.update"], ask: [] }, budget: { tokensPerRun: 30000, runsPerDay: 2 }, createdBy: "h_first", why: "Readings" } as never);
    const started = vi.spyOn(s.runs, "startWhenFree").mockResolvedValue(null);
    expect((await s.cloud.pull(egg.definition.hatchlings.h_reader!)).map((r) => r.outcome)).toEqual(["applied"]);
    expect(started).toHaveBeenCalledOnce();
    const input = started.mock.calls[0]![0];
    expect(input).toMatchObject({ hatchling: "h_reader", silent: true });
    expect(input.request).toContain("r_today");
    expect(input.extra).toContain("presentation");
    // The design the turn writes is shown in place of the text.
    applyOps(egg.data, { actor: "h_reader", ops: [{ op: "record.update", id: "r_today", set: {}, body: design }] });
    expect(compositionOf(getRecord(egg.db, "r_today")!.body)?.format).toBe("presentation");
  });
});

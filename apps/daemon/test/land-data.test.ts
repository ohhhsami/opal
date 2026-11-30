import { describe, expect, it } from "vitest";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const profiles = { id: "c_profiles", name: "Birth profile", icon: "star", title: "f_place", why: "where and when the owner was born",
  fields: [{ id: "f_place", name: "Place", type: "text" }, { id: "f_born", name: "Born", type: "date" }] };

describe("what the user tells a run that is building the place to keep it", () => {
  it("is saved the moment its change lands, never lost", async () => {
    const driver = new FakeDriver();
    const s = new Services(await newEgg(), { driver, settings, keys: {} } as never);
    let told = "";
    driver.script({
      files: { "collections/c_profiles.json": profiles },
      calls: [{ tool: "ops", args: { reason: "Saved your birth details", ops: [{ op: "record.create", collection: "c_profiles", data: { f_place: "York", f_born: "2000-01-01" } }] } }],
      say: "Your birth details are saved.",
    });
    const tools = driver as unknown as { drive: FakeDriver["drive"] };
    const drive = tools.drive.bind(driver);
    driver.drive = async (o) => { const r = await drive({ ...o, tools: o.tools.map((t) => (t.name === "ops" ? { ...t, handler: async (a) => (told = String(await t.handler(a))) } : t)) }); return r; };
    const out = await s.runs.start({ hatchling: "h_first", request: "Save my birth details", origin: "chat" });
    expect(told).toContain("Kept.");
    expect(out?.run.note ?? "").toBe("");
    expect(out?.merged).toBe(true);
    const rows = s.egg.db.all<{ json: string }>("SELECT data AS json FROM records WHERE collection = 'c_profiles'");
    expect(rows).toHaveLength(1);
    expect(JSON.parse(rows[0]!.json)).toMatchObject({ f_place: "York" });
    expect(s.egg.db.meta(`landdata:${out!.run.id}`)).toBeUndefined();
  });

  it("refuses records for a collection the run has not written", async () => {
    const driver = new FakeDriver();
    const s = new Services(await newEgg(), { driver, settings, keys: {} } as never);
    let told = "";
    driver.script({ files: { "notes.md": "x" }, calls: [{ tool: "ops", args: { reason: "x", ops: [{ op: "record.create", collection: "c_nowhere", data: {} }] } }] });
    const drive = driver.drive.bind(driver);
    driver.drive = async (o) => drive({ ...o, tools: o.tools.map((t) => (t.name === "ops" ? { ...t, handler: async (a) => (told = String(await t.handler(a))) } : t)) });
    await s.runs.start({ hatchling: "h_first", request: "x", origin: "chat" });
    expect(told).toMatch(/Rejected|No such collection|no collection/i);
  });
});

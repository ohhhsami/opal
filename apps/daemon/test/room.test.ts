import { serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { cleanLine } from "../src/hatchlings/board-lines.ts";
import { roomNow, TALK_FRESH_MS, taskLabel } from "../src/hatchlings/room.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

async function withKeeper() {
  const egg = await newEgg(false);
  const driver = new FakeDriver();
  const s = new Services(egg, { driver, settings, keys: {} });
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules: [{ id: "health", name: "Health", icon: "heart" }] }) },
    { path: "collections/c_weigh.json", content: serialise({ ...orders, id: "c_weigh", name: "Weight", module: "health" }) },
  ], "Health");
  await egg.store.flush();
  await new Promise((r) => setTimeout(r, 20));
  const card = s.proposals.list("waiting").find((p) => p.kind === "bus")!;
  driver.script({ say: "Hello." });
  await s.proposals.decide(card.id, true);
  for (let i = 0; i < 250 && s.runs.running().length; i++) await new Promise((r) => setTimeout(r, 20));
  return { egg, s, driver };
}

describe("what the room shows", () => {
  it("lists what each hatchling will do next, soonest first, and nothing for a routine with no time", async () => {
    const { s } = await withKeeper();
    const room = roomNow(s);
    expect(room.now).toEqual([]);
    expect(room.next.map((n) => [n.hatchling, n.text])).toEqual([["h_health", "Daily care"]]);
    expect(new Date(room.next[0]!.at).getTime()).toBeGreaterThan(Date.now());
    expect(room.talks).toEqual([]);
  });

  it("shows work under way by its routine's name, and other work by its first line", async () => {
    const { s, egg, driver } = await withKeeper();
    expect(taskLabel('Routine "Daily care": tidy, study, offer')).toBe("Daily care");
    expect(taskLabel("Plan my trip to Lisbon\nwith two museums")).toBe("Plan my trip to Lisbon");
    expect(taskLabel("x".repeat(200))).toHaveLength(80);
    driver.script({ say: "Done." });
    const started = s.scheduler.run(egg.definition.hatchlings.h_health!, "action", "r_daily");
    await new Promise((r) => setTimeout(r, 0));
    const seen = roomNow(s).now;
    await started.catch(() => undefined);
    for (let i = 0; i < 250 && s.runs.running().length; i++) await new Promise((r) => setTimeout(r, 20));
    if (seen.length) expect(seen).toEqual([{ hatchling: "h_health", text: "Daily care" }]);
    expect(s.runs.list()[0]!.request).toMatch(/^Routine "Daily care"/);
    expect(roomNow(s).now).toEqual([]);
  });

  it("leaves Chief off the board: it has no body in the room, so its work is not listed there", async () => {
    const { s, driver } = await withKeeper();
    driver.script({ say: "On it." });
    const started = s.runs.start({ hatchling: "h_first", request: "Plan my week", origin: "chat" });
    await new Promise((r) => setTimeout(r, 0));
    const seen = roomNow(s);
    await started.catch(() => undefined);
    for (let i = 0; i < 250 && s.runs.running().length; i++) await new Promise((r) => setTimeout(r, 20));
    expect(seen.now.filter((n) => n.hatchling === "h_first")).toEqual([]);
    expect(seen.next.filter((n) => n.hatchling === "h_first")).toEqual([]);
    expect(seen.computers.filter((c) => c.hatchling === "h_first")).toEqual([]);
  });

  it("counts a talk between hatchlings for a minute after its last word, and never the user's talk with one helper", async () => {
    const { s, egg } = await withKeeper();
    const at = new Date().toISOString();
    egg.db.run("INSERT INTO talks (id, kind, members, user, created_at) VALUES ('t_pair', 'pair', ?, 0, ?)", JSON.stringify(["h_first", "h_health"]), at);
    egg.db.run("INSERT INTO talks (id, kind, members, user, created_at) VALUES ('t_group', 'group', ?, 1, ?)", JSON.stringify(["h_first", "h_health", "h_gone"]), at);
    expect(roomNow(s).talks).toEqual([{ id: "t_group", members: ["h_first", "h_health"] }]);
    s.stage.bubble("hatchling", "Morning.", { hatchling: "h_health", talk: "t_pair" });
    s.stage.bubble("hatchling", "Hello.", { hatchling: "h_health" });
    expect(roomNow(s).talks.map((t) => t.id).sort()).toEqual(["t_group", "t_pair"]);
    expect(roomNow(s, new Date(Date.now() + TALK_FRESH_MS + 1000)).talks).toEqual([]);
  });
  it("writes each line as one short sentence of its own, told the job and the lines already there", async () => {
    const { s, driver } = await withKeeper();
    expect(roomNow(s).next[0]!.text).toBe("Daily care");
    const before = driver.prompts.length;
    // The fake driver is never asked on its own, so a test runs the write itself.
    const asked = (s.board as unknown as { latest: { key: string }[] }).latest;
    driver.script({ say: JSON.stringify({ lines: { [asked[0]!.key]: "Tidy the Weight log's duplicate entries." } }) });
    const events: string[] = [];
    s.egg.stream.subscribe((ev) => { events.push(ev.type); });
    await s.board.write();
    const prompt = driver.prompts[before]!;
    expect(prompt).toContain("Routine \"Daily care\"");
    expect(prompt).toContain("whose job is");
    expect(prompt).toContain("Weight");
    expect(roomNow(s).next[0]!.text).toBe("Tidy the Weight log's duplicate entries");
    expect(events).toContain("board");
    // Written once: the same board asks nothing more.
    await s.board.write();
    expect(driver.prompts.length).toBe(before + 1);
  });

  it("keeps a line short and plain, and refuses what is not one", () => {
    expect(cleanLine("  \"Plan the Lisbon trip's two museum days.\" ")).toBe("Plan the Lisbon trip's two museum days");
    expect(cleanLine("x".repeat(70))).toHaveLength(64);
    expect(cleanLine("x".repeat(200))).toBeNull();
    expect(cleanLine(3)).toBeNull();
    expect(cleanLine("  ")).toBeNull();
  });
});

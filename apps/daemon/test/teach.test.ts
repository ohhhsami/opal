import { type Hatchling, routinesOf, routineTask, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { giveComputer, profileOf, saveRoutine } from "../src/hatchlings/profile.ts";
import { endLesson, lessonSoFar, startLesson } from "../src/hatchlings/teach.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg, orders } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

/** What the recorder in the machine hands back: steps with no plain words yet, and one that is not a step. */
const RAW = [
  { act: "open", url: "https://shop.test/prices" },
  { act: "fill", target: { role: "textbox", name: "Search", css: "#q" }, value: "bolts" },
  { act: "click", target: { role: "button", name: "Show prices", css: "#go" } },
  { act: "wave" },
];

async function withKeeper() {
  const egg = await newEgg(false);
  const driver = new FakeDriver();
  const calls: { method: string; url: string; body: unknown }[] = [];
  let busy = false;
  const fetcher = (async (url: string, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", url, body: init?.body ? JSON.parse(String(init.body)) : null });
    const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
    if (url.endsWith("/teach") && init?.method === "POST") {
      const op = (JSON.parse(String(init.body)) as { op: string }).op;
      if (op === "start") return busy ? answer({ error: "It is working. Teach it when the run ends" }, 409) : answer({ ok: true });
      return answer({ steps: RAW });
    }
    if (url.endsWith("/teach")) return answer({ recording: true, steps: RAW.slice(0, 2) });
    return answer({ ok: true });
  }) as typeof fetch;
  const s = new Services(egg, { driver, settings, keys: {}, fetcher });
  await egg.store.userEdit([
    { path: "egg.json", content: serialise({ ...egg.definition.egg, modules: [{ id: "health", name: "Health", icon: "heart" }] }) },
    { path: "collections/c_weigh.json", content: serialise({ ...orders, id: "c_weigh", name: "Weight", module: "health" }) },
  ], "Health");
  await egg.store.flush();
  await new Promise((r) => setTimeout(r, 20));
  const card = s.proposals.list("waiting").find((p) => p.kind === "stork")!;
  driver.script({ say: "Hello." });
  await s.proposals.decide(card.id, true);
  for (let i = 0; i < 250 && s.runs.running().length; i++) await new Promise((r) => setTimeout(r, 20));
  const h = (): Hatchling => egg.definition.hatchlings.h_health!;
  return { s, calls, h, daily: () => routinesOf(h())[0]!, busy: (on: boolean) => { busy = on; } };
}

describe("teaching a routine", () => {
  it("needs the hatchling's own computer in the cloud", async () => {
    const { s, h, daily } = await withKeeper();
    await expect(startLesson(s, h(), daily().id)).rejects.toThrow("Give it a computer first");
    await expect(saveRoutine(s, h(), { id: daily().id, name: "Daily care", do: "Look after it", when: [], lesson: [{ act: "open", url: "https://shop.test", say: "Open shop.test" }] })).rejects.toThrow(/computer in the cloud/);
  });

  it("starts on its computer, shows the steps as they come, and ends with each in plain words", async () => {
    const { s, h, daily, calls, busy } = await withKeeper();
    s.keys = { cloudUrl: "https://cloud.test/", cloudToken: "tok-1" };
    await giveComputer(s, h());
    await expect(startLesson(s, h(), "r_none")).rejects.toThrow("No such routine");
    busy(true);
    await expect(startLesson(s, h(), daily().id)).rejects.toThrow("It is working. Teach it when the run ends");
    busy(false);
    await startLesson(s, h(), daily().id);
    expect(calls.at(-1)).toMatchObject({ method: "POST", url: "https://cloud.test/h/h_health/teach", body: { op: "start" } });
    expect((await lessonSoFar(s, h())).steps.map((x) => x.say)).toEqual(["Open shop.test/prices", 'Type "bolts" in "Search"']);
    const { steps } = await endLesson(s, h());
    expect(steps.map((x) => x.say)).toEqual(["Open shop.test/prices", 'Type "bolts" in "Search"', 'Click "Show prices" button']);
  });

  it("keeps the lesson, the dos and the donts in the routine, and sends them with it", async () => {
    const { s, h, daily, calls } = await withKeeper();
    s.keys = { cloudUrl: "https://cloud.test/", cloudToken: "tok-1" };
    await giveComputer(s, h());
    const { steps } = await endLesson(s, h());
    // The owner rewords one step before saving.
    const reworded = steps.map((x, i) => (i === 2 ? { ...x, say: "Show today's prices" } : x));
    const r = daily();
    await saveRoutine(s, h(), { id: r.id, name: r.name, do: r.do, when: r.when, lesson: reworded, dos: ["Use the North region", " "], donts: ["Place an order"] });
    const saved = daily();
    expect(saved.lesson!.steps.map((x) => x.say)).toEqual(["Open shop.test/prices", 'Type "bolts" in "Search"', "Show today's prices"]);
    expect(saved.lesson!.steps[2]!.target).toEqual({ role: "button", name: "Show prices", css: "#go" });
    expect(saved.dos).toEqual(["Use the North region"]);
    expect(saved.donts).toEqual(["Place an order"]);
    const sent = calls.filter((c) => c.url.endsWith("/provision")).at(-1)!.body as { hatchling: Hatchling };
    expect(sent.hatchling.routines![0]!.lesson!.steps).toHaveLength(3);
    const view = (await profileOf(s, h())).routines[0]!;
    expect(view.lesson!.map((x) => x.act)).toEqual(["open", "fill", "click"]);
    expect(view.dos).toEqual(["Use the North region"]);
    expect(routineTask(saved)).toContain(`egg-replay ${saved.id}`);

    // Pausing it, or a hatchling changing its words, keeps what was taught. Only the owner takes it away.
    await saveRoutine(s, h(), { id: r.id, name: r.name, do: "Look after it well", when: r.when, paused: true });
    expect(daily().lesson!.steps).toHaveLength(3);
    expect(daily().donts).toEqual(["Place an order"]);
    await saveRoutine(s, h(), { id: r.id, name: r.name, do: r.do, when: r.when, lesson: null, dos: [] });
    expect(daily().lesson).toBeUndefined();
    expect(daily().dos).toBeUndefined();
    expect(daily().donts).toEqual(["Place an order"]);
  });

  it("gives a hatchling on this Mac its dos and donts too", async () => {
    const { s, h, daily } = await withKeeper();
    const r = daily();
    await saveRoutine(s, h(), { id: r.id, name: r.name, do: r.do, when: r.when, donts: ["Delete anything"] });
    expect(routineTask(daily())).toContain("Never:\n- Delete anything");
  });
});

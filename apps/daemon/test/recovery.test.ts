import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { Egg } from "../src/egg.ts";
import { Services } from "../src/services.ts";
import type { DriveOptions } from "../src/runs/driver.ts";
import { newEgg, page } from "./fixture.ts";

it("continues a delegated assignment with its unfinished files after reopening the workspace", async () => {
  const egg = await newEgg();
  const calls: DriveOptions[] = [];
  const driver = {
    name: "test", available: async () => ({ ok: true, detail: "" }),
    drive: async (o: DriveOptions) => {
      calls.push(o);
      return { ok: true, text: "Your seven-day menu is ready.", tokens: 1 };
    },
  };
  const options = { driver, keys: {}, settings: { agent: "fake" as const, heartbeat: false, models: {} } } as never;
  const before = new Services(egg, options);
  const helper = { ...egg.definition.hatchlings.h_first!, id: "h_meals", kind: "researcher", createdBy: "h_first", name: "Meplumi" };
  await before.bus.arrive(helper as never, true);
  const task = "Prepare the seven-day menu with breakfast, lunch and dinner.";
  const at = new Date().toISOString();
  const thread = before.stage.thread;
  const topic = before.runs.topics.create(thread, helper.id, "run_meals", task, "Meal plan");
  const savedRun = (id: string, status: string, note: string | null) =>
    egg.db.run("INSERT INTO runs (id, hatchling, request, status, started_at, origin, note) VALUES (?, ?, ?, ?, ?, 'chat', ?)", id, helper.id, task, status, at, note);
  const request = (id: string, run: string, status: string, note: string | null) =>
    egg.db.run("INSERT INTO requests (id, at, thread, hatchling, text, run, topic, status, note, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      id, at, thread, helper.id, "Help with my meal plan.", run, topic.id, status, note, at);
  savedRun("run_meals", "running", null);
  // The agent's conversation was saved as soon as it began, before the cut.
  egg.db.run("UPDATE runs SET session = 'ses_cut' WHERE id = 'run_meals'");
  request("rq_meals", "run_meals", "working", null);
  request("rq_carried", "run_meals", "working", null);
  const tree = await egg.gate.open("run_meals", helper.id);
  writeFileSync(join(tree, "pages", "p_home.json"), JSON.stringify({ ...page, title: "Weekly menu" }));
  egg.db.run("INSERT INTO timeline (id, at, kind, actor, summary, run, batch) VALUES ('t_meals', ?, 'data', ?, 'Saved breakfasts', 'run_meals', 1)", at, helper.id);
  for (const [id, state, note] of [["done", "done", null], ["cancelled", "stopped", "Stopped"], ["failed", "failed", "Offline"]] as const) {
    savedRun("run_" + id, state, note);
    request("rq_" + id, "run_" + id, id === "cancelled" ? "dropped" : id === "done" ? "done" : "open", note);
  }
  await egg.close();

  const reopened = await Egg.open(egg.dir);
  const s = new Services(reopened, options);
  try {
    s.resumeInterrupted();
    s.resumeInterrupted();
    const continued = s.runs.running(helper.id)[0]!;
    await s.runs.ended(continued.id);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.prompt).toContain(task);
    expect(calls[0]!.resume).toBe("ses_cut");
    expect(calls[0]!.prompt).toContain("Last confirmed save: Saved breakfasts");
    expect(JSON.parse(readFileSync(join(reopened.store.dir, "pages", "p_home.json"), "utf8")).title).toBe("Weekly menu");
    expect(s.runs.get("run_meals")?.note).toBe("Continued after a restart");
    expect(s.runs.requests.get("rq_carried")).toMatchObject({ run: continued.id, status: "done" });
    expect(s.runs.requests.get("rq_meals")).toMatchObject({ run: continued.id, status: "done" });
    s.resumeInterrupted();
    expect(s.runs.running()).toHaveLength(0);
  } finally { await s.stop(); await reopened.close(); }
});

it("recovers an older interrupted request and a turn cut off before classification, without reviving small talk", async () => {
  const egg = await newEgg();
  const prompts: string[] = [];
  const driver = { name: "test", available: async () => ({ ok: true, detail: "" }), drive: async (o: DriveOptions) => {
    prompts.push(o.prompt);
    return { ok: true, text: "Done.", tokens: 1 };
  } };
  const options = { driver, keys: {}, settings: { agent: "fake", models: {} } } as never;
  const before = new Services(egg, options);
  const thread = before.stage.thread;
  const at = new Date().toISOString();
  for (const [id, request] of [["run_old", "Write my menu."], ["run_new", "Prepare a shopping list."], ["run_talk", "Hello!"]]) {
    egg.db.run("INSERT INTO runs (id,hatchling,request,status,started_at,note) VALUES (?, 'h_first', ?, ?, ?, ?)", id, request,
      id === "run_old" ? "stopped" : "queued", at, id === "run_old" ? "Interrupted by a restart" : null);
    if (id === "run_old") {
      egg.db.run("INSERT INTO requests (id,at,hatchling,thread,text,run,status,note,updated) VALUES ('rq_old',?,'h_first',?,?,?,'open','Stopped before it was done',?)", at, thread, request, id, at);
    } else egg.db.setMeta(`opening:${id}`, JSON.stringify({ thread, classify: true }));
  }
  await before.stop();
  const s = new Services(egg, options);
  try {
    for (let i = 0; i < 2; i++) {
      s.resumeInterrupted();
      await s.runs.ended(s.runs.running()[0]!.id);
    }
    s.resumeInterrupted();
    expect(prompts).toHaveLength(2);
    expect(prompts[1]).toContain("Prepare a shopping list.");
    expect(egg.db.all("SELECT status FROM requests")).toEqual([{ status: "done" }, { status: "done" }]);
    expect(s.runs.running()).toHaveLength(0);
  } finally { await s.stop(); await egg.close(); }
});

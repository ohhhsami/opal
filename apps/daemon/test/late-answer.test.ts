import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { Stage } from "../src/stage.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

/** Every stretch lasts until the test is over. */
class SlowDriver implements AgentDriver {
  readonly name = "slow";
  prompts: string[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    this.prompts.push(o.prompt);
    return new Promise((resolve) => o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 0, session: null }), { once: true }));
  }
}
const choice = (stage: Stage) => stage.snapshot().cards.find((c) => c.kind === "choice");

describe("a question answered after a restart", () => {
  it("is handed on with who asked, what, and for which run", async () => {
    const egg = await newEgg();
    void new Stage(egg).ask("Delete the routine?", ["I will delete it", "Leave it"], "h_first", undefined, "run_x");
    // The daemon starts again: the card is kept, whoever waited on it is not.
    const stage = new Stage(egg);
    const late: unknown[] = [];
    stage.onLate = (l) => late.push(l);
    const askId = (choice(stage)!.content as { askId: string }).askId;
    expect(stage.answer(askId, "Leave it")).toBe(true);
    expect(late).toEqual([{ thread: stage.thread, by: "h_first", question: "Delete the routine?", answer: "Leave it", run: "run_x" }]);
    expect(choice(stage)).toBeUndefined();
    expect(egg.db.meta(`ask:${askId}`)).toBeUndefined();
    // Once: a second press finds nothing to answer.
    expect(stage.answer(askId, "Leave it")).toBe(false);
  });

  it("keeps a cloud question beyond the canvas limit and sends an answer back to its original thread", async () => {
    const egg = await newEgg();
    const stage = new Stage(egg);
    const thread = stage.thread;
    const asked = stage.ask("Which shop?", ["A", "B"], "h_first", undefined, "cloud-question:27");
    const card = choice(stage)!;
    for (let n = 0; n < 61; n++) stage.card({ kind: "note", content: { text: String(n) } });
    expect(stage.snapshot().otherQuestions).toEqual([card]);
    stage.newThread();
    expect(stage.snapshot().cards).toEqual([]);
    expect(stage.snapshot().otherQuestions).toEqual([card]);
    expect(stage.answer(card.content.askId!, "B")).toBe(true);
    expect(await asked).toBe("B");
    expect(stage.history(thread).at(-1)?.text).toBe("B");
    expect(stage.history(stage.thread)).toEqual([]);
    expect(stage.snapshot().otherQuestions).toEqual([]);
  });

  it("forgets the run when the question is answered in time", async () => {
    const egg = await newEgg();
    const stage = new Stage(egg);
    const asked = stage.ask("Which one?", ["A", "B"], "h_first", undefined, "run_y");
    const askId = (choice(stage)!.content as { askId: string }).askId;
    expect(egg.db.meta(`ask:${askId}`)).toBe("run_y");
    expect(stage.answer(askId, "B")).toBe(true);
    expect(await asked).toBe("B");
    expect(egg.db.meta(`ask:${askId}`)).toBeUndefined();
  });

  it("picks up what its hatchling was doing, with the answer", async () => {
    const egg = await newEgg();
    const before = new Services(egg, { driver: new SlowDriver(), settings, keys: {} } as never);
    before.chat("Tag the festive recipes");
    await until(() => !!egg.db.get("SELECT 1 AS x FROM requests WHERE status = 'working'"));
    const { id, run } = egg.db.get<{ id: string; run: string }>("SELECT id, run FROM requests")!;
    void before.stage.ask("Delete the routine?", ["I will delete it", "Leave it"], "h_first", undefined, run);
    const askId = (choice(before.stage)!.content as { askId: string }).askId;

    await before.stop();
    const driver = new SlowDriver();
    const s = new Services(egg, { driver, settings, keys: {} } as never);
    expect(s.runs.requests.get(id)).toMatchObject({ status: "waiting", note: "Waiting for you" });
    s.resumeInterrupted();
    expect(s.runs.running()).toHaveLength(0);
    expect(s.stage.answer(askId, "Leave it")).toBe(true);
    await until(() => driver.prompts.length === 1);
    expect(driver.prompts[0]).toContain("Delete the routine?");
    expect(driver.prompts[0]).toContain("Leave it");
    expect(s.runs.requests.get(id)).toMatchObject({ status: "working" });
    expect(s.stage.snapshot().bubbles.filter((b) => b.who === "user" && b.text === "Leave it")).toHaveLength(1);
    expect(choice(s.stage)).toBeUndefined();
  }, 20_000);

  it("starts a turn for its hatchling when it was doing nothing the owner asked", async () => {
    const egg = await newEgg();
    void new Stage(egg).ask("Delete the routine?", ["I will delete it", "Leave it"], "h_first");
    const driver = new SlowDriver();
    const s = new Services(egg, { driver, settings, keys: {} } as never);
    const askId = (choice(s.stage)!.content as { askId: string }).askId;
    expect(s.stage.answer(askId, ["Leave it"])).toBe(true);
    await until(() => driver.prompts.length === 1);
    expect(driver.prompts[0]).toContain("Delete the routine?");
    expect(driver.prompts[0]).toContain("Leave it");
  });
});

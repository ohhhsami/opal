import { it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";
const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
class SlowDriver implements AgentDriver {
  readonly name = "slow"; prompts: string[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> { this.prompts.push(o.prompt); return new Promise((resolve) => o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 0, session: null }), { once: true })); }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
it("debug", async () => {
  const egg = await newEgg();
  const d0 = new SlowDriver();
  const before = new Services(egg, { driver: d0, settings, keys: {} } as never);
  egg.stream.on?.((e: unknown) => console.log("EV", JSON.stringify(e).slice(0, 200)));
  before.chat("Tag the festive recipes");
  await wait(1500);
  console.log("requests", egg.db.all("SELECT id, run, status, note, thread FROM requests"), "prompts0", d0.prompts.length);
  console.log("runs", egg.db.all("SELECT id, status, note FROM runs"));
  const run = egg.db.get<{ run: string }>("SELECT run FROM requests")?.run;
  void before.stage.ask("Delete the routine?", ["I will delete it", "Leave it"], "h_first", undefined, run);
  const askId = (before.stage.snapshot().cards.find((c) => c.kind === "choice")!.content as { askId: string }).askId;
  const driver = new SlowDriver();
  const s = new Services(egg, { driver, settings, keys: {} } as never);
  console.log("after restart", egg.db.all("SELECT id, run, status, note FROM requests"));
  console.log("answer", s.stage.answer(askId, "Leave it"));
  await wait(2000);
  console.log("prompts", driver.prompts.length, d0.prompts.length, egg.db.all("SELECT id, run, status, note FROM requests"), egg.db.all("SELECT id, status, note FROM runs"));
}, 20000);

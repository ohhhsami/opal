import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { saveAnswer } from "../src/cloud/save-answer.ts";
import { applyOps } from "../src/data/ops.ts";
import { Services } from "../src/services.ts";
import { first, newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };

class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { savedFilesDir?: string; prompt: string; tools: DriveOptions["tools"]; emit: DriveOptions["onEvent"]; finish: (say: string) => void }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { savedFilesDir: o.savedFilesDir, prompt: o.prompt, tools: o.tools, emit: o.onEvent, finish: (say: string) => { o.onEvent({ type: "text_delta", text: say }); resolve({ ok: true, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}` }); } };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 5, session: null }), { once: true });
    });
  }
}

describe("work that cannot see other work can look", () => {
  it("shows a run beside the other work, what it has done, and the other conversations", async () => {
    const driver = new SlowDriver();
    const s = new Services(await newEgg(), { driver, settings, keys: {} } as never);
    const first = s.stage.thread;
    s.stage.bubble("user", "I was born in York on 1 January 2000.");
    s.stage.newThread();
    s.chat("Research coffee roasters in Melbourne for my shop.");
    await until(() => driver.drives.length === 1);
    driver.drives[0]!.emit({ type: "tool_use", id: "1", name: "WebSearch", input: {}, label: "searching the web" });
    driver.drives[0]!.emit({ type: "text_delta", text: "Roaster A and Roaster B look best." });
    s.chat("Separately, plan a three day gym routine for me.");
    await until(() => driver.drives.length === 2);
    const look = driver.drives[1]!.tools.find((t) => t.name === "other_work")!;
    expect(driver.drives[1]!.prompt).toContain("call other_work");
    const all = String(await look.handler({}));
    expect(all).toContain("In flight beside you:");
    expect(all).toContain("Research coffee roasters in Melbourne");
    expect(all).toContain("now: searching the web");
    expect(all).toContain("Roaster A and Roaster B");
    expect(all).toContain(`${first}:`);
    expect(String(await look.handler({ thread: first }))).toContain("born in York");
    expect(String(await look.handler({ thread: "t_nowhere" }))).toBe("No such conversation.");
    const coffee = s.runs.running("h_first")[0]!.id;
    expect(String(await look.handler({ run: coffee }))).toContain("Steps: searching the web");
    driver.drives[0]!.finish("Done.");
    driver.drives[1]!.finish("Planned.");
    await until(() => s.runs.running().length === 0);
    // Finished work stays readable from the conversation it was asked in.
    s.chat("What did you find?");
    await until(() => driver.drives.length === 3);
    const after = String(await driver.drives[2]!.tools.find((t) => t.name === "other_work")!.handler({}));
    expect(after).toContain("Finished in this conversation");
    expect(after).toContain("Research coffee roasters");
    driver.drives[2]!.finish("Both done.");
    await until(() => s.runs.running().length === 0);
  });
});

it("lets a fresh helper turn read its earlier cloud reply, record and card", async () => {
  const egg = await newEgg();
  const driver = new SlowDriver();
  const s = new Services(egg, { driver, settings, keys: {} } as never);
  try {
    const h = { ...first(egg), id: "h_reader", name: "Divorae", kind: "analyst" as const, job: "Readings" };
    await s.bus.arrive(h, true);
    const talk = s.talks.helper(h.id);
    const original = "The Star appeared in the third position. ".repeat(20);
    const file = saveAnswer(egg, h.id, "cloud-reading", original);
    s.stage.bubble("hatchling", "Your reply is attached.", { talk, hatchling: h.id, source: "computer", attachments: [file] });
    const card = s.stage.card({ kind: "note", by: h.id, content: { title: "Your reading", text: "Third position: The Star." } });
    const record = applyOps(egg.data, { actor: h.id, reason: "Save reading", ops: [
      { op: "record.create", collection: "c_orders", data: { f_name: "Morning reading" }, body: "The original interpretation." },
    ] }).created[0]!;
    s.stage.newThread();
    const otherTalk = s.talks.helper("h_other");
    s.stage.bubble("user", "A separate conversation.", { talk: otherTalk });
    await s.turn("Read me the reading you made.", h.id);
    await until(() => driver.drives.length === 1);
    const drive = driver.drives[0]!;
    const look = drive.tools.find(t => t.name === "other_work")!;
    const index = await look.handler({});
    for (const id of [talk, file.id, card.id, record]) expect(index).toContain(id);
    expect(index).not.toContain(otherTalk);
    expect(await look.handler({ thread: talk })).toContain(file.id);
    const attachment = await look.handler({ artifact: file.id });
    expect(attachment).toContain(drive.savedFilesDir + "/" + file.id);
    expect(attachment).toContain(original);
    expect(await look.handler({ artifact: card.id })).toContain("Third position: The Star.");
    expect(await look.handler({ artifact: record })).toContain("The original interpretation.");
    drive.finish("The Star appeared in the third position.");
    await until(() => s.runs.running().length === 0);
  } finally { await s.stop(); }
});

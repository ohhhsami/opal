// A conversation sends its own content to whoever takes a turn in it, apart from memory (plan/17-conversation.md),
// and a helper keeps one memory of all it is handed there (plan/26-several-at-once.md).
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };
const buyer = { id: "h_buy", name: "Wren", job: "Buy things for the user", kind: "researcher", runs: "local", schedule: "manual", scope: { read: ["*"], write: ["*"], definition: false, internet: true }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 100000, runsPerDay: 10 }, createdBy: "h_first", why: "Buying" };

class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; resume: string | null; tools: DriveOptions["tools"]; finish: (say: string) => void; fail: () => void }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, resume: o.resume ?? null, tools: o.tools, finish: (say: string) => resolve({ ok: true, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}` }), fail: () => resolve({ ok: false, text: "", tokens: 5, session: null, error: "The model did not answer" }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 5, session: null }), { once: true });
    });
  }
}
const open = async () => { const driver = new SlowDriver(); const s = new Services(await newEgg(), { driver, settings, keys: {} } as never); await s.bus.arrive(buyer as never, true); return { driver, s }; };
const delegate = (d: SlowDriver["drives"][number], task: string, title: string) => d.tools.find((t) => t.name === "delegate")!.handler({ to: "h_buy", task, title });
const idle = (s: Services, id: string) => until(() => !s.runs.running(id).length);

describe("the conversation sends the thread's content", () => {
  it("gives Opal, on its next turn, what a helper, its computer and the user's card answers wrote in the thread", async () => {
    const { driver, s } = await open();
    try {
      const thread = s.stage.thread;
      s.chat("Buy me the grey desk lamp.");
      await until(() => driver.drives.length === 1);
      await delegate(driver.drives[0]!, "Buy the grey desk lamp.", "Desk lamp");
      await until(() => driver.drives.length === 2);
      driver.drives[0]!.finish("Wren is on it.");
      driver.drives[1]!.finish("The lamp is in the basket. I need your yes to pay.");
      await until(() => s.stage.history(thread).some((b) => b.hatchling === "h_buy" && b.text.startsWith("The lamp is in the basket")));
      await idle(s, "h_first"); await idle(s, "h_buy");
      s.stage.bubble("user", "Once", { source: "approval", thread });
      s.stage.bubble("hatchling", "Order 4471 is placed. It arrives on Tuesday.", { source: "computer", hatchling: "h_buy", thread, here: true });

      s.chat("Did the order go through?");
      await until(() => driver.drives.length === 3);
      const prompt = driver.drives[2]!.prompt;
      expect(prompt).toContain("Written in this conversation since your last turn");
      expect(prompt).toContain("Wren (Desk lamp): The lamp is in the basket.");
      expect(prompt).toContain("Wren (Desk lamp): I need your yes to pay.");
      expect(prompt).toContain("User, answering a card: Once");
      expect(prompt).toContain("Wren's computer: Order 4471 is placed. It arrives on Tuesday.");
      // The turn itself is the request, not a line read back.
      expect(prompt).not.toContain("User: Did the order go through?");
      driver.drives[2]!.finish("Yes. Order 4471 arrives on Tuesday.");
      await idle(s, "h_first");

      // What a memory was given is not given again while it is the same memory.
      s.chat("Thanks.");
      await until(() => driver.drives.length === 4);
      expect(driver.drives[3]!.prompt).not.toContain("Order 4471 is placed");
      expect(driver.drives[3]!.prompt).not.toContain("this conversation");
      driver.drives[3]!.finish("Any time.");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("carries a line of every kind, whoever wrote it, and every card", async () => {
    const { driver, s } = await open();
    try {
      const thread = s.stage.thread;
      s.chat("Hello.");
      await until(() => driver.drives.length === 1);
      driver.drives[0]!.finish("Hello.");
      await idle(s, "h_first");
      // A kind nobody has thought of yet is carried too: nothing is left out by not being listed.
      const kinds = ["chat", "task", "computer", "approval", "message", "review", "schedule", "growth", "action", "bus", "a-kind-added-later"];
      for (const kind of kinds) for (const by of ["h_buy", "h_first"]) s.stage.bubble("hatchling", `Line ${kind} by ${by}.`, { source: kind as never, hatchling: by, thread, here: true });
      for (const kind of kinds) s.stage.bubble("user", `User line ${kind}.`, { source: kind as never, thread });
      s.stage.offer("Pay 12 dollars for the lamp?", [{ label: "Pay", task: "Pay for the lamp" }], "h_buy");

      s.chat("What happened?");
      await until(() => driver.drives.length === 2);
      const prompt = driver.drives[1]!.prompt;
      for (const kind of kinds) {
        expect(prompt).toContain(`Line ${kind} by h_buy.`);
        expect(prompt).toContain(`Line ${kind} by h_first.`);
        expect(prompt).toContain(`User line ${kind}.`);
      }
      expect(prompt).toContain("Card from Wren: Pay 12 dollars for the lamp?");
      driver.drives[1]!.finish("A lot.");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("gives the whole thread again when the memory is new, lost or another one", async () => {
    const { driver, s } = await open();
    try {
      const thread = s.stage.thread;
      const turn = async (words: string, say: string) => { const n = driver.drives.length; s.chat(words); await until(() => driver.drives.length === n + 1); const d = driver.drives[n]!; d.finish(say); await idle(s, "h_first"); return d; };
      await turn("My cat is called Clover.", "A lovely name.");
      s.stage.bubble("hatchling", "Clover's food is ordered.", { source: "computer", hatchling: "h_buy", thread, here: true });
      await turn("Good.", "Yes.");

      // The memory is gone: the thread is still there, and is read whole.
      s.egg.db.run("DELETE FROM meta WHERE key = ?", `session:h_first:${thread}`);
      const lost = await turn("What is my cat called?", "Clover.");
      expect(lost.resume).toBeNull();
      expect(lost.prompt).toContain("This conversation so far");
      for (const line of ["User: My cat is called Clover.", "You: A lovely name.", "Wren's computer: Clover's food is ordered.", "User: Good.", "You: Yes."]) expect(lost.prompt).toContain(line);

      // The memory is another one than the thread was given to.
      s.egg.db.setMeta(`session:h_first:${thread}`, "another-memory");
      const other = await turn("And her food?", "Ordered.");
      expect(other.resume).toBe("another-memory");
      expect(other.prompt).toContain("Wren's computer: Clover's food is ordered.");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("gives the lines again after a turn that failed", async () => {
    const { driver, s } = await open();
    try {
      const thread = s.stage.thread;
      s.chat("Hello.");
      await until(() => driver.drives.length === 1);
      driver.drives[0]!.finish("Hello.");
      await idle(s, "h_first");
      s.stage.bubble("hatchling", "Order 4471 is placed.", { source: "computer", hatchling: "h_buy", thread, here: true });
      s.chat("Did it go through?");
      await until(() => driver.drives.length === 2);
      expect(driver.drives[1]!.prompt).toContain("Wren's computer: Order 4471 is placed.");
      driver.drives[1]!.fail();
      await idle(s, "h_first");
      s.chat("Are you there?");
      await until(() => driver.drives.length === 3);
      expect(driver.drives[2]!.prompt).toContain("Wren's computer: Order 4471 is placed.");
      driver.drives[2]!.finish("Yes. Order 4471 is placed.");
    } finally { await s.stop(); await s.egg.close(); }
  });
});

describe("a helper remembers the work it was handed", () => {
  it("goes on in one memory when it is handed more in the same conversation, and reads what was written since", async () => {
    const { driver, s } = await open();
    try {
      const thread = s.stage.thread;
      s.chat("Buy me the grey desk lamp.");
      await until(() => driver.drives.length === 1);
      await delegate(driver.drives[0]!, "Buy the grey desk lamp.", "Desk lamp");
      await until(() => driver.drives.length === 2);
      expect(driver.drives[1]!.resume).toBeNull();
      // It starts knowing what the owner asked for in the conversation.
      expect(driver.drives[1]!.prompt).toContain("User: Buy me the grey desk lamp.");
      driver.drives[0]!.finish("Wren is on it.");
      driver.drives[1]!.finish("The lamp is in the basket.");
      await idle(s, "h_first"); await idle(s, "h_buy");
      s.stage.bubble("hatchling", "Order 4471 is placed.", { source: "computer", hatchling: "h_buy", thread, here: true });

      s.chat("Ask Wren what the order number is.");
      await until(() => driver.drives.length === 3);
      await delegate(driver.drives[2]!, "Tell the owner the order number.", "Order number");
      await until(() => driver.drives.length === 4);
      const again = driver.drives[3]!;
      // The memory of the first piece of work is the one it goes on in.
      expect(again.resume).toBe("s1");
      expect(again.prompt).toContain("Your computer: Order 4471 is placed.");
      expect(again.prompt).toContain("User: Ask Wren what the order number is.");
      expect(again.prompt).not.toContain("User: Buy me the grey desk lamp.");
      again.finish("It is order 4471.");
      driver.drives[2]!.finish("Wren has it.");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("starts a second piece with a clear head only while the first is still running", async () => {
    const { driver, s } = await open();
    try {
      s.chat("Buy me a lamp and a chair.");
      await until(() => driver.drives.length === 1);
      await delegate(driver.drives[0]!, "Buy the lamp.", "Lamp");
      await until(() => driver.drives.length === 2);
      await delegate(driver.drives[0]!, "Buy the chair.", "Chair");
      await until(() => driver.drives.length === 3);
      expect(driver.drives[2]!.resume).toBeNull();
      const keys = s.egg.db.all<{ key: string }>("SELECT key FROM meta WHERE key LIKE 'session:h_buy:%'");
      driver.drives[1]!.finish("Lamp bought."); driver.drives[2]!.finish("Chair bought."); driver.drives[0]!.finish("Both are with Wren.");
      await idle(s, "h_buy");
      expect(keys.length).toBe(0);
      const kept = s.egg.db.all<{ key: string }>("SELECT key FROM meta WHERE key LIKE 'session:h_buy:%'").map((k) => k.key).sort();
      expect(kept).toEqual([`session:h_buy:topic:${kept[0]!.split(":").at(-1)}`, `session:h_buy:work:${s.stage.thread}`].sort());
    } finally { await s.stop(); await s.egg.close(); }
  });
});

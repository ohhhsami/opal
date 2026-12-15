// A helper is woken when its computer answers, and goes on with what the owner asked (plan/09-cloud-halves.md).
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { MOST_WAKES } from "../src/cloud/wake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };
const buyer = { id: "h_buy", name: "Wren", job: "Buy things for the user", kind: "researcher", runs: "cloud+local", schedule: "manual", scope: { read: ["*"], write: ["*"], definition: false, internet: true }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 100000, runsPerDay: 10 }, createdBy: "h_first", why: "Buying" };

type Drive = { prompt: string; resume: string | null; tools: DriveOptions["tools"]; finish: (say: string) => void };
class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: Drive[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d: Drive = { prompt: o.prompt, resume: o.resume ?? null, tools: o.tools, finish: (say) => resolve({ ok: true, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}` }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 5, session: null }), { once: true });
    });
  }
}

/** A cloud whose every run ends at once with `answers[run]`, or is still running. */
async function open() {
  const answers: Record<string, { outcome: string; answer?: string }> = {};
  let runs = 0;
  const fetcher = (async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    const id = path.split("/runs/")[1];
    const body = path.endsWith("/run") ? { run: `run_c${++runs}` }
      : id ? { id, status: answers[id] ? "done" : "running", outcome: null, answer: null, endedAt: null, ...answers[id] }
      : path.endsWith("/state") ? { status: "idle", lastRun: null }
      : path.endsWith("/inbox") ? { items: [], cursor: 0 } : { ok: true };
    void init;
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  const driver = new SlowDriver();
  const s = new Services(await newEgg(), { driver, settings, keys: { cloudUrl: "https://cloud.test", cloudToken: "t" }, fetcher } as never);
  await s.bus.arrive(buyer as never, true);
  s.errands.stop();
  return { driver, s, answers };
}
const tool = (d: Drive, name: string, args: Record<string, unknown>) => d.tools.find((t) => t.name === name)!.handler(args);
const idle = (s: Services, id: string) => until(() => !s.runs.running(id).length);
/** What the helper was handed: its own part of what the owner asked Opal. */
const mine = (s: Services) => s.runs.requests.inView().find((r) => r.hatchling === "h_buy");
const listed = (s: Services) => JSON.parse(s.egg.db.meta("cloud:errands") ?? "[]") as unknown[];

/** The owner asks Opal, Opal hands it to Wren, Wren gives it to its computer and ends its turn. */
async function handed(driver: SlowDriver, s: Services, words = "Buy me the grey desk lamp.") {
  s.chat(words);
  await until(() => driver.drives.length === 1);
  await tool(driver.drives[0]!, "delegate", { to: "h_buy", task: "Buy the grey desk lamp.", title: "Desk lamp" });
  await until(() => driver.drives.length === 2);
  await tool(driver.drives[1]!, "computer", { task: "Buy the grey desk lamp at the shop." });
  driver.drives[1]!.finish("My computer is buying it.");
  driver.drives[0]!.finish("Wren is on it.");
  await idle(s, "h_buy"); await idle(s, "h_first");
}

describe("a helper is woken when its computer answers", () => {
  it("goes on in the memory it worked in, on the same request, with the answer", async () => {
    const { driver, s, answers } = await open();
    try {
      await handed(driver, s);
      const request = mine(s)!;
      expect(request).toMatchObject({ status: "waiting", note: "Waiting for your computer" });
      answers.run_c1 = { outcome: "failed: I could not type the card on this page." };
      await s.errands.check();
      await until(() => driver.drives.length === 3);
      const woken = driver.drives[2]!;
      expect(woken.resume).toBe("s1");
      expect(woken.prompt).toContain("Your computer has finished the task you gave it (\"Buy the grey desk lamp at the shop.\")");
      expect(woken.prompt).toContain("I could not type the card on this page.");
      expect(s.runs.requests.get(request.id)).toMatchObject({ status: "working" });
      expect(listed(s)).toEqual([]);
      woken.finish("My computer could not type the card on the shop's page. Nothing was paid.");
      await idle(s, "h_buy");
      const said = s.stage.history(s.stage.thread).map((b) => b.text);
      expect(said).toContain("My computer could not finish. failed: I could not type the card on this page.");
      expect(said.at(-1)).toBe("Nothing was paid.");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("leaves the helper asleep when the answer is all the owner asked for", async () => {
    const { driver, s, answers } = await open();
    try {
      await handed(driver, s, "What does the grey desk lamp cost?");
      answers.run_c1 = { outcome: "done", answer: "It costs 12 dollars." };
      await s.errands.check();
      expect(s.runs.requests.inView()).toEqual([]);
      expect(listed(s)).toEqual([]);
      expect(driver.drives.length).toBe(2);
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("waits for the helper's other work, and keeps the answer through a restart of the watch", async () => {
    const { driver, s, answers } = await open();
    try {
      await handed(driver, s);
      // Wren is busy with something the owner asked it directly.
      s.chat("How are you?", "h_buy");
      await until(() => driver.drives.length === 3);
      answers.run_c1 = { outcome: "failed: The shop was closed." };
      await s.errands.check();
      await s.errands.check();
      expect(listed(s)).toHaveLength(1);
      expect(driver.drives.length).toBe(3);
      driver.drives[2]!.finish("Well.");
      await idle(s, "h_buy");
      await s.errands.check();
      await until(() => driver.drives.length === 4);
      expect(driver.drives[3]!.prompt).toContain("The shop was closed.");
      expect(listed(s)).toEqual([]);
      driver.drives[3]!.finish("The shop was closed. I will try tomorrow.");
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("never goes round alone: after three wakes in a row it says so, and a word from the owner starts it again", async () => {
    const { driver, s, answers } = await open();
    try {
      await handed(driver, s);
      const thread = s.stage.thread;
      for (let n = 1; n <= MOST_WAKES; n++) {
        answers[`run_c${n}`] = { outcome: "failed: The page did not load." };
        await s.errands.check();
        await until(() => driver.drives.length === 2 + n);
        await tool(driver.drives[1 + n]!, "computer", { task: `Buy the grey desk lamp, try ${n + 1}.` });
        driver.drives[1 + n]!.finish("Trying again.");
        await idle(s, "h_buy");
      }
      answers[`run_c${MOST_WAKES + 1}`] = { outcome: "failed: The page did not load." };
      await s.errands.check();
      await new Promise((r) => setTimeout(r, 60));
      expect(driver.drives.length).toBe(2 + MOST_WAKES);
      expect(s.stage.history(thread).at(-1)?.text).toBe(`I tried this ${MOST_WAKES} times and it is still not done. Tell me how you want me to go on.`);
      expect(listed(s)).toEqual([]);
      expect(mine(s)).toMatchObject({ status: "waiting", note: "Waiting for you", said: s.stage.history(thread).at(-1)?.text });

      expect(s.answer(mine(s)!.id, "Try once more.")).toBe(true);
      await until(() => driver.drives.length === 3 + MOST_WAKES);
      expect(driver.drives.at(-1)?.prompt).toContain("Try once more.");
      await tool(driver.drives.at(-1)!, "computer", { task: "Buy the grey desk lamp from the other shop." });
      driver.drives.at(-1)!.finish("Trying the other shop.");
      await idle(s, "h_buy");
      answers[`run_c${MOST_WAKES + 2}`] = { outcome: "failed: That shop has none." };
      await s.errands.check();
      await until(() => driver.drives.length === 4 + MOST_WAKES);
      expect(driver.drives.at(-1)!.prompt).toContain("That shop has none.");
      driver.drives.at(-1)!.finish("Neither shop has it.");
    } finally { await s.stop(); await s.egg.close(); }
  });
});

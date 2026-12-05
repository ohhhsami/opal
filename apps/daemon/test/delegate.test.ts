import { spokenTurn, heardLine } from "../src/voice/turn.ts";
import { describe, expect, it, vi } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "" }, sandbox: false };
const until = async (test: () => boolean) => { for (let i = 0; i < 2500 && !test(); i++) await new Promise((r) => setTimeout(r, 8)); expect(test()).toBe(true); };
const researcher = (id: string, name: string) => ({ id, name, job: "Research outside facts for the user", kind: "researcher", runs: "local", schedule: "manual", scope: { read: ["*"], write: ["*"], definition: false, internet: true }, approval: { auto: [], ask: [] }, budget: { tokensPerRun: 100000, runsPerDay: 10 }, createdBy: "h_first", why: "Research" });

class SlowDriver implements AgentDriver {
  readonly name = "slow";
  drives: { prompt: string; brief: string; tools: DriveOptions["tools"]; finish: (say: string) => void }[] = [];
  async available() { return { ok: true, detail: "" }; }
  drive(o: DriveOptions): Promise<DriveResult> {
    return new Promise((resolve) => {
      const d = { prompt: o.prompt, brief: o.brief, tools: o.tools, finish: (say: string) => resolve({ ok: true, text: say, tokens: 10, session: `s${this.drives.indexOf(d)}` }) };
      this.drives.push(d);
      o.signal.addEventListener("abort", () => resolve({ ok: false, text: "", tokens: 5, session: null }), { once: true });
    });
  }
}
const open = async () => { const driver = new SlowDriver(); const s = new Services(await newEgg(), { driver, settings, keys: {} } as never); return { driver, s }; };
const asked = (s: Services) => s.egg.db.all<{ hatchling: string; status: string; note: string | null }>("SELECT hatchling, status, note FROM requests ORDER BY at, rowid");
const tool = (d: SlowDriver["drives"][number], name: string) => d.tools.find((t) => t.name === name)!;

describe("Opal hands the work to helpers", () => {
  it("is told its goal is to delegate, and with delegateOnly has no tools to build or change data", async () => {
    const driver = new SlowDriver();
    const s = new Services(await newEgg(), { driver, settings: { ...settings, delegateOnly: true }, keys: {} } as never);
    s.chat("Find me coffee roasters.");
    await until(() => driver.drives.length === 1);
    expect(driver.drives[0]!.brief).toContain("Your goal: delegate");
    expect(driver.drives[0]!.brief).not.toContain("## The definition (your working folder)");
    expect(tool(driver.drives[0]!, "delegate")).toBeTruthy();
    expect(driver.drives[0]!.tools.some((t) => t.name === "ops" || t.name === "beside")).toBe(false);
    expect(driver.drives[0]!.brief).toContain("You do not change the app or its data yourself");
    driver.drives[0]!.finish("Done.");
  });

  it("answers a spoken follow-up while the delegated helper keeps working", async () => {
    const { driver, s } = await open();
    try {
      await s.bus.arrive(researcher("h_research", "Wren") as never, true);
      s.chat("Find three coffee roasters.");
      await until(() => driver.drives.length === 1);
      await tool(driver.drives[0]!, "delegate").handler({to:"h_research", task:"Find three coffee roasters.", title:"Roasters"});
      await until(() => driver.drives.length === 2);
      const helperRun = s.runs.running("h_research")[0]!.id;
      s.keys.openai = "fixture";
      s.settings.models.speak = "fixture";
      const line = {kind:"answer", text:"Wren is finding coffee roasters."};
      const model = vi.spyOn(s, "fetcher").mockImplementation(async () => Response.json({
        status:"completed", output:[{content:[{type:"output_text", text:JSON.stringify(line)}]}],
      }));
      const turn = {id:crypto.randomUUID(),thread:s.stage.thread, page:"",record:"",focus:"",receipt:"neutral" as const};
      expect(await spokenTurn(s,turn,"What happened?")).toEqual({line});
      const input = JSON.parse(JSON.parse(String(model.mock.calls[0]![1]?.body)).input);
      expect(input.currentWork).toContainEqual(expect.objectContaining({helper:"Wren",task:"Roasters",status:"running"}));
      expect(s.runs.conversationWork(s.talks.helper("h_research"))).toEqual([]);
      heardLine(s,turn.id);
      await until(() => s.stage.history(turn.thread).some(b => b.voiceTurn === turn.id && b.spokenReply?.text === line.text));
      expect(s.runs.running("h_research")[0]?.id).toBe(helperRun);
      driver.drives[1]!.finish("Found three roasters.");
      await until(() => s.stage.history(turn.thread).some(b => b.hatchling === "h_research" && b.text === "Found three roasters."));
    } finally { await s.stop(); await s.egg.close(); }
  });

  it("hands a task to a helper already here: it starts at once, speaks in the conversation, and carries the request", async () => {
    const { driver, s } = await open();
    await s.bus.arrive(researcher("h_research", "Wren") as never, true);
    s.chat("Find me three coffee roasters in Melbourne.");
    await until(() => driver.drives.length === 1);
    expect(await tool(driver.drives[0]!, "delegate").handler({ to: "h_research", task: "Find three coffee roasters in Melbourne for the user's shop.", title: "Roasters" })).toContain("Handed to Wren");
    await until(() => driver.drives.length === 2);
    driver.drives[0]!.finish("Wren is finding roasters.");
    await until(() => s.runs.running("h_first").length === 0);
    // The request went with the work: not done because Opal's turn ended.
    expect(driver.drives[1]!.brief).toContain("## The definition (your working folder)");
    expect(asked(s)).toEqual([{ hatchling: "h_first", status: "waiting", note: "Waiting for helper" }, { hatchling: "h_research", status: "working", note: null }]);
    driver.drives[1]!.finish("Roaster A, Roaster B and Roaster C.");
    await until(() => asked(s)[0]!.status === "done");
    const said = s.stage.snapshot().bubbles.at(-1)!;
    expect(said).toMatchObject({ hatchling: "h_research", text: "Roaster A, Roaster B and Roaster C.", topic: "Roasters" });
    expect(said.talk).toBeUndefined();
    // Its own conversation holds what it did too, so turning to it opens its words, and it is listed.
    expect(s.talks.bubbles("w.h_research").at(-1)).toMatchObject({ text: "Roaster A, Roaster B and Roaster C.", topic: "Roasters", talk: "w.h_research" });
    expect(s.talks.list().some((t) => t.id === "w.h_research")).toBe(true);
    expect(await tool(driver.drives[0]!, "delegate").handler({ to: "h_first", task: "x" })).toContain("No such helper");
  });

  it("a goal handed to a helper is named as its work, and is kept at in the owner's conversation", async () => {
    const { driver, s } = await open();
    s.runs.requests.paceGoal = () => 5;
    s.judge = (async (_state: unknown, qs: { name?: string }[]) => (qs[0]?.name === "left" ? [{ type: "choice", name: "left", choice: "none", confidence: 0.9 }] : null)) as never;
    await s.bus.arrive(researcher("h_research", "Wren") as never, true);
    s.chat("Hello, I just want to set up my own coffee shop with suppliers nearby.", "h_first", undefined, undefined, [], true);
    await until(() => driver.drives.length === 1);
    await tool(driver.drives[0]!, "delegate").handler({ to: "h_research", task: "Find coffee suppliers near the user.", title: "Coffee shop" });
    await until(() => driver.drives.length === 2);
    driver.drives[0]!.finish("Wren is on it.");
    expect(s.runs.requests.inView()).toMatchObject([{ hatchling: "h_first", goal: true }, { hatchling: "h_research", title: "Coffee shop", goal: true }]);
    driver.drives[1]!.finish("I could not find any supplier yet.");
    // Tried again by itself, by the helper, and its words still land in the owner's conversation.
    await until(() => driver.drives.length === 3);
    expect(driver.drives[2]!.prompt).toContain("This is try 2.");
    driver.drives[2]!.finish("Found two roasters ten minutes away.");
    await until(() => s.stage.snapshot().bubbles.some((b) => b.text === "Found two roasters ten minutes away."));
    expect(s.stage.snapshot().bubbles.at(-1)).toMatchObject({ hatchling: "h_research", topic: "Coffee shop" });
    expect(s.talks.bubbles("w.h_research").at(-1)).toMatchObject({ text: "Found two roasters ten minutes away." });
  });

  it("brings a new helper with its first job on the owner's yes, and gives the job back if they say no", async () => {
    const { driver, s } = await open();
    s.chat("Give me a daily BaZi reading.");
    await until(() => driver.drives.length === 1);
    const out = String(await tool(driver.drives[0]!, "bus").handler({ hatchling: researcher("h_bazi", null as never) as never, task: "Write today's BaZi reading for the user.", title: "BaZi" }));
    expect(out).toContain("starts on the task");
    driver.drives[0]!.finish("I asked to bring a helper for your readings.");
    await until(() => s.runs.running().length === 0);
    expect(asked(s)[0]).toMatchObject({ status: "waiting" });
    expect(asked(s)[0]!.note).toMatch(/^Waiting for you to let .+ join$/);
    const card = s.proposals.list("waiting").find((p) => p.kind === "bus")!;
    await s.proposals.decide(card.id, true);
    await until(() => driver.drives.length === 2);
    expect(driver.drives[1]!.prompt).toContain("Write today's BaZi reading");
    expect(asked(s)).toMatchObject([{ hatchling: "h_first", status:"waiting" }, { hatchling: "h_bazi", status:"working" }]);
    driver.drives[1]!.finish("Today favours steady work.");
    await until(() => asked(s)[0]!.status === "done");

    s.chat("And a tarot reading too.");
    await until(() => driver.drives.length === 3);
    await tool(driver.drives[2]!, "bus").handler({ hatchling: { ...researcher("h_tarot", null as never), kind: "analyst", job: "Tarot readings" } as never, task: "Draw a tarot card for the user." });
    driver.drives[2]!.finish("Asked.");
    await until(() => s.runs.running().length === 0);
    await s.proposals.decide(s.proposals.list("waiting").find((p) => p.kind === "bus")!.id, false);
    expect(asked(s).at(-1)).toMatchObject({ status: "open", note: "You declined the helper" });
  });
});

it("keeps the original request and blocks publishing when the check cannot verify a result", async () => {
  const {s,driver} = await open();
  try {
    await s.bus.arrive(researcher("h_worker","Wren") as never,true);
    const started = s.runs.start({hatchling:"h_first",request:"Prepare, check, then publish my reading.",origin:"chat"});
    await until(() => driver.drives.length === 1);
    const delegate = tool(driver.drives[0]!, "delegate");
    const hand = async (task:string, after?:string) => /Step (rq_[a-z0-9]+)\./.exec(String(await delegate.handler({to:"h_worker",task,after})))![1]!;
    const build = await hand("Plan the reading");
    const check = await hand("Verify the Markdown reading",build);
    const release = await hand("Publish the reading",check);
    driver.drives[0]!.finish("Working on it.");
    await started;
    await until(() => driver.drives.length === 2);
    driver.drives[1]!.finish("The reading will cover today's three cards.");
    await until(() => driver.drives.length === 3);
    driver.drives[2]!.finish("Done.");
    await until(() => s.steps.get(check)?.state === "blocked");
    expect(s.steps.get(release)).toMatchObject({dependency:check,state:"queued",run:null});
    const parent = s.steps.get(build)!.parent!;
    expect(s.runs.requests.get(parent)).toMatchObject({status:"waiting",note:"Waiting for helper",pendingStep:{id:check,state:"blocked"}});
    // Saved parents from before the status was separated from the private instructions.
    s.egg.db.run("UPDATE requests SET note=? WHERE id=?", "Private handoff", parent);
    expect(s.runs.requests.get(parent)?.note).toBe("Waiting for helper");
  } finally { await s.stop(); }
});

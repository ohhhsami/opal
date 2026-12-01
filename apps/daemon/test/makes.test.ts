// Made apart (src/makes.ts): what the world or a creature's Make asks for runs in a conversation of its own, built by
// the hatchling itself, and never stops, steers or hands over the hatchling's own work.
import { describe, expect, it } from "vitest";
import type { DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false, delegateOnly: true } as never;

/** Says what each turn was given, and can hold a turn until it is let go. */
class Watching extends FakeDriver {
  seen: { prompt: string; brief: string; tools: string[]; writes: boolean; resume: string | null }[] = [];
  private held: { prompt: RegExp; go: Promise<void> } | null = null;
  hold(prompt: RegExp): () => void { let go!: () => void; this.held = { prompt, go: new Promise<void>((r) => { go = r; }) }; return go; }
  override async drive(o: DriveOptions): Promise<DriveResult> {
    this.seen.push({ prompt: o.prompt, brief: o.brief, tools: o.tools.map((t) => t.name), writes: o.writes, resume: o.resume });
    if (this.held && this.held.prompt.test(o.prompt)) await this.held.go;
    return super.drive(o);
  }
}

const until = async (ok: () => boolean) => { for (let i = 0; i < 60 && !ok(); i++) await new Promise((r) => setTimeout(r, 50)); };

describe("something made apart", () => {
  it("has a conversation of its own and is built by the first hatchling itself, with nothing to hand over", async () => {
    const driver = new Watching([{ say: "Three ideas: Pip, Moss, Burr." }]);
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    const talk = s.makes.ask({ job: "g123abc", text: "A memory game with fruit", context: "Two or more people in a browser." });
    expect(talk).toBe("m.g123abc");
    await until(() => s.talks.bubbles(talk).length >= 2);
    const [turn] = driver.seen;
    expect(turn!.tools).toEqual(expect.arrayContaining(["world", "creature", "file", "render"]));
    for (const off of ["stork", "delegate", "beside", "message", "card", "ask_user", "offer"]) expect(turn!.tools).not.toContain(off);
    expect(turn!.brief).toContain("Your job here: make one thing");
    expect(turn!.brief).not.toContain("Your goal: delegate");
    expect(turn!.writes).toBe(true);
    expect(turn!.prompt).toContain("Two or more people in a browser.");
    expect(s.talks.bubbles(talk).map((b) => [b.who, b.text])).toEqual([["user", "A memory game with fruit"], ["hatchling", "Three ideas: Pip, Moss, Burr."]]);
    expect(s.stage.snapshot().bubbles).toEqual([]);
    expect(s.talks.list().find((t) => t.id === talk)).toMatchObject({ kind: "make", members: ["h_first"], title: "A memory game" });
  });

  it("says more in the same memory, and leaves the hatchling knowing of it", async () => {
    const driver = new Watching([{ say: "Pip, Moss or Burr?" }, { say: "Moss is on the turntable." }]);
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    const talk = s.makes.ask({ job: "body1", text: "A new body", hatchling: "h_first", title: "Body for Egg" });
    await until(() => !s.runs.runIn(talk) && s.talks.bubbles(talk).length >= 2);
    s.talks.say(talk, "Moss");
    await until(() => s.talks.bubbles(talk).length >= 4);
    await until(() => !s.runs.runIn(talk));
    expect(driver.seen).toHaveLength(2);
    expect(driver.seen[1]!.resume).toBe("fake");
    expect(s.talks.get(talk)?.title).toBe("Body for Egg");
    // Told to the hatchling's own memory of the conversation open now, for its next turn there.
    expect(s.egg.db.meta(`meanwhile:session:h_first:${s.stage.thread}`)).toContain("Body for Egg");
  });

  it("never stops, steers or waits on the hatchling's own work", async () => {
    // The held turn takes its step when let go: the make takes the first.
    const driver = new Watching([{ say: "The game is online." }, { say: "Own work done." }]);
    const go = driver.hold(/Plan my week/);
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    void s.runs.start({ hatchling: "h_first", request: "Plan my week", origin: "chat" });
    await until(() => !!s.runs.front("h_first"));
    const own = s.runs.front("h_first")!.id;
    const talk = s.makes.ask({ job: "g999zzz", text: "A card game" });
    await until(() => s.talks.bubbles(talk).length >= 2);
    expect(s.talks.bubbles(talk).at(-1)?.text).toBe("The game is online.");
    expect(s.runs.inFlight(own)).toBe(true);
    expect(s.runs.front("h_first")?.id).toBe(own);
    go();
    await s.runs.ended(own);
    expect(s.runs.get(own)?.status).toBe("done");
    expect(s.stage.snapshot().bubbles.map((b) => b.text)).toEqual(["Own work done."]);
  });

  it("goes on when the owner stops the hatchling", async () => {
    const driver = new Watching([{ say: "Built." }]);
    const go = driver.hold(/A world of clouds/);
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    const talk = s.makes.ask({ job: "w-cloud1", text: "A world of clouds" });
    await until(() => !!s.runs.runIn(talk));
    expect(await s.runs.stop("h_first", "own", true)).toBe(false);
    expect(s.runs.runIn(talk)).toBeDefined();
    go();
    await until(() => !s.runs.runIn(talk));
  });
});

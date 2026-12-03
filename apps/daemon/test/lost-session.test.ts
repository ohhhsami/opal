// A hatchling's saved session can be gone by its next turn (the agent tidied it away, or it was made elsewhere).
// The turn goes on in a new session, which is given what the lost one knew of the conversation.
import { describe, expect, it } from "vitest";
import type { AgentDriver, DriveOptions, DriveResult } from "../src/runs/driver.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, ears: "local" as const, speaks: false, speakVoice: "", models: { voice: "", drawer: "", thinker: null, helper: null, judge: "", hear: "", speak: "" }, sandbox: false };
const settle = async (s: Services) => { for (let i = 0; i < 400 && (s.runs.running().length || i < 3); i++) await new Promise((r) => setTimeout(r, 10)); };

/** An agent that has lost every session but the ones in `kept`. `offline`: nothing answers, though a new session is still made. */
class Forgetful implements AgentDriver {
  readonly name = "forgetful";
  kept = new Set<string>();
  offline = false;
  drives: { prompt: string; resume: string | null }[] = [];
  async available() { return { ok: true, detail: "" }; }
  async drive(o: DriveOptions): Promise<DriveResult> {
    this.drives.push({ prompt: o.prompt, resume: o.resume ?? null });
    if (this.offline) return { ok: false, text: "", tokens: 0, session: o.resume ?? `empty${this.drives.length}`, error: "offline" };
    if (o.resume && !this.kept.has(o.resume)) return { ok: false, text: "", tokens: 0, session: null, error: `No conversation found with session ID: ${o.resume}` };
    const session = `s${this.drives.length}`;
    this.kept.add(session);
    return { ok: true, text: `Answer ${this.drives.length}.`, tokens: 10, session };
  }
}

describe("a session that can no longer be resumed", () => {
  it("starts a new one with the map and the conversation so far, and the turn is answered", async () => {
    const driver = new Forgetful();
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    try {
      s.chat("Call the bakery Flour and Salt.");
      await settle(s);
      expect(driver.drives).toHaveLength(1);
      driver.kept.clear();
      s.chat("What did I call the bakery?");
      await settle(s);
      // The lost session is tried once, then a new one.
      expect(driver.drives.map((d) => d.resume)).toEqual([null, "s1", null]);
      const again = driver.drives[2]!.prompt;
      expect(again).toContain("## The map");
      expect(again).toContain("User: Call the bakery Flour and Salt.");
      expect(again).toContain("What did I call the bakery?");
      expect(s.stage.snapshot().bubbles.map((b) => b.text)).toEqual(["Call the bakery Flour and Salt.", "Answer 1.", "What did I call the bakery?", "Answer 3."]);
      // The new session is the one kept for the turn after.
      s.chat("Thanks.");
      await settle(s);
      expect(driver.drives[3]!.resume).toBe("s3");
    } finally { await s.stop(); }
  });

  it("keeps the session it had when nothing could answer, so being offline costs no memory", async () => {
    const driver = new Forgetful();
    const s = new Services(await newEgg(), { driver, settings, keys: {} });
    try {
      s.chat("Call the bakery Flour and Salt.");
      await settle(s);
      driver.offline = true;
      s.chat("What did I call the bakery?");
      await settle(s);
      driver.offline = false;
      s.chat("Are you there?");
      await settle(s);
      // The turn after goes on in the first session, not in the empty one made while offline.
      expect(driver.drives.at(-1)!.resume).toBe("s1");
    } finally { await s.stop(); }
  });
});

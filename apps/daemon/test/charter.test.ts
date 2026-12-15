import { charterOf, type Hatchling, type JudgeAnswer, serialise } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { setCharter } from "../src/hatchlings/charter-routes.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false } as never;
const tidier: Hatchling = { id: "h_tidy", name: "Pip", job: "Keep orders tidy", kind: "tidier", runs: "local", schedule: "manual", scope: { read: [], write: [], definition: false, internet: false }, approval: { auto: ["money"], ask: [] }, budget: { tokensPerRun: 1000, runsPerDay: 1 }, createdBy: "h_first", why: "x" };

async function setup() {
  const egg = await newEgg();
  await egg.store.userEdit([{ path: "hatchlings/h_tidy.json", content: serialise(tidier) }], "A helper");
  await egg.store.flush();
  const s = new Services(egg, { driver: new FakeDriver([]), settings, keys: {} });
  const helper = () => egg.definition.hatchlings.h_tidy!;
  return { s, helper };
}
const says = (read: Record<string, string>, confidence = 0.9) => async () =>
  Object.entries(read).map(([name, choice]): JudgeAnswer => ({ type: "choice", name, choice, confidence }));

describe("a helper's charter, written as text", { timeout: 30_000 }, () => {
  it("keeps each part as the owner wrote it, and empty goes back to the kind's", async () => {
    const { s, helper } = await setup();
    await setCharter(s, helper(), { part: "outcome", text: "  A short table.  " });
    expect(charterOf(helper()).outcome).toBe("A short table.");
    await setCharter(s, helper(), { part: "outcome", text: "" });
    expect(charterOf(helper()).outcome).toMatch(/records tidied/);
  });

  it("reads the access text into what the app holds it to; unclear rows keep the kind's", async () => {
    const { s, helper } = await setup();
    s.judge = async (state, questions) => {
      expect(state).toContain("Never delete anything");
      expect(questions).toHaveLength(11);
      return [...(await says({ "records.remove": "never", money: "ask", message: "do" })()), ...(await says({ publish: "never" }, 0.3)())];
    };
    const { read } = await setCharter(s, helper(), { part: "access", text: "Never delete anything. Ask about money. Message whoever." });
    const c = charterOf(helper());
    expect(read).toBe(true);
    expect(c.access).toBe("Never delete anything. Ask about money. Message whoever.");
    expect([c.levels["records.remove"], c.levels.money, c.levels.message, c.levels.publish]).toEqual(["never", "ask", "ask", "ask"]);
    expect(helper().approval.auto).not.toContain("money");
  });

  it("saves the text but keeps the levels when the app cannot read it", async () => {
    const { s, helper } = await setup();
    s.judge = async () => null;
    const { read } = await setCharter(s, helper(), { part: "access", text: "Ask before removing." });
    expect(read).toBe(false);
    expect(charterOf(helper()).access).toBe("Ask before removing.");
    expect(charterOf(helper()).levels.money).toBe("do");
  });

  it("offers inherited or disabled access for app reads and saved sign-ins while changes still ask", async () => {
    const { s, helper } = await setup();
    s.judge = async (_state, questions) => {
      const options = (name: string) => {
        const row = questions.find(q => q.name === name);
        return row?.type === "choice" ? row.choices.map(c => c.value) : [];
      };
      expect(options("apps.read")).toEqual(["do", "never", "unsaid"]);
      expect(options("signin")).toEqual(["do", "never", "unsaid"]);
      expect(options("apps.change")).toContain("ask");
      expect(options("pay")).toContain("ask");
      return says({ "apps.read": "do", signin: "never" })();
    };
    const { read } = await setCharter(s, helper(), { part: "access", text: "Read connected apps. Never use saved sign-ins." });
    expect(read).toBe(true);
    expect(charterOf(helper()).levels).toMatchObject({ "apps.read": "do", signin: "never", "apps.change": "ask", pay: "ask" });
  });

  it("refuses a part that is not one of the four", async () => {
    const { s, helper } = await setup();
    await expect(setCharter(s, helper(), { part: "mood", text: "x" })).rejects.toThrow();
  });
});

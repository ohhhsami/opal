import { describe, expect, it } from "vitest";
import { answerProposal, cloudSaid } from "../src/http/answers.ts";
import { FakeDriver } from "../src/runs/fake.ts";
import { Services } from "../src/services.ts";
import { newEgg } from "./fixture.ts";

const settings = { egg: "Test", agent: "fake" as const, models: { voice: "", drawer: "", thinker: null, helper: null, judge: "" }, sandbox: false };

async function withQuestion() {
  const egg = await newEgg(false);
  const s = new Services(egg, { driver: new FakeDriver(), settings, keys: {} });
  const p = s.proposals.create({ hatchling: "h_first", kind: "question", title: "Go on?", why: "Go on?", payload: {} });
  return { s, p };
}

describe("answering what waits", () => {
  it("two presses while one is carried out do it once", async () => {
    const { s, p } = await withQuestion();
    const [a, b] = await Promise.all([answerProposal(s, p.id, true), answerProposal(s, p.id, true)]);
    expect(a.status).toBe("accepted");
    expect(b).toBe(a);
  });

  it("one the owner already answered elsewhere goes as stale, and no answer follows it", async () => {
    const { s, p } = await withQuestion();
    expect((await s.proposals.withdraw(p.id))?.status).toBe("stale");
    await expect(answerProposal(s, p.id, true)).rejects.toMatchObject({ status: 409, message: "This no longer applies" });
  });

  it("one answered before, or gone, says so", async () => {
    const { s, p } = await withQuestion();
    await answerProposal(s, p.id, false);
    await expect(answerProposal(s, p.id, true)).rejects.toMatchObject({ status: 409, message: "Already declined" });
    await expect(answerProposal(s, "pr_nope", true)).rejects.toMatchObject({ status: 404 });
  });

  it("what the owner wrote with an answer reaches the hatchling; a plain answer starts nothing", async () => {
    const { s, p } = await withQuestion();
    const started: { hatchling: string; request: string; extra?: string }[] = [];
    s.runs.start = (async (i: { hatchling: string; request: string; extra?: string }) => { started.push(i); return null; }) as never;
    await answerProposal(s, p.id, false, "  Yes to the first point, not the second  ");
    expect(started).toEqual([expect.objectContaining({ hatchling: "h_first", request: "Yes to the first point, not the second", extra: expect.stringContaining("did not take \"Go on?\"") })]);
    const q = s.proposals.create({ hatchling: "h_first", kind: "question", title: "Again?", why: "Again?", payload: {} });
    await answerProposal(s, q.id, true);
    expect(started).toHaveLength(1);
  });

  it("the cloud's refusals are said in the owner's words", () => {
    expect(cloudSaid(new Error('Cloud 409: {"error":"expired"}'))).toMatchObject({ status: 409, message: "It ran out of time" });
    expect(cloudSaid(new Error('Cloud 409: {"error":"answered"}'))).toMatchObject({ status: 409, message: "Already answered" });
    expect(cloudSaid(new Error('Cloud 404: {"error":"unknown"}'))).toMatchObject({ status: 404 });
    expect(cloudSaid(Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }))).toMatchObject({ status: 502, message: "Your cloud computer did not answer. Try again" });
    expect(cloudSaid(new TypeError("fetch failed"))).toMatchObject({ message: "Cannot reach your cloud computer. Try again" });
  });
});

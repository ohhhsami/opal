import type { Bubble } from "@egg/schema";
import { describe, expect, it } from "vitest";
import { leadOf, narrator } from "../src/stage/narration.ts";

let t = 100_000;
const at = (ms: number) => new Date(ms).toISOString();
const reply = (id: string, text: string, extra: Partial<Bubble> = {}): Bubble => ({ id, who: "hatchling", text, at: at(t), run: "r1", ...extra });

function setup() {
  const said: string[] = [], known: string[] = [];
  const step = narrator((lead) => said.push(lead), (text) => known.push(text), () => t);
  return { said, known, step };
}

describe("GPT-Live narration", () => {
  it("says one sentence for a reply that lands as several bubbles", () => {
    const { said, known, step } = setup();
    step("h_first", []);
    t += 1000;
    const a = reply("a", "Your tracker is ready. It has three columns.");
    step("h_first", [a]);
    t += 50;
    step("h_first", [a, reply("b", "A long paragraph about the columns and what each holds.")]);
    expect(said).toEqual(["Your tracker is ready."]);
    expect(known).toEqual(["A long paragraph about the columns and what each holds."]);
  });

  it("says a later reply on the same run", () => {
    const { said, step } = setup();
    step("h_first", []);
    t += 1000;
    const a = reply("a", "Looking now.");
    step("h_first", [a]);
    t += 20_000;
    step("h_first", [a, reply("b", "Found two flights.")]);
    expect(said).toEqual(["Looking now.", "Found two flights."]);
  });

  it("says nothing old when the floor moves, nor history fetched after", () => {
    const { said, step } = setup();
    const old = reply("o", "Opal's last reply.", { at: at(t - 2000) });
    step("h_first", [old]);
    t += 1000;
    const held = reply("h", "Done with the list.", { hatchling: "h_2", run: "r2", at: at(t - 500) });
    step("h_2", []);
    t += 200;
    step("h_2", [held]);
    t += 1000;
    step("h_first", [old]);
    expect(said).toEqual([]);
  });

  it("leaves the voice's own words and updates alone", () => {
    const { said, step } = setup();
    step("h_first", []);
    t += 1000;
    step("h_first", [reply("v", "Sure.", { run: undefined }), reply("u", "Working", { source: "task", run: "r3" }), reply("q", "Asked.", { run: undefined, requestedReply: true })]);
    expect(said).toEqual(["Asked."]);
  });

  it("takes the first sentence, without code", () => {
    expect(leadOf("Here it is. ```js\nx()\n``` More.")).toEqual({ lead: "Here it is.", rest: "More." });
    expect(leadOf("no stop at all").lead).toBe("no stop at all");
  });
});

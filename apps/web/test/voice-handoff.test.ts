import { emptyDefinition, FIRST_HATCHLING } from "@egg/schema";
import { expect, it, vi } from "vitest";
import { getState, setState } from "../src/state.ts";
import { voiceHandoff } from "../src/stage/voice-handoff.ts";
import { hostedHandoff } from "../src/stage/hosted-handoff.ts";
import { post } from "../src/api.ts";
import { runTool } from "../src/stage/tools.ts";

vi.mock("../src/api.ts", () => ({ post: vi.fn() }));
vi.mock("../src/stage/tools.ts", () => ({ runTool: vi.fn() }));

const d = emptyDefinition();
d.hatchlings = {
  h_first: { ...FIRST_HATCHLING, name: "Pearl" },
  h_trip: { ...FIRST_HATCHLING, id: "h_trip", kind: "keeper", name: "Trip" },
  h_budget: { ...FIRST_HATCHLING, id: "h_budget", kind: "keeper", name: "Budget" },
};
const request = { text: "Log my $12 lunch on Friday", refs: ["r_friday"], goal: false };

it("names the speaker and destination and accepts only the live offer", () => {
  const flow = voiceHandoff();
  for (const [reply, to] of [["Yes please.", "h_budget"], ["back to Opal", "h_first"], ["No, switch to Opal instead", "h_first"], ["Talk to Pearl", "h_first"]]) {
    expect(flow.offer(d, "h_trip", "h_budget", request)).toMatch(/^It’s Trip\..*Budget.*Opal.*\?$/);
    expect(flow.answer(reply!, d)).toEqual({ to, request });
    expect(flow.answer("yes", d)).toBeNull();
  }
  expect(flow.offer(d, "h_trip", "h_first", request)).toContain("Opal can help");
  expect(flow.answer("yes", d)).toEqual({ to: "h_first", request });
  flow.offer(d, "h_trip", "h_budget", request);
  expect(flow.answer("no thanks", d)).toEqual({ to: null });
  flow.offer(d, "h_trip", "h_budget", request);
  expect(flow.answer("yes I went there last year", d)).toBeNull();
  expect(flow.answer("yes", d)).toBeNull();
});

it("waits for a spoken reply, switches and submits the saved task once", async () => {
  setState({ definition: d, nav: { ...getState().nav, to: "h_trip" } });
  const change = vi.fn();
  const hosted = hostedHandoff(voiceHandoff(), change, () => "Open task: Lunch");
  await hosted.tool("offer_handoff", { target: "h_budget", request: request.text, refs: request.refs });
  expect(await hosted.tool("give_floor", { hatchling: "h_budget" })).toMatchObject({ waiting: true });
  expect(change).not.toHaveBeenCalled();
  expect(post).not.toHaveBeenCalled();
  hosted.heard("back to ");
  hosted.heard("Opal");
  vi.mocked(post).mockResolvedValueOnce({ pending: true, operation: "run1" });
  expect(await hosted.tool("answer_handoff", {})).toMatchObject({ pending: true, operation: "run1" });
  await hosted.tool("ask_thinker", { task: "Repeat the work" });
  expect(change).toHaveBeenCalledExactlyOnceWith("h_first");
  expect(post).toHaveBeenCalledExactlyOnceWith("/api/thinker", { task: request.text, refs: request.refs, screen: "Open task: Lunch", goal: false, hatchling: "h_first" });
  expect(runTool).not.toHaveBeenCalled();
});

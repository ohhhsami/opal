import { emptyDefinition, FIRST_HATCHLING } from "@egg/schema";
import { expect, it, vi } from "vitest";
import { getState, setState } from "../src/state.ts";
import { ask } from "../src/runtime.tsx";
import { openEars } from "../src/stage/ears.ts";
import { openMouth } from "../src/stage/mouth.ts";
import { post } from "../src/api.ts";

vi.mock("../src/runtime.tsx", () => ({ ask: vi.fn(async () => ({})) }));
vi.mock("../src/api.ts", () => ({ post: vi.fn() }));
vi.mock("../src/stage/tools.ts", () => ({ runTool: vi.fn() }));
vi.mock("../src/stage/ears.ts", () => ({ openEars: vi.fn() }));
vi.mock("../src/stage/mouth.ts", () => ({ openMouth: vi.fn() }));

it("handles the whole spoken exchange with the conversation closed", async () => {
  vi.stubGlobal("addEventListener", vi.fn());
  vi.stubGlobal("removeEventListener", vi.fn());
  vi.stubGlobal("localStorage", { removeItem: vi.fn() });
  vi.stubGlobal("BroadcastChannel", undefined);
  const d = emptyDefinition();
  d.hatchlings = { h_first: FIRST_HATCHLING, h_trip: { ...FIRST_HATCHLING, id: "h_trip", kind: "keeper", name: "Trip" }, h_food: { ...FIRST_HATCHLING, id: "h_food", kind: "keeper", name: "Meals" } };
  setState({ definition: d, thread: "thread", voice: true, ears: "local", speaks: { model: "local", voice: "local" }, nav: { ...getState().nav, to: "h_trip", chat: false } });
  vi.mocked(openEars).mockResolvedValue({ setMuted: vi.fn(), micLevel: () => 0, bands: vi.fn(), close: async () => {} });
  const say = vi.fn();
  vi.mocked(openMouth).mockResolvedValue({ say, cue: () => false, stopCue: vi.fn(), close: vi.fn(), stop: vi.fn(), busy: () => true, said: () => "", recent: () => "", level: () => 0, bands: vi.fn(), hush: vi.fn(), pause: vi.fn(), resume: vi.fn() });
  vi.mocked(post).mockResolvedValue({ target: "h_food" });
  const { startVoice, stopVoice, giveFloor } = await import("../src/stage/voice.ts");
  try {
    await startVoice();
    const ears = vi.mocked(openEars).mock.calls[0]![0];
    const turn = (text: string) => ears.onEvent({ type: "turn", text });
    const original = "Save my lunch for Friday";
    turn(original);
    await vi.waitFor(() => expect(say).toHaveBeenCalledWith(expect.stringMatching(/^It’s Trip\..*Meals/)));
    expect(ask).not.toHaveBeenCalled();
    expect(ears.replying()).toBe(false); // a one-word answer can interrupt the invitation
    setState({ bell: true });
    turn("yes");
    await vi.waitFor(() => expect(getState().nav.to).toBe("h_food"));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(vi.mocked(ask).mock.calls[0]?.slice(0, 3)).toEqual([original, expect.any(String), "h_food"]);
    expect(vi.mocked(ask).mock.calls[0]?.at(-1)).toContain("Surface: Studio");
    expect(vi.mocked(ask).mock.calls[0]?.at(-1)).not.toContain("Open list");
    giveFloor("h_trip");
    say.mockClear();
    turn(original);
    await vi.waitFor(() => expect(say).toHaveBeenCalled());
    turn("back to Opal");
    await vi.waitFor(() => expect(getState().nav.to).toBeNull());
    expect(vi.mocked(ask).mock.calls[1]?.slice(0, 3)).toEqual([original, expect.any(String), "h_first"]);
    expect(getState().nav.chat).toBe(false);
    giveFloor("h_trip");
    say.mockClear();
    turn(original);
    await vi.waitFor(() => expect(say).toHaveBeenCalled());
    giveFloor("h_food");
    vi.mocked(post).mockResolvedValue({ target: null });
    turn("yes");
    await vi.waitFor(() => expect(ask).toHaveBeenCalledTimes(3));
    expect(vi.mocked(ask).mock.calls[2]?.slice(0, 3)).toEqual(["yes", expect.any(String), "h_food"]);
  } finally { stopVoice(); vi.unstubAllGlobals(); }
});

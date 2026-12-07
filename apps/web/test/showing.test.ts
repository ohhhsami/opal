import { describe, expect, it } from "vitest";
import { getState, setState } from "../src/state.ts";
import { openShowing, renamed, shown, wantsToShow } from "../src/stage/showing.ts";

const ids = () => getState().showing.map((x) => x.id);

describe("what helpers want to show on the canvas", () => {
  it("waits in a list, newest first, once each", () => {
    setState({ showing: [] });
    wantsToShow("card_a", "h_first");
    wantsToShow("card_b", "h_pip");
    wantsToShow("card_a", "h_first");
    expect(ids()).toEqual(["card_a", "card_b"]);
  });
  it("follows a placeholder into its card, and only if it is still waiting", () => {
    setState({ showing: [] });
    wantsToShow("tool_1", "h_pip");
    expect(renamed("tool_1", "card_c")).toBe(true);
    expect(getState().showing).toMatchObject([{ id: "card_c", by: "h_pip" }]);
    expect(renamed("tool_gone", "card_d")).toBe(false);
    expect(ids()).toEqual(["card_c"]);
  });
  it("is cleared once seen, and opening one opens the canvas at it", () => {
    setState({ showing: [] });
    wantsToShow("card_a", "h_first");
    wantsToShow("card_b", "h_pip");
    shown("card_a");
    expect(ids()).toEqual(["card_b"]);
    openShowing("card_b");
    expect(ids()).toEqual([]);
    expect(getState().nav).toMatchObject({ stage: "open", canvasTarget: "card_b" });
  });
});

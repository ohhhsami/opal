import { afterEach, expect, it } from "vitest";
import { getState, go, setState } from "../src/state.ts";
import { turnScreen } from "../src/stage/screen.ts";

const initial = getState();
afterEach(() => setState(initial));

it("reads the current work and the pending queue afresh, including dismissed decisions", () => {
  const proposal = { id: "pr_print", at: "", hatchling: "h_first", kind: "data-ops" as const,
    title: "Print proof", why: "Check the colours", payload: { private: "unrendered payload" }, status: "waiting" as const };
  setState({ bell: true, dismissed: [proposal.id], proposals: [proposal], work: { h_first: [
    { run: "run_proof", beside: true, status: "running", title: "Check the proof", line: null },
  ] } });
  const screen = turnScreen();
  expect(screen).toContain("Open list: Waiting for you");
  expect(screen).toContain("Print proof — Check the colours (pr_print)");
  expect(screen).toContain("Check the proof (running, run_proof)");
  expect(screen).not.toContain("unrendered payload");

  setState({ bell: false, proposals: [], work: {} });
  expect(turnScreen()).not.toMatch(/Open list|Print proof|run_proof/);
});

it("retains the originating helper sheet for exactly the next turn unless the owner navigates away", () => {
  const fromScreen = "Surface: Finch / Approvals\nDisplayed: Publish the issue";
  go({ chat: true, fromScreen });
  expect(turnScreen(true)).toContain(fromScreen);
  expect(turnScreen()).not.toContain(fromScreen);
  go({ chat: true, fromScreen });
  go({ stage: "open" });
  expect(turnScreen()).toContain("Surface: Canvas");
  expect(turnScreen()).not.toContain(fromScreen);
});

it.each([["calendar", "Calendar"], ["tasks", "My Tasks"]] as const)("identifies the owner's %s separately from helper work", (personal, title) => {
  go({ personal, room: true, stage: "closed" });
  const screen = turnScreen();
  expect(screen).toContain("Surface: " + title);
  expect(screen).toContain("Current helper work");
});

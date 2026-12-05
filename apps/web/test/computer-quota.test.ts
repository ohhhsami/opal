import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { type CloudState, modelQuotaLabel } from "@egg/schema";
import { ComputerTile } from "../src/views/Computer.tsx";

const failure = "failed: Quota exceeded. Check your plan and billing details.";
it("shows a cloud model quota failure even when the computer is asleep, and clears it after success", () => {
  const state: CloudState = {
    hatchling: "h_mail", status: "asleep", lastRun: { id: "run1", at: "", tokens: 0, outcome: failure },
    nextRun: null, inboxSeq: 0, ackedSeq: 0, budget: { runsToday: 1, tokensToday: 0, runsPerDay: 10, tokensPerRun: 1000 },
    machine: { exists: true, snapshotAt: null, workspaceBackupAt: null, thinksWith: { agent: "codex", by: "key" } },
  };
  const tile = () => renderToStaticMarkup(createElement(ComputerTile, { hatchling: state.hatchling, state, open: () => {} }));
  expect(tile()).toContain("Model quota reached");
  expect(tile()).toContain("Configured access · OpenAI API key");
  state.lastRun!.outcome = "done: No new messages.";
  expect(tile()).not.toContain("Model quota reached");
  expect(modelQuotaLabel("My computer could not finish. " + failure)).toBe("Model quota reached");
  expect(modelQuotaLabel('failed: API Error: 400 {"error":{"message":"Your credit balance is too low to access the Anthropic API."}}')).toBe("Anthropic API credits exhausted");
  expect(modelQuotaLabel("failed: Quota exceeded")).toBe("Model quota reached");
  expect(modelQuotaLabel("failed: Gmail API quota exceeded")).toBeUndefined();
  expect(modelQuotaLabel("stopped: daily token budget reached")).toBeUndefined();
});

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { type CloudState, modelQuotaAccess, modelQuotaLabel } from "@egg/schema";
import { ComputerTile, RunFailure } from "../src/views/Computer.tsx";

const failure = "failed: Quota exceeded. Check your plan and billing details.";
const cloud = (outcome: string, thinksWith?: CloudState["machine"]["thinksWith"]): CloudState => ({
  hatchling: "h_mail", status: "asleep", lastRun: { id: "run1", at: "2026-12-01T09:30:00.000Z", tokens: 0, outcome },
  nextRun: null, inboxSeq: 0, ackedSeq: 0, budget: { runsToday: 1, tokensToday: 0, runsPerDay: 10, tokensPerRun: 1000 },
  machine: { exists: true, snapshotAt: null, workspaceBackupAt: null, ...(thinksWith ? { thinksWith } : {}) },
});
const line = (state: CloudState) => renderToStaticMarkup(createElement(RunFailure, { state }));

it("keeps a past run's quota failure off the computer tile, on a dated line of its own", () => {
  const state = cloud(failure, { agent: "codex", by: "key" });
  const tile = renderToStaticMarkup(createElement(ComputerTile, { hatchling: state.hatchling, state, open: () => {} }));
  expect(tile).not.toContain("quota");
  expect(tile).not.toContain("Configured access");
  expect(line(state)).toContain("Model quota reached");
  expect(line(state)).toContain("Last run");
  expect(line(state)).toContain('<time dateTime="2026-12-01T09:30:00.000Z">');
  expect(line(cloud("done: No new messages.", { agent: "codex", by: "key" }))).toBe("");
});

it("drops the failure once the computer thinks with something other than what ran out", () => {
  const openai = "failed: The OpenAI API key in Opal Settings has reached its quota.";
  expect(line(cloud(openai, { agent: "codex", by: "key" }))).toContain("OpenAI API quota reached");
  expect(line(cloud(openai))).toContain("OpenAI API quota reached");
  expect(line(cloud(openai, { agent: "claude", by: "nothing" }))).toContain("OpenAI API quota reached");
  expect(line(cloud(openai, { agent: "claude", by: "token" }))).toBe("");
  expect(line(cloud(openai, { agent: "codex", by: "sign-in" }))).toBe("");
  // A generic failure does not say what ran out, so it stays until another run finishes.
  expect(line(cloud(failure, { agent: "claude", by: "token" }))).toContain("Model quota reached");
  expect(modelQuotaAccess("ChatGPT usage limit reached")).toEqual({ agent: "codex", key: false });
  expect(modelQuotaAccess("Anthropic API credits exhausted")).toEqual({ agent: "claude", key: true });
  expect(modelQuotaAccess("Model quota reached")).toBeUndefined();
});

it("labels only a failed model run", () => {
  expect(modelQuotaLabel("My computer could not finish. " + failure)).toBe("Model quota reached");
  expect(modelQuotaLabel('failed: API Error: 400 {"error":{"message":"Your credit balance is too low to access the Anthropic API."}}')).toBe("Anthropic API credits exhausted");
  expect(modelQuotaLabel("failed: Quota exceeded")).toBe("Model quota reached");
  expect(modelQuotaLabel("failed: Gmail API quota exceeded")).toBeUndefined();
  expect(modelQuotaLabel("stopped: daily token budget reached")).toBeUndefined();
});

import type { Bubble, SetupTarget } from "@egg/schema";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { getState, go, setState } from "../src/state.ts";
import { BubbleContent } from "../src/stage/BubbleContent.tsx";
import { chatTranscript } from "../src/stage/chat-transcript.ts";
import { SetupButton } from "../src/views/SetupGuide.tsx";
import { openSetup } from "../src/views/open-setup.ts";

it("keeps a spoken setup offer actionable in the transcript and opens the requested App search", () => {
  const target: SetupTarget = { kind: "app", name: "Linear" };
  const bubble: Bubble = { id: "b", who: "hatchling", text: "Connect Linear?", at: "", voiceTurn: "voice", setupGuide: { target, steps: ["Select Linear and choose Connect."] } };
  const user: Bubble = { id: "u", who: "user", text: "Check my assigned issues", at: "", voiceTurn: "voice", spokenReply: { text: "Connect Linear?", kind: "answer" } };
  expect(chatTranscript([user, bubble], "h_first").at(-1)).toBe(bubble);
  const html = renderToStaticMarkup(createElement(BubbleContent, { bubble }));
  expect(html).toContain("Setup guide");
  expect(html).toContain("Select Linear and choose Connect.");
  expect(html).toContain("Open Apps");
  openSetup(target);
  expect(getState().nav).toMatchObject({ overlay: "apps", setupTarget: target });
  openSetup({ kind: "heartbeat" });
  expect(getState().nav).toMatchObject({ overlay: "settings", setupTarget: { kind: "heartbeat" } });
  go({ overlay: null });
  expect(getState().nav.setupTarget).toBeUndefined();
});

it("routes model setup to that computer or the selected provider’s key", () => {
  const { nav, cloudAuth } = getState();
  try {
    openSetup({ kind: "helper-model", hatchling: "h_notes", agent: "claude", access: "key" });
    expect(getState().nav).toMatchObject({ overlay: "settings", setupTarget: { kind: "model-key", provider: "anthropic" } });
    expect(getState().cloudAuth).toBe(cloudAuth);
    openSetup({ kind: "helper-model", hatchling: "h_prices", agent: "codex", access: "subscription" });
    expect(getState().nav).toMatchObject({ overlay: "hatchling", subject: "h_prices" });
    expect(getState().cloudAuth).toEqual({ hatchling: "h_prices", agent: "codex" });
  } finally { setState({ nav, cloudAuth }); }
});

it("takes a full computer alert to helper management with the original setup to retry", () => {
  const { nav } = getState();
  try {
    const target: SetupTarget = { kind: "computers", hatchling: "h_prices", retry: "card_prices" };
    expect(renderToStaticMarkup(createElement(SetupButton, { target }))).toContain("Manage helpers");
    openSetup(target);
    expect(getState().nav).toMatchObject({ overlay: "settings", setupTarget: target });
  } finally { setState({ nav }); }
});

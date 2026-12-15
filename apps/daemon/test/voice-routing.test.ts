import { expect, it, vi } from "vitest";
import { Services } from "../src/services.ts";
import { loadSettings } from "../src/config.ts";
import type { DriveOptions } from "../src/runs/driver.ts";
import { hostedTurn, spokenTurn } from "../src/voice/turn.ts";
import { newEgg } from "./fixture.ts";

const open = async () => {
  const driver = {
    name: "codex", available: async () => ({ ok: true, detail: "" }),
    drive: vi.fn(async (_o: DriveOptions) => ({ ok: true, text: "Done.", tokens: 10, session: null })),
  };
  const fetcher = vi.fn(async () => Response.json({ status: "completed", output: [{ content: [{ type: "output_text", text: '{"kind":"answer","text":"You are on Orders."}' }] }] }));
  const s = new Services(await newEgg(), { driver, settings: { ...loadSettings(), agent: "codex", ears: "local", speaks: true, models: { ...loadSettings().models, thinker: null } }, keys: {}, fetcher });
  return { s, driver, fetcher };
};

it("routes GPT-Live's delegated task before starting the thinker, without changing the voice", async () => {
  const { s, driver } = await open();
  const decision = Promise.withResolvers<any>();
  const router = vi.spyOn(s, "route").mockReturnValue(decision.promise);
  try {
    const receipt = await hostedTurn(s, { task: "Build the page", screen: "Visible: Orders" });
    expect(receipt.instruction).toContain("Stop silently");
    await vi.waitFor(() => expect(router).toHaveBeenCalledTimes(1));
    expect(driver.drive).not.toHaveBeenCalled();
    decision.resolve([{ type: "choice", name: "turn", choice: "some", confidence: 0.95 }]);
    await vi.waitFor(() => expect(driver.drive).toHaveBeenCalled(), { timeout: 10000 });
    expect(driver.drive.mock.calls[0]?.[0]).toMatchObject({ model: "gpt-6.1-terra", effort: "medium" });
    expect(driver.drive.mock.calls[0]?.[0].prompt).toContain("Visible: Orders");
    expect(s.stage.snapshot().bubbles.some(b => b.who === "user")).toBe(false);
  } finally { decision.resolve(null); await s.stop(); }
});

it("keeps a live Calendar check in the work stream and delivers its setup guide", async () => {
  const { s, driver } = await open();
  vi.spyOn(s, "route").mockResolvedValue(null);
  const drafts: (boolean | undefined)[] = [];
  s.egg.stream.subscribe(e => {
    if (e.type === "run" && e.event.type === "text_delta") drafts.push(e.hosted);
  });
  driver.drive.mockImplementationOnce(async o => {
    o.onEvent({ type: "text_delta", text: "I’ll check the connection." });
    await o.tools.find(t => t.name === "offer_setup")!.handler({ kind: "app", name: "Google Calendar" });
    return { ok: true, text: "The setup guide is ready.", tokens: 10, session: null };
  });
  try {
    await hostedTurn(s, { task: "How do I set up Google Calendar?" });
    await vi.waitFor(() => expect(s.stage.snapshot().bubbles.at(-1)?.text).toBe("The setup guide is ready."), { timeout: 10000 });
    expect(drafts).toEqual([true]);
    expect(driver.drive).toHaveBeenCalledTimes(1);
    expect(driver.drive.mock.calls[0]?.[0].prompt).toContain("check offer_setup");
    const bubbles = s.stage.snapshot().bubbles;
    expect(bubbles.filter(b => b.setupGuide)).toHaveLength(1);
    expect(bubbles.some(b => b.text.startsWith("I’ll check"))).toBe(false);
  } finally { await s.stop(); }
});

it("keeps local quick speech independent while routing the STT transcript once", async () => {
  const { s, driver } = await open();
  const decision = Promise.withResolvers<any>();
  const router = vi.spyOn(s, "route").mockReturnValue(decision.promise);
  s.keys.openai = "fixture-quick-voice-only";
  const turn = { id: crypto.randomUUID(), thread: s.stage.thread, page: "p_home", record: "", focus: "", receipt: "request-2" as const };
  try {
    const reply = await spokenTurn(s, turn, "Build the page", "h_first");
    expect(reply.line?.text).toBe("You are on Orders.");
    expect(router).toHaveBeenCalledTimes(1);
    expect(driver.drive).not.toHaveBeenCalled();
    expect(await spokenTurn(s, turn, "Build the page")).toEqual({ line: null });
    expect(router).toHaveBeenCalledTimes(1);
    decision.resolve([{ type: "choice", name: "turn", choice: "think", confidence: 0.95 }]);
    await vi.waitFor(() => expect(driver.drive).toHaveBeenCalled(), { timeout: 10000 });
    expect(driver.drive.mock.calls[0]?.[0]).toMatchObject({ model: "gpt-6.2-sol", effort: "high" });
    expect(s.stage.snapshot().bubbles.filter(b => b.who === "user" && b.voiceTurn === turn.id)).toHaveLength(1);
  } finally { decision.resolve(null); await s.stop(); }
});

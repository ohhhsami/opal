import { describe, expect, it } from "vitest";
import { connectEars, type EarsEvent, type EarsHandlers } from "../src/ears.ts";

const frame = (n = 512, v = 0.1) => new Float32Array(n).fill(v);
const settle = () => new Promise((r) => setTimeout(r, 0));

async function setup(heard: (string | Error)[], world = { replying: false, shown: "" }, start = async () => {}) {
  const events: EarsEvent[] = [];
  let h!: EarsHandlers;
  let now = 0;
  let tick = () => {};
  const calls = { start: 0, pause: 0, destroy: 0 };
  const session = await connectEars(
    { replying: () => world.replying, shown: () => world.shown, onEvent: (e) => events.push(e) },
    {
      detector: async (handlers) => { h = handlers; return { start: async () => { calls.start++; await start(); }, pause: async () => { calls.pause++; }, destroy: async () => { calls.destroy++; } }; },
      transcribe: async () => { const next = heard.shift(); if (next instanceof Error) throw next; return next ?? ""; },
      now: () => now,
      every: (_ms, fn) => { tick = fn; return () => { tick = () => {}; }; },
    },
  );
  return { session, events, h: () => h, at: (t: number) => { now = t; }, tick: () => tick(), calls, world };
}

describe("local ears", () => {
  it("sends a turn after the pause", async () => {
    const e = await setup(["Show me this week."]);
    expect(e.events.filter((x) => x.type === "status").map((x) => (x as { status: string }).status)).toEqual(["connecting", "live"]);
    e.h().onSpeechStart();
    e.at(1000);
    e.h().onSpeechEnd(frame(16000));
    await settle();
    e.at(1800);
    e.tick();
    expect(e.events).toContainEqual({ type: "turn", text: "Show me this week." });
    expect(e.events.filter((x) => x.type === "listening")).toEqual([{ type: "listening", on: true }, { type: "listening", on: false }]);
  });

  it("holds a reply from the words heard so far, then sends them with the mark", async () => {
    const e = await setup(["no not like that", "No, not like that. Weekly."], { replying: true, shown: "I will add a daily" });
    e.h().onSpeechStart();
    for (let i = 0; i < 40; i++) e.h().onFrame(frame());
    e.at(1000);
    e.h().onFrame(frame());
    await settle();
    expect(e.events).toContainEqual({ type: "hold", mark: "I will add a daily" });
    e.at(2000);
    e.h().onSpeechEnd(frame(32000));
    await settle();
    e.at(2800);
    e.tick();
    expect(e.events).toContainEqual({ type: "turn", text: "No, not like that. Weekly.", heard: "I will add a daily" });
  });

  it("reports a failed final transcription and leaves genuine silence alone", async () => {
    const e = await setup(["", new Error("inference failed")]);
    for (const failed of [false, true]) {
      e.h().onSpeechStart();
      e.h().onSpeechEnd(frame(16000));
      await settle();
      expect(e.events.some(x => x.type === "error" && x.fatal)).toBe(failed);
    }
    await e.session.close();
  });

  it("reports when the device cannot be reopened after mute", async () => {
    let missing = false;
    const e = await setup([], undefined, async () => { if (missing) throw new Error("device gone"); });
    e.session.setMuted(true);
    await settle();
    missing = true;
    e.session.setMuted(false);
    await settle();
    expect(e.events.at(-1)).toMatchObject({ type: "error", fatal: true });
    await e.session.close();
  });

  it("stops hearing when muted and lets go of a held reply", async () => {
    const e = await setup(["one two three four"], { replying: true, shown: "x" });
    e.h().onSpeechStart();
    for (let i = 0; i < 40; i++) e.h().onFrame(frame());
    e.at(1000);
    e.h().onFrame(frame());
    await settle();
    e.session.setMuted(true);
    await settle();
    expect(e.calls.pause).toBe(1);
    expect(e.events.at(-1)).toEqual({ type: "release" });
    e.h().onSpeechStart();
    expect(e.events.at(-1)).toEqual({ type: "release" });
    e.session.setMuted(false);
    await settle();
    expect(e.calls.start).toBe(2);
    await e.session.close();
    expect(e.calls.destroy).toBe(1);
  });
});

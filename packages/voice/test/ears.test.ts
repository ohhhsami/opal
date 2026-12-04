import { describe, expect, it } from "vitest";
import { connectEars, type EarsEvent, type EarsHandlers } from "../src/ears.ts";

const frame = (n = 512, v = 0.1) => new Float32Array(n).fill(v);
const settle = () => new Promise((r) => setTimeout(r, 0));

async function setup(heard: (string | null | Error | Promise<string>)[], world = { replying: false, shown: "" }, start = async () => {}) {
  const events: EarsEvent[] = [];
  let h!: EarsHandlers;
  let now = 0;
  let tick = () => {};
  const calls = { start: 0, pause: 0, destroy: 0 };
  const session = await connectEars(
    { replying: () => world.replying, shown: () => world.shown, onEvent: (e) => events.push(e) },
    {
      detector: async (handlers) => { h = handlers; return { start: async () => { calls.start++; await start(); }, pause: async () => { calls.pause++; }, destroy: async () => { calls.destroy++; } }; },
      transcribe: async () => { const next = heard.shift(); if (next instanceof Error) throw next; return next === undefined ? "" : next; },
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

  it("reports when detected speech produces no words, and stays quiet for filtered echo", async () => {
    const e = await setup([null, ""]);
    for (const expected of [0, 1]) {
      e.h().onSpeechStart();
      e.h().onSpeechEnd(frame(16000));
      await settle();
      expect(e.events.filter(x => x.type === "error")).toHaveLength(expected);
    }
    expect(e.events.at(-1)).toMatchObject({ type: "error", message: expect.stringContaining("couldn’t make out") });
    await e.session.close();
  });

  it("reports a failed final transcription", async () => {
    const e = await setup(["", new Error("inference failed")]);
    for (const failed of [false, true]) {
      e.h().onSpeechStart();
      e.h().onSpeechEnd(frame(16000));
      await settle();
      expect(e.events.some(x => x.type === "error" && x.fatal)).toBe(failed);
    }
    await e.session.close();
  });

  it("warns once when frames stop, clears on quiet frames and respects mute and wake", async () => {
    const e = await setup([]);
    const advance = (t: number, audio = false) => {
      e.at(t);
      if (audio) e.h().onFrame(frame(512, 0));
      e.tick();
    };
    advance(4500);
    advance(5000);
    advance(5200);
    expect(e.events.filter(x => x.type === "warning")).toEqual([{ type: "warning", message: "No audio from the microphone" }]);
    advance(5400, true);
    expect(e.events.at(-1)).toEqual({ type: "warning", message: null });
    advance(9000, true);
    advance(13000, true);
    advance(30000); // The tab itself was suspended.
    e.session.setMuted(true);
    advance(34000);
    advance(36500);
    e.session.setMuted(false);
    advance(39500, true);
    expect(e.events.filter(x => x.type === "warning")).toHaveLength(2);
    await e.session.close();
  });

  it("keeps delayed speech and removes its warning when the transcript arrives", async () => {
    const words = Promise.withResolvers<string>();
    const e = await setup([words.promise]);
    e.h().onSpeechStart();
    e.h().onSpeechEnd(frame(16000));
    for (const t of [3000, 6200]) {
      e.at(t);
      e.h().onFrame(frame(512, 0));
      e.tick();
    }
    expect(e.events.at(-1)).toEqual({ type: "warning", message: "Still transcribing…" });
    words.resolve("Show the calendar");
    await settle();
    e.tick();
    expect(e.events).toContainEqual({ type: "warning", message: null });
    expect(e.events.at(-1)).toEqual({ type: "turn", text: "Show the calendar" });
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

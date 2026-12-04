import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openMouth } from "../src/stage/mouth.ts";

vi.mock("@egg/voice", () => ({
  tuneAnalyser: () => {},
  toneChain: () => ({ input: {}, output: { connect() {} }, close() {} }),
}));

let reply: (data: Record<string, unknown>) => void;
let crash: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", class {
    onmessage!: (event: { data: unknown }) => void;
    onerror!: () => void;
    postMessage(msg: { id: number; type: string }) {
      reply = data => this.onmessage({ data: { ...data, id: msg.id } });
      crash = () => this.onerror();
      if (msg.type === "load") reply({ ok: true });
    }
    terminate() {}
  });
  vi.stubGlobal("AudioContext", class {
    state = "running";
    createAnalyser() { return { connect() {}, fftSize: 16, frequencyBinCount: 8 }; }
    createBuffer() { return { copyToChannel() {} }; }
    createBufferSource() { return { connect() {}, start() {}, stop() {} }; }
    async resume() {}
    async close() {}
  });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it("reports delayed synthesis, then clears it when the reply starts playing", async () => {
  const warn = vi.fn(), started = vi.fn();
  const mouth = await openMouth("model", "voice", vi.fn(), warn, new AbortController().signal);
  mouth.say("Hello", started);
  await vi.advanceTimersByTimeAsync(6200);
  expect(warn).toHaveBeenLastCalledWith("Still preparing reply audio…");
  expect(started).not.toHaveBeenCalled();
  reply({ audio: new Float32Array(20) });
  await vi.advanceTimersByTimeAsync(0);
  expect(started).toHaveBeenCalledOnce();
  expect(warn).toHaveBeenLastCalledWith(null);
  mouth.close();
});

it("reports an empty result and a stopped worker without marking either reply as heard", async () => {
  const warn = vi.fn(), started = vi.fn();
  const mouth = await openMouth("model", "voice", vi.fn(), warn, new AbortController().signal);
  mouth.say("First reply", started);
  await vi.advanceTimersByTimeAsync(0);
  reply({});
  await vi.advanceTimersByTimeAsync(0);
  expect(warn).toHaveBeenLastCalledWith("Couldn’t generate reply audio");
  mouth.say("Next reply", started);
  await vi.advanceTimersByTimeAsync(0);
  crash();
  await vi.advanceTimersByTimeAsync(0);
  expect(warn).toHaveBeenLastCalledWith("The speaking model stopped");
  expect(started).not.toHaveBeenCalled();
  mouth.close();
});

import { voiceCueId } from "@egg/schema";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { closeSpeechModels, speechModel } from "../src/stage/speech-models.ts";
import { openMouth } from "../src/stage/mouth.ts";

vi.mock("@egg/voice", () => ({
  tuneAnalyser: () => {},
  toneChain: () => ({ input: {}, output: { connect() {} }, close() {} }),
}));

const sources: {start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: (() => void) | null}[] = [];
let reply: (data: Record<string, unknown>) => void;
let crash: () => void;
beforeEach(() => {
  sources.length = 0;
  vi.useFakeTimers();
  vi.stubGlobal("fetch", async () => ({ arrayBuffer: async () => new ArrayBuffer(8) }));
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
    async decodeAudioData() { return {}; }
    createBufferSource() {
      const node = { connect() {}, disconnect() {}, start: vi.fn(), stop: vi.fn(), onended: null };
      sources.push(node);
      return node;
    }
    async resume() {}
    async close() {}
  });
});
afterEach(() => { closeSpeechModels(); vi.useRealTimers(); vi.unstubAllGlobals(); });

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

it("plays both receipts to their natural end before their answers, including after cancelling stale synthesis", async () => {
  const mouth = await openMouth("model", "voice", vi.fn(), vi.fn(), new AbortController().signal);
  const ready = vi.fn(), heard = vi.fn();
  const tick = () => vi.advanceTimersByTimeAsync(0);
  try {
    await tick();
    for (let turn = 0; turn < 2; turn++) {
      expect(mouth.cue(voiceCueId("neutral", 0))).toBe(true);
      const clip = sources.at(-1)!;
      if (turn === 1) { reply({ audio: new Float32Array(20) }); await tick(); }
      mouth.say("Answer " + turn, heard, ready);
      await tick(); reply({ audio: new Float32Array(20) }); await tick();
      expect(ready).toHaveBeenCalledTimes(turn + 1);
      expect(heard).toHaveBeenCalledTimes(turn);
      expect(clip.stop).not.toHaveBeenCalled();
      clip.onended!();
      expect(heard).toHaveBeenCalledTimes(turn + 1);
      sources.at(-1)!.onended!();
      if (turn === 0) {
        mouth.say("Left over from the first question"); await tick();
        mouth.stop();
        expect(mouth.busy()).toBe(false);
      }
    }
  } finally { mouth.close(); }
});

it("reuses warm synthesis after End voice without playing a late reply in the new session", async () => {
  const warm = speechModel("speak", "model", "voice");
  await warm.loaded;
  const open = () => openMouth("model", "voice", vi.fn(), vi.fn(), new AbortController().signal);
  const first = await open();
  first.say("Old reply");
  await vi.advanceTimersByTimeAsync(0);
  const old = reply;
  first.close();
  const second = await open();
  second.say("New reply");
  await vi.advanceTimersByTimeAsync(0);
  expect(speechModel("speak", "model", "voice")).toBe(warm);
  old({ audio: new Float32Array(20) });
  await vi.advanceTimersByTimeAsync(0);
  expect(sources).toHaveLength(0);
  reply({ audio: new Float32Array(20) });
  await vi.advanceTimersByTimeAsync(0);
  expect(second.said()).toBe("New reply");
  second.close();
});

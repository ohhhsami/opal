import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openEars } from "../src/stage/ears.ts";
import { closeSpeechModels, speechModel } from "../src/stage/speech-models.ts";
import { keepSpeechWarm } from "../src/stage/warm-voice.ts";

const getStream = vi.fn(async () => ({ getAudioTracks: () => [] }));
const detector = vi.fn(async (options: any) => ({
  start: options.getStream, pause: vi.fn(async () => {}), destroy: vi.fn(async () => {}),
}));
vi.mock("@ricky0123/vad-web", () => ({
  getDefaultRealTimeVADOptions: () => ({ getStream }),
  MicVAD: { new: (options: unknown) => detector(options) },
}));

const workers: Model[] = [];
class Model {
  onmessage!: (event: { data: unknown }) => void;
  onerror!: () => void;
  postMessage = vi.fn();
  terminate = vi.fn();
  constructor() { workers.push(this); }
  load() { this.onmessage({ data: { id: 1, ok: true } }); }
}
const options = { onEvent: vi.fn(), replying: () => false, shown: () => "" };
let stop: () => void;
beforeEach(async () => {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", Model);
  vi.stubGlobal("__EARS_BASE__", "/ears/");
  workers.length = 0;
  vi.clearAllMocks();
  stop = keepSpeechWarm("words", "speech", "chosen");
  await vi.dynamicImportSettled();
});
afterEach(() => { stop(); closeSpeechModels(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("loads both models and Silero before unmute, with neither microphone nor playback", async () => {
  expect(detector).toHaveBeenCalledWith(expect.objectContaining({ startOnLoad: false }));
  expect(workers).toHaveLength(2);
  expect(workers[0].postMessage.mock.calls[0][0]).toMatchObject({ type: "load", model: "words" });
  expect(workers[1].postMessage.mock.calls[0][0]).toMatchObject({ type: "load", model: "speech", voice: "chosen" });
  for (const worker of workers) worker.load();
  await vi.advanceTimersByTimeAsync(6 * 60_000);
  expect(getStream).not.toHaveBeenCalled();
  for (let n = 1; n <= 2; n++) {
    const mic = await openEars(options, "words");
    expect(getStream).toHaveBeenCalledTimes(n);
    await mic.close();
  }
  expect(workers).toHaveLength(2);
  for (const worker of workers) {
    expect(worker.postMessage).toHaveBeenCalledTimes(1);
    expect(worker.terminate).not.toHaveBeenCalled();
  }
});

it("shares load progress and never opens an abandoned microphone after a delayed download", async () => {
  const stop = new AbortController();
  const progress = vi.fn();
  workers[0].onmessage({ data: { type: "progress", share: 0.5 } });
  const opening = openEars(options, "words", undefined, progress, stop.signal);
  expect(progress).toHaveBeenCalledWith(0.5);
  stop.abort();
  workers[0].load();
  await expect(opening).rejects.toThrow();
  expect(getStream).not.toHaveBeenCalled();
  const session = await openEars(options, "words");
  await session.close();
  expect(getStream).toHaveBeenCalledTimes(1);
  expect(workers).toHaveLength(2);
});

it("retries only a broken model and ignores replies from the old one", async () => {
  workers[0].load();
  workers[1].onerror();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(workers[1].terminate).toHaveBeenCalledOnce();
  expect(workers).toHaveLength(3);
  workers[1].load();
  workers[2].load();
  expect(await speechModel("speak", "speech", "chosen").loaded).toMatchObject({ ok: true });
  expect(getStream).not.toHaveBeenCalled();
});

it("keeps the transcriber when the voice changes", () => {
  stop();
  stop = keepSpeechWarm("words", "speech", "different");
  expect(workers).toHaveLength(3);
  expect(workers[0].terminate).not.toHaveBeenCalled();
  expect(workers[1].terminate).toHaveBeenCalledOnce();
});

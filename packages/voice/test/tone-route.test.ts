import { afterEach, describe, expect, it } from "vitest";
import { routeRemote, setVoiceTone } from "../src/tone.ts";

/** Just enough of Web Audio to see what is connected to what. */
function fakeAudio() {
  const edges = new Set<string>();
  let n = 0;
  const param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const node = (kind: string): Record<string, unknown> => {
    const id = `${kind}#${++n}`;
    const self: Record<string, unknown> = new Proxy({ id, oversample: "none", curve: null, type: "" } as Record<string, unknown>, {
      get(t, k: string) {
        if (k === "connect") return (to: { id: string }) => { edges.add(`${id}>${to.id}`); return to; };
        if (k === "disconnect") return (to?: { id: string }) => { for (const e of [...edges]) if (e.startsWith(`${id}>`) && (!to || e === `${id}>${to.id}`)) edges.delete(e); };
        if (k in t) return t[k];
        return (t[k] = param());
      },
      set(t, k: string, v) { t[k] = v; return true; },
    });
    return self;
  };
  const make = (kind: string) => () => node(kind);
  class Context {
    currentTime = 0;
    sampleRate = 48_000;
    destination = node("destination");
    audioWorklet = { addModule: () => new Promise<void>(() => undefined) };
    createGain = make("gain");
    createWaveShaper = make("shaper");
    createBiquadFilter = make("filter");
    createDelay = make("delay");
    createDynamicsCompressor = make("limiter");
    createMediaStreamSource = make("source");
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  }
  const spoken: unknown[] = [];
  const deps = { AudioContext: Context as unknown as new () => AudioContext, speak: (_c: AudioContext, from: AudioNode) => { spoken.push(from); return { close() {} }; } };
  const fromSource = () => [...edges].filter((e) => e.startsWith("source#"));
  return { deps, spoken, fromSource };
}

afterEach(() => setVoiceTone("plain"));

describe("GPT-Live's voice tone", () => {
  it("plays from the element alone while plain", () => {
    const audio = fakeAudio();
    const element = { muted: false } as HTMLAudioElement;
    routeRemote({} as MediaStream, element, audio.deps);
    expect(element.muted).toBe(false);
    expect(audio.spoken).toHaveLength(0);
  });

  it("is never heard twice after a toned helper gives the floor back", () => {
    const audio = fakeAudio();
    const element = { muted: false } as HTMLAudioElement;
    routeRemote({} as MediaStream, element, audio.deps);
    setVoiceTone("cute");
    expect(element.muted).toBe(true);
    expect(audio.fromSource()).toHaveLength(1);
    setVoiceTone("plain");
    expect(element.muted).toBe(false);
    expect(audio.fromSource()).toHaveLength(0);
    setVoiceTone("robot");
    expect(element.muted).toBe(true);
    expect(audio.fromSource()).toHaveLength(1);
    expect(audio.spoken).toHaveLength(1);
  });
});

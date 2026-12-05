import { expect, it, vi } from "vitest";

vi.mock("../src/runtime.tsx", () => ({ ask: vi.fn() }));
vi.mock("../src/stage/tools.ts", () => ({ runTool: vi.fn() }));
vi.mock("../src/stage/ears.ts", () => ({ openEars: vi.fn() }));
vi.mock("@egg/voice", async (load) => ({ ...await load<typeof import("@egg/voice")>(), connectGptLive: vi.fn() }));

it.each(["local", "live"] as const)("starts %s voice muted on first launch and reload", async (engine) => {
  const saved = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
    removeItem: (key: string) => saved.delete(key),
  });
  vi.stubGlobal("addEventListener", vi.fn());
  vi.stubGlobal("BroadcastChannel", undefined);
  const launch = async () => {
    vi.resetModules();
    const { setState } = await import("../src/state.ts");
    const { openEars } = await import("../src/stage/ears.ts");
    const { connectGptLive } = await import("@egg/voice");
    const voice = await import("../src/stage/voice.ts");
    setState({ voice: true, ears: engine });
    vi.mocked(openEars).mockClear();
    vi.mocked(connectGptLive).mockClear();
    voice.autoVoice();
    return { ...voice, openEars, connectGptLive };
  };
  try {
    const first = await launch();
    expect(first.voiceNow()).toMatchObject({ status: "ready", muted: true });
    first.voiceChanged();
    expect(first.openEars).not.toHaveBeenCalled();
    expect(first.connectGptLive).not.toHaveBeenCalled();
    const connect = engine === "local" ? first.openEars : first.connectGptLive;
    // Hold the connection open while the next page loads.
    vi.mocked(connect).mockImplementation(() => new Promise<never>(() => {}));
    first.setMuted(false);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(first.voiceNow()).toMatchObject({ status: "connecting", muted: false });

    const again = await launch();
    expect(again.voiceNow()).toMatchObject({ status: "ready", muted: true });
    expect(again.openEars).not.toHaveBeenCalled();
    expect(again.connectGptLive).not.toHaveBeenCalled();
    again.endVoice();
    const ended = await launch();
    expect(ended.voiceNow().status).toBe("off");
  } finally { vi.unstubAllGlobals(); }
});

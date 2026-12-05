import { afterEach, expect, it, vi } from "vitest";
import { init } from "../../cloud/world/net.ts";
import type { Ctx } from "../../cloud/world/ctx.ts";

vi.mock("../../cloud/world/api.ts", () => ({ socketUrl: () => "ws://localhost", inEgg: false, token: null }));
vi.mock("../../cloud/world/own/api.ts", () => ({ getEntry: vi.fn() }));

afterEach(() => vi.unstubAllGlobals());

it("reports the built world's arrival position before a person can start a share", () => {
  const sent: string[] = [];
  let socket: EventTarget | undefined;
  class TestSocket extends EventTarget {
    static OPEN = 1;
    readyState = 1;
    constructor() { super(); socket = this; }
    send(message: string) { sent.push(message); }
  }
  vi.stubGlobal("WebSocket", TestSocket);
  vi.stubGlobal("addEventListener", vi.fn());
  vi.stubGlobal("document", { addEventListener: vi.fn() });
  vi.stubGlobal("setInterval", vi.fn());
  const events = new Map<string, () => void>();
  const pos = { x: 0, y: 40, z: 120 };
  const ctx = { own: "room", use: {}, me: { pos, yaw: 0 }, frame: vi.fn(), emit: vi.fn(),
    on: (event: string, fn: () => void) => events.set(event, fn) };
  init(ctx as unknown as Ctx);
  expect(socket).toBeUndefined();
  Object.assign(pos, { y: 7, z: 14 });
  events.get("meta")!();
  socket!.dispatchEvent(new Event("open"));
  expect(JSON.parse(sent[0]!)).toMatchObject({ type: "here", y: 7, z: 14 });
});

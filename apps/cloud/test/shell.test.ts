import { afterEach, describe, expect, it, vi } from "vitest";
import { join, resizeFrom, sessionFrom } from "../src/machine/shell.ts";
import { SIGN_IN, thinksWith } from "../src/machine/sign-in.ts";
import { directModelPath, modelProxy, ownSignIn, STAND_IN } from "../src/net/model.ts";
import { mayReach, SIGN_IN_HOSTS } from "../src/net/policy.ts";

const bytes = (text: string) => new TextEncoder().encode(text);
const text = (data: unknown) => new TextDecoder().decode(data as Uint8Array);
const query = (q: string) => new URLSearchParams(q);

describe("what a terminal may run", () => {
  it("is a shell unless it asks for a sign-in, at a sane size", () => {
    expect(sessionFrom(query(""))).toEqual({ kind: "shell", agent: null, command: ["bash", "--rcfile", "/opt/egg/bin/egg-shellrc", "-i"], cols: 80, rows: 24 });
    expect(sessionFrom(query("cols=132&rows=40"))).toMatchObject({ cols: 132, rows: 40 });
    expect(sessionFrom(query("cols=999999&rows=-3"))).toMatchObject({ cols: 400, rows: 5 });
  });
  it("runs only the fixed sign-in and sign-out commands, never one from the page", () => {
    expect(sessionFrom(query("do=sign-in&agent=claude"))?.command).toEqual(SIGN_IN.claude.in);
    expect(sessionFrom(query("do=sign-out&agent=codex"))?.command).toEqual(SIGN_IN.codex.out);
    expect(sessionFrom(query("do=sign-in&agent=rm"))).toBeNull();
    expect(sessionFrom(query("do=sign-in"))).toBeNull();
    expect(sessionFrom(query("do=bash%20-c%20evil"))).toBeNull();
    expect(sessionFrom(query("command=rm"))?.command[0]).toBe("bash");
  });
  it("reads a resize and ignores any other text", () => {
    expect(resizeFrom('{"type":"resize","cols":100,"rows":30}')).toEqual({ cols: 100, rows: 30 });
    expect(resizeFrom('{"type":"run","command":"x"}')).toBeNull();
    expect(resizeFrom("not json")).toBeNull();
  });
});

/** A socket and a program, as far as joining them goes. */
function pair() {
  const listeners: Record<string, ((event: never) => void)[]> = {};
  const sent: unknown[] = [];
  const socket = {
    send: (data: unknown) => void sent.push(data),
    close: vi.fn(),
    addEventListener: (type: string, fn: (event: never) => void) => void (listeners[type] ??= []).push(fn),
  };
  const fire = (type: string, event: unknown = {}) => listeners[type]?.forEach((fn) => fn(event as never));
  const typed: string[] = [];
  let out!: ReadableStreamDefaultController<Uint8Array>;
  let exit!: (code: number) => void;
  const program = {
    stdin: new WritableStream<Uint8Array>({ write: (chunk) => void typed.push(text(chunk)) }),
    stdout: new ReadableStream<Uint8Array>({ start: (c) => void (out = c) }),
    exitCode: new Promise<number>((r) => (exit = r)),
    kill: vi.fn(),
    resize: vi.fn(),
  };
  return { socket, fire, sent, typed, program, out: () => out, exit: (code: number) => exit(code) };
}
const settle = () => new Promise((r) => setTimeout(r, 5));

describe("a terminal joined to its program", () => {
  it("carries keys in, output out, and a resize to the program", async () => {
    const t = pair();
    const touched = vi.fn();
    join(t.socket as never, t.program as never, touched, () => undefined);
    t.fire("message", { data: bytes("ls\r").buffer });
    t.fire("message", { data: '{"type":"resize","cols":120,"rows":33}' });
    t.out().enqueue(bytes("file.txt\r\n"));
    await settle();
    expect(t.typed).toEqual(["ls\r"]);
    expect(t.program.resize).toHaveBeenCalledWith(120, 33);
    expect(text(t.sent[0])).toBe("file.txt\r\n");
    expect(touched).toHaveBeenCalledTimes(2);
  });
  it("says how the program ended, then closes, and reports the end once", async () => {
    const t = pair();
    const ended = vi.fn();
    join(t.socket as never, t.program as never, () => undefined, ended);
    t.out().close();
    t.exit(0);
    await settle();
    expect(t.sent.at(-1)).toBe('{"type":"exit","code":0}');
    expect(t.socket.close).toHaveBeenCalled();
    t.fire("close");
    expect(ended).toHaveBeenCalledTimes(1);
    expect(t.program.kill).not.toHaveBeenCalled();
  });
  it("hangs up the program when the page goes away", () => {
    const t = pair();
    const ended = vi.fn();
    join(t.socket as never, t.program as never, () => undefined, ended);
    t.fire("close");
    expect(t.program.kill).toHaveBeenCalledWith(1);
    expect(ended).toHaveBeenCalledTimes(1);
  });
});

describe("what a machine thinks with", () => {
  it("uses a sign-in before a key, and the chosen agent first within each", () => {
    expect(thinksWith("claude", ["claude"], ["openai"])).toEqual({ agent: "claude", by: "sign-in" });
    expect(thinksWith("codex", ["claude"], ["openai"])).toEqual({ agent: "claude", by: "sign-in" });
    expect(thinksWith("codex", ["claude", "codex"], [])).toEqual({ agent: "codex", by: "sign-in" });
    expect(thinksWith("claude", [], ["openai"])).toEqual({ agent: "codex", by: "key" });
    expect(thinksWith("claude", [], ["openai", "anthropic"])).toEqual({ agent: "claude", by: "key" });
    expect(thinksWith("claude", [], [])).toEqual({ agent: "claude", by: "nothing" });
  });
  it("uses the one subscription token for any machine that has no sign-in of its own", () => {
    // No agent chosen in settings: a subscription comes before a key, whoever's key it is.
    expect(thinksWith(null, [], ["openai", "claude-token"])).toEqual({ agent: "claude", by: "token" });
    expect(thinksWith(null, [], ["anthropic", "claude-token"])).toEqual({ agent: "claude", by: "token" });
    expect(thinksWith(null, [], ["openai"])).toEqual({ agent: "codex", by: "key" });
    // The owner's choice is kept when it can be: OpenAI by key, though Claude has a subscription.
    expect(thinksWith("codex", [], ["openai", "claude-token"])).toEqual({ agent: "codex", by: "key" });
    expect(thinksWith("codex", [], ["claude-token"])).toEqual({ agent: "claude", by: "token" });
    // A sign-in made on this machine still comes first.
    expect(thinksWith("claude", ["codex"], ["claude-token"])).toEqual({ agent: "codex", by: "sign-in" });
    expect(thinksWith(null, [], [])).toEqual({ agent: "claude", by: "nothing" });
  });
  it("lets every machine reach the sign-in hosts, even one kept off the internet", () => {
    for (const host of ["platform.claude.com", "auth.openai.com"]) expect(mayReach(host, false, SIGN_IN_HOSTS).allow).toBe(true);
    expect(mayReach("example.com", false, SIGN_IN_HOSTS).allow).toBe(false);
  });
});

describe("model calls from a signed-in machine", () => {
  afterEach(() => { vi.unstubAllGlobals(); held = { openai: "sk-from-settings" }; });
  let held: Record<string, string> = { openai: "sk-from-settings" };
  const env = { MODEL_BASE_URL: "https://api.anthropic.com", HUB: { getByName: () => ({ modelKey: async (p: string) => held[p] ?? null }) } } as unknown as Env;
  const agent = { modelGate: async () => ({ ok: true }), spend: vi.fn(async () => undefined) } as never;
  const upstream = () => {
    const seen: { url: string; headers: Headers }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: { headers: Headers }) => {
      seen.push({ url, headers: init.headers });
      return new Response('{"usage":{"input_tokens":3,"output_tokens":4}}', { headers: { "content-type": "application/json" } });
    });
    return seen;
  };
  const post = (headers: Record<string, string>) => new Request("http://egg.internal/x", { method: "POST", headers, body: "{}" });

  it("tells a sign-in from the stand-in key", () => {
    expect(ownSignIn(new Headers({ authorization: `Bearer ${STAND_IN}` }))).toBeNull();
    expect(ownSignIn(new Headers({ "x-api-key": STAND_IN }))).toBeNull();
    expect(ownSignIn(new Headers({ authorization: "Bearer sk-ant-oat01-abc" }))).toBe("sk-ant-oat01-abc");
  });
  it("passes the machine's own sign-in on untouched, with what the provider needs beside it", async () => {
    const seen = upstream();
    const res = await modelProxy(post({ authorization: "Bearer own-sign-in", "anthropic-beta": "oauth-x", "x-api-key": STAND_IN }), "/anthropic/v1/messages", "", agent, env);
    expect(res.status).toBe(200);
    expect(seen[0]!.url).toBe("https://api.anthropic.com/v1/messages");
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer own-sign-in");
    expect(seen[0]!.headers.get("anthropic-beta")).toBe("oauth-x");
    expect(seen[0]!.headers.get("x-api-key")).toBeNull();
    expect((agent as { spend: ReturnType<typeof vi.fn> }).spend).toHaveBeenCalledWith(7);
  });
  it("adds the key from settings when the machine holds only the stand-in", async () => {
    const seen = upstream();
    await modelProxy(post({ authorization: `Bearer ${STAND_IN}` }), "/openai/v1/responses", "", agent, env);
    expect(seen[0]!.url).toBe("https://api.openai.com/v1/responses");
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer sk-from-settings");
  });
  it("sends a ChatGPT sign-in to ChatGPT, and refuses that door without one", async () => {
    const seen = upstream();
    await modelProxy(post({ authorization: "Bearer chatgpt-token", "chatgpt-account-id": "acc" }), "/chatgpt/responses", "", agent, env);
    expect(seen[0]!.url).toBe("https://chatgpt.com/backend-api/codex/responses");
    expect(seen[0]!.headers.get("chatgpt-account-id")).toBe("acc");
    expect((await modelProxy(post({ authorization: `Bearer ${STAND_IN}` }), "/chatgpt/responses", "", agent, env)).status).toBe(400);
    expect(seen).toHaveLength(1);
  });
  it("gives Claude Code the owner's subscription token in place of the stand-in it holds", async () => {
    held["claude-token"] = "sk-ant-oat01-the-real-one";
    const seen = upstream();
    // What Claude Code 2.1.331 sends when it is started with a stand-in token: a bearer, its OAuth capability, no key.
    const res = await modelProxy(post({ authorization: `Bearer ${STAND_IN}`, "anthropic-beta": "claude-code-20250219,oauth-2025-04-20" }), "/anthropic/v1/messages", "?beta=true", agent, env);
    expect(res.status).toBe(200);
    expect(seen[0]!.url).toBe("https://api.anthropic.com/v1/messages?beta=true");
    expect(seen[0]!.headers.get("authorization")).toBe("Bearer sk-ant-oat01-the-real-one");
    expect(seen[0]!.headers.get("anthropic-beta")).toBe("claude-code-20250219,oauth-2025-04-20");
    expect(seen[0]!.headers.get("x-api-key")).toBeNull();
  });
  it("refuses when Claude Code asks for a token that Egg does not hold, and never sends the stand-in on", async () => {
    const seen = upstream();
    const res = await modelProxy(post({ authorization: `Bearer ${STAND_IN}` }), "/anthropic/v1/messages", "", agent, env);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("subscription token");
    expect(seen).toHaveLength(0);
  });
  it("says so when there is neither a key nor a sign-in", async () => {
    upstream();
    const res = await modelProxy(post({ "x-api-key": STAND_IN }), "/anthropic/v1/messages", "", agent, env);
    expect(res.status).toBe(400);
    expect(await res.text()).toContain("not signed in");
  });
  it("brings a call made straight to a provider back through the same door", () => {
    expect(directModelPath(new URL("https://api.anthropic.com/v1/messages"))).toBe("/anthropic/v1/messages");
    expect(directModelPath(new URL("https://chatgpt.com/backend-api/codex/responses"))).toBe("/chatgpt/responses");
    expect(directModelPath(new URL("https://chatgpt.com/backend-api/me"))).toBeNull();
    expect(directModelPath(new URL("https://example.com/v1/messages"))).toBeNull();
  });
});

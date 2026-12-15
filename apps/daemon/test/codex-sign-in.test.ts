import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { attachChatgptTerminal, bundledCodex, codexSignIn, forgetCodexSignIn, readStatus } from "../src/runs/codex-sign-in.ts";

const says = (text: string, code = 0) => ["/bin/sh", "-c", `echo "${text}"; exit ${code}`, "sh"];

describe("the ChatGPT subscription on this Mac", () => {
  const before = { home: process.env.CODEX_HOME, key: process.env.OPENAI_API_KEY, path: process.env.CODEX_PATH };
  afterEach(() => {
    forgetCodexSignIn();
    if (before.path === undefined) delete process.env.CODEX_PATH; else process.env.CODEX_PATH = before.path;
    if (before.home === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = before.home;
    if (before.key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = before.key;
  });

  it("reads what Codex says about its sign-in", () => {
    expect(readStatus(0, "Logged in using ChatGPT")).toBe("chatgpt");
    expect(readStatus(0, "Logged in using an API key - sk-proj-***")).toBe("key");
    expect(readStatus(0, "Use ChatGPT for subscriptions\nLogged in using an API key")).toBe("key");
    expect(readStatus(1, "Not logged in")).toBeNull();
  });

  it("asks the Codex that ships with Egg, and never about whoever runs the tests", async () => {
    delete process.env.CODEX_PATH;
    expect(bundledCodex()?.[1]).toMatch(/@openai\/codex\/bin\/codex\.js$/);
    process.env.CODEX_PATH = "/somewhere/codex";
    expect(bundledCodex()).toEqual(["/somewhere/codex"]);
    delete process.env.CODEX_PATH;
    delete process.env.CODEX_HOME;
    expect(await codexSignIn(says("Logged in using ChatGPT"))).toBeNull();
    // A home with nothing in it: the real program answers that nobody is signed in.
    process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "egg-codex-home-"));
    expect(await codexSignIn()).toBeNull();
  }, 20_000);

  it("keeps the answer for a while, and asks again once a sign-in terminal has ended", async () => {
    process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "egg-codex-home-"));
    expect(await codexSignIn(says("Logged in using ChatGPT"))).toBe("chatgpt");
    expect(await codexSignIn(says("Not logged in", 1))).toBe("chatgpt");
    forgetCodexSignIn();
    expect(await codexSignIn(says("Not logged in", 1))).toBeNull();
  });

  it("runs Codex's own login or logout on a terminal, without a key in its environment", async () => {
    process.env.OPENAI_API_KEY = "sk-test-not-passed-on";
    process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "egg-codex-home-"));
    const server = createServer((_req, res) => res.writeHead(404).end());
    const close = attachChatgptTerminal(server, () => ["/bin/sh", "-c", 'printf "codex %s key=[%s]" "$1" "$OPENAI_API_KEY"', "sh"]);
    const port = await new Promise<number>((resolve) => server.listen(0, "127.0.0.1", () => resolve((server.address() as AddressInfo).port)));
    const run = async (query: string) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/api/chatgpt/terminal${query}`, { origin: "http://localhost:5173" });
      let text = "";
      ws.on("message", (data, binary) => { if (binary) text += data.toString(); });
      await new Promise<void>((r) => ws.on("close", () => r()));
      return text;
    };
    expect(await codexSignIn(says("Logged in using ChatGPT"))).toBe("chatgpt");
    expect(await run("")).toContain("codex login key=[]");
    // The terminal ended, so what was known is asked again.
    expect(await codexSignIn(says("Not logged in", 1))).toBeNull();
    expect(await run("?do=out")).toContain("codex logout key=[]");
    close();
    server.close();
  });
});

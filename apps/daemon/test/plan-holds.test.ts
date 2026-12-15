import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { codexAccess, forgetCodexPlan, readAccount } from "../src/runs/codex-account.ts";
import { codexSignedOut, forgetCodexSignIn, saysSignedOut } from "../src/runs/codex-sign-in.ts";
import { saysSignedOut as claudeSaysSignedOut } from "../src/runs/claude-sign-in.ts";
import { failedLine } from "../src/runs/failed.ts";
import { heldLine, limitOf } from "../src/runs/limits.ts";

const now = new Date(2026, 11, 7, 10, 0);
const says = (text: string, code = 0) => ["/bin/sh", "-c", `echo "${text}"; exit ${code}`, "sh"];

/** A stand-in for Codex's app server that answers `account/read` with `account`. */
function appServer(account: unknown): string[] {
  const file = join(mkdtempSync(join(tmpdir(), "egg-app-server-")), "server.mjs");
  writeFileSync(file, `import { createInterface } from "node:readline";
createInterface({ input: process.stdin }).on("line", (line) => {
  const m = JSON.parse(line);
  if (m.method === "initialize") console.log(JSON.stringify({ id: m.id, result: {} }));
  if (m.method === "modelProvider/capabilities/read") console.log(JSON.stringify({ id: m.id, result: { imageGeneration: true } }));
  if (m.method === "experimentalFeature/list") console.log(JSON.stringify({ id: m.id, result: { data: [{name:"image_generation", enabled:true}] } }));
  if (m.method === "account/read") console.log(JSON.stringify({ id: m.id, result: { account: ${JSON.stringify(account)}, requiresOpenaiAuth: true } }));
});`);
  return [process.execPath, file];
}

describe("what a plan allows", () => {
  const before = { home: process.env.CODEX_HOME, key: process.env.OPENAI_API_KEY };
  afterEach(() => {
    forgetCodexSignIn();
    if (before.home === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = before.home;
    if (before.key === undefined) delete process.env.OPENAI_API_KEY; else process.env.OPENAI_API_KEY = before.key;
  });

  it("reads the ChatGPT plan from Codex's account", () => {
    expect(readAccount({ account: { type: "chatgpt", email: "a@b.c", planType: "plus" } })).toBe("Plus");
    expect(readAccount({ account: { type: "chatgpt", planType: "promax" } })).toBe("Pro");
    expect(readAccount({ account: { type: "chatgpt", planType: "self_serve_business_usage_based" } })).toBe("Business");
    expect(readAccount({ account: { type: "chatgpt", planType: "unknown" } })).toBeNull();
    expect(readAccount({ account: { type: "apiKey" } })).toBeNull();
    expect(readAccount({ account: null })).toBeNull();
  });

  it("asks Codex's own app server, and keeps the answer until the sign-in changes", async () => {
    process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "egg-codex-home-"));
    expect(await codexAccess(appServer({ type: "chatgpt", planType: "go" }))).toEqual({ plan: "Go", images: true });
    expect(await codexAccess(appServer({ type: "chatgpt", planType: "pro" }))).toEqual({ plan: "Go", images: true });
    forgetCodexSignIn();
    expect(await codexAccess(appServer({ type: "chatgpt", planType: "pro" }))).toEqual({ plan: "Pro", images: true });
    forgetCodexPlan();
    expect(await codexAccess(says("not an app server", 1))).toEqual({ plan: null, images: false });
  }, 20_000);

  it("is signed out only when the program says so, and not when a key stands in", async () => {
    expect(saysSignedOut(1, "Not logged in")).toBe(true);
    expect(saysSignedOut("ENOENT", "Not logged in")).toBe(false);
    expect(saysSignedOut(0, "Logged in using ChatGPT")).toBe(false);
    expect(claudeSaysSignedOut('{"loggedIn": false}')).toBe(true);
    expect(claudeSaysSignedOut("Error: crashed")).toBe(false);
    process.env.CODEX_HOME = mkdtempSync(join(tmpdir(), "egg-codex-home-"));
    delete process.env.OPENAI_API_KEY;
    expect(await codexSignedOut(says("Not logged in", 1))).toBe(true);
    forgetCodexSignIn();
    expect(await codexSignedOut(says("boom", 2))).toBe(false);
    process.env.OPENAI_API_KEY = "sk-test";
    expect(await codexSignedOut(says("Not logged in", 1))).toBe(false);
  });

  it("holds a vendor that is signed out for a few minutes, and a line the plan lacks for hours", () => {
    const out = limitOf("Not logged in. Please run /login", "opus", now)!;
    expect(out).toMatchObject({ scope: "claude", why: "signed-out" });
    expect(new Date(out.until).getTime() - now.getTime()).toBe(5 * 60_000);
    const line = limitOf("There's an issue with the selected model (claude-opus-4-6). It may not exist or you may not have access to it.", "opus", now)!;
    expect(line).toMatchObject({ scope: "opus", why: "plan" });
    expect(limitOf("Your plan does not include Codex. Upgrade to a paid plan.", "gpt-6.2-sol", now)).toMatchObject({ scope: "openai", why: "plan" });
    expect(limitOf("Something else broke", "opus", now)).toBeNull();
    // A model of no known vendor is never held: there is nothing to move to.
    expect(limitOf("Not logged in", "some-local-model", now)).toBeNull();
    // A usage limit is still a usage limit, with no reason beside it.
    expect(limitOf("You've hit your limit · resets 5pm", "opus", now)?.why).toBeUndefined();
  });

  it("says what moved the work, in a few words", () => {
    expect(heldLine({ scope: "claude", until: "", why: "signed-out" }, "Opus 4.6", "Sol 6.2")).toBe("Opus 4.6 signed out. On Sol 6.2.");
    expect(heldLine({ scope: "opus", until: "", why: "plan" }, "Opus 4.6", "Sonnet 4.6")).toBe("Opus 4.6 not available. On Sonnet 4.6.");
    expect(heldLine({ scope: "claude", until: "" }, "Opus 4.6", "Sol 6.2")).toBe("Opus 4.6 at its limit. On Sol 6.2.");
    expect(failedLine("Your plan does not include Codex.", "gpt-6.2-sol")).toBe("Your plan does not include my agent. Change plan or model in Settings.");
    expect(failedLine("Not logged in. Please run /login", "opus")).toBe("My agent is signed out. Sign in again in Settings.");
  });
});

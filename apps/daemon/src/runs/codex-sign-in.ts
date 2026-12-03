// The owner's ChatGPT subscription on this Mac (plan/28-cloud-sign-in.md). Signing in is OpenAI's own
// `codex login`, run by the Codex that ships with Egg, unmodified, in a terminal in Settings: it opens the
// owner's browser and keeps the sign-in where Codex keeps it. Egg carries the screen and the keys, and asks
// Codex whether it is signed in. It never reads or holds the sign-in.
import { execFile } from "node:child_process";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { attachTerminal } from "../cloud/token-terminal.ts";

export const CHATGPT_PATH = /^\/api\/chatgpt\/terminal\/?$/;
const require = createRequire(import.meta.url);
const KEPT_MS = 30_000;

/** How Codex on this Mac is signed in: with ChatGPT, with something else it accepts (a key), or not at all. */
export type CodexSignIn = "chatgpt" | "key" | null;

/** The Codex program the adapter runs: the one the owner named in `CODEX_PATH`, else its own, started by this Node. Null if it is not installed. */
export function bundledCodex(): string[] | null {
  if (process.env.CODEX_PATH) return [process.env.CODEX_PATH];
  try {
    return [process.execPath, createRequire(require.resolve("@agentclientprotocol/codex-acp")).resolve("@openai/codex/bin/codex.js")];
  } catch {
    return null;
  }
}

/** What `codex login status` said. It ends with 0 when signed in, and names ChatGPT when that is how. */
export const readStatus = (code: number, text: string): CodexSignIn => (code !== 0 ? null : /chatgpt/i.test(text) ? "chatgpt" : "key");

const ask = (command: string[]): Promise<CodexSignIn> => new Promise((resolve) => {
  execFile(command[0]!, [...command.slice(1), "login", "status"], { timeout: 8000 }, (error, out, err) => {
    const code = !error ? 0 : typeof error.code === "number" ? error.code : 1;
    resolve(readStatus(code, `${out}\n${err}`));
  });
});

let known: { at: number; value: Promise<CodexSignIn> } | null = null;
/** Asked again after a sign-in terminal ends, and otherwise kept for half a minute. */
export function codexSignIn(command: string[] | null = bundledCodex()): Promise<CodexSignIn> {
  // A test never asks about the sign-in of whoever runs it, unless it says where Codex keeps one.
  if (!command || (process.env.VITEST && !process.env.CODEX_HOME)) return Promise.resolve(null);
  if (!known || Date.now() - known.at > KEPT_MS) known = { at: Date.now(), value: ask(command) };
  return known.value;
}
export const forgetCodexSignIn = (): void => { known = null; };

/**
 * Serves `/api/chatgpt/terminal`: `codex login`, or `codex logout` with `?do=out`. A key in the environment
 * is left out, so the sign-in made is the subscription's.
 */
export const attachChatgptTerminal = (server: Server, command: () => string[] | null = bundledCodex): (() => void) =>
  attachTerminal(server, CHATGPT_PATH, (url) => { const base = command(); return base ? [...base, url.searchParams.get("do") === "out" ? "logout" : "login"] : null; }, { without: ["OPENAI_API_KEY", "CODEX_API_KEY"], after: forgetCodexSignIn });

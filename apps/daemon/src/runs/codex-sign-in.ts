// The owner's ChatGPT subscription on this Mac (plan/28-cloud-sign-in.md). Signing in is OpenAI's own
// `codex login`, run by the Codex that ships with Egg, unmodified, in a terminal in Settings: it opens the
// owner's browser and keeps the sign-in where Codex keeps it. Egg carries the screen and the keys, and asks
// Codex whether it is signed in. It never reads or holds the sign-in.
import { execFile } from "node:child_process";
import type { Server } from "node:http";
import { createRequire } from "node:module";
import { attachTerminal } from "../cloud/token-terminal.ts";
import { CODEX } from "../programs/catalog.ts";
import { chosenFile } from "../programs/store.ts";
import { forgetCodexPlan } from "./codex-account.ts";
import { forgetCodexLive } from "./codex-live.ts";

export const CHATGPT_PATH = /^\/api\/chatgpt\/terminal\/?$/;
const require = createRequire(import.meta.url);
const KEPT_MS = 30_000;

/** How Codex on this Mac is signed in: with ChatGPT, with something else it accepts (a key), or not at all. */
export type CodexSignIn = "chatgpt" | "key" | null;

/** The Codex program the adapter runs: the one the owner named in `CODEX_PATH`, else the newest Opal keeps, else its own, started by this Node. Null if it is not installed. */
export function bundledCodex(): string[] | null {
  const chosen = chosenFile(CODEX);
  if (chosen) return [chosen];
  try {
    return [process.execPath, createRequire(require.resolve("@agentclientprotocol/codex-acp")).resolve("@openai/codex/bin/codex.js")];
  } catch {
    return null;
  }
}

/** What `codex login status` said. It ends with 0 when signed in, and names ChatGPT when that is how. */
export const readStatus = (code: number, text: string): CodexSignIn => (code !== 0 ? null : /logged in (?:using|with) chatgpt\b/i.test(text) ? "chatgpt" : "key");

/** Codex said, in so many words, that it is not signed in: it ran, ended with an error, and said so. */
export const saysSignedOut = (code: number | string | null | undefined, text: string): boolean => typeof code === "number" && code !== 0 && /not logged in|not signed in/i.test(text);

type Said = { signIn: CodexSignIn; out: boolean };
const ask = (command: string[]): Promise<Said> => new Promise((resolve) => {
  execFile(command[0]!, [...command.slice(1), "login", "status"], { timeout: 8000 }, (error, out, err) => {
    const code = !error ? 0 : typeof error.code === "number" ? error.code : 1;
    resolve({ signIn: readStatus(code, `${out}\n${err}`), out: saysSignedOut(error ? error.code : 0, `${out}\n${err}`) });
  });
});

let known: { at: number; value: Promise<Said> } | null = null;
const said = (command: string[] | null): Promise<Said> | null => {
  // A test never asks about the sign-in of whoever runs it, unless it says where Codex keeps one.
  if (!command || (process.env.VITEST && !process.env.CODEX_HOME)) return null;
  if (!known || Date.now() - known.at > KEPT_MS) known = { at: Date.now(), value: ask(command) };
  return known.value;
};
/** Asked again after a sign-in terminal ends, and otherwise kept for half a minute. */
export const codexSignIn = async (command: string[] | null = bundledCodex()): Promise<CodexSignIn> => (await said(command))?.signIn ?? null;
/** Codex is signed out for sure, and no key in the environment stands in. False when it cannot be asked. */
export async function codexSignedOut(command: string[] | null = bundledCodex()): Promise<boolean> {
  if (process.env.OPENAI_API_KEY || process.env.CODEX_API_KEY) return false;
  return (await said(command))?.out ?? false;
}
export const forgetCodexSignIn = (): void => { known = null; forgetCodexPlan(); forgetCodexLive(); };

/**
 * Serves `/api/chatgpt/terminal`: `codex login`, or `codex logout` with `?do=out`. A key in the environment
 * is left out, so the sign-in made is the subscription's.
 */
export const attachChatgptTerminal = (server: Server, command: () => string[] | null = bundledCodex): (() => void) =>
  attachTerminal(server, CHATGPT_PATH, (url) => { const base = command(); return base ? [...base, url.searchParams.get("do") === "out" ? "logout" : "login"] : null; }, { without: ["OPENAI_API_KEY", "CODEX_API_KEY"], after: forgetCodexSignIn });

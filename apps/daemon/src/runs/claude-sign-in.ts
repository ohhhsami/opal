// The owner's Claude sign-in on this Mac (plan/48-onboarding.md). Signing in is Anthropic's own
// `claude auth login`, run by the Claude Code that ships with Opal, unmodified, in a terminal in the app: it
// opens the owner's browser and keeps the sign-in where Claude Code keeps it. Opal carries the screen and the
// keys, and asks Claude Code whether it is signed in. It never reads or holds the sign-in.
import { execFile } from "node:child_process";
import type { Server } from "node:http";
import { attachTerminal, bundledClaude } from "../cloud/token-terminal.ts";

export const CLAUDE_PATH = /^\/api\/claude\/terminal\/?$/;
const KEPT_MS = 30_000;
/** What a sign-in is made without, so that it is the owner's own and not a key's. */
const WITHOUT = ["ANTHROPIC_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"];

/** How Claude Code on this Mac is signed in: a Claude subscription, the Anthropic Console, something else, or not. */
export type ClaudeSignIn = { how: "subscription" | "console" | "other"; plan: string | null } | null;

const PLANS: Record<string, string> = { free: "Free", pro: "Pro", max: "Max", team: "Team", enterprise: "Enterprise" };

/** What `claude auth status --json` said. */
export function readClaudeStatus(text: string): ClaudeSignIn {
  let said: { loggedIn?: unknown; authMethod?: unknown; subscriptionType?: unknown };
  try { said = JSON.parse(text.slice(text.indexOf("{"))) as typeof said; } catch { return null; }
  if (said.loggedIn !== true) return null;
  const method = String(said.authMethod ?? "");
  const kind = typeof said.subscriptionType === "string" ? said.subscriptionType : "";
  if (method === "claude.ai") return { how: "subscription", plan: PLANS[kind] ?? (kind ? kind[0]!.toUpperCase() + kind.slice(1) : null) };
  return { how: /console/i.test(method) ? "console" : "other", plan: null };
}

const env = (): NodeJS.ProcessEnv => { const e = { ...process.env }; for (const name of WITHOUT) delete e[name]; return e; };

/** The Claude Code that ships with Opal, as a command. Null if it is not there. */
const shipped = (): string[] | null => { const bin = bundledClaude(); return bin ? [bin] : null; };

/** Claude Code said, in so many words, that it is not signed in. Not when it could not be asked. */
export function saysSignedOut(text: string): boolean {
  try { return (JSON.parse(text.slice(text.indexOf("{"))) as { loggedIn?: unknown }).loggedIn === false; } catch { return false; }
}

type Said = { signIn: ClaudeSignIn; out: boolean };
const ask = (command: string[]): Promise<Said> => new Promise((resolve) => {
  execFile(command[0]!, [...command.slice(1), "auth", "status", "--json"], { timeout: 10_000, env: env() }, (_error, out) => resolve({ signIn: readClaudeStatus(String(out)), out: saysSignedOut(String(out)) }));
});

let known: { at: number; value: Promise<Said> } | null = null;
const said = (command: string[] | null): Promise<Said> | null => {
  // A test never asks about the sign-in of whoever runs it, unless it says where Claude Code keeps one.
  if (!command || (process.env.VITEST && !process.env.CLAUDE_CONFIG_DIR)) return null;
  if (!known || Date.now() - known.at > KEPT_MS) known = { at: Date.now(), value: ask(command) };
  return known.value;
};
/** Asked again after a sign-in terminal ends, and otherwise kept for half a minute. */
export const claudeSignIn = async (command: string[] | null = shipped()): Promise<ClaudeSignIn> => (await said(command))?.signIn ?? null;
/**
 * Claude Code is signed out for sure: it said so, and no key in the environment stands in. False when it cannot be
 * asked, so a run still tries and its own error says why.
 */
export async function claudeSignedOut(command: string[] | null = shipped()): Promise<boolean> {
  if (WITHOUT.some((name) => process.env[name])) return false;
  return (await said(command))?.out ?? false;
}
export const forgetClaudeSignIn = (): void => { known = null; };

/** One short question, answered by Claude Code as it is signed in now. Says why not, when it does not answer. */
/** `extra` is the key, when thinking is by key (runs/by-key.ts). */
export const claudeReplies = (cwd?: string, command: string[] | null = shipped(), extra: Record<string, string> = {}): Promise<{ ok: true } | { ok: false; reason: string }> => new Promise((resolve) => {
  if (!command) return resolve({ ok: false, reason: "Claude Code is missing" });
  execFile(command[0]!, [...command.slice(1), "-p", "Reply with the one word: ready", "--model", "haiku", "--no-session-persistence", "--tools", "", "--setting-sources", ""], { timeout: 90_000, env: { ...env(), ...extra }, ...(cwd ? { cwd } : {}) }, (error, out, err) => {
    if (!error && String(out).trim()) return resolve({ ok: true });
    resolve({ ok: false, reason: reasonOf(`${out}\n${err}`, error?.killed === true) });
  });
});

/** One line of why, from whatever a program printed. */
export function reasonOf(text: string, timedOut = false): string {
  if (timedOut) return "No answer in time";
  // eslint-disable-next-line no-control-regex
  const line = text.replace(/\u001b\[[0-9;]*[A-Za-z]/g, "").split("\n").map((l) => l.trim()).filter(Boolean).pop() ?? "";
  return line ? line.replace(/^(error|api error):\s*/i, "").slice(0, 120) : "No answer";
}

/**
 * Serves `/api/claude/terminal`: `claude auth login` for a Claude subscription, `?do=console` for the
 * Anthropic Console, `?do=out` to sign out. A key in the environment is left out.
 */
export const attachClaudeTerminal = (server: Server, command: () => string[] | null = shipped): (() => void) =>
  attachTerminal(server, CLAUDE_PATH, (url) => {
    const base = command();
    const what = url.searchParams.get("do");
    return base ? [...base, "auth", ...(what === "out" ? ["logout"] : ["login", what === "console" ? "--console" : "--claudeai"])] : null;
  }, { without: WITHOUT, after: forgetClaudeSignIn });

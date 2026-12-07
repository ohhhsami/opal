// Which ChatGPT plan Codex on this Mac is signed in with (plan/28-cloud-sign-in.md). Opal asks Codex's own
// app server (`account/read`), the way the Codex app does, and keeps only the plan's name. It never reads or
// holds the sign-in.
import { spawn } from "node:child_process";
import { bundledCodex } from "./codex-sign-in.ts";

const KEPT_MS = 30_000;
const WAIT_MS = 8000;

/** The plan's name as the owner knows it, from the `planType` Codex reports. */
const PLANS: Record<string, string> = {
  free: "Free", go: "Go", plus: "Plus", pro: "Pro", prolite: "Pro", promax: "Pro", team: "Team",
  business: "Business", self_serve_business_prolite: "Business", self_serve_business_usage_based: "Business",
  enterprise: "Enterprise", ent26: "Enterprise", enterprise_cbp_automation: "Enterprise", enterprise_cbp_usage_based: "Enterprise",
  edu: "Edu", edu_plus: "Edu", edu_pro: "Edu", sci: "Edu", sci_plus: "Edu",
};

/** The plan in an `account/read` result, or null when it is not a ChatGPT sign-in or the plan is unknown. */
export function readAccount(result: unknown): string | null {
  const account = (result as { account?: { type?: unknown; planType?: unknown } } | null)?.account;
  if (!account || account.type !== "chatgpt" || typeof account.planType !== "string") return null;
  return PLANS[account.planType] ?? null;
}

const env = (): NodeJS.ProcessEnv => { const e = { ...process.env }; delete e.OPENAI_API_KEY; delete e.CODEX_API_KEY; return e; };

const ask = (command: string[]): Promise<string | null> => new Promise((resolve) => {
  let done = false;
  let buffer = "";
  const child = spawn(command[0]!, [...command.slice(1), "app-server"], { env: env(), stdio: ["pipe", "pipe", "ignore"] });
  const end = (plan: string | null): void => { if (done) return; done = true; clearTimeout(timer); child.kill(); resolve(plan); };
  const timer = setTimeout(() => end(null), WAIT_MS);
  const send = (message: object): void => { child.stdin.write(`${JSON.stringify(message)}\n`); };
  child.on("error", () => end(null));
  child.on("exit", () => end(null));
  child.stdin.on("error", () => end(null));
  child.stdout.on("data", (chunk: Buffer) => {
    buffer += chunk.toString();
    for (let at = buffer.indexOf("\n"); at >= 0; at = buffer.indexOf("\n")) {
      const line = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      let message: { id?: unknown; result?: unknown };
      try { message = JSON.parse(line) as typeof message; } catch { continue; }
      if (message.id === 0) { send({ method: "initialized" }); send({ method: "account/read", id: 1, params: { refreshToken: false } }); }
      if (message.id === 1) end(readAccount(message.result));
    }
  });
  send({ method: "initialize", id: 0, params: { clientInfo: { name: "opal", version: "1" } } });
});

let known: { at: number; value: Promise<string | null> } | null = null;
/** The ChatGPT plan, asked again after a sign-in terminal ends and otherwise kept for half a minute. */
export function codexPlan(command: string[] | null = bundledCodex()): Promise<string | null> {
  if (!command || (process.env.VITEST && !process.env.CODEX_HOME)) return Promise.resolve(null);
  if (!known || Date.now() - known.at > KEPT_MS) known = { at: Date.now(), value: ask(command) };
  return known.value;
}
export const forgetCodexPlan = (): void => { known = null; };

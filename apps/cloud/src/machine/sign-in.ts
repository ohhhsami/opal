// What a machine thinks with, and how it pays. Three ways, in this order: a sign-in the owner made inside that
// machine, in its live terminal; the owner's Claude subscription token, which serves every hatchling; a model
// key from Egg's settings.
import { AGENT_PROVIDER, CLAUDE_TOKEN, type CloudAgent, type CloudAccess, type CloudState } from "@egg/schema";
import type { Core } from "../core.ts";
import { errorText } from "../http.ts";
import { BIN, CONFIG_DIR } from "./env.ts";
import { getMeta, setMeta } from "../store/sql.ts";
import { hubOf, whose } from "../whose.ts";

export type ThinksWith = NonNullable<CloudState["machine"]["thinksWith"]>;

/** The fixed terminal commands. A credentials file is a reason to check the CLI, never proof of a subscription. */
export const SIGN_IN: Record<CloudAgent, { name: string; in: string[]; out: string[]; proof: string }> = {
  claude: { name: "Claude", in: [`${BIN}/egg-sign`, "in", "claude"], out: [`${BIN}/egg-sign`, "out", "claude"], proof: `${CONFIG_DIR.claude}/.credentials.json` },
  codex: { name: "ChatGPT", in: [`${BIN}/egg-sign`, "in", "codex"], out: [`${BIN}/egg-sign`, "out", "codex"], proof: `${CONFIG_DIR.codex}/auth.json` },
};
const AGENTS = Object.keys(SIGN_IN) as CloudAgent[];

/** The subscription token that serves every hatchling, by the agent that can use it. Only Claude has one. */
const TOKEN: Partial<Record<CloudAgent, string>> = { claude: CLAUDE_TOKEN };

/**
 * In automatic mode, a sign-in on the machine wins. After that the agent chosen in
 * Egg's settings comes first, by subscription before key: a subscription costs nothing more per run. With no
 * agent chosen, any subscription comes before any key. `held` is the names of what Egg's settings sent.
 */
export function thinksWith(preferred: CloudAgent | null, signedIn: readonly CloudAgent[], held: readonly string[], access?: CloudAccess): ThinksWith {
  // A selected billing method is binding, even if a different credential is available.
  if (preferred && access === "key") return { agent: preferred, by: held.includes(AGENT_PROVIDER[preferred]) ? "key" : "nothing" };
  if (preferred && access === "subscription") {
    if (signedIn.includes(preferred)) return { agent: preferred, by: "sign-in" };
    return { agent: preferred, by: preferred === "claude" && held.includes(CLAUDE_TOKEN) ? "token" : "nothing" };
  }
  const order = preferred ? [preferred, ...AGENTS.filter((a) => a !== preferred)] : AGENTS;
  const signed = order.find((a) => signedIn.includes(a));
  if (signed) return { agent: signed, by: "sign-in" };
  const token = (a: CloudAgent): boolean => held.includes(TOKEN[a] ?? "");
  const key = (a: CloudAgent): boolean => held.includes(AGENT_PROVIDER[a]);
  if (preferred && token(preferred)) return { agent: preferred, by: "token" };
  if (preferred && key(preferred)) return { agent: preferred, by: "key" };
  const byToken = order.find(token);
  if (byToken) return { agent: byToken, by: "token" };
  const byKey = order.find(key);
  return byKey ? { agent: byKey, by: "key" } : { agent: preferred ?? "claude", by: "nothing" };
}

export const signedIn = (core: Core): CloudAgent[] => getMeta<CloudAgent[]>(core.sql, "signedIn") ?? [];

/** Check inside the machine. Neither account details nor a partial API key go back to the worker. */
export const CHECK_SIGN_INS = `
unset ANTHROPIC_API_KEY CLAUDE_CODE_OAUTH_TOKEN OPENAI_API_KEY CODEX_API_KEY
if [ -s '${SIGN_IN.codex.proof}' ]; then
  status=$(timeout 10 codex -c 'cli_auth_credentials_store="file"' login status 2>&1)
  case "$?:$status" in
    0:*"Logged in using ChatGPT"*|0:*"Logged in with ChatGPT"*) echo codex ;;
    0:*|*"Not logged in"*|*"Not signed in"*) ;;
    *) exit 1 ;;
  esac
fi
if [ -s '${SIGN_IN.claude.proof}' ]; then
  timeout 10 claude auth status --json 2>/dev/null | node -e '
    try {
      const status = JSON.parse(require("fs").readFileSync(0, "utf8"));
      if (typeof status.loggedIn !== "boolean") process.exit(1);
      if (status.loggedIn && status.authMethod === "claude.ai") console.log("claude");
    } catch { process.exit(1); }
  '
fi`;

/** Looks in the running machine for what it is signed in to, and notes any change. */
export async function findSignIns(core: Core): Promise<CloudAgent[]> {
  const before = signedIn(core);
  const out = await core.machine.sh(CHECK_SIGN_INS);
  if (out.code !== 0) throw new Error("Could not check the computer’s CLI sign-ins. Try again.");
  const now = AGENTS.filter((a) => out.out.split("\n").includes(a));
  setMeta(core.sql, "signedIn", now);
  for (const a of now) if (!before.includes(a)) core.log("note", `Signed in to ${SIGN_IN[a].name} on this machine`);
  for (const a of before) if (!now.includes(a)) core.log("note", `Signed out of ${SIGN_IN[a].name} on this machine`);
  // A sign-in is worth keeping at once: the workspace copy is what brings it back after a rebuild.
  if (now.join() !== before.join()) core.background(async () => void (await core.machine.backup()));
  return now;
}

/** The names of what the app sent: keys by provider, and the subscription token. An Anthropic key set on the worker itself counts for the owner's helpers only. */
export async function heldCredentials(env: Env, name = ""): Promise<string[]> {
  const sent = await hubOf(env, name).modelProviders();
  const own = whose(name).copy ? undefined : (env as { ANTHROPIC_API_KEY?: string }).ANTHROPIC_API_KEY;
  return own && own !== "not-set-yet" && !sent.includes("anthropic") ? [...sent, "anthropic"] : sent;
}

/** Works out what the next run will think with, from what is known now, and keeps it for the state the app reads. */
export async function decideThinking(core: Core): Promise<ThinksWith> {
  const { agent, access } = core.identity();
  const chosen = thinksWith(agent ?? null, signedIn(core), await heldCredentials(core.env, core.object), access);
  setMeta(core.sql, "thinksWith", chosen);
  return chosen;
}

/** After a terminal closes: the owner may have signed in or out in it. */
export function afterTerminal(core: Core): void {
  if (!core.machine.running) return;
  core.background(async () => {
    try {
      await findSignIns(core);
      await decideThinking(core);
    } catch (cause) {
      core.log("error", `Could not check sign-ins: ${errorText(cause)}`);
    }
  });
}

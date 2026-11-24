// Signing in to an agent inside a machine, with the owner's own subscription. The owner does it in the live
// terminal; the agent keeps what it saved in the workspace. A machine that is signed in thinks with that, and
// a model key from Egg's settings is the fallback.
import { AGENT_PROVIDER, type CloudAgent, type CloudState } from "@egg/schema";
import type { Core } from "../core.ts";
import { errorText } from "../http.ts";
import { BIN, CONFIG_DIR } from "./env.ts";
import { getMeta, setMeta } from "../store/sql.ts";

export type ThinksWith = NonNullable<CloudState["machine"]["thinksWith"]>;

/** The fixed commands a sign-in terminal may run, and the file whose presence shows the agent is signed in. */
export const SIGN_IN: Record<CloudAgent, { name: string; in: string[]; out: string[]; proof: string }> = {
  claude: { name: "Claude", in: [`${BIN}/egg-sign`, "in", "claude"], out: [`${BIN}/egg-sign`, "out", "claude"], proof: `${CONFIG_DIR.claude}/.credentials.json` },
  codex: { name: "ChatGPT", in: [`${BIN}/egg-sign`, "in", "codex"], out: [`${BIN}/egg-sign`, "out", "codex"], proof: `${CONFIG_DIR.codex}/auth.json` },
};
const AGENTS = Object.keys(SIGN_IN) as CloudAgent[];

/**
 * A sign-in on the machine wins over a key, because the owner did it on purpose and it costs nothing more.
 * Within each, the agent chosen in Egg's settings comes first.
 */
export function thinksWith(preferred: CloudAgent, signedIn: readonly CloudAgent[], keyed: readonly string[]): ThinksWith {
  const order = [preferred, ...AGENTS.filter((a) => a !== preferred)];
  const signed = order.find((a) => signedIn.includes(a));
  if (signed) return { agent: signed, by: "sign-in" };
  const key = order.find((a) => keyed.includes(AGENT_PROVIDER[a]));
  return key ? { agent: key, by: "key" } : { agent: preferred, by: "nothing" };
}

export const signedIn = (core: Core): CloudAgent[] => getMeta<CloudAgent[]>(core.sql, "signedIn") ?? [];

/** Looks in the running machine for what it is signed in to, and notes any change. */
export async function findSignIns(core: Core): Promise<CloudAgent[]> {
  const before = signedIn(core);
  const out = await core.machine.sh(AGENTS.map((a) => `[ -s '${SIGN_IN[a].proof}' ] && echo ${a}`).join("; ") + "; true");
  const now = AGENTS.filter((a) => out.out.split("\n").includes(a));
  setMeta(core.sql, "signedIn", now);
  for (const a of now) if (!before.includes(a)) core.log("note", `Signed in to ${SIGN_IN[a].name} on this machine`);
  for (const a of before) if (!now.includes(a)) core.log("note", `Signed out of ${SIGN_IN[a].name} on this machine`);
  // A sign-in is worth keeping at once: the workspace copy is what brings it back after a rebuild.
  if (now.join() !== before.join()) core.background(async () => void (await core.machine.backup()));
  return now;
}

/** Which providers have a key the app sent. An Anthropic key set on the worker itself still counts. */
export async function keyedProviders(env: Env): Promise<string[]> {
  const sent = await env.HUB.getByName("egg").modelProviders();
  const own = (env as { ANTHROPIC_API_KEY?: string }).ANTHROPIC_API_KEY;
  return own && own !== "not-set-yet" && !sent.includes("anthropic") ? [...sent, "anthropic"] : sent;
}

/** Works out what the next run will think with, from what is known now, and keeps it for the state the app reads. */
export async function decideThinking(core: Core): Promise<ThinksWith> {
  const chosen = thinksWith(core.identity().agent ?? "claude", signedIn(core), await keyedProviders(core.env));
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

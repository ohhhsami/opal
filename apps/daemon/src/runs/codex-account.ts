// Which ChatGPT plan Codex on this Mac is signed in with (plan/28-cloud-sign-in.md). Opal asks Codex's own
// app server (`account/read`), the way the Codex app does, for the plan and image support. It never reads or
// holds the sign-in.
import { openCodexRpc, type CodexRpc } from "./codex-rpc.ts";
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

type Access = { plan: string | null; images: boolean };
const NONE: Access = { plan: null, images: false };

/** A provider can support images even when signed out. Check the account and Codex's own switch too. */
export async function readAccess(rpc: CodexRpc): Promise<Access> {
  const result = await rpc.request<{ account?: { type: string } | null }>("account/read", { refreshToken: false });
  if (result.account?.type !== "chatgpt") return NONE;
  const plan = readAccount(result);
  try {
    const [provider, features] = await Promise.all([
      rpc.request<{ imageGeneration: boolean }>("modelProvider/capabilities/read", {}),
      rpc.request<{ data: { name: string; enabled: boolean }[] }>("experimentalFeature/list", { limit: 500 }),
    ]);
    return { plan, images: provider.imageGeneration === true && features.data.some((f) => f.name === "image_generation" && f.enabled) };
  } catch {
    // An older app server may still know the plan.
    return { plan, images: false };
  }
}

async function ask(command: string[]): Promise<Access> {
  const rpc = await openCodexRpc(command, WAIT_MS);
  const timer = setTimeout(() => rpc.close(), WAIT_MS);
  try { return await readAccess(rpc); }
  finally { clearTimeout(timer); rpc.close(); }
}

let known: { at: number; value: Promise<Access> } | null = null;
/** Asked again after a sign-in terminal ends and otherwise kept for half a minute. */
export function codexAccess(command: string[] | null = bundledCodex()): Promise<Access> {
  if (!command || (process.env.VITEST && !process.env.CODEX_HOME)) return Promise.resolve(NONE);
  if (!known || Date.now() - known.at > KEPT_MS) known = { at: Date.now(), value: ask(command).catch(() => NONE) };
  return known.value;
}
export const forgetCodexPlan = (): void => { known = null; };

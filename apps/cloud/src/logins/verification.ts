// A single owner-approved browser check before helper startup (E8–E9).
// The machine can offer state once through its private worker connection.
// No key, state or account identifier goes into the run log, SQL or tool output here.
import { LoginSession } from "@egg/schema";
import type { Core } from "../core.ts";
import { BIN } from "../machine/env.ts";

type Pending = { ticket: string; session?: LoginSession };
const checks = new WeakMap<Core, Pending>();

/** Only the machine that is currently being checked can answer. No public route. */
export function acceptVerification(core: Core, ticket: string, value: unknown): boolean {
  const check = checks.get(core);
  if (!check || check.ticket !== ticket || check.session) return false;
  const parsed = LoginSession.safeParse(value);
  if (!parsed.success || !parsed.data.googleAccount) return false;
  check.session = parsed.data;
  return true;
}

export async function checkBrowser(core: Core, site: string, path: string | undefined, googleAccount?: string, remember = false) {
  const pending: Pending | undefined = remember && googleAccount && path ? { ticket: crypto.randomUUID() } : undefined;
  if (pending) checks.set(core, pending);
  try {
    const stdin = JSON.stringify({ site, path, googleAccount, ticket: pending?.ticket });
    const { code } = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "check"], { stdin });
    return { code, session: code === 0 && pending?.session?.googleAccount === googleAccount ? pending?.session : undefined };
  } finally {
    if (pending) checks.delete(core);
  }
}

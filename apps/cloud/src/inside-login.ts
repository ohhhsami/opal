// A run signing in to a site as the owner (plan/47-logins.md). The first call asks the owner, naming the site. The
// second, after Once, has the worker put the session the owner saved into the machine's browser. The run never holds
// it: it goes from the Hub to a program in the machine on its input. When the run ends, it is taken out again.
// A yes covers the conversation it was given in, for a while: the next run of the same work there does not ask again.
import { loginAction, siteOf, type Approval } from "@egg/schema";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import type { Ask } from "./inside-apps.ts";
import { BIN } from "./machine/env.ts";
import { getApproval, spend, yesInScope } from "./store/approvals.ts";
import { activeRun } from "./store/runs.ts";
import { getMeta, setMeta } from "./store/sql.ts";

export type LoginAsk = { site?: unknown; renew?: unknown; approval?: unknown };
export type LoginAnswer = { ok: true; opened: string } | { ok: false; error: string } | { ok: false; ask: Approval };
/** A site whose session is in the machine's browser, and where to take it out from. */
type Open = { site: string; domains: string[]; origins: string[] };

const USAGE = "usage: egg-login <site> [--renew]";
/** How long a yes to a site covers the conversation it was given in, from when it was asked. */
export const YES_COVERS_MS = 2 * 60 * 60_000;
/** How long a run waits for the Mac to renew a session. */
export const RENEW_WAIT_MS = 60_000;
const RENEW_STEP_MS = 3000;
/** The program says so when the site shows a password field: the session ran out. */
const SIGNED_OUT = 3;
const OPEN = "logins.open";
const approvedKey = (run: string): string => `logins.approved.${run}`;
const text = (x: unknown, max: number): string => (typeof x === "string" ? x.trim().slice(0, max) : "");
const firstLine = (s: string): string => s.trim().split("\n")[0]?.slice(0, 200) ?? "";

export type LoginDeps = { ask: Ask; wait?: (ms: number) => Promise<void>; now?: () => Date };

export async function loginCall(core: Core, deps: LoginDeps, body: LoginAsk): Promise<LoginAnswer> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, error: "No run is going. Signing in belongs to a run." };
  const site = siteOf(text(body.site, 200));
  if (!site) return { ok: false, error: USAGE };
  const hub = core.env.HUB.getByName("egg");
  const approved = getMeta<string[]>(core.sql, approvedKey(run.id)) ?? [];
  try {
    if (body.renew === true) {
      if (!approved.includes(site)) return { ok: false, error: `Run egg-login ${site} first.` };
      return await openIn(core, deps, site, true);
    }
    const id = text(body.approval, 40);
    if (!id) {
      const login = await hub.login(site);
      if (!login) return { ok: false, error: `No login for ${site}. The owner saves one in Settings, Logins.` };
      // The owner said yes to this site in this conversation already: the same work goes on without a second card.
      const said = run.scope ? yesInScope(core.sql, run.scope, loginAction(site), deps.now?.() ?? new Date(), YES_COVERS_MS) : null;
      if (said) {
        setMeta(core.sql, approvedKey(run.id), [...new Set([...approved, site])]);
        core.log("note", `Signing in to ${site} on the yes asked at ${said.slice(0, 16).replace("T", " ")}`, run.id);
        return await openIn(core, deps, site, false);
      }
      const card = deps.ask(loginAction(site), `Saved ${login.at.slice(0, 10)}${run.scope ? ". Covers this conversation for 2 hours" : ""}`);
      if ("error" in card) return { ok: false, error: card.error };
      return { ok: false, ask: card };
    }
    const card = getApproval(core.sql, id);
    if (!card || card.run !== run.id || card.action !== loginAction(site)) return { ok: false, error: "That approval is not a login of this run" };
    if (card.status === "waiting") return { ok: false, ask: card };
    if (card.status === "deny") return { ok: false, error: `denied${card.remark ? `\nThe owner added: ${card.remark}` : ""}` };
    if (card.status === "expired") return { ok: false, error: "expired" };
    if (!spend(core.sql, id, deps.now?.() ?? new Date())) return { ok: false, error: "That login was used already. Ask again for another." };
    setMeta(core.sql, approvedKey(run.id), [...new Set([...approved, site])]);
    return await openIn(core, deps, site, false);
  } catch (cause) {
    return { ok: false, error: errorText(cause) };
  }
}

/** Opens the site signed in. A session that ran out is renewed from the Mac once, then tried again. */
async function openIn(core: Core, deps: LoginDeps, site: string, renewFirst: boolean): Promise<LoginAnswer> {
  const run = activeRun(core.sql)!.id;
  if (renewFirst && !(await renew(core, deps, site))) return { ok: false, error: macDidNot(site) };
  const tried = await put(core, site);
  if ("error" in tried) return { ok: false, error: tried.error };
  if (tried.code === 0) {
    core.log("command", `Signed in to ${site}`, run);
    return { ok: true, opened: tried.out };
  }
  if (tried.code !== SIGNED_OUT) return { ok: false, error: tried.out || "the session could not be put in the browser" };
  if (renewFirst || !(await renew(core, deps, site))) return { ok: false, error: macDidNot(site) };
  const again = await put(core, site);
  if ("error" in again) return { ok: false, error: again.error };
  if (again.code === 0) core.log("command", `Signed in to ${site}, renewed`, run);
  return again.code === 0 ? { ok: true, opened: again.out } : { ok: false, error: macDidNot(site) };
}

const macDidNot = (site: string): string =>
  `The saved session for ${site} ran out and the owner's Mac did not renew it. Ask the owner with egg-approve to take over the screen and sign in, or to sign in again in Settings, Logins.`;

/** Puts the session in the machine's browser and opens the site. */
async function put(core: Core, site: string): Promise<{ code: number; out: string } | { error: string }> {
  const opened = await core.env.HUB.getByName("egg").loginOpen(site);
  if ("error" in opened) return opened;
  const open: Open = { site, domains: opened.login.domains, origins: opened.session.origins.map((o: { origin: string }) => o.origin) };
  const list = (getMeta<Open[]>(core.sql, OPEN) ?? []).filter((o) => o.site !== site);
  setMeta(core.sql, OPEN, [...list, open]);
  const done = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "open"], { stdin: JSON.stringify({ site, session: opened.session }) });
  return { code: done.code, out: firstLine(done.code === 0 ? done.out : done.err || done.out) };
}

/** Asks the Mac to renew a site's session from its own Chrome, and waits for it. */
async function renew(core: Core, deps: LoginDeps, site: string): Promise<boolean> {
  const hub = core.env.HUB.getByName("egg");
  const before = (await hub.login(site))?.at;
  if (!before || !(await hub.listening())) return false;
  await hub.nudge({ type: "login", site });
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let waited = 0; waited < RENEW_WAIT_MS; waited += RENEW_STEP_MS) {
    await wait(RENEW_STEP_MS);
    const now = (await hub.login(site))?.at;
    if (!now) return false;
    if (now !== before) return true;
  }
  return false;
}

/**
 * Takes every session put in during a run out of the machine's browser: cookies and page storage, on their domains.
 * Called when a run ends, and when a run starts after one that was cut short. Kept for next time if it fails.
 */
export async function forgetLogins(core: Core): Promise<void> {
  core.sql.exec(`DELETE FROM meta WHERE k LIKE 'logins.approved.%'`);
  const open = getMeta<Open[]>(core.sql, OPEN) ?? [];
  if (!open.length || !core.machine.running) return;
  const done = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "forget"], { stdin: JSON.stringify({ logins: open }) });
  if (done.code !== 0) throw new Error(`Signing out of ${open.map((o) => o.site).join(", ")} failed: ${firstLine(done.err || done.out)}`);
  setMeta(core.sql, OPEN, []);
}

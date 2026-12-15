// A run signing in to a site as the owner (plan/47-logins.md). The first call asks the owner, naming the site. The
// second, after Once, has the worker put the session the owner saved into the machine's browser. The run never holds
// it: it goes from the Hub to a program in the machine on its input. When the run ends, it is taken out again.
// A yes covers the conversation it was given in, for a while: the next run of the same work there does not ask again.
import { loginAction, sameBinding, siteBinding, siteOf, type Approval } from "@egg/schema";
import { ACCESS_CHANGED, bindingsFor, maySignIn, permitted, recordUse } from "./run/app-access.ts";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import { YES_COVERS_MS, type Ask } from "./inside-apps.ts";
import { BIN } from "./machine/env.ts";
import { getApproval, spend, yesInScope } from "./store/approvals.ts";
import { clearedLogins, openedLogins, rememberLogin } from "./store/browser-logins.ts";
import { activeRun } from "./store/runs.ts";
import { getMeta, setMeta } from "./store/sql.ts";

export type LoginAsk = { site?: unknown; renew?: unknown; approval?: unknown };
export type LoginAnswer = { ok: true; opened: string } | { ok: false; error: string } | { ok: false; ask: Approval };

const USAGE = "usage: egg-login <site> [--renew]";
export { YES_COVERS_MS };
/** How long a run waits for the Mac to renew a session. */
export const RENEW_WAIT_MS = 60_000;
const RENEW_STEP_MS = 3000;
/** The program says so when the site shows a password field: the session ran out. */
const SIGNED_OUT = 3;
const approvedKey = (run: string): string => `logins.approved.${run}`;
const text = (x: unknown, max: number): string => (typeof x === "string" ? x.trim().slice(0, max) : "");
const firstLine = (s: string): string => s.trim().split("\n")[0]?.slice(0, 200) ?? "";

export type LoginDeps = { ask: Ask; wait?: (ms: number) => Promise<void>; now?: () => Date };

export async function loginCall(core: Core, deps: LoginDeps, body: LoginAsk): Promise<LoginAnswer> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, error: "No run is going. Signing in belongs to a run." };
  const site = siteOf(text(body.site, 200));
  if (!site) return { ok: false, error: USAGE };
  const h = core.identity().hatchling;
  if (!maySignIn(h, site)) return { ok: false, error: "This helper cannot use this saved sign-in. Check its access in Helpers." };
  const bindings = bindingsFor(core.sql, run.id);
  if (bindings && !bindings.some(b => b.kind === "site" && b.id === site)) return { ok: false, error: ACCESS_CHANGED };
  const hub = core.hub();
  const approved = getMeta<Record<string, string>>(core.sql, approvedKey(run.id)) ?? {};
  try {
    if (body.renew === true) {
      if (!approved[site] || approved[site] !== (await hub.login(site))?.at) return { ok: false, error: `Run egg-login ${site} first.` };
      return await openIn(core, deps, run.id, site, true, approved[site]);
    }
    const id = text(body.approval, 40);
    if (!id) {
      const login = await hub.login(site);
      if (activeRun(core.sql)?.id !== run.id) return { ok: false, error: "The run has ended." };
      if (bindings && (!login || !permitted(bindings, siteBinding(login)))) return { ok: false, error: ACCESS_CHANGED };
      if (!login) return { ok: false, error: `No login for ${site}. The owner signs in on it in Settings, Apps.` };
      // The owner said yes to this site in this conversation already: the same work goes on without a second card.
      const connection = JSON.stringify([site, siteBinding(login).at]);
      const said = run.scope ? yesInScope(core.sql, run.scope, loginAction(site), connection, deps.now?.() ?? new Date(), YES_COVERS_MS) : null;
      if (said) {
        core.log("note", `Signing in to ${site} on the yes asked at ${said.slice(0, 16).replace("T", " ")}`, run.id);
        return await openIn(core, deps, run.id, site, false, login.at);
      }
      const card = deps.ask(loginAction(site), `Saved ${login.at.slice(0, 10)}${run.scope ? ". Covers this conversation for 2 hours" : ""}`);
      if ("error" in card) return { ok: false, error: card.error };
      setMeta(core.sql, "logins.version." + card.id, login.at);
      if (run.scope) setMeta(core.sql, "apps.approval." + card.id, connection);
      return { ok: false, ask: card };
    }
    const card = getApproval(core.sql, id);
    if (!card || card.run !== run.id || card.action !== loginAction(site)) return { ok: false, error: "That approval is not a login of this run" };
    if (card.status === "waiting") return { ok: false, ask: card };
    if (card.status === "deny") return { ok: false, error: `denied${card.remark ? `\nThe owner added: ${card.remark}` : ""}` };
    if (card.status === "expired") return { ok: false, error: "expired" };
    const version = getMeta<string>(core.sql, "logins.version." + id);
    if (!version) return { ok: false, error: "Check this sign-in again." };
    if (!spend(core.sql, id, deps.now?.() ?? new Date())) return { ok: false, error: "That login was used already. Ask again for another." };
    return await openIn(core, deps, run.id, site, false, version);
  } catch (cause) {
    return { ok: false, error: errorText(cause) };
  }
}

/** Opens the site signed in. A session that ran out is renewed from the Mac once, then tried again. */
async function openIn(core: Core, deps: LoginDeps, run: string, site: string, renewFirst: boolean, version: string): Promise<LoginAnswer> {
  const initial = renewFirst ? await renew(core, deps, run, site, version) : version;
  if (!initial) return { ok: false, error: macDidNot(site) };
  const tried = await put(core, run, site, initial);
  if ("error" in tried) return { ok: false, error: tried.error };
  if (tried.code === 0) {
    core.log("command", `Signed in to ${site}`, run);
    return { ok: true, opened: tried.out };
  }
  if (tried.code !== SIGNED_OUT) return { ok: false, error: tried.out || "the session could not be put in the browser" };
  const renewed = !renewFirst && await renew(core, deps, run, site, initial);
  if (!renewed) return { ok: false, error: macDidNot(site) };
  const again = await put(core, run, site, renewed);
  if ("error" in again) return { ok: false, error: again.error };
  if (again.code === 0) core.log("command", `Signed in to ${site}, renewed`, run);
  return again.code === 0 ? { ok: true, opened: again.out } : { ok: false, error: macDidNot(site) };
}

const macDidNot = (site: string): string =>
  `The saved session for ${site} ran out and the owner's Mac did not renew it. Ask the owner with egg-approve to take over the screen and sign in, or to sign in again in Settings, Apps.`;

/** Puts the session in the machine's browser and opens the site. */
async function put(core: Core, expected: string, site: string, version: string): Promise<{ code: number; out: string } | { error: string }> {
  return core.machine.withDisk(() => installSession(core, expected, site, version));
}

async function installSession(core: Core, expected: string, site: string, version: string) {
  const before = activeRun(core.sql);
  if (before?.id !== expected || before.status !== "running") return { error: "The run has ended." };
  const opened = await core.hub().loginOpen(site, { helper: core.id, run: before.id, version });
  if ("error" in opened) return opened;
  const use = siteBinding(opened.login);
  if (!permitted(bindingsFor(core.sql, expected), use)) return { error: ACCESS_CHANGED };
  if (version && opened.login.at !== version) return { error: "The saved sign-in changed. Ask again for this account." };
  const run = activeRun(core.sql);
  if (run?.id !== before.id || run.status !== "running") return { error: "The run has ended." };
  const key = approvedKey(run.id);
  setMeta(core.sql, key, { ...getMeta<Record<string, string>>(core.sql, key), [site]: opened.login.at });
  rememberLogin(core.sql, { site, domains: opened.login.domains, origins: opened.session.origins.map((o: { origin: string }) => o.origin) });
  const done = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "open"], { stdin: JSON.stringify({ site, session: opened.session }) });
  if (done.code === 0) {
    const current = await core.hub().login(site);
    if (!current || !sameBinding(use, siteBinding(current))) return { error: ACCESS_CHANGED };
    const active = activeRun(core.sql);
    if (active?.id !== expected || active.status !== "running") return { error: "The run has ended." };
    recordUse(core.sql, expected, use);
  }
  return { code: done.code, out: firstLine(done.code === 0 ? done.out : done.err || done.out) };
}

/** Asks the Mac to renew a site's session from its own Chrome, and waits for it. */
async function renew(core: Core, deps: LoginDeps, run: string, site: string, version: string): Promise<string | false> {
  const hub = core.hub();
  const before = (await hub.login(site))?.at;
  if (!before || before !== version || !(await hub.listening()) || activeRun(core.sql)?.id !== run) return false;
  await hub.nudge({ type: "login", site });
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let waited = 0; waited < RENEW_WAIT_MS; waited += RENEW_STEP_MS) {
    await wait(RENEW_STEP_MS);
    const current = await hub.login(site);
    if (!current || activeRun(core.sql)?.id !== run) return false;
    if (current.at !== before) {
      if (current.renewedFrom !== before) throw new Error("The saved sign-in changed. Check this account again.");
      return current.at;
    }
  }
  return false;
}

/**
 * Takes every session put in during a run out of the machine's browser: cookies and page storage, on their domains.
 * Called when a run ends, and when a run starts after one that was cut short. Kept for next time if it fails.
 */
export async function forgetLogins(core: Core): Promise<void> {
  core.sql.exec(`DELETE FROM meta WHERE k LIKE 'logins.approved.%'`);
  core.sql.exec(`DELETE FROM meta WHERE k LIKE 'logins.version.%'`);
  if (!openedLogins(core.sql).length || !core.machine.running) return;
  await core.machine.withDisk(async () => {
    const open = openedLogins(core.sql);
    if (!open.length) return;
    const done = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "forget"], { stdin: JSON.stringify({ logins: open }) });
    if (done.code !== 0) throw new Error(`Signing out of ${open.map(o => o.site).join(", ")} failed: ${firstLine(done.err || done.out)}`);
    clearedLogins(core.sql);
  });
}

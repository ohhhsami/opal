// Apps authorizes the saved sign-in. Only the worker gives the session to the browser,
// on the program's input. Every run starts from a clean browser and leaves it clean (E7, E9).
import { googleAppPath, inDomains, sameBinding, siteBinding, siteOf, type LoginShown, type SiteProblem } from "@egg/schema";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import { BIN } from "./machine/env.ts";
import { ACCESS_CHANGED, appUses, bindingsFor, maySignIn, permitted, recordUse, sameAccount } from "./run/app-access.ts";
import { screenFinished, screenStatus, showSite, siteChallenge } from "./run/site-challenge.ts";
import { legacyAccessError } from "./store/approvals.ts";
import { clearedLogins, openedLogins, rememberLogin } from "./store/browser-logins.ts";
import { activeRun } from "./store/runs.ts";
import { setMeta } from "./store/sql.ts";

class RestoreError extends Error {}

export type LoginAsk = { site?: unknown; renew?: unknown; approval?: unknown };
export type LoginAnswer = { ok: true; opened: string } | { ok: false; error: string };
export type LoginDeps = { wait?: (ms: number) => Promise<void> };
type Task = { id: string; status: "starting" | "running" };
type Site = Pick<LoginShown, "site" | "domains">;

/** How long a run waits for the Mac to renew a session. */
export const RENEW_WAIT_MS = 60_000;
const RENEW_STEP_MS = 3000;
const SIGNED_OUT = 3;
const NO_TAB = 4;
const firstLine = (s: string): string => s.trim().split("\n")[0]?.slice(0, 200) ?? "";

function check(core: Core, task: Task, site: string): void {
  const run = activeRun(core.sql);
  if (run?.id !== task.id || run.status !== task.status) throw new Error("The run has ended.");
  if (!maySignIn(core.identity().hatchling, site)) throw new Error("This helper cannot use this saved sign-in. Check its access in Helpers.");
  const bindings = bindingsFor(core.sql, task.id);
  if (bindings && !bindings.some(b => b.kind === "site" && b.id === site)) throw new Error(ACCESS_CHANGED);
}

function checkAccount(core: Core, task: Task, login: LoginShown): void {
  check(core, task, login.site);
  const use = siteBinding(login);
  if (!permitted(bindingsFor(core.sql, task.id), use) || !sameAccount(core.sql, task.id, use)) throw new Error(ACCESS_CHANGED);
}

/** Two saved sessions can point at different accounts in the same cookie jar. */
function overlap(a: Site, b: Site): boolean {
  if (a.site === b.site) return false;
  const left = [a.site, ...a.domains], right = [b.site, ...b.domains];
  return left.some(d => inDomains(d, right)) || right.some(d => inDomains(d, left));
}

async function saved(core: Core, task: Task, site: string): Promise<LoginShown> {
  check(core, task, site);
  const login = await core.hub().login(site);
  if (!login) {
    if (bindingsFor(core.sql, task.id)) throw new Error(ACCESS_CHANGED);
    throw new Error(`No login for ${site}. The owner signs in on it in Settings, Apps.`);
  }
  if (login.site !== site) throw new Error(ACCESS_CHANGED);
  checkAccount(core, task, login);
  return login;
}

/** Only the worker can open explicitly selected sites before the agent starts. */
export async function openBoundSites(core: Core, runId: string): Promise<boolean> {
  const task: Task = { id: runId, status: "starting" };
  const screen = siteChallenge(core.sql, runId);
  const sites = new Map<string, LoginShown>();
  for (const binding of bindingsFor(core.sql, runId) ?? []) {
    if (binding.kind !== "site") continue;
    const login = await saved(core, task, binding.id);
    if (!sameBinding(siteBinding(login), binding)) throw new Error(ACCESS_CHANGED);
    // One account per cookie domain. An explicit site_open can switch to another later.
    if (![...sites.values()].some(other => overlap(login, other))) sites.set(login.site, login);
  }
  if (screen && !sites.has(screen.site)) throw new Error(ACCESS_CHANGED);
  for (const login of sites.values()) {
    try {
      if (screen?.site === login.site) {
        // Reinstalling the old session here would discard the owner's sign-in.
        if (screenStatus(core.sql, runId) !== "once") return false;
        await verifyScreen(core, task, login);
        screenFinished(core.sql, runId);
      } else if (!screen || !appUses(core.sql, runId)?.some(b => sameBinding(b, siteBinding(login)))) {
        await openIn(core, {}, task, login, false);
      }
    } catch (cause) {
      if (cause instanceof RestoreError) {
        await saved(core, task, login.site);
        showSite(core, runId, login.site);
        return false;
      }
      // The owner sees a reason even though no account use could be verified (E9).
      setMeta(core.sql, "apps.problem." + runId, { site: login.site, reason: "unverified" } satisfies SiteProblem);
      throw cause;
    }
  }
  return true;
}

async function verifyScreen(core: Core, task: Task, login: LoginShown) {
  const site = login.site;
  return core.machine.withDisk(async () => {
    checkAccount(core, task, login);
    const stdin = JSON.stringify({ site, path: googleAppPath(site) });
    const done = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "check"], { stdin });
    if (done.code === NO_TAB && task.status === "running") return false;
    if (done.code === SIGNED_OUT) throw new RestoreError(`${site} is still asking for sign-in.`);
    if (done.code !== 0) throw new Error(`Could not verify the open ${site} page.`);
    const current = await saved(core, task, site);
    if (!sameBinding(siteBinding(current), siteBinding(login))) throw new Error(ACCESS_CHANGED);
    recordUse(core.sql, task.id, siteBinding(login));
    core.log("command", `Verified the open ${site} page`, task.id);
    return true;
  });
}

export async function loginCall(core: Core, deps: LoginDeps, body: LoginAsk): Promise<LoginAnswer> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, error: "No run is going. Signing in belongs to a run." };
  const site = typeof body.site === "string" ? siteOf(body.site.trim().slice(0, 200)) : null;
  if (!site) return { ok: false, error: "usage: egg-login <site> [--renew]" };
  if (typeof body.approval === "string" && body.approval)
    return { ok: false, error: legacyAccessError(core.sql, run.id, body.approval) };
  const task: Task = { id: run.id, status: "running" };
  try {
    const login = await saved(core, task, site);
    return { ok: true, opened: await openIn(core, deps, task, login, body.renew === true) };
  } catch (cause) {
    return { ok: false, error: errorText(cause) };
  }
}

/** A session that ran out is renewed once and tried again. */
async function openIn(core: Core, deps: LoginDeps, task: Task, login: LoginShown, renewFirst: boolean): Promise<string> {
  const { site } = login;
  if (!renewFirst) {
    // A repeated site_open must not overwrite a completed sign-in with the
    // original session that Google challenged. Reopen only a missing tab.
    if (task.status === "running" && googleAppPath(site) && openedLogins(core.sql).some(o => o.site === site) &&
        appUses(core.sql, task.id)?.some(b => sameBinding(b, siteBinding(login))) && await verifyScreen(core, task, login))
      return `${site} is open in your browser.`;
    const first = await install(core, task, login);
    if (first.code === 0) return first.out;
    if (first.code !== SIGNED_OUT) throw new Error(first.out || "The session could not be put in the browser.");
  }
  const renewed = await renew(core, deps, task, login);
  if (renewed) {
    const again = await install(core, task, renewed, true);
    if (again.code === 0) return again.out;
    if (again.code !== SIGNED_OUT) throw new Error(again.out || "The session could not be put in the browser.");
    const provider = googleAppPath(site) ? "Google" : site;
    throw new RestoreError(`The Mac renewed the saved session for ${site}, but ${provider} still requires verification on the helper's computer.`);
  }
  throw new RestoreError(`The owner's Mac could not renew the saved session for ${site}. Try again when Opal is running on the Mac.`);
}

async function install(core: Core, task: Task, login: LoginShown, renewed = false) {
  return core.machine.withDisk(async () => {
    const { site, at } = login;
    checkAccount(core, task, login);
    const conflicts = openedLogins(core.sql).filter(other => overlap(login, other));
    if (conflicts.length) {
      await clearSessions(core, conflicts);
      checkAccount(core, task, login);
    }
    const opened = await core.hub().loginOpen(site, { helper: core.id, run: task.id, version: at });
    if ("error" in opened) throw new Error(opened.error);
    checkAccount(core, task, opened.login);
    const use = siteBinding(login);
    if (opened.login.at !== at || !sameBinding(use, siteBinding(opened.login))) throw new Error(ACCESS_CHANGED);
    rememberLogin(core.sql, { site, domains: opened.login.domains, origins: opened.session.origins.map((o: { origin: string }) => o.origin) });
    const stdin = JSON.stringify({ site, path: googleAppPath(site), session: opened.session, ...(renewed ? { renewed } : {}) });
    const done = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "open"], { stdin });
    if (done.code === 0) {
      const current = await core.hub().login(site);
      if (!current || !sameBinding(use, siteBinding(current))) throw new Error(ACCESS_CHANGED);
      checkAccount(core, task, current);
      recordUse(core.sql, task.id, use);
      core.log("command", `Opened ${site} with the saved sign-in`, task.id);
    }
    return { code: done.code, out: firstLine(done.code === 0 ? done.out : done.err || done.out) };
  });
}

async function renew(core: Core, deps: LoginDeps, task: Task, login: LoginShown): Promise<LoginShown | null> {
  const hub = core.hub();
  const { site } = login;
  const before = await saved(core, task, site);
  if (!sameBinding(siteBinding(before), siteBinding(login))) throw new Error(ACCESS_CHANGED);
  if (before.at !== login.at) return before;
  if (!(await hub.listening())) return null;
  check(core, task, site);
  await hub.nudge({ type: "login", site });
  const wait = deps.wait ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let waited = 0; waited < RENEW_WAIT_MS; waited += RENEW_STEP_MS) {
    await wait(RENEW_STEP_MS);
    const current = await hub.login(site);
    if (!current || !sameBinding(siteBinding(current), siteBinding(login))) throw new Error(ACCESS_CHANGED);
    checkAccount(core, task, current);
    if (current.at !== login.at) return current;
  }
  return null;
}

/** Called under the machine's disk lock. On failure leave the sessions tracked for cleanup. */
async function clearSessions(core: Core, open: ReturnType<typeof openedLogins>): Promise<void> {
  if (!open.length) return;
  const done = await core.machine.run(["node", `${BIN}/egg-login.mjs`, "forget"], { stdin: JSON.stringify({ logins: open }) });
  if (done.code !== 0) throw new Error(`Signing out of ${open.map(o => o.site).join(", ")} failed: ${firstLine(done.err || done.out)}`);
  clearedLogins(core.sql, open);
}

/** Clear every session installed since the previous cleanup, retrying after an interrupted run. */
export async function forgetLogins(core: Core): Promise<void> {
  if (!openedLogins(core.sql).length || !core.machine.running) return;
  await core.machine.withDisk(() => clearSessions(core, openedLogins(core.sql)));
}

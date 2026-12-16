// One interpretation of Apps across the Mac, voice and cloud helpers (E1, E7–E10).
import { z } from "zod";
import type { ConnectionShown } from "./connections.ts";
import type { LoginShown, LoginsView } from "./logins.ts";
import { mailReadIntent, personalWebsite, PERSONAL_WEBSITES } from "./personal-websites.ts";

export const AppBinding = z.strictObject({ kind: z.enum(["site", "direct"]), id: z.string().min(1), at: z.string().min(1) });
export type AppBinding = z.infer<typeof AppBinding>;
export type AppInventory = { connections: ConnectionShown[]; logins: LoginShown[] };
export type AppStatus = { revision: number; connectedApps: string[]; facts: string; sitesChecked: boolean; catalogChecked: boolean };
export type AppsView = { status: AppStatus; catalog: { cloud: boolean; own: boolean; connections: ConnectionShown[] }; websites: LoginsView };
type Website = Pick<LoginShown, "site" | "at" | "binding">;

export const siteBinding = (l: Website): AppBinding => ({ kind: "site", id: l.site, at: l.binding ?? l.at });
export const directBinding = (c: ConnectionShown): AppBinding => ({ kind: "direct", id: c.slug, at: c.at });
export const sameBinding = (a: AppBinding, b: AppBinding) => a.kind === b.kind && a.id === b.id && a.at === b.at;

// These public names need no website shortcut in the picker. Other private hosts are
// disclosed to the model only when the owner actually names the hostname.
const publicSites = new Map([["github.com", "GitHub"], ["slack.com", "Slack"], ["linear.app", "Linear"], ["notion.so", "Notion"]]);
export const siteLabel = (site: string) => personalWebsite(site)?.name ?? publicSites.get(site);
const nameOf = (c: ConnectionShown) => personalWebsite(c.slug)?.name ?? c.name;
const mentions = (words: string, name: string) => !!name && new RegExp(`(?:^|[^a-z0-9_-])${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^a-z0-9_-])`, "i").test(words);
export const visibleSite = (site: string, request: string) => !!siteLabel(site) || mentions(request, site);
export const visibleConnection = (c: ConnectionShown, request: string) => c.how !== "address" || mentions(request, c.name);
const names = (label: string) => {
  const app = personalWebsite(label);
  return app ? [app.name, app.app, app.site, ...app.aliases.filter(a => !["email", "files", "shopping", "e-commerce", "ecommerce"].includes(a))] : [label];
};

/** "Check email" can use a connected Gmail only when no other mailbox competes.
 * A private server is never selected implicitly. A second mail host can still
 * make the request ambiguous without exposing that host to the model. */
export function mailboxBinding(inventory: AppInventory & { sitesChecked?: boolean; catalogChecked?: boolean }): AppBinding | undefined {
  if (inventory.sitesChecked === false || inventory.catalogChecked === false) return;
  const mail = /(?:^|[.\s_-])(?:e?mail|mailbox|webmail|inbox|fastmail|outlook|hotmail|exchange|protonmail|icloud|zoho)(?:$|[.\s_-])/i;
  let gmail: AppBinding | undefined;
  for (const c of inventory.connections) {
    if (c.state !== "on") continue;
    if (c.how !== "address" && personalWebsite(nameOf(c))?.app === "gmail") gmail = directBinding(c);
    else if (mail.test(c.slug) || mail.test(c.name)) return;
  }
  for (const login of inventory.logins) {
    if (login.site === "mail.google.com") gmail = siteBinding(login);
    else if (mail.test(login.site)) return;
  }
  return gmail;
}

/** Select only routes actually named by this task. Explicit site and saved personal
 * shortcuts win, then direct connections. Never bind by a substring of an app name. */
export function requestedBindings(inventory: AppInventory, request: string): AppBinding[] {
  const selected = new Map<string, AppBinding>();
  // A recipient's domain is not a request to use its provider.
  const words = request.includes("@") ? request.split(/\s+/).filter(w => !w.includes("@")).join(" ") : request;
  for (const c of inventory.connections) {
    const name = nameOf(c);
    if (c.state === "on" && visibleConnection(c, words) && [c.slug, ...names(name)].some(n => mentions(words, n))) selected.set(name, directBinding(c));
  }
  for (const login of inventory.logins) {
    const label = siteLabel(login.site) ?? login.site;
    if (mentions(words, login.site) || ((!selected.has(label) || personalWebsite(login.site)) && names(label).some(n => mentions(words, n))))
      selected.set(label, siteBinding(login));
  }
  if (!selected.size && mailReadIntent(request)) {
    const mailbox = mailboxBinding(inventory);
    if (mailbox) return [mailbox];
  }
  return [...selected.values()].sort((a, b) => a.id.localeCompare(b.id));
}

/** The model sees the public projection, never a secret, URL, or owner identifier. */
export function appConnectionFacts(connections: readonly ConnectionShown[], logins: readonly Website[], request = "", complete = true) {
  const websites = new Map<string, string>();
  const direct = new Map<string, string>();
  const expired = new Set<string>();
  for (const l of logins) {
    const label = siteLabel(l.site);
    if (visibleSite(l.site, request)) websites.set(label ?? l.site, siteBinding(l).at);
  }
  for (const c of connections) {
    if (!visibleConnection(c, request)) continue;
    if (c.state === "on") direct.set(nameOf(c), c.at);
    else if (c.state === "again") expired.add(nameOf(c));
  }
  const connectedApps = [...new Set([...direct.keys(), ...websites.keys()])].sort();
  const known = [...PERSONAL_WEBSITES.map(a => a.name), ...publicSites.values()];
  const missing = complete ? known.filter(n => !connectedApps.includes(n) && !expired.has(n)) : [];
  const facts = [
    "Opal's Apps is the source of truth for current connections. Opal and every helper share these connections. Helpers can read connected apps and open saved sites without another approval within their access limits. This replaces earlier reports.",
    ...connectedApps.map(name => {
      const how = [direct.has(name) && "directly", websites.has(name) && "through a saved website sign-in"].filter(Boolean);
      return `${name} is connected ${how.join(" and ")}.` +
        (websites.get(name) ? ` Sign-in version: ${websites.get(name)}.` : "") +
        (direct.get(name) ? ` Direct version: ${direct.get(name)}.` : "");
    }),
    ...[...expired].filter(name => !connectedApps.includes(name)).sort().map(name => `${name} needs a new direct connection.`),
    ...(missing.length ? ["No current connection in Apps for " + missing.join(", ") + "."] : []),
    ...(!complete ? ["The connection check is incomplete. Recheck before offering setup."] : []),
    "A connection describes setup only. Only a completed read verifies data access. A new sign-in may use a different account. Verify current data again. Unlisted apps are unknown. Pending work, a missing tool or a helper's permission limit does not mean the owner lacks access.",
  ].join(" ");
  return { connectedApps, facts };
}

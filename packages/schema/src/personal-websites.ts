import { siteOf } from "./logins.ts";

/** Browser sign-in shortcuts in Apps and in Opal's setup guides. */
export const PERSONAL_WEBSITES = [
  { app: "gmail", name: "Gmail", site: "mail.google.com", aliases: ["gmail", "google mail", "email"] },
  { app: "googledrive", name: "Google Drive", site: "drive.google.com", aliases: ["gdrive", "files"] },
  { app: "googlecalendar", name: "Google Calendar", site: "calendar.google.com", aliases: ["gcal"] },
  { app: "amazon", name: "Amazon", site: "amazon.com", aliases: ["shopping", "ecommerce", "e-commerce"] },
] as const;

/** Match an app name, provider slug or website without confusing a search substring with a connection. */
export function personalWebsite(name: string) {
  const key = name.toLowerCase().replace(/[\s_-]/gu, "");
  const site = siteOf(name);
  return PERSONAL_WEBSITES.find(app => app.app === key || app.site === site
    || (app.app === "gmail" && key === "googlemail") || (app.app === "googledrive" && key === "gdrive")
    || (app.app === "googlecalendar" && (key === "calendar" || key === "gcal")));
}

/** Only send public app labels to voice and chat. A private host may be confirmed
 * when the owner already named it. No server addresses, accounts or credentials. */
export function appConnectionFacts(connections: readonly import("./connections.ts").ConnectionShown[], logins: readonly { site: string; at: string }[], request = "", complete = true) {
  const websites = new Map<string, string>();
  const direct = new Set<string>();
  const mentioned = (host: string) => request.toLowerCase().includes(host.toLowerCase());
  for (const { site, at } of logins) {
    const app = personalWebsite(site);
    if (app || mentioned(site)) websites.set(app?.name ?? site, at);
  }
  for (const c of connections) {
    if (c.state === "on" && (c.how !== "address" || mentioned(c.name))) direct.add(personalWebsite(c.slug)?.name ?? c.name);
  }
  const connectedApps = [...new Set([...direct, ...websites.keys()])].sort();
  const missing = complete ? PERSONAL_WEBSITES.filter(a => !connectedApps.includes(a.name)).map(a => a.name) : [];
  const facts = [
    "Opal's Apps is the source of truth for current connections. Opal and every helper share these connections. This replaces earlier reports.",
    ...connectedApps.map(name => {
      const how = [direct.has(name) && "directly", websites.has(name) && "through a saved website sign-in"].filter(Boolean);
      const saved = websites.get(name);
      return `${name} is connected ${how.join(" and ")}.` + (saved ? ` Sign-in version: ${saved}.` : "");
    }),
    ...(missing.length ? ["No current connection in Apps for " + missing.join(", ") + "."] : []),
    "A connection describes setup only. Only a completed read verifies data access. A new sign-in may use a different account. Verify current data again. Unlisted apps are unknown. Pending work, a missing tool or a helper's permission limit does not mean the owner lacks access.",
  ].join(" ");
  return { connectedApps, facts };
}

// Look for an existing route first. Only the owner presses Connect, enters a key, or signs in.
import { siteOf, type CatalogEntry, type ConnectionsState, type SetupGuide } from "@egg/schema";
import type { Services } from "../services.ts";

export type Guide = SetupGuide & { title: string };
export type Resolution = Guide | string;
export const short = (value: string) => value.toLowerCase().replace(/[\s_-]/gu, "");
export const cloudStep = "In Settings → General → Connections, choose Cloud → Set up and finish the browser sign-in.";
const googleApps: Record<string, [string, string] | undefined> = {
  gmail: ["Gmail", "mail.google.com"], googlecalendar: ["Google Calendar", "calendar.google.com"], googledrive: ["Google Drive", "drive.google.com"],
};

function appGuide(title: string, name: string, ...steps: string[]): Guide {
  return { title, target: { kind: "app", name }, steps };
}

export async function siteSetup(s: Services, name: string): Promise<Resolution> {
  const site = siteOf(name);
  if (!site) return "Give the website the owner wants to sign in to.";
  const step = `In Apps, search for ${site}, choose Sign in, then save the session after signing in.`;
  if (!s.reach.own) return { title: `Set up a login for ${site}?`, target: { kind: "cloud" }, steps: [cloudStep, step] };
  if ((await s.logins.view()).logins.some(l => l.site === site)) return `A website login for ${site} is already saved. Use it in the helper's browser.`;
  return appGuide(`Sign in to ${site}?`, site, step);
}

export async function appSetup(s: Services, name: string, background = false): Promise<Resolution> {
  const slug = short(name);
  const google = Object.hasOwn(googleApps, slug) ? googleApps[slug] : undefined;
  const display = google?.[0] ?? name;
  if (!s.reach.connected) return { title: "Set up app connections?", target: { kind: "cloud" }, steps: [cloudStep, `Open Apps in Settings and search for ${display}.`] };
  const matches = (id: string, label: string) => short(id) === slug || short(label) === slug;
  const owned = s.reach.begun ? (await s.reach.call<ConnectionsState>("GET", "/connections")).connections : [];
  const existing = owned.find(a => matches(a.slug, a.name));
  if (existing?.state === "on") return `${existing.name} is already connected.`;

  const source = (await s.sources.status()).sources.find(entry => entry.source === "composio");
  if (source?.connected) {
    const signed = await s.sources.signedIn("composio");
    const connected = signed.find(a => matches(a.app, a.name));
    if (connected) return `${connected.name} is already connected.`;
  }
  if (existing?.state === "again") return appGuide(`Reconnect ${existing.name}?`, existing.name, `Select ${existing.name} under Connected and choose Sign in again.`);
  const site = google?.[1];
  if (!background && site && s.reach.own && (await s.logins.view()).logins.some(l => l.site === site)) {
    return `A website login for ${site} is already saved. Use it in the helper's browser.`;
  }

  const catalog = await s.reach.call<{ apps: CatalogEntry[] }>("GET", `/catalog?q=${encodeURIComponent(display)}`);
  const entry = catalog.apps.find(a => matches(a.slug, a.name));
  if (entry) {
    const action = entry.kind === "key" ? "enter the requested key and choose Connect" : "choose Connect and finish signing in";
    return appGuide(`Connect ${entry.name}?`, entry.name, `In Apps, select ${entry.name}, ${action}.`);
  }
  if (source?.connected) {
    const apps = await s.sources.apps("composio", display, true);
    const app = apps.find(a => matches(a.app, a.name));
    if (!app) return `No matching app in the available catalog for ${display}.`;
    // The signed-in list is bounded; confirm this account before offering a new sign-in.
    if ((await s.sources.app("composio", app.app)).connected) return `${app.name} is already connected.`;
    return appGuide(`Connect ${app.name}?`, app.name, `In Apps, select ${app.name}, choose Connect and finish signing in.`);
  }
  if (!google) return appGuide(`Find a connection for ${display}?`, "",
    "If the app publishes an MCP server address, enter it in Apps and choose Connect.",
    `To check the paid Composio catalog, select Composio, enter its API key and search for ${display}.`,
    ...(s.reach.own ? ["For browser access, enter the website in Apps, choose Sign in and save the session."] : []));
  const steps = ["For an app connection, select Composio in Apps and enter its API key. Composio is a paid option.",
    `Search for ${display}, choose Connect and finish signing in.`];
  if (!background && s.reach.own) steps.push(`For access through a helper's browser, search for ${site} in Apps, choose Sign in and save the session.`);
  return appGuide(`Set up ${display}?`, "Composio", ...steps);
}

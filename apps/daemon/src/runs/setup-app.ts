// Look for an existing route first. Only the owner presses Connect, enters a key, or signs in.
import { PERSONAL_WEBSITES, siteOf, type CatalogEntry, type ConnectionsState, type SetupGuide } from "@egg/schema";
import type { Services } from "../services.ts";

export type Guide = SetupGuide & { title: string };
export type Resolution = Guide | string;
export const short = (value: string) => value.toLowerCase().replace(/[\s_-]/gu, "");
export const accountStep = "In Settings → General → Account, choose Sign in to Opal.";
export const cloudStep = "In Settings → General → Connections, choose Cloud → Set up and finish the browser sign-in.";
const personalWebsite = (name: string) => PERSONAL_WEBSITES.find(app => app.app === short(name) || app.site === siteOf(name));

function appGuide(title: string, name: string, ...steps: string[]): Guide {
  return { title, target: { kind: "app", name }, steps };
}

export async function siteSetup(s: Services, name: string): Promise<Resolution> {
  const site = personalWebsite(name)?.site ?? siteOf(name);
  if (!site) return "Give the website the owner wants to sign in to.";
  const step = `In Apps, search for ${site} and choose Sign in. After signing in, return to Opal and select “I’ve already signed in”.`;
  if (!s.cloud.connected && s.reach.connected) return { title: "Sign in to Opal?", target: { kind: "account" }, steps: [accountStep, step] };
  if (!s.cloud.connected) return { title: `Set up a login for ${site}?`, target: { kind: "cloud" }, steps: [cloudStep, step] };
  if ((await s.logins.view()).logins.some(l => l.site === site)) return `A website login for ${site} is already saved. Use site_open for ${site} on a helper's cloud computer.`;
  return appGuide(`Sign in to ${site}?`, site, step);
}

export async function appSetup(s: Services, name: string, background = false): Promise<Resolution> {
  const personal = personalWebsite(name);
  if (personal && !background) return siteSetup(s, personal.site);
  const slug = personal?.app ?? short(name);
  const display = personal?.name ?? name;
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
  if (!personal) return appGuide(`Find a connection for ${display}?`, "",
    "If the app publishes an MCP server address, enter it in Apps and choose Connect.",
    `To check the paid Composio catalog, select Composio, enter its API key and search for ${display}.`,
    ...(s.cloud.connected ? ["For browser access, enter the website in Apps, choose Sign in, then return and select “I’ve already signed in”."] : []));
  return appGuide(`Set up ${display}?`, "Composio",
    "For Heartbeat checks, select Composio in Apps and enter its API key.",
    `Search for ${display}, choose Connect and finish signing in.`);
}

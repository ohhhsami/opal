// Look for an existing route first. Only the owner presses Connect, enters a key, or signs in.
import { personalWebsite, siteOf, type CatalogEntry, type SetupGuide } from "@egg/schema";
import { appConnections } from "../cloud/app-access.ts";
import type { Services } from "../services.ts";

export type Guide = SetupGuide & { title: string };
// Only a verified result clears a waiting guide. Plain messages include outages and sign-ins in progress.
export type Resolution = Guide | { ready: string } | string;
export const ready = (message: string) => ({ ready: message });
export const short = (value: string) => value.toLowerCase().replace(/[\s_-]/gu, "");
export const accountStep = "In Settings → General → Account, choose Sign in to Opal.";
export const cloudStep = "In Settings → General → Connections, choose Cloud → Set up and finish the browser sign-in.";

function appGuide(title: string, name: string, ...steps: string[]): Guide {
  return { title, target: { kind: "app", name }, steps };
}

export async function siteSetup(s: Services, name: string): Promise<Resolution> {
  const site = personalWebsite(name)?.site ?? siteOf(name);
  if (!site) return "Give the website the owner wants to sign in to.";
  const step = `In Apps, search for ${site} and choose Sign in. After signing in, return to Opal and select “Save my sign in”.`;
  if (!s.cloud.connected && s.reach.connected) return { title: "Sign in to Opal?", target: { kind: "account" }, steps: [accountStep, step] };
  if (!s.cloud.connected) return { title: `Set up a login for ${site}?`, target: { kind: "cloud" }, steps: [cloudStep, step] };
  const view = await s.logins.view();
  if (view.logins.some(l => l.site === site)) {
    const label = personalWebsite(site)?.name ?? site;
    return ready(`${label} is already connected through a saved website sign-in. A saved session alone does not verify a read. Use site_open for ${site} on a helper's cloud computer. Verify the result there before reporting it.`);
  }
  if (view.open === site) return `Sign-in for ${site} is in progress. Wait for the save to finish before checking again.`;
  return appGuide(`Sign in to ${site}?`, site, step);
}

export async function appSetup(s: Services, name: string): Promise<Resolution> {
  if (short(name) === "composio") return "That integration is retired. Check the requested app by name.";
  const personal = personalWebsite(name.replace(/\s+(?:via |through |on |\()?composio\)?$/i, "").trim());
  const site = personal?.site ?? siteOf(name);
  // A working website wins. Its absence alone cannot rule out a direct connection in Apps.
  const website = site ? await siteSetup(s, site).catch(() => null) : undefined;
  if (website && typeof website !== "string" && "ready" in website) return website;
  const slug = short(name);
  const display = name;
  if (!s.reach.connected && website) return website;
  if (!s.reach.connected) return { title: "Set up app connections?", target: { kind: "cloud" }, steps: [cloudStep, `Open Apps in Settings and search for ${display}.`] };
  const matches = (id: string, label: string) => short(id) === slug || short(label) === slug;
  const { connections } = await appConnections(s);
  const matching = connections.filter(a => matches(a.slug, a.name) || (personal && personalWebsite(a.slug)?.app === personal.app));
  const existing = matching.find(a => a.state === "on") ?? matching[0];
  if (existing?.state === "on") return ready(`${existing.name} is already connected.`);

  if (website === null) throw new Error("Website access could not be verified.");
  if (existing?.state === "again") return appGuide(`Reconnect ${existing.name}?`, existing.name, `Select ${existing.name} under Connected and choose Sign in again.`);
  if (website) return website;
  const catalog = await s.reach.call<{ apps: CatalogEntry[] }>("GET", `/catalog?q=${encodeURIComponent(display)}`);
  const entry = catalog.apps.find(a => matches(a.slug, a.name));
  if (entry) {
    const action = entry.kind === "key" ? "enter the requested key and choose Connect" : "choose Connect and finish signing in";
    return appGuide(`Connect ${entry.name}?`, entry.name, `In Apps, select ${entry.name}, ${action}.`);
  }
  return appGuide(`Find a connection for ${display}?`, "",
    `In Apps, search for ${display} or its website.`,
    "If the app publishes an MCP server address, enter it in Apps and choose Connect.",
    ...(s.cloud.connected ? ["For browser access, enter the website in Apps, choose Sign in, then return and select “Save my sign in”."] : []));
}

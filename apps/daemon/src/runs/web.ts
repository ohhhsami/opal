// Reading the web from this computer, for a hatchling whose scope allows the internet (plan/05-agent-runtime.md).
// The whole web, or only the hosts in its scope. Searching is for the whole web only: results point anywhere.

export const WEB_TOOLS = ["WebFetch", "WebSearch"];

/** True when the host is one of the scope's hosts, or a subdomain of one. */
export function hostAllowed(web: boolean | string[] | undefined, url: unknown): boolean {
  if (web === true) return true;
  if (!Array.isArray(web) || typeof url !== "string") return false;
  let host: string;
  try { host = new URL(url).hostname.toLowerCase(); } catch { return false; }
  return web.some((h) => { const base = h.toLowerCase().replace(/^\*\./, ""); return host === base || host.endsWith(`.${base}`); });
}

export const mayFetch = (web: boolean | string[] | undefined): boolean => web === true || (Array.isArray(web) && web.length > 0);
export const maySearch = (web: boolean | string[] | undefined): boolean => web === true;

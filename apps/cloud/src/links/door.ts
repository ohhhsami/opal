// Where the worker lets a private link in. A link's own address is /l/...; a browser that opened a link to Opal
// carries its key, and everything it asks goes to Opal on the Mac for as long as the link lives. plan/52-private-links.md.
import { copyHub } from "../copy.ts";
import { linkCopy, sharedDomain } from "../shared-domain.ts";
import { LINK_COOKIE, LINK_VIA } from "@egg/schema";

const HELD = new RegExp(`(?:^|;\\s*)${LINK_COOKIE}=([\\w-]+)`);

/** The request as the hub gets it: which door it came through is the worker's to say, never the caller's. */
export function through(request: Request, door: "link" | "tunnel" | null): Request {
  const headers = new Headers(request.headers);
  if (door) headers.set(LINK_VIA, door);
  else headers.delete(LINK_VIA);
  return new Request(request, { headers });
}

/** null when the request is not a link's: the worker goes on as it always has. */
export async function linkDoor(request: Request, env: Env, url: URL): Promise<Response | null> {
  const own = url.pathname === "/l" || url.pathname.startsWith("/l/");
  const held = HELD.exec(request.headers.get("cookie") ?? "")?.[1];
  const domain = sharedDomain(env);
  // The account host never serves a private Mac tunnel.
  if (url.hostname === domain) return null;
  const copy = linkCopy(domain, url.hostname);
  if (domain && url.hostname.endsWith(`.${domain}`) && !copy) return new Response("Not found", { status: 404 });
  // A shared link host must never serve account pages or the API, even after the link ends.
  if (copy) {
    if (!own && !held) return new Response("Link ended", { status: 404 });
    return env.HUB.getByName(copyHub(copy)).fetch(through(request, "link"));
  }
  if (!own && !held) return null;
  // Links are the owner's own cloud's. A key that opens nothing leaves the worker's own pages as they are.
  const hub = env.HUB.getByName("egg");
  if (!own && (await hub.linkKind(held!)) !== "opal") return null;
  return hub.fetch(through(request, "link"));
}

// Settings, Apps: apps from Opal's own catalog (plan/58-connections.md). The owner's own cloud keeps each sign-in;
// this side only passes what the owner typed up once, and gets back the apps and how each was connected.
import type { CatalogEntry, ConnectionAdded, ConnectionsState } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { said } from "./wallet.ts";

/** `cloud`: the owner's own cloud is set up. Connections live only there. */
export type ConnectionsView = ConnectionsState & { cloud: boolean };

export function connectionRoutes(r: Router, services: () => Services): void {
  const cloud = () => services().cloud;
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    if (!cloud().connected) throw new HttpError(409, "Set up the cloud first");
    return cloud().call<T>(method, path, body).catch((e: Error) => { throw new HttpError(409, said(e)); });
  };
  const view = async (): Promise<ConnectionsView> =>
    cloud().connected ? { cloud: true, ...(await call<ConnectionsState>("GET", "/connections")) } : { cloud: false, connections: [] };
  const slug = (s: string | undefined): string => {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(s ?? "")) throw new HttpError(404, "No such app");
    return s!;
  };
  r.get("/api/connections", () => view());
  r.get("/api/connections/catalog", (c) => call<{ apps: CatalogEntry[] }>("GET", `/catalog?q=${encodeURIComponent((c.query.get("q") ?? "").slice(0, 60))}`));
  r.post("/api/connections", async (c) => {
    const b = await c.body<{ slug?: unknown; url?: unknown }>();
    const body = typeof b.slug === "string" ? { slug: b.slug } : typeof b.url === "string" ? { url: b.url.trim() } : null;
    if (!body) throw new HttpError(400, "Name an app or an https address");
    const added = await call<ConnectionAdded>("POST", "/connections", body);
    return "link" in added ? added : { cloud: true, ...added };
  });
  r.put("/api/connections/:slug", async (c) => {
    const { fields } = await c.body<{ fields?: unknown }>();
    const trimmed = Object.fromEntries(Object.entries(fields && typeof fields === "object" ? fields : {}).map(([k, v]) => [k, String(v ?? "").trim()]));
    return { cloud: true, ...(await call<ConnectionsState>("PUT", `/connections/${slug(c.params.slug)}`, { fields: trimmed })) };
  });
  r.delete("/api/connections/:slug", async (c) => ({ cloud: true, ...(await call<ConnectionsState>("DELETE", `/connections/${slug(c.params.slug)}`)) }));
}

// Settings, Apps: apps from Opal's own catalog (plan/58-connections.md). The worker keeps each sign-in: the owner's
// own, else the shared one (reach.ts, plan/50-shared-reach.md). This side only passes what the owner typed up once,
// and gets back the apps and how each was connected.
import type { CatalogEntry, ConnectionAdded, ConnectionsState } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { appConnections, appStatus, appsChanged, appsView } from "./app-access.ts";
import { said } from "./wallet.ts";

/** `cloud`: there is a worker to keep them, the owner's own or the shared one. */
export type ConnectionsView = ConnectionsState & { cloud: boolean; own: boolean };

export function connectionRoutes(r: Router, services: () => Services): void {
  const reach = () => services().reach;
  const call = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    if (!reach().connected) throw new HttpError(409, "Set up the cloud first");
    return reach().call<T>(method, path, body).catch((e: Error) => { throw new HttpError(409, said(e)); });
  };
  // Nothing kept on the shared worker yet: there is nothing to list, and it is not asked.
  const view = async (): Promise<ConnectionsView> => {
    const worker = reach();
    const state = await appConnections(services()).catch((e: Error) => { throw new HttpError(409, said(e)); });
    return { ...state, cloud: worker.connected, own: worker.own };
  };
  const slug = (s: string | undefined): string => {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(s ?? "")) throw new HttpError(404, "No such app");
    return s!;
  };
  r.get("/api/connections", () => view());
  r.get("/api/apps/access", () => appsView(services()));
  r.get("/api/apps/status", c => appStatus(services(), (c.query.get("name") ?? "").slice(0, 100)));
  r.get("/api/connections/catalog", (c) => call<{ apps: CatalogEntry[] }>("GET", `/catalog?q=${encodeURIComponent((c.query.get("q") ?? "").slice(0, 60))}`));
  r.post("/api/connections", async (c) => {
    const b = await c.body<{ slug?: unknown; url?: unknown }>();
    const body = typeof b.slug === "string" ? { slug: b.slug } : typeof b.url === "string" ? { url: b.url.trim() } : null;
    if (!body) throw new HttpError(400, "Name an app or an https address");
    const s = services();
    const added = await call<ConnectionAdded>("POST", "/connections", body);
    appsChanged(s);
    return "link" in added ? added : { cloud: true, ...added };
  });
  r.put("/api/connections/:slug", async (c) => {
    const { fields } = await c.body<{ fields?: unknown }>();
    const trimmed = Object.fromEntries(Object.entries(fields && typeof fields === "object" ? fields : {}).map(([k, v]) => [k, String(v ?? "").trim()]));
    const app = slug(c.params.slug);
    const s = services();
    const result = await call<ConnectionsState>("PUT", `/connections/${app}`, { fields: trimmed });
    appsChanged(s);
    s.heartbeat.apps.clear("catalog", app);
    return { cloud: true, ...result };
  });
  r.delete("/api/connections/:slug", async (c) => {
    const app = slug(c.params.slug);
    const s = services();
    const result = await call<ConnectionsState>("DELETE", `/connections/${app}`);
    appsChanged(s);
    s.heartbeat.apps.clear("catalog", app);
    return { cloud: true, ...result };
  });
}

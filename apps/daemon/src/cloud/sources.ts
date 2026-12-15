// Catalog MCP actions only. The worker holds the credentials (plan/58-connections.md).
import { CONNECTION_ACTION, CONNECTION_SLUG, type SourceAction, type SourceRan } from "@egg/schema";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { said } from "./wallet.ts";

export class Sources {
  private s: Services;
  constructor(services: Services) { this.s = services; }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (!this.s.reach.begun) throw new Error("No catalog connection");
    return this.s.reach.call<T>(method, path, body).catch((e: Error) => { throw new Error(said(e)); });
  }

  /** What can be done in an app the owner signed in to: plan/43-app-actions.md. */
  async actions(app: string, query: string): Promise<SourceAction[]> {
    return (await this.call<{ actions?: SourceAction[] }>("GET", `/actions?app=${encodeURIComponent(app)}&q=${encodeURIComponent(query.slice(0, 120))}`)).actions ?? [];
  }

  /** Does one as the owner's account. Whether Opal may is decided before this: its app tool. */
  run(action: string, args: Record<string, unknown>, readApp?: string, stamp?: string): Promise<SourceRan> {
    return this.call<SourceRan>("POST", `/actions/${encodeURIComponent(action)}`, { args, readApp, stamp });
  }
}

export function sourceRoutes(r: Router, services: () => Services): void {
  const call = <T>(work: Promise<T>) => work.catch((e: Error) => { throw new HttpError(409, e.message.slice(0, 160)); });
  r.get("/api/apps/actions", async c => {
    const app = c.query.get("app") ?? "";
    if (!CONNECTION_SLUG.test(app)) throw new HttpError(400, "Name a catalog app");
    return { actions: await call(services().sources.actions(app, c.query.get("q") ?? "")) };
  });
  r.post("/api/apps/run", async c => {
    const b = await c.body<{ action?: unknown; args?: unknown; stamp?: unknown }>();
    if (typeof b.action !== "string" || !CONNECTION_ACTION.test(b.action)) throw new HttpError(400, "Choose a catalog action");
    const args = b.args && typeof b.args === "object" && !Array.isArray(b.args) ? b.args as Record<string, unknown> : {};
    return call(services().sources.run(b.action, args, undefined, typeof b.stamp === "string" ? b.stamp : undefined));
  });
}

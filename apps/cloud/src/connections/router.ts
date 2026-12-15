// The worker's routes for apps from Opal's own catalog (plan/58-connections.md), on the owner's own worker and, for a
// copy with none, on the shared one under the copy's own address (plan/50-shared-reach.md). Two carry no bearer: the
// sign-in coming back, whose state is sealed in that copy's hub and used once, and Opal's client metadata document.
import { ConnectionAdd, ConnectionKey, CONNECTION_SLUG } from "@egg/schema";
import { errorText, fail, json, readJson } from "../http.ts";
import type { Place } from "../copy.ts";
import type { Match } from "../routes.ts";
import { CATALOG } from "../../catalog/index.ts";
import { catalogOf } from "./connections.ts";
import { clientDocument } from "./oauth.ts";

const NAMES = new Set(["actionsFind", "actionRun", "catalog", "connections", "connectionAdd", "connectionKey", "connectionDelete"]);

/** A page for the browser that came back from a sign-in. A label and nothing else. */
const page = (label: string): Response => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Opal</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#fff;color:#111;font:500 20px system-ui,sans-serif">${label}</body>`,
  { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
);

/** The two routes with no bearer. null for any other route. A copy's are under its own address. */
export async function connectOpen(route: Match, url: URL, { hub, origin }: Place): Promise<Response | null> {
  if (route.name !== "connectBack" && route.name !== "connectClient") return null;
  if (route.name === "connectClient") {
    return new Response(JSON.stringify(clientDocument(`${origin}/connect/client.json`, `${origin}/connect/back`)), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
    });
  }
  const q = url.searchParams;
  if (q.get("error")) return page("Not connected");
  const done = await hub.connectionBack(q.get("state") ?? "", q.get("code") ?? "", q.get("iss"));
  return page("error" in done ? "Not connected" : `${done.name} connected`);
}

/** The daemon's routes, after the bearer was checked. null for any other route. */
export async function connectionsAsked(route: Match, request: Request, url: URL, { hub, origin }: Place): Promise<Response | null> {
  if (!NAMES.has(route.name)) return null;
  if (route.name === "actionsFind" || route.name === "actionRun") return actions(route, request, url, hub);
  const slug = route.params.slug ?? "";
  if (route.params.slug !== undefined && !CONNECTION_SLUG.test(slug)) return fail(404, "No such app");
  try {
    switch (route.name) {
      case "catalog":
        return json({ apps: catalogOf(CATALOG, url.searchParams.get("q") ?? "") });
      case "connections": {
        const state = await hub.connections();
        return json(url.searchParams.get("heartbeat") === "1" ? { ...state, heartbeat: true } : state);
      }
      case "connectionDelete":
        return json(await hub.connectionRemove(slug));
      case "connectionAdd": {
        const body = ConnectionAdd.safeParse(await readJson(request, 8 * 1024));
        if (!body.success) return fail(400, "Name an app or an https address");
        const added = await hub.connectionAdd(body.data, origin);
        return "error" in added ? fail(400, added.error) : json(added);
      }
      case "connectionKey": {
        const body = ConnectionKey.safeParse(await readJson(request, 16 * 1024));
        if (!body.success) return fail(400, "Fill it in");
        const put = await hub.connectionKey(slug, body.data.fields);
        return "error" in put ? fail(400, put.error) : json(put);
      }
      default:
        return fail(404, "unknown route");
    }
  } catch (cause) {
    return fail(400, errorText(cause));
  }
}

/** Opal on the Mac acting in an app (plan/43-app-actions.md). The Mac decides whether it may; this only does it. */
async function actions(route: Match, request: Request, url: URL, hub: DurableObjectStub<import("../hub.ts").Hub>): Promise<Response> {
  try {
    if (route.name === "actionsFind") {
      const app = url.searchParams.get("app") ?? "";
      if (!CONNECTION_SLUG.test(app)) return fail(400, "Name an app");
      return json({ actions: await hub.appActions(app, url.searchParams.get("q") ?? "") });
    }
    const action = await hub.appAction(route.params.action ?? "");
    if (!action) return fail(404, "No such action");
    const body = (await readJson(request, 256 * 1024)) as { args?: unknown; readApp?: unknown; stamp?: unknown } | null;
    if (body?.readApp !== undefined && typeof body.readApp !== "string") return fail(400, "Name the app to read");
    if (body?.stamp !== undefined && typeof body.stamp !== "string") return fail(400, "Check this app connection again");
    const args = body?.args && typeof body.args === "object" && !Array.isArray(body.args) ? (body.args as Record<string, unknown>) : {};
    return json(await hub.appRun(action, args, body?.readApp, typeof body?.stamp === "string" ? body.stamp : undefined));
  } catch (cause) {
    return fail(400, errorText(cause));
  }
}

// The worker's routes for apps from Opal's own catalog (plan/58-connections.md). Two carry no bearer: the sign-in
// coming back, whose state is sealed and used once, and Opal's client metadata document, which is public.
import { ConnectionAdd, ConnectionKey, CONNECTION_SLUG } from "@egg/schema";
import { errorText, fail, json, readJson } from "../http.ts";
import type { Place } from "../copy.ts";
import type { Match } from "../routes.ts";
import { page } from "../sources/router.ts";
import { clientDocument } from "./oauth.ts";

const NAMES = new Set(["catalog", "connections", "connectionAdd", "connectionKey", "connectionDelete"]);

/** The two routes with no bearer. null for any other route. Only the owner's own worker has them. */
export async function connectOpen(route: Match, url: URL, { hub, copy }: Place): Promise<Response | null> {
  if (route.name !== "connectBack" && route.name !== "connectClient") return null;
  if (copy) return fail(404, "unknown route");
  if (route.name === "connectClient") {
    return new Response(JSON.stringify(clientDocument(`${url.origin}/connect/client.json`, `${url.origin}/connect/back`)), {
      headers: { "content-type": "application/json", "cache-control": "public, max-age=3600" },
    });
  }
  const q = url.searchParams;
  if (q.get("error")) return page("Not connected");
  const done = await hub.connectionBack(q.get("state") ?? "", q.get("code") ?? "", q.get("iss"));
  return page("error" in done ? "Not connected" : `${done.name} connected`);
}

/** The daemon's routes, after the bearer was checked. null for any other route. */
export async function connectionsAsked(route: Match, request: Request, url: URL, { hub, origin, copy }: Place): Promise<Response | null> {
  if (!NAMES.has(route.name)) return null;
  if (copy) return fail(403, "That needs a cloud of your own");
  const slug = route.params.slug ?? "";
  if (route.params.slug !== undefined && !CONNECTION_SLUG.test(slug)) return fail(404, "No such app");
  try {
    switch (route.name) {
      case "catalog":
        return json({ apps: await hub.catalog(url.searchParams.get("q") ?? "") });
      case "connections":
        return json(await hub.connections());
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

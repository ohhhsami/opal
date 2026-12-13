// The worker's routes for sources of app events (plan/41-app-events.md). Two carry no bearer: the source's own
// deliveries, which it signs its own way, and the browser coming back from a sign-in, whose address is signed.
import { hookSig, sourceFieldsError, SourcePut, SOURCES, type SourceName } from "@egg/schema";
import { sameSecret } from "../auth.ts";
import { errorText, fail, json, readJson, readText } from "../http.ts";
import type { Place } from "../copy.ts";
import type { Match } from "../routes.ts";

const NAMES = new Set(["sources", "sourcePut", "sourceDelete", "sourceApps", "sourceApp", "sourceLink", "sourceSignedIn", "sourceHook", "sourceBack", "actionsFind", "actionRun"]);
const APP = /^[A-Za-z0-9_.-]{1,80}$/;
/** What a sign-in's return address is signed over. A copy's is its own: copy.ts. */
const backSig = (token: string, source: SourceName, app: string, copy: string | null): Promise<string> => hookSig(token, copy ? `source:${source}:${copy}` : `source:${source}`, app);

function sourceOf(route: Match): SourceName | null {
  const source = route.params.source as SourceName | undefined;
  return source !== undefined && SOURCES.includes(source) ? source : null;
}

/** A page for the browser that came back from a sign-in. A label and nothing else. */
export const page = (label: string): Response => new Response(
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Opal</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#fff;color:#111;font:500 20px system-ui,sans-serif">${label}</body>`,
  { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
);

/** The two routes with no bearer. null for any other route. */
export async function sourceOpen(route: Match, request: Request, env: Env, { hub, copy }: Place): Promise<Response | null> {
  if (route.name !== "sourceHook" && route.name !== "sourceBack") return null;
  const source = sourceOf(route);
  if (!source) return fail(404, "unknown route");
  if (route.name === "sourceHook") {
    const hooked = { url: request.url, headers: Object.fromEntries(request.headers), body: await readText(request, 1024 * 1024) };
    const answer = await hub.sourceHook(source, hooked);
    return answer ? new Response(answer.body, { status: answer.status, headers: { "content-type": answer.type } }) : fail(404, "unknown route");
  }
  const app = route.params.app ?? "";
  if (!env.EGG_CLOUD_TOKEN || !APP.test(app) || !(await sameSecret(route.params.sig ?? "", await backSig(env.EGG_CLOUD_TOKEN, source, app, copy)))) return fail(404, "unknown route");
  return page((await hub.sourceBack(source, app)) ? "Connected" : "Not connected");
}

/** The daemon's routes, after the bearer was checked. null for any other route. */
export async function sourceAsked(route: Match, request: Request, url: URL, env: Env, { hub, origin, copy }: Place): Promise<Response | null> {
  if (!NAMES.has(route.name)) return null;
  if (route.name === "sources") return json({ sources: await Promise.all(SOURCES.map((s) => hub.source(s))) });
  if (route.name === "actionsFind" || route.name === "actionRun") return actions(route, request, url, hub);
  const source = sourceOf(route);
  if (!source) return fail(404, "unknown route");
  const app = route.params.app ?? "";
  if (route.params.app !== undefined && !APP.test(app)) return fail(404, "No such app");
  try {
    switch (route.name) {
      case "sourcePut": {
        const body = SourcePut.safeParse(await readJson(request, 8 * 1024));
        const wrong = body.success ? sourceFieldsError(source, body.data.fields) : "Fill it in";
        if (!body.success || wrong) return fail(400, wrong ?? "Fill it in");
        return json(await hub.sourceConnect(source, body.data.fields, origin));
      }
      case "sourceDelete":
        return json({ removed: await hub.sourceRemove(source) });
      case "sourceApps":
        return json({ apps: await hub.sourceApps(source, url.searchParams.get("q") ?? "", url.searchParams.get("all") === "1") });
      case "sourceSignedIn":
        return json({ apps: await hub.appsSignedIn(source, url.searchParams.get("heartbeat") === "1") });
      case "sourceApp":
        return json(await hub.sourceApp(source, app));
      case "sourceLink":
        return json({ url: await hub.sourceLink(source, app, `${origin}/source/${source}/back/${app}/${await backSig(env.EGG_CLOUD_TOKEN, source, app, copy)}`) });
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
      if (!APP.test(app)) return fail(400, "Name an app");
      return json({ actions: await hub.appActions(app, url.searchParams.get("q") ?? "") });
    }
    const action = await hub.appAction(route.params.action ?? "");
    if (!action) return fail(404, "No such action");
    const body = (await readJson(request, 256 * 1024)) as { args?: unknown; readApp?: unknown; stamp?: unknown } | null;
    if (body?.readApp !== undefined && typeof body.readApp !== "string") return fail(400, "Name the app to read");
    const args = body?.args && typeof body.args === "object" && !Array.isArray(body.args) ? (body.args as Record<string, unknown>) : {};
    return json(await hub.appRun(action, args, "composio", body?.readApp, typeof body?.stamp === "string" ? body.stamp : undefined));
  } catch (cause) {
    return fail(400, errorText(cause));
  }
}

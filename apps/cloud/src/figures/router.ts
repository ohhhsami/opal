// The routes of a person's own figures (FIGURE_ROUTES in @egg/schema/world). Reading one figure is open, so any
// page can draw whoever it meets; reading your own takes any session of yours; changing takes a full one that has
// not been ended, sent as a bearer or as the cookie of a page that is ours. Null when the request is not for them.
import { FIGURE_ROUTES, isFigureId } from "@egg/schema/world";
import { fail, readJson } from "../http.ts";
import { isOurs, liveFull } from "../network/router.ts";
import { readToken, whoAsks } from "../network/token.ts";

type Name = keyof typeof FIGURE_ROUTES;
const compiled = Object.entries(FIGURE_ROUTES).map(([name, spec]) => {
  const [method, path] = spec.split(" ") as [string, string];
  return { name: name as Name, method, pattern: new RegExp(`^${path.replace(":id", "([^/]+)")}/?$`), id: path.includes(":id") };
});

/** Which route this is, and the figure it names. The first that fits: `/figures/mine` and `/figures/look` before `/figures/:id`. */
export function matchFigures(method: string, pathname: string): { name: Name; id: string | null } | null {
  for (const route of compiled) {
    if (route.method !== method.toUpperCase()) continue;
    const m = route.pattern.exec(pathname);
    if (m) return { name: route.name, id: route.id ? m[1]! : null };
  }
  return null;
}

/** A document is at most 64 KB once clamped; what is sent may carry a little more before it is. */
const SENT_MOST = 128 * 1024;
const answer = (body: unknown, cache = "no-store"): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": cache } });

export async function figures(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const route = matchFigures(request.method, url.pathname);
  if (!route) return null;
  const secret = env.EGG_VAULT_KEY;
  if (!secret) return fail(503, "EGG_VAULT_KEY is not set");
  if (route.id !== null && !isFigureId(route.id)) return fail(404, "Nothing here");
  const now = new Date();
  const accounts = env.ACCOUNTS.getByName("all");
  const full = async (): Promise<{ id: string; name: string } | null> => {
    const bearer = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
    const claims = bearer ? await readToken(secret, bearer, now) : isOurs(request, url) ? await whoAsks(secret, request, now) : null;
    return (await liveFull(env, claims))?.account ?? null;
  };
  const docOf = async (): Promise<unknown> => ((await readJson(request, SENT_MOST)) as { doc?: unknown } | undefined)?.doc;

  switch (route.name) {
    case "get": {
      const doc = await accounts.figure(route.id!);
      // Short: an owner who opens or changes one is seen as changed soon after.
      return doc ? answer({ doc }, "public, max-age=30") : fail(404, "Nothing here");
    }
    case "mine": {
      const me = (await whoAsks(secret, request, now))?.account;
      if (!me) return fail(401, "Sign in");
      return answer(await accounts.figuresMine(me.id));
    }
    case "look": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      const look = ((await readJson(request, 4 * 1024)) as { look?: unknown } | undefined)?.look;
      return answer({ look: await accounts.setLook(me.id, look) });
    }
    case "add": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      const doc = await docOf();
      if (doc === undefined) return fail(400, "A figure");
      const given = (doc as { id?: unknown } | null)?.id;
      const theirs = isFigureId(given) && (await accounts.ownsFigure(me.id, given));
      const kept = await accounts.keepFigure(me.id, theirs ? given : null, doc);
      return kept.ok ? answer({ doc: kept.doc, fixed: kept.fixed }) : fail(kept.status, kept.error);
    }
    case "put": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      if (!(await accounts.ownsFigure(me.id, route.id!))) return fail(404, "Nothing here");
      const doc = await docOf();
      if (doc === undefined) return fail(400, "A figure");
      const kept = await accounts.keepFigure(me.id, route.id!, doc);
      return kept.ok ? answer({ doc: kept.doc, fixed: kept.fixed }) : fail(kept.status, kept.error);
    }
    case "remove": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      return (await accounts.dropFigure(me.id, route.id!)) ? answer({ ok: true }) : fail(404, "Nothing here");
    }
  }
}

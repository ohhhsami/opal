// The routes of worlds of someone's own (plan/36-own-worlds.md). Reading is open, as the rest of the network is;
// making and changing ask for a full session that has not been ended. Null when the request is not for one of them.
import { OWN_LIMITS, OWN_ROUTES, type OwnSeen, type OwnWorld as OwnWorldT } from "@egg/schema/own-world";
import { fail, readJson } from "../http.ts";
import { isOurs, liveFull } from "../network/router.ts";
import { randomId, readToken, whoAsks } from "../network/token.ts";
import { worldPage } from "../world/page.ts";
import { html } from "../world/router.ts";
import { makeAsk, patchAsk } from "./asks.ts";
import { bagOf, isSlug } from "./clean.ts";
import type { Did } from "./own-object.ts";

type Name = keyof typeof OWN_ROUTES;
const compiled = Object.entries(OWN_ROUTES).map(([name, spec]) => {
  const [method, path] = spec.split(" ") as [string, string];
  const keys: string[] = [];
  const source = path.split("/").map((part) => {
    if (!part.startsWith(":")) return part;
    keys.push(part.slice(1));
    return "([^/]+)";
  }).join("/");
  return { name: name as Name, method, pattern: new RegExp(`^${source}/?$`), keys };
});

/** Which route this is, and what its address names. The first that fits: `/worlds/mine` before `/worlds/:world`. */
export function matchOwn(method: string, pathname: string): { name: Name; params: Record<string, string> } | null {
  for (const route of compiled) {
    if (route.method !== method.toUpperCase()) continue;
    const m = route.pattern.exec(pathname);
    if (m) return { name: route.name, params: Object.fromEntries(route.keys.map((key, i) => [key, m[i + 1]!])) };
  }
  return null;
}

/** A world's id: 16 characters, as a published thing's is. */
const isWorldId = (v: unknown): v is string => typeof v === "string" && /^[a-z2-7]{16}$/.test(v);
const open = (body: unknown): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
/** What the object said, as an answer. A save made from an older version is told which version is kept. */
const said = <T>(did: Did<T>, body: (value: T) => unknown): Response => {
  if (did.ok) return open(body(did.value));
  return Response.json({ error: did.error, ...(did.version === undefined ? {} : { version: did.version }) }, { status: did.status });
};

export async function own(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const route = matchOwn(request.method, url.pathname);
  if (!route) return null;
  const secret = env.EGG_VAULT_KEY;
  if (!secret) return fail(503, "EGG_VAULT_KEY is not set");
  const id = route.params.world;
  if ("world" in route.params && !isWorldId(id)) return fail(404, "Nothing here");
  const sceneId = route.params.scene;
  if ("scene" in route.params && !isSlug(sceneId)) return fail(404, "Nothing here");
  const now = new Date();
  const stub = id ? env.OWN.getByName(id) : null;
  const accounts = env.ACCOUNTS.getByName("all");
  // Whoever makes or changes holds a full session still good: sent on purpose as a bearer, or the cookie of a page that is ours.
  const full = async (): Promise<{ id: string; name: string } | null> => {
    const bearer = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
    const claims = bearer ? await readToken(secret, bearer, now) : isOurs(request, url) ? await whoAsks(secret, request, now) : null;
    return (await liveFull(env, claims))?.account ?? null;
  };

  const visitor = async () => {
    const who = await whoAsks(secret, request, now);
    return who && await accounts.live(who.account.id, who.issued) ? who.account : null;
  };

  switch (route.name) {
    case "ownPage":
      return html(worldPage(request));
    case "ownList":
      return open({ worlds: await env.WORLD.getByName("public").ownList((url.searchParams.get("q") ?? "").slice(0, 120)) });
    case "ownMine": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      const seen: (OwnSeen | null)[] = await Promise.all((await accounts.ownedWorlds(me.id)).map((world: string) => env.OWN.getByName(world).seen(me)));
      return open({ worlds: seen.flatMap((s) => (s ? [s.world] : [])) satisfies OwnWorldT[] });
    }
    case "ownMake": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      const ask = makeAsk(await readJson(request, 16 * 1024));
      if (!ask) return fail(400, "A name");
      const made = randomId(16);
      if (!(await accounts.ownWorld(me.id, made))) return fail(409, "50 worlds at most");
      return open({ world: await env.OWN.getByName(made).make({ id: made, owner: me, ...ask }) });
    }
    case "ownEntry": {
      const entry = await stub!.entry(await visitor());
      return entry ? open({ entry }) : fail(404, "Nothing here");
    }
    case "ownKnock":
    case "ownCancel": {
      const me = await full();
      return me ? said(await stub!.requestEntry(me, route.name === "ownCancel"), entry => ({ entry })) : fail(401, "Sign in");
    }
    case "ownGet": {
      const seen = await stub!.seen(await visitor());
      return seen ? open(seen) : fail(404, "Nothing here");
    }
    case "ownPatch": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      const patch = patchAsk(await readJson(request, 64 * 1024));
      if (!patch) return fail(400, "Not understood");
      const names = [...(patch.editors ?? []), ...(patch.member && patch.member.access !== "remove" ? [patch.member.name] : [])];
      if (names.length) {
        const known = await accounts.named(names);
        const unknown = names.filter((name) => !known.includes(name));
        if (unknown.length) return fail(400, `No account named ${unknown[0]}`);
      }
      return said(await stub!.patch(me, patch), (world) => ({ world }));
    }
    case "ownRemove": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      const done = await stub!.destroy(me);
      if (done.ok) await accounts.disownWorld(done.value.owner, id!);
      return said(done, () => ({ ok: true }));
    }
    case "sceneGet": {
      const kept = await stub!.scene(sceneId!, await visitor());
      return kept ? open(kept) : fail(404, "Nothing here");
    }
    case "scenePut": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      const length = Number(request.headers.get("content-length") ?? 0);
      if (length > OWN_LIMITS.scene) return fail(413, "That scene is too large");
      const body = bagOf(await readJson(request, OWN_LIMITS.scene));
      if (!body) return fail(400, "A scene");
      return said(await stub!.putScene(me, sceneId!, { scene: body.scene, name: body.name, base: body.base, existing: body.existing === true }), (value) => value);
    }
    case "sceneRemove": {
      const me = await full();
      if (!me) return fail(401, "Sign in");
      return said(await stub!.removeScene(me, sceneId!), (world) => ({ world }));
    }
    case "ownSocket": {
      if (!isOurs(request, url)) return fail(403, "Wrong origin");
      const who = await visitor();
      const headers = new Headers(request.headers);
      headers.delete("x-egg-account");
      if (who) headers.set("x-egg-account", encodeURIComponent(JSON.stringify(who)));
      return stub!.fetch(new Request(request, { headers }));
    }
  }
}

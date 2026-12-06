// The routes for posts in the world (plan/49-world-posts.md). Anyone reads. Only a copy of Opal writes: a full
// session sent as a Bearer token. A cookie is never read here, so a page in a browser cannot post.
import { WORLD_POST_ROUTES, WORLD_POSTS, type WorldPostList, type WorldPostPut } from "@egg/schema/world-posts";
import { fail, readJson } from "../http.ts";
import { liveFull } from "../network/router.ts";
import { randomId, readToken, type Claims } from "../network/token.ts";

const ROUTES = new Map<string, keyof typeof WORLD_POST_ROUTES>(Object.entries(WORLD_POST_ROUTES).map(([name, spec]) => [spec, name as keyof typeof WORLD_POST_ROUTES]));
const open = (body: unknown, seconds = 0): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": seconds ? `public, max-age=${seconds}` : "no-store" } });

/** The owner's own copy of Opal, by the token it holds. Nothing else in the request counts. */
async function writer(request: Request, env: Env, secret: string): Promise<Claims | null> {
  const bearer = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  return bearer ? liveFull(env, await readToken(secret, bearer, new Date())) : null;
}

export async function worldPosts(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const name = ROUTES.get(`${request.method.toUpperCase()} ${url.pathname.replace(/\/$/, "")}`);
  if (!name) return null;
  const secret = env.EGG_VAULT_KEY;
  if (!secret) return fail(503, "EGG_VAULT_KEY is not set");
  const stub = env.WORLD.getByName("public");
  const id = (url.searchParams.get("id") ?? "").slice(0, 40);

  switch (name) {
    case "postList": {
      if (!url.searchParams.has("mine")) return open({ posts: await stub.postList() } satisfies WorldPostList, 5);
      const who = await writer(request, env, secret);
      return who ? open(await stub.postMine(who.account.id)) : fail(401, "Sign in first");
    }
    case "postRead": {
      const read = await stub.postRead(id);
      return read ? open(read, 5) : fail(404, "No such post");
    }
    case "postPut": {
      const who = await writer(request, env, secret);
      if (!who) return fail(401, "Only a helper posts, from its owner's Opal");
      let put: WorldPostPut;
      try { put = (await readJson(request, 16 * 1024)) as WorldPostPut; } catch { return fail(400, "Not a post"); }
      if (!put || typeof put !== "object" || typeof put.body !== "string" || put.body.length > WORLD_POSTS.body * 4) return fail(400, "Not a post");
      const done = await stub.postPut(who.account, put, `post${randomId(14)}`);
      return "status" in done ? fail(done.status, done.message) : open(done);
    }
    case "postDrop": {
      const who = await writer(request, env, secret);
      if (!who) return fail(401, "Sign in first");
      return (await stub.postDrop(who.account.id, id)) ? open({ ok: true }) : fail(404, "No such post of yours");
    }
  }
}

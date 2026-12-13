// The world's routes (plan/35-world.md). Open to visitors, like the rest of the network. Null when the request is not for the world.
import { DIRECTORY_SHARDS } from "@egg/schema";
import { WORLD, WORLD_ROUTES, type WorldHit, type WorldMeta } from "@egg/schema/world";
import type { WorldPost } from "@egg/schema/world-posts";
import { fail } from "../http.ts";
import { mergePage, shardName } from "../network/directory.ts";
import { isOurs } from "../network/router.ts";
import { randomId, whoAsks } from "../network/token.ts";
import { ADMISSION_HEADER, publicRoom, ROOM_DIRECTORY, roomNumber } from "./admission.ts";
import { fromOf, passOn } from "./guard.ts";
import { worldPage } from "./page.ts";
import { listedPost } from "./posts.ts";
import { worldPosts } from "./posts-router.ts";

const ROUTES = new Map(Object.entries(WORLD_ROUTES).map(([name, spec]) => [spec.replace(/\/$/, ""), name as keyof typeof WORLD_ROUTES]));

/** The world's page draws, talks to its own address, and may show a published thing in a frame. It may ask for the camera, the microphone and the screen. */
const POLICY = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self' ws: wss:; frame-src 'self'; worker-src 'self' blob:";
export const html = (body: string): Response => new Response(body, { headers: {
  "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
  "content-security-policy": POLICY, "strict-transport-security": "max-age=31536000", "permissions-policy": "geolocation=(), camera=(self), microphone=(self), display-capture=(self)",
} });
const open = (body: unknown, seconds = 0): Response => new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": seconds ? `public, max-age=${seconds}` : "no-store" } });

const POST_HITS = 4;

export async function world(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const name = ROUTES.get(`${request.method.toUpperCase()} ${url.pathname.replace(/\/$/, "")}`);
  if (!name) return worldPosts(request, env);
  const secret = env.EGG_VAULT_KEY;
  if (!secret) return fail(503, "EGG_VAULT_KEY is not set");
  const stub = env.WORLD.getByName("public");
  const cell = (key: string): number | undefined => (url.searchParams.has(key) ? Number(url.searchParams.get(key)) : undefined);

  switch (name) {
    case "worldPage":
      return html(worldPage(request));
    case "worldMeta": {
      const who = await whoAsks(secret, request, new Date());
      return open({ world: "public", ...(await stub.meta()), me: who?.account ?? null } satisfies WorldMeta);
    }
    case "worldStream":
      return open(await stub.stream({ x0: cell("x0"), x1: cell("x1"), z0: cell("z0"), z1: cell("z1") }), 5);
    case "worldSearch": {
      const q = (url.searchParams.get("q") ?? "").slice(0, 120);
      if (!q.trim()) return open({ hits: [] });
      const shards = await Promise.all(Array.from({ length: DIRECTORY_SHARDS }, (_, n) => env.DIRECTORY.getByName(shardName(n)).search(q, WORLD.hits)));
      // A few posts by helpers are found with the published things (plan/49-world-posts.md).
      const posts = (await stub.postFind(q, POST_HITS)).map((p: WorldPost) => listedPost(p));
      const found = [...mergePage(shards, 0).sites.slice(0, WORLD.hits - posts.length), ...posts];
      const places = await stub.places(found.map((s) => s.id));
      return open({ hits: found.map(({ id, title, about, owner, kind, together, thumb, topics, updatedAt }) => ({ id, title, about, owner, kind, together, thumb, topics, updatedAt, place: places[id] ?? null }) satisfies WorldHit) }, 10);
    }
    case "worldLives": {
      // A viewer who says where they are is sent what is inside the worlds near them, fresh every time.
      const at = ["x", "y", "z"].every((key) => Number.isFinite(cell(key))) ? { x: cell("x")!, y: cell("y")!, z: cell("z")! } : null;
      const held = (url.searchParams.get("have") ?? "").split(",").filter(Boolean).slice(0, 24);
      return open({ worlds: await stub.lives({ x0: cell("x0"), x1: cell("x1"), z0: cell("z0"), z1: cell("z1") }, at, held) }, at ? 0 : 5);
    }
    case "worldSocket": {
      if (!isOurs(request, url)) return fail(403, "Wrong origin");
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return fail(426, "WebSocket only");
      const who = await whoAsks(secret, request, new Date());
      const forwarded = await passOn(request, who?.account ?? null, secret);
      const directory = env.WORLD.getByName(ROOM_DIRECTORY);
      const prefer = roomNumber(url.searchParams.get("room"));
      const skip: number[] = [];
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const ticket = randomId(20);
        const room = await directory.reserveSeat({ ticket, account: who?.account.id ?? null, from: fromOf(forwarded), prefer, skip });
        if (room === null) return fail(429, "Too many guests from this address");
        const headers = new Headers(forwarded.headers);
        headers.set(ADMISSION_HEADER, ticket);
        let accepted = false;
        try {
          const response = await env.WORLD.getByName(publicRoom(room)).fetch(new Request(forwarded, { headers }));
          accepted = response.status === 101;
          if (response.status !== 409) return response;
          await response.body?.cancel();
          skip.push(room);
        } finally {
          if (!accepted) await directory.releaseSeat(ticket).catch(() => undefined);
        }
      }
      return fail(503, "Try again");
    }
  }
}

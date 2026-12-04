// The network's routes (plan/34-publishing.md): accounts, published things, the public list, the rooms.
// A visitor has no cloud token, so none of this asks for one. Null when the request is not for the network.
import { AccountName, DIRECTORY_SHARDS, NETWORK_ROUTES, SITE_LIMITS, SiteId, SitePatch, SitePut, roleOf, roomKeyOf, safeSitePath, withEmbedBridge, type Account, type Site, type SiteSeen } from "@egg/schema";
import { fail, json, readJson } from "../http.ts";
import { mergePage, seenOf, shardName } from "./directory.ts";
import { accountPage, framePage } from "./pages.ts";
import { clearCookie, randomId, readToken, sessionCookie, sha256, signToken, whoAsks, type Claims } from "./token.ts";
import { typeOf } from "./types.ts";

type Name = keyof typeof NETWORK_ROUTES;
const compiled = Object.entries(NETWORK_ROUTES).map(([name, spec]) => {
  const [method, path] = spec.split(" ") as [string, string];
  const keys: string[] = [];
  const source = path.split("/").map((part) => {
    if (!part.startsWith(":")) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    keys.push(part.slice(1));
    return part === ":key" ? "(.+)" : "([^/]+)";
  }).join("/");
  return { name: name as Name, method, pattern: new RegExp(`^${source}/?$`), keys };
});

export function matchNetwork(method: string, pathname: string): { name: Name; params: Record<string, string> } | null {
  for (const route of compiled) {
    if (route.method !== method.toUpperCase()) continue;
    const m = route.pattern.exec(pathname);
    if (!m) continue;
    try {
      return { name: route.name, params: Object.fromEntries(route.keys.map((key, i) => [key, decodeURIComponent(m[i + 1]!)])) };
    } catch {
      return null;
    }
  }
  return null;
}

/** A site's own files run with no address of their own: no session, no storage of ours, no way to act as the visitor. */
export const SITE_SANDBOX = "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals allow-downloads allow-pointer-lock";

const BASE_POLICY = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; img-src 'self' data:";
/** The sign-in page may not be put in a frame, so its buttons cannot be pressed through another page. */
const ACCOUNT_POLICY = `${BASE_POLICY}; frame-ancestors 'none'`;
/** The frame page is shown inside Egg. It runs only the network's own scripts, and frames only this address. */
const FRAME_POLICY = `${BASE_POLICY}; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-src 'self'`;
const page = (html: string, policy: string, status = 200): Response => new Response(html, { status, headers: {
  "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
  "content-security-policy": policy, "strict-transport-security": "max-age=31536000", "permissions-policy": "geolocation=(), camera=(), microphone=()",
} });
const r2Key = (site: string, path: string): string => `sites/${site}/${path}`;
/** A thing's picture is kept beside its files, not among them: a site cannot overwrite it and it is not served as one. */
const thumbKey = (site: string): string => `thumbs/${site}`;
const THUMB_TYPES = ["image/jpeg", "image/png", "image/webp"];

/** A cookie only counts for a change when the page that asks is ours. A published site's own files are not. */
export const isOurs = (request: Request, url: URL): boolean => (request.headers.get("Origin") ?? url.origin) === url.origin;
/** Whoever changes something holds a full session that has not been ended since: this is the one place that looks it up. */
export const liveFull = async (env: Env, c: Claims | null): Promise<Claims | null> => (c?.scope === "full" && (await env.ACCOUNTS.getByName("all").live(c.account.id, c.issued)) ? c : null);

export async function network(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url);
  const route = matchNetwork(request.method, url.pathname);
  if (!route) return null;
  const secret = env.EGG_VAULT_KEY;
  if (!secret) return fail(503, "EGG_VAULT_KEY is not set");
  const now = new Date();
  const who = await whoAsks(secret, request, now);
  const secure = url.protocol === "https:";
  const ours = isOurs(request, url);
  const bearer = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  const accounts = env.ACCOUNTS.getByName("all");
  const from = request.headers.get("CF-Connecting-IP") ?? "local";
  const fullOf = (c: Claims | null): Promise<Claims | null> => liveFull(env, c);
  const changing = !["GET", "HEAD"].includes(request.method) || ["mine"].includes(route.name);
  const full = changing && bearer ? await fullOf(await readToken(secret, bearer, now)) : null;
  const signedIn = async (account: Account): Promise<Response> => {
    const token = await signToken(secret, account, "full", now);
    return new Response(JSON.stringify({ account }), { headers: { "content-type": "application/json", "set-cookie": sessionCookie(token, secure) } });
  };
  const body = async (): Promise<Record<string, unknown>> => ((await readJson(request, 256 * 1024)) ?? {}) as Record<string, unknown>;
  const siteId = SiteId.safeParse(route.params.site).success ? route.params.site! : null;
  if ("site" in route.params && !siteId) return fail(404, "Nothing here");
  const stub = siteId ? env.SITE.getByName(siteId) : null;
  const owned = async (): Promise<Site | Response> => {
    if (!full) return fail(401, "Sign in");
    const site = await stub!.site();
    if (!site) return fail(404, "Nothing here");
    return site.owner.id === full.account.id ? site : fail(403, "Not yours");
  };

  switch (route.name) {
    case "accountPage":
    case "linkPage":
      return page(accountPage(who?.scope === "full" ? who.account : null), ACCOUNT_POLICY);
    case "registerOptions": {
      const name = AccountName.safeParse((await body()).name);
      if (!name.success) return fail(400, "3 to 24 letters, digits or dashes");
      if (!ours) return fail(403, "Not from here");
      const answer = await accounts.registerOptions(name.data, url.origin, from);
      return answer.ok ? json(answer.value) : fail(409, answer.error);
    }
    case "registerVerify": {
      if (!ours) return fail(403, "Not from here");
      const answer = await accounts.registerVerify((await body()).response as never, url.origin);
      return answer.ok ? signedIn(answer.value) : fail(400, answer.error);
    }
    case "loginOptions": {
      if (!ours) return fail(403, "Not from here");
      const answer = await accounts.loginOptions(url.origin, from);
      return answer.ok ? json(answer.value) : fail(429, answer.error);
    }
    case "loginVerify": {
      if (!ours) return fail(403, "Not from here");
      const answer = await accounts.loginVerify((await body()).response as never, url.origin);
      return answer.ok ? signedIn(answer.value) : fail(400, answer.error);
    }
    case "me":
      return json({ account: who?.account ?? null });
    case "signOut": {
      if (!ours) return fail(403, "Not from here");
      const mine = await fullOf(who);
      if (mine && (await body()).everywhere === true) await accounts.endSessions(mine.account.id);
      return new Response("{}", { headers: { "content-type": "application/json", "set-cookie": clearCookie(secure) } });
    }
    case "linkStart": {
      const b = await body();
      const port = Number(b.port);
      if (String(b.secret ?? "").length < 32 || !Number.isInteger(port) || port < 1024 || port > 65535) return fail(400, "Not understood");
      const code = await accounts.linkStart(await sha256(String(b.secret)), port, from);
      return code ? json({ code }) : fail(429, "Too many tries. Wait a few minutes");
    }
    case "linkApprove": {
      const mine = ours ? await fullOf(who) : null;
      if (!mine) return fail(401, "Sign in");
      const code = String((await body()).code ?? "");
      const grant = randomId(32);
      const port = await accounts.linkApprove(code, mine.account.id, await sha256(grant));
      // The grant goes back to Egg on this computer and nowhere else.
      return port ? json({ back: `http://127.0.0.1:${port}/api/account/linked?code=${code}&grant=${grant}` }) : fail(410, "That link ran out. Start again in Opal");
    }
    case "linkTake": {
      const b = await body();
      const account = await accounts.linkTake(String(b.code ?? ""), await sha256(String(b.secret ?? "")), await sha256(String(b.grant ?? "")));
      return account ? json({ token: await signToken(secret, account, "full", now), account }) : fail(410, "That link ran out");
    }
    case "renew":
      return full ? json({ token: await signToken(secret, full.account, "full", now), account: full.account }) : fail(401, "Sign in");
    case "visit":
      return full ? json({ token: await signToken(secret, full.account, "visit", now) }) : fail(401, "Sign in");

    case "list": {
      const q = (url.searchParams.get("q") ?? "").slice(0, 120);
      const seen = seenOf(url.searchParams.get("cursor"));
      // One person's public things: what the world offers them to share as a game.
      const owner = AccountName.safeParse(url.searchParams.get("owner"));
      const shards = await Promise.all(Array.from({ length: DIRECTORY_SHARDS }, (_, n) => {
        const shard = env.DIRECTORY.getByName(shardName(n));
        return owner.success ? shard.by(owner.data, seen + SITE_LIMITS.page + 1) : shard.search(q, seen + SITE_LIMITS.page + 1);
      }));
      return new Response(JSON.stringify(mergePage(shards, seen)), { headers: { "content-type": "application/json", "cache-control": "public, max-age=15", "access-control-allow-origin": "*" } });
    }
    case "mine": {
      if (!full) return fail(401, "Sign in");
      type Listed = { site: { id: string }; here: number };
      const asked: (Listed | null)[] = await Promise.all((await accounts.owned(full.account.id)).map((o: { site: string }) => env.SITE.getByName(o.site).listed()));
      const listed = asked.filter((l): l is Listed => l !== null);
      return json({ sites: listed.map((l) => l.site), here: Object.fromEntries(listed.filter((l) => l.here > 0).map((l) => [l.site.id, l.here])) });
    }
    case "put": {
      if (!full) return fail(401, "Sign in");
      const put = SitePut.safeParse(await readJson(request, 8 * 1024 * 1024));
      if (!put.success) return fail(400, "A title");
      // A new version of something already online keeps its address. Only the owner's own can be replaced.
      const mine = put.data.replaces ? (await accounts.owned(full.account.id)).some((o: { site: string }) => o.site === put.data.replaces) : false;
      const id = (mine ? put.data.replaces : null) ?? (await accounts.ownedSource(full.account.id, put.data.source)) ?? randomId(16);
      const { data, replaces: _, ...settings } = put.data;
      const at = now.toISOString();
      const site = await env.SITE.getByName(id).publish({ ...settings, id, owner: full.account, edit: "owner", editors: [], version: 1, createdAt: at, updatedAt: at }, data);
      await accounts.own(full.account.id, id, put.data.source);
      return json({ site });
    }
    case "get": {
      const site = await stub!.site();
      if (!site) return fail(404, "Nothing here");
      const me = who?.account ?? null;
      return json({ site, role: roleOf(site, me), me, data: site.login === "egg" && !me ? {} : await stub!.data() } satisfies SiteSeen);
    }
    case "patch": {
      const site = await owned();
      if (site instanceof Response) return site;
      const patch = SitePatch.safeParse(await readJson(request, 64 * 1024));
      if (!patch.success) return fail(400, "Not understood");
      if (patch.data.editors) {
        const known = await accounts.named(patch.data.editors);
        const unknown = patch.data.editors.filter((name) => !known.includes(name));
        if (unknown.length) return fail(400, `No account named ${unknown[0]}`);
      }
      return json({ site: await stub!.patch(patch.data, now.toISOString()) });
    }
    case "remove": {
      const site = await owned();
      if (site instanceof Response) return site;
      await stub!.destroy();
      await accounts.disown(site.owner.id, site.id);
      await emptyFiles(env.WORKSPACES, site.id, new Set());
      await env.WORKSPACES.delete(thumbKey(site.id));
      return json({ ok: true });
    }
    case "thumbPut": {
      const site = await owned();
      if (site instanceof Response) return site;
      const type = (request.headers.get("content-type") ?? "").split(";")[0]!.trim();
      const size = Number(request.headers.get("content-length") ?? NaN);
      if (!request.body || !THUMB_TYPES.includes(type)) return fail(400, "A picture");
      if (!Number.isFinite(size) || size > SITE_LIMITS.thumb) return fail(413, "That picture is too large");
      await env.WORKSPACES.put(thumbKey(site.id), request.body.pipeThrough(new FixedLengthStream(size)), { httpMetadata: { contentType: type } });
      return json({ site: await stub!.pictured(randomId(8)) });
    }
    case "thumb": {
      const kept = await env.WORKSPACES.get(thumbKey(siteId!));
      if (!kept) return new Response("Not found", { status: 404 });
      // The address carries the stamp (?v=), so a picture can be kept for a long time: a new one has a new address.
      return new Response(kept.body, { headers: {
        "content-type": kept.httpMetadata?.contentType ?? "image/jpeg", "cache-control": url.searchParams.has("v") ? "public, max-age=31536000, immutable" : "public, max-age=300",
        "x-content-type-options": "nosniff", "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin",
      } });
    }
    case "filePut": {
      const site = await owned();
      if (site instanceof Response) return site;
      const key = safeSitePath(route.params.key ?? "");
      const size = Number(request.headers.get("content-length") ?? NaN);
      if (!key || !request.body) return fail(400, "A file");
      if (!Number.isFinite(size) || size > SITE_LIMITS.file) return fail(413, "That file is too large");
      await env.WORKSPACES.put(r2Key(site.id, key), request.body.pipeThrough(new FixedLengthStream(size)), { httpMetadata: { contentType: typeOf(key) } });
      return json({ ok: true });
    }
    case "commit": {
      const site = await owned();
      if (site instanceof Response) return site;
      const files = (((await body()).files as unknown[]) ?? []).map(String);
      if (files.length > SITE_LIMITS.files) return fail(413, "Too many files");
      return json(await emptyFiles(env.WORKSPACES, site.id, new Set(files)));
    }

    case "frame": {
      const site = await stub!.site();
      return site ? page(framePage(site), FRAME_POLICY) : page(framePage(null), FRAME_POLICY, 404);
    }
    case "index":
    case "file": {
      const key = safeSitePath(route.name === "index" ? "index.html" : (route.params.key ?? ""));
      if (!key) return fail(404, "Nothing here");
      const path = key.endsWith("/") ? `${key}index.html` : key;
      const kept = await env.WORKSPACES.get(r2Key(siteId!, path)) ?? (/\.[A-Za-z0-9]+$/.test(path) ? null : await env.WORKSPACES.get(r2Key(siteId!, `${path}/index.html`)));
      if (!kept) return new Response("Not found", { status: 404, headers: { "content-security-policy": `sandbox ${SITE_SANDBOX}` } });
      const type = kept.httpMetadata?.contentType ?? typeOf(path);
      const headers = {
        "content-type": type, etag: kept.httpEtag, "cache-control": "no-cache", "x-content-type-options": "nosniff",
        "content-security-policy": `sandbox ${SITE_SANDBOX}`, "access-control-allow-origin": "*", "cross-origin-resource-policy": "cross-origin",
      };
      if (request.headers.get("if-none-match") === kept.httpEtag) return new Response(null, { status: 304, headers });
      // A page gets the bridge first in its head, as it does inside Egg, so the same site runs in both places.
      return type.startsWith("text/html") ? new Response(withEmbedBridge(await kept.text()), { headers }) : new Response(kept.body, { headers });
    }
    case "roomCount": {
      const room = roomKeyOf(url.searchParams.get("room"));
      if (room === null) return fail(400, "Not a table");
      return new Response(JSON.stringify({ here: await stub!.roomCount(room) }), { headers: { "content-type": "application/json", "cache-control": "no-store", "access-control-allow-origin": "*" } });
    }
    case "room": {
      const headers = new Headers(request.headers);
      headers.delete("x-egg-account");
      if (who) headers.set("x-egg-account", encodeURIComponent(JSON.stringify(who.account)));
      return stub!.fetch(new Request(request, { headers }));
    }
  }
}

/** Removes every file of a site that is not in `keep`. Says how many stay and how large they are together. */
async function emptyFiles(bucket: R2Bucket, site: string, keep: Set<string>): Promise<{ files: number; bytes: number }> {
  const prefix = `sites/${site}/`;
  let cursor: string | undefined;
  let files = 0;
  let bytes = 0;
  do {
    const listed = await bucket.list({ prefix, cursor });
    const gone = listed.objects.filter((o) => !keep.has(o.key.slice(prefix.length)));
    for (const o of listed.objects) if (keep.has(o.key.slice(prefix.length))) { files += 1; bytes += o.size; }
    if (gone.length) await bucket.delete(gone.map((o) => o.key));
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return { files, bytes };
}

export type { Claims };

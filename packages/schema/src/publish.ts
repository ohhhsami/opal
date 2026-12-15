// Publishing: the contract between a copy of Egg, a visitor's browser and the network (the cloud worker).
// Plan: plan/34-publishing.md. None of these routes takes the cloud token: a visitor has none.
import { z } from "zod";

export const OPAL_ORIGIN = "https://opal.land";

export const NETWORK_ROUTES = {
  accountPage: "GET /account",                    // the sign-in page. ?code= links a copy of Egg.
  registerOptions: "POST /account/register/options", // body { name } -> passkey creation options
  registerVerify: "POST /account/register/verify",   // body { name, response } -> Session, and the cookie
  loginOptions: "POST /account/login/options",       // -> passkey request options
  loginVerify: "POST /account/login/verify",         // body { response } -> Session, and the cookie
  me: "GET /account/me",                          // -> { account: Account | null }
  signOut: "POST /account/sign-out",
  linkStart: "POST /account/link",                // body { secret, port } -> { code }. A copy of Egg asks to be linked, and listens on that port.
  linkPage: "GET /account/link",                  // ?code= the page that asks the owner
  linkApprove: "POST /account/link/approve",      // body { code } -> { back }. The signed-in browser says yes and goes back to Egg on 127.0.0.1 with a grant.
  linkTake: "POST /account/link/take",            // body { code, secret, grant } -> { token, account }. Once.
  renew: "POST /account/renew",                   // bearer -> { token }. A fresh session for one still good, so a linked copy stays linked.
  visit: "POST /account/visit",                   // bearer -> { token }. A short token for opening things inside Egg.
  list: "GET /sites",                             // ?q=&cursor= -> SiteList. Public things only. ?owner= one person's, newest first.
  mine: "GET /sites/mine",                        // bearer -> { sites: Site[], here: { [site]: people in it now } }
  restrict: "POST /sites/hold",
  candidate: "POST /sites/candidates",
  verified: "POST /sites/:site/verified",
  seal: "POST /sites/:site/seal",
  rollback: "POST /sites/:site/rollback",
  candidateStore: "POST /s/:site/candidate-store/:revision",
  revisionFile: "GET /s/:site/r/:revision/:key",
  put: "POST /sites",                             // bearer, body SitePut -> { site }. Same source, or `replaces`: same address.
  get: "GET /sites/:site",                        // -> SiteSeen
  patch: "PATCH /sites/:site",                    // owner, body SitePatch -> { site }
  remove: "DELETE /sites/:site",                  // owner
  filePut: "PUT /sites/:site/files/:key",         // owner, the bytes
  commit: "POST /sites/:site/commit",             // owner, body { files: string[] }. Drops what is no longer there.
  thumbPut: "PUT /sites/:site/thumb",             // owner, a JPEG, PNG or WebP of how the thing looks. The world shows it.
  frame: "GET /s/:site",                          // the frame page
  file: "GET /s/:site/~/:key",                    // a file of the site, sandboxed
  index: "GET /s/:site/~",                        // its index.html
  thumb: "GET /s/:site/thumb",                    // its picture, when it has one
  room: "GET /s/:site/room",                      // WebSocket. ?t= a session token, else the cookie. ?room= a table of its own: its state and who is here are that table's alone.
  roomCount: "GET /s/:site/room-count",           // ?room= -> { here }. How many people are at that table now.
} as const;

/** The name of a table of a thing: 8 to 40 letters, digits, dashes or underscores. Empty: the one room everyone shares. Null: not a name. */
export function roomKeyOf(value: unknown): string | null {
  if (value === null || value === undefined || value === "") return "";
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,40}$/.test(value) ? value : null;
}

export const SiteId = z.string().regex(/^[a-z2-7]{16}$/);
export const AccountName = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,22}[a-z0-9]$/, "3 to 24 letters, digits or dashes");
export const Account = z.object({ id: z.string(), name: z.string() });
export type Account = z.infer<typeof Account>;
export const Session = z.object({ token: z.string(), account: Account });
export type Session = z.infer<typeof Session>;

export const SITE_KINDS = ["site", "document"] as const;
export const SITE_EDIT = ["owner", "people", "signed-in", "anyone"] as const;
export type SiteEdit = (typeof SITE_EDIT)[number];

/** A topic a published thing is about: one or two plain words. Things that share topics stand together in the world. */
export const SiteTopic = z.string().trim().toLowerCase().regex(/^[\p{L}\p{N}][\p{L}\p{N} -]{0,30}$/u);
export const SiteTopics = z.array(SiteTopic).max(4).default([]);
/** Topics as someone wrote them, kept where they are well formed. Never a reason to refuse a site. */
export function topicsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    const topic = SiteTopic.safeParse(typeof v === "string" ? v.replace(/\s+/g, " ") : v);
    if (topic.success && !out.includes(topic.data) && out.length < 4) out.push(topic.data);
  }
  return out;
}

/** What the hatchling that built a site says about it, in opal.site.json beside its files. */
export const VisitorCheck = z.object({
  fill: z.record(z.string().max(240), z.string().max(2000)).default({}),
  click: z.string().min(1).max(240),
  stored: z.object({ key: z.string().min(1).max(100), value: z.json() }),
});
export type VisitorCheck = z.infer<typeof VisitorCheck>;
export const GameRules = z.object({
  cells: z.array(z.object({ prefix: z.string().min(1).max(64), emptyOnly: z.boolean().default(false), values: z.array(z.string().max(80)).min(1).max(64).optional() })).min(1).max(64),
  turnKey: z.string().min(1).max(128).optional(),
});
export type GameRules = z.infer<typeof GameRules>;
export const SiteManifest = z.object({
  gameRules: GameRules.optional(),
  verify: VisitorCheck.optional(),
  title: z.string().max(120).optional(),
  about: z.string().max(300).optional(),
  topics: z.preprocess(topicsOf, SiteTopics),
  kind: z.enum(SITE_KINDS).default("site"),
  together: z.boolean().default(false),
  login: z.enum(["none", "egg"]).default("none"),
});
export type SiteManifest = z.infer<typeof SiteManifest>;
export const SITE_MANIFEST_FILE = "opal.site.json";
export const LEGACY_SITE_MANIFEST_FILE = "egg.site.json";
/** A document's text, as HTML, is this one file. */
export const DOCUMENT_FILE = "document.html";

export const Site = z.object({
  gameRules: GameRules.optional(),
  id: SiteId,
  owner: Account,
  title: z.string().max(120),
  about: z.string().max(300).default(""),
  kind: z.enum(SITE_KINDS).default("site"),
  visibility: z.enum(["public", "private"]).default("private"),
  together: z.boolean().default(false),
  edit: z.enum(SITE_EDIT).default("owner"),
  editors: z.array(AccountName).max(200).default([]),
  login: z.enum(["none", "egg"]).default("none"),
  source: z.string().max(200).default(""),
  canRollBack: z.boolean().optional(),
  revision: z.string().regex(/^[a-z2-7]{32}$/).optional(),
  version: z.number().int().default(0),
  /** A stamp of its picture, new whenever the picture is. Empty: it has none. */
  thumb: z.string().max(40).default(""),
  topics: SiteTopics,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Site = z.infer<typeof Site>;

export const SitePut = z.object({
  gameRules: GameRules.optional(),
  verify: VisitorCheck.optional(),
  source: z.string().min(1).max(200),
  title: z.string().trim().min(1).max(120),
  about: z.string().max(300).default(""),
  kind: z.enum(SITE_KINDS).default("site"),
  visibility: z.enum(["public", "private"]).default("private"),
  together: z.boolean().default(false),
  login: z.enum(["none", "egg"]).default("none"),
  topics: SiteTopics,
  /** The page's query results when it was published: egg.data on the hosted site. */
  data: z.unknown().optional(),
  /** A thing of the owner's already online that this is a new version of: it keeps that address, now from this source. */
  replaces: SiteId.optional(),
});
export type SitePut = z.infer<typeof SitePut>;

export const SitePatch = z.object({
  title: z.string().trim().min(1).max(120),
  about: z.string().max(300),
  visibility: z.enum(["public", "private"]),
  edit: z.enum(SITE_EDIT),
  editors: z.array(AccountName).max(200),
}).partial();
export type SitePatch = z.infer<typeof SitePatch>;

export type SiteRole = "owner" | "edit" | "view";
/** A site as one caller sees it. */
export type SiteSeen = { site: Site; role: SiteRole; me: Account | null; data?: unknown };

/** A row of the public list. */
export const SiteCard = z.object({
  id: SiteId, title: z.string(), about: z.string(), owner: z.string(), kind: z.enum(SITE_KINDS), together: z.boolean(), updatedAt: z.string(),
  thumb: z.string().default(""),
  topics: z.array(z.string()).default([]),
});
export type SiteCard = z.infer<typeof SiteCard>;
export type SiteList = { sites: SiteCard[]; cursor: string | null };

export const SITE_LIMITS = { files: 2000, bytes: 500 * 1024 * 1024, file: 100 * 1024 * 1024, page: 24, thumb: 600 * 1024 } as const;
export const DIRECTORY_SHARDS = 16;

/** Who may change a thing that is together. Everyone else views. */
export function roleOf(site: Pick<Site, "owner" | "edit" | "editors">, me: Account | null): SiteRole {
  if (me && me.id === site.owner.id) return "owner";
  if (site.edit === "anyone") return "edit";
  if (me && site.edit === "signed-in") return "edit";
  if (me && site.edit === "people" && site.editors.includes(me.name)) return "edit";
  return "view";
}

/** A file path inside a site. It may not climb out. */
export function safeSitePath(key: string): string | null {
  if (!key || key.length > 512 || key.startsWith("/") || key.includes("\0") || key.includes("\\")) return null;
  return key.split("/").some((part) => part === "" || part === "." || part === "..") ? null : key;
}

// The room socket. Binary frames: first byte 0 is a Yjs update, 1 an awareness update. Text frames are JSON.
export const ROOM_UPDATE = 0;
export const ROOM_AWARENESS = 1;
export type RoomHello = { type: "hello"; me: Account | null; role: SiteRole; color: string; seed: boolean; peer: string };
export type RoomText =
  | { type: "game"; revision: string; room: string; seq: number; cells: Record<string, unknown> }
  | { type: "move"; id: string; revision: string; room: string; changes: {key: string; before?: unknown; after?: unknown; checkOnly?: boolean}[] }
  | { type: "moved"; ack?: true; id: string; player: string; seq: number; accepted: boolean; changes: {key: string; after?: unknown}[] }
  | RoomHello
  | { type: "synced" }
  | { type: "event"; from: string; name: string; data: unknown }
  | { type: "left"; clients: number[] }
  | { type: "clients"; clients: number[] }
  | { type: "here"; on: boolean }                 // the page is in front of its visitor, or was put behind another
  | { type: "mine"; id: string; key?: string; value?: unknown; op: "get" | "set" }
  | { type: "mine:result"; id: string; value: unknown };

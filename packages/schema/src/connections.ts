// Connections (plan/58-connections.md): apps the owner connects from Opal's own catalog of MCP servers, with no
// Composio. Each sign-in is sealed in the worker; a helper's computer reaches the app only through the worker.
import { z } from "zod";

/** The most apps connected from the catalog or by address. */
export const CONNECTIONS_MAX = 40;
/** A listing's slug: also the app's id beside Composio's. */
export const CONNECTION_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
/** An action of a connected app: "<slug>.<tool>". Composio's never hold a dot. */
export const CONNECTION_ACTION = /^([a-z0-9][a-z0-9-]{0,39})\.([A-Za-z0-9_./-]{1,128})$/;
/** What every action id may hold, Composio's or a connection's. */
export const ACTION_ID = /^[A-Za-z0-9_./-]{1,170}$/;

export const CATEGORIES = ["work", "notes", "code", "design", "sales", "money", "mail", "files", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export const KeyField = z.strictObject({
  id: z.string().regex(/^[a-z_]{1,30}$/),
  label: z.string().min(1).max(40),
  /** The header the key goes in. */
  header: z.string().regex(/^[A-Za-z][A-Za-z0-9-]{0,59}$/),
  /** Put before the key in the header, as "Bearer ". */
  prefix: z.string().max(20).optional(),
  /** Where the owner gets it. */
  hint: z.url().startsWith("https://").optional(),
});
export type KeyField = z.infer<typeof KeyField>;

/** One file of the catalog: apps/cloud/catalog/<slug>.json. */
export const Listing = z.strictObject({
  slug: z.string().regex(CONNECTION_SLUG),
  name: z.string().min(1).max(40),
  category: z.enum(CATEGORIES),
  url: z.url().startsWith("https://"),
  auth: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("link") }),
    z.strictObject({ kind: z.literal("key"), fields: z.array(KeyField).min(1).max(4) }),
  ]),
});
export type Listing = z.infer<typeof Listing>;

/** A listing as Settings shows it: no address. */
export type CatalogEntry = { slug: string; name: string; category: Category; kind: "link" | "key"; fields?: { id: string; label: string; hint?: string }[] };
export const entryOf = (l: Listing): CatalogEntry => ({
  slug: l.slug, name: l.name, category: l.category, kind: l.auth.kind,
  ...(l.auth.kind === "key" ? { fields: l.auth.fields.map((f) => ({ id: f.id, label: f.label, ...(f.hint ? { hint: f.hint } : {}) })) } : {}),
});

/** How an app was connected: its own sign-in page, its key, or an address the owner typed. */
export type ConnectionHow = "link" | "key" | "address";
/** "again": the sign-in ran out and could not be renewed. */
export type ConnectionShown = { slug: string; name: string; how: ConnectionHow; state: "on" | "again"; at: string; url?: string };
export type ConnectionsState = { connections: ConnectionShown[] };

/** Connect a listing, or a server by its address. Answered with a sign-in page to open, or the state when none is needed. */
export const ConnectionAdd = z.union([
  z.strictObject({ slug: z.string().regex(CONNECTION_SLUG) }),
  z.strictObject({ url: z.url().startsWith("https://").max(400) }),
]);
export type ConnectionAdd = z.infer<typeof ConnectionAdd>;
export type ConnectionAdded = { link: string } | ConnectionsState;

export const ConnectionKey = z.strictObject({ fields: z.record(z.string().regex(/^[a-z_]{1,30}$/), z.string().trim().min(1).max(2000)) });
export type ConnectionKey = z.infer<typeof ConnectionKey>;

/** A server added by its address is named by its host: "mcp.example.com" is example.com, slug "example-com". */
export function addressListing(raw: string): Listing | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/^(www|mcp|api)\./, "");
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host)) return null;
  const slug = host.replace(/\./g, "-").slice(0, 40).replace(/-+$/, "");
  url.hash = "";
  return { slug, name: host.slice(0, 40), category: "other", url: url.toString(), auth: { kind: "link" } };
}

// Composio as a source of app events, through its REST API 3.1 over plain HTTPS (docs.composio.dev and the
// OpenAPI file at backend.composio.dev/api/v3.1/openapi.json, read 2026-12-03). No SDK. A project has one delivery
// address; every event is a POST to it, signed with the address's secret. Facts and sources: plan/14-research-notes.md.
import type { SourceAction, SourceApp, SourceArg, SourceEvent, SourceField } from "@egg/schema";
import { asRecord, asText, parseJson } from "../channels/adapter.ts";
import { base64, hmac, sameSig } from "../channels/sign.ts";
import { SourceError, type Delivery, type Source, type SourceCreds } from "./source.ts";

const API = "https://backend.composio.dev/api/v3.1";
const EVENT = "composio.trigger.message";
/** How far a delivery's time may be from now, either way. */
export const SKEW_S = 300;
/** An event's settings shown as fields. More than a few is not a form the owner fills in. */
const FIELDS = 8;

type Json = Record<string, unknown>;
const items = (data: Json): Json[] => (Array.isArray(data.items) ? (data.items as unknown[]).flatMap((x): Json[] => { const r = asRecord(x); return r ? [r] : []; }) : []);
const label = (key: string): string => { const words = key.replace(/[_.-]+/g, " ").replace(/([a-z0-9])([A-Z])/g, "$1 $2").trim().toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1); };

/** An event's settings, from the JSON Schema Composio gives for them. Lists and nested things are left out. */
export function fieldsOf(config: unknown): SourceField[] {
  const schema = asRecord(config);
  const required = Array.isArray(schema?.required) ? schema.required.map(String) : [];
  const out: SourceField[] = [];
  for (const [key, raw] of Object.entries(asRecord(schema?.properties) ?? {})) {
    const p = asRecord(raw);
    if (!p || !/^[A-Za-z0-9_.-]{1,60}$/.test(key)) continue;
    const options = Array.isArray(p.enum) ? p.enum.filter((x): x is string => typeof x === "string").slice(0, 40) : null;
    const type: SourceField["type"] | null = options?.length ? "choice" : p.type === "boolean" ? "toggle" : p.type === "integer" || p.type === "number" ? "number" : p.type === "string" ? "text" : null;
    if (!type) continue;
    const value = typeof p.default === "string" || typeof p.default === "number" || typeof p.default === "boolean" ? p.default : undefined;
    out.push({ key, label: (asText(p.title) ?? label(key)).slice(0, 40), type, ...(options?.length ? { options } : {}), required: required.includes(key), ...(value === undefined ? {} : { value }) });
  }
  // What must be filled in comes first, and is never cut.
  return out.sort((a, b) => Number(b.required) - Number(a.required)).slice(0, Math.max(FIELDS, out.filter((f) => f.required).length));
}

/** An action's arguments, from the JSON Schema Composio gives for them. What must be given comes first. */
export function argsOf(schema: unknown): SourceArg[] {
  const s = asRecord(schema);
  const required = Array.isArray(s?.required) ? s.required.map(String) : [];
  const typeOf = (p: Json): string => {
    if (Array.isArray(p.enum) && p.enum.length) return p.enum.slice(0, 12).map(String).join("|");
    if (p.type === "array") return `${typeOf(asRecord(p.items) ?? {})}[]`;
    return typeof p.type === "string" ? p.type : Array.isArray(p.anyOf) ? p.anyOf.map((x) => typeOf(asRecord(x) ?? {})).filter((x) => x !== "null").join("|") || "any" : "any";
  };
  const out: SourceArg[] = [];
  for (const [key, raw] of Object.entries(asRecord(s?.properties) ?? {})) {
    const p = asRecord(raw);
    if (!p) continue;
    out.push({ key, type: typeOf(p).slice(0, 80), required: required.includes(key), about: (asText(p.description) ?? asText(p.title) ?? "").replace(/\s+/g, " ").trim().slice(0, 160) });
  }
  return out.sort((a, b) => Number(b.required) - Number(a.required)).slice(0, 30);
}

/** One of Composio's tools as an action. It reads only when the hint says so and no other hint does. */
export function actionOf(t: Json): SourceAction | null {
  const action = asText(t.slug);
  const kit = asRecord(t.toolkit);
  const app = asText(kit?.slug);
  if (!action || !app) return null;
  const tags = Array.isArray(t.tags) ? t.tags.map(String) : [];
  const reads = tags.includes("readOnlyHint") && !tags.some((x) => x === "createHint" || x === "updateHint" || x === "destructiveHint");
  const does = (asText(t.human_description) ?? asText(t.description) ?? "").replace(/\s+/g, " ").trim().slice(0, 240);
  return { action, app, appName: asText(kit?.name) ?? app, name: (asText(t.name) ?? action).slice(0, 60), does, args: argsOf(t.input_parameters), reads };
}

const appOf = (t: Json): SourceApp | null => {
  const slug = asText(t.slug);
  return slug ? { app: slug, name: asText(t.name) ?? slug, logo: asText(asRecord(t.meta)?.logo) ?? asText(t.logo) } : null;
};

/** The signature Composio puts on a delivery: base64 of an HMAC-SHA256 over "id.timestamp.body", keyed with the secret as it is. */
export const composioSig = async (secret: string, id: string, timestamp: string, body: string): Promise<string> => base64(await hmac("SHA-256", secret, `${id}.${timestamp}.${body}`));

export function composio(fetcher: typeof fetch = fetch): Source {
  /** One call. The answer's own words go in the error, never the key. `missing` is what a 404 returns instead of throwing. */
  const api = async (key: string | undefined, method: string, path: string, body?: unknown, missing?: Json): Promise<Json> => {
    const response = await fetcher(`${API}${path}`, { method, headers: { "x-api-key": key ?? "", ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = parseJson(await response.text().catch(() => "")) ?? {};
    if (response.ok) return data;
    if (response.status === 404 && missing) return missing;
    const said = asText(asRecord(data.error)?.message) ?? asText(data.message) ?? asText(data.error) ?? String(response.status);
    throw new SourceError((response.status === 401 || response.status === 403 ? "Composio did not accept the key" : `Composio: ${said}`).slice(0, 200));
  };
  const q = (params: Record<string, string | number | boolean>): string => `?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)])).toString()}`;

  /** The auth config that signs the owner in to an app with Composio's own app registration. Made the first time. */
  const authConfig = async (key: string, app: string): Promise<string> => {
    const have = items(await api(key, "GET", `/auth_configs${q({ toolkit_slug: app, is_composio_managed: true, limit: 20 })}`))
      .find((c) => c.status !== "DISABLED" && asText(asRecord(c.toolkit)?.slug)?.toLowerCase() === app.toLowerCase());
    const id = asText(have?.id) ?? asText(asRecord((await api(key, "POST", "/auth_configs", { toolkit: { slug: app }, auth_config: { type: "use_composio_managed_auth", name: "Opal" } })).auth_config)?.id);
    if (!id) throw new SourceError("Composio: this app cannot be signed in to here");
    return id;
  };

  const accounts = async (creds: SourceCreds, user: string) => {
    const found = items(await api(creds.key, "GET", `/connected_accounts${q({ user_ids: user, statuses: "ACTIVE", limit: 100 })}`));
    return found.flatMap(row => {
      const app = asText(asRecord(row.toolkit)?.slug)?.toLowerCase();
      const id = asText(row.id);
      return row.status === "ACTIVE" && row.is_disabled !== true && app && id ? [{ app, id }] : [];
    });
  };

  return {
    accounts,
    async connect(fields, hook) {
      const key = fields.key!;
      const wanted = { webhook_url: hook, enabled_events: [EVENT], version: "V3" };
      // A project has one delivery address. One that is there already is pointed here; listing it also checks the key.
      const there = items(await api(key, "GET", "/webhook_subscriptions"))[0];
      const made = there && asText(there.id) ? await api(key, "PATCH", `/webhook_subscriptions/${encodeURIComponent(asText(there.id)!)}`, wanted) : await api(key, "POST", "/webhook_subscriptions", wanted);
      const subscription = asText(made.id) ?? asText(there?.id);
      const secret = asText(made.secret) ?? asText(there?.secret);
      if (!subscription || !secret) throw new SourceError("Composio gave no delivery secret");
      return { creds: { key, secret, subscription }, shown: "Composio" };
    },
    async remove(creds) {
      if (creds.subscription) await api(creds.key, "DELETE", `/webhook_subscriptions/${encodeURIComponent(creds.subscription)}`, undefined, {});
    },
    async apps(creds, search, all = false) {
      // Composio filters retired toolkits. A row's "deprecated" object holds its legacy ID.
      const found = items(await api(creds.key, "GET", `/toolkits${q({ ...(search ? { search } : {}), include_deprecated: false, sort_by: "usage", limit: 100 })}`));
      // Only apps that Composio can sign the owner in to without the owner registering an app of their own, and for
      // a routine's trigger, only those that have events.
      return found.filter((t) => (all || Number(asRecord(t.meta)?.triggers_count ?? 0) > 0) && (t.no_auth === true || (Array.isArray(t.composio_managed_auth_schemes) && t.composio_managed_auth_schemes.length > 0)))
        .flatMap((t) => appOf(t) ?? []).slice(0, 40);
    },
    async app(creds, app) {
      return appOf(await api(creds.key, "GET", `/toolkits/${encodeURIComponent(app.toLowerCase())}`, undefined, {}));
    },
    async events(creds, app) {
      return items(await api(creds.key, "GET", `/triggers_types${q({ toolkit_slugs: app, limit: 50 })}`)).flatMap((t): SourceEvent[] => {
        const event = asText(t.slug);
        return event ? [{ event, name: (asText(t.name) ?? event).slice(0, 60), fields: fieldsOf(t.config) }] : [];
      });
    },
    async account(creds, user, app) {
      const found = items(await api(creds.key, "GET", `/connected_accounts${q({ user_ids: user, toolkit_slugs: app, statuses: "ACTIVE", limit: 20 })}`));
      // Checked again here: what a filter means is the source's to change.
      const mine = found.find((a) => a.status === "ACTIVE" && a.is_disabled !== true && asText(asRecord(a.toolkit)?.slug)?.toLowerCase() === app.toLowerCase());
      return asText(mine?.id);
    },
    async signedIn(creds, user) {
      return [...new Set((await accounts(creds, user)).map(a => a.app))].sort();
    },
    async actions(creds, app, query) {
      const found = items(await api(creds.key, "GET", `/tools${q({ toolkit_slug: app.toLowerCase(), ...(query ? { query } : {}), include_deprecated: false, limit: 12 })}`));
      return found.filter((t) => t.is_deprecated !== true).flatMap((t) => actionOf(t) ?? []).filter((a) => a.app.toLowerCase() === app.toLowerCase());
    },
    async action(creds, action) {
      const found = await api(creds.key, "GET", `/tools/${encodeURIComponent(action)}`, undefined, {});
      return actionOf(found);
    },
    async run(creds, user, account, action, args) {
      const made = await api(creds.key, "POST", `/tools/execute/${encodeURIComponent(action)}`, { user_id: user, connected_account_id: account, arguments: args });
      // A refused action is still a 200: `successful` says which.
      if (made.successful !== true) return { ok: false, data: (asText(made.error) ?? "The app did not do it").slice(0, 600) };
      return { ok: true, data: JSON.stringify(made.data ?? {}) };
    },
    async link(creds, user, app, back) {
      const made = await api(creds.key, "POST", "/connected_accounts/link", { auth_config_id: await authConfig(creds.key!, app), user_id: user, callback_url: back });
      const url = asText(made.redirect_url);
      if (!url || !/^https:\/\//.test(url)) throw new SourceError("Composio gave no sign-in address");
      return url;
    },
    async create(creds, user, account, ask) {
      const made = await api(creds.key, "POST", `/trigger_instances/${encodeURIComponent(ask.event)}/upsert`, { user_id: user, connected_account_id: account, trigger_config: ask.settings });
      const id = asText(made.trigger_id);
      if (!id) throw new SourceError("Composio made no trigger");
      return id;
    },
    async drop(creds, instance) {
      await api(creds.key, "DELETE", `/trigger_instances/manage/${encodeURIComponent(instance)}`, undefined, {});
    },
    async receive(hooked, creds, now): Promise<Delivery | "other" | null> {
      const id = hooked.headers["webhook-id"], timestamp = hooked.headers["webhook-timestamp"], sent = hooked.headers["webhook-signature"];
      if (!id || !timestamp || !sent || !creds.secret || !hooked.body) return null;
      if (!/^\d{1,12}$/.test(timestamp) || Math.abs(now / 1000 - Number(timestamp)) > SKEW_S) return null;
      const expected = await composioSig(creds.secret, id, timestamp, hooked.body);
      // The header is "v1,<signature>", and may hold several, a space between them.
      let ok = false;
      for (const part of sent.split(" ")) if (part.startsWith("v1,") && (await sameSig(part.slice(3), expected))) ok = true;
      if (!ok) return null;
      const body = parseJson(hooked.body);
      const meta = asRecord(body?.metadata);
      const instance = asText(meta?.trigger_id);
      if (body?.type !== EVENT || !instance) return "other";
      return { id, instance, user: asText(meta?.user_id), data: JSON.stringify(body.data ?? {}) };
    },
  };
}

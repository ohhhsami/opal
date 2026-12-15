// What the Apps page and its row in Settings both read (plan/58-connections.md): every app and site the owner
// connected, by Opal's own catalog, Composio with its key, or a website signed in to in Opal's own Chrome
// (plan/47-logins.md). The cloud keeps each sign-in; the page never holds one.
import { SOURCE_INFO, type CatalogEntry, type ConnectionAdded, type ConnectionShown, type LoginsView, type SourceApp, type SourceName, type SourceState } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { del, get, post, put } from "../api.ts";
import { toast } from "../state.ts";
import { PERSONAL_APPS } from "./personal-apps.ts";
import { usePublishing } from "./published/store.ts";
import { connectApp } from "./RoutineApp.tsx";

export type Status = { cloud: boolean; own: boolean; sources: SourceState[] };
type Connections = { cloud: boolean; connections: ConnectionShown[] };
/** One connected app or site. `key` is "<way>:<id>". */
export type Item = { key: string; id: string; name: string; how: string; tone?: string; again: boolean; icon: string; logo?: string | null; remove?: () => Promise<unknown>; renew?: () => void };
export const SOURCE: SourceName = "composio";
export const INFO = SOURCE_INFO[SOURCE];
/** How long a sign-in in another tab is looked for. */
const WAIT_MS = 5 * 60_000;
const HOW = { link: "Opal catalog", key: "Key", address: "Address" } as const;
const MARK = { link: "link", key: "key", address: "server" } as const;

export function useApps(inPage = false) {
  const account = usePublishing(s => s.shelf?.account?.id);
  const [loginError, setLoginError] = useState("");
  const [status, setStatus] = useState<Status | null>(null);
  const [own, setOwn] = useState<Connections | null>(null);
  const [logins, setLogins] = useState<LoginsView | null>(null);
  const [composioApps, setComposioApps] = useState<SourceApp[] | null>(null);
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [waiting, setWaiting] = useState(0);
  const look = useRef<() => void>(() => undefined);
  const loginRead = useRef(0);
  const source = status?.sources.find((s) => s.source === SOURCE);
  const keyed = !!source?.connected;
  look.current = () => {
    void get<Status>("/api/sources").then(setStatus).catch(() => undefined);
    void get<Connections>("/api/connections").then(setOwn).catch(() => undefined);
    // A poll from before confirmation must not bring the sign-in prompt back.
    const read = ++loginRead.current;
    void get<LoginsView>("/api/logins").then((r) => {
      if (read !== loginRead.current) return;
      setLogins(r);
      setLoginError("");
    }, (e: Error) => {
      if (read !== loginRead.current) return;
      setLogins(previous => previous?.open ? previous : null);
      setLoginError(e.message);
    });
  };
  useEffect(() => {
    look.current();
    const focus = () => look.current();
    addEventListener("focus", focus);
    return () => removeEventListener("focus", focus);
  }, [account]);
  useEffect(() => {
    if (keyed) void get<{ apps: SourceApp[] }>(`/api/sources/${SOURCE}/signed-in`).then((r) => setComposioApps(r.apps), () => undefined);
    else setComposioApps(null);
  }, [keyed, waiting, status]);
  // A sign-in in another tab, or Opal's Chrome open on a site: looked at again until it lands.
  useEffect(() => {
    if (!waiting && !logins?.open) return;
    const t = setInterval(() => (waiting && Date.now() - waiting > WAIT_MS ? setWaiting(0) : look.current()), 2500);
    return () => clearInterval(t);
  }, [waiting, logins?.open]);

  const work = (which: string, job: () => Promise<unknown>, said?: string) => {
    if (busy) return;
    setActionError("");
    setBusy(which);
    void job().then(() => { if (said) toast(said); look.current(); }, (e: Error) => {
      if (!inPage || which.startsWith("address:")) toast(e.message);
      else setActionError(e.message);
      if (which === "save" || which === "cancel") look.current();
    }).finally(() => setBusy(""));
  };
  const added = (r: ConnectionAdded) => {
    if ("link" in r) { window.open(r.link, "_blank", "noopener"); setWaiting(Date.now()); } else toast("Connected");
  };
  const signIn = (site: string) => work(`site:${site}`, () => post<LoginsView>("/api/logins/browser", { site }).then(setLogins));
  const connect = (entry: CatalogEntry) => work(`catalog:${entry.slug}`, () => post<ConnectionAdded>("/api/connections", { slug: entry.slug }).then(added));
  const connectAddress = (url: string) => work(`address:${url}`, () => post<ConnectionAdded>("/api/connections", { url }).then(added));
  const connectComposio = (app: string) => work(`composio:${app}`, () => connectApp(SOURCE, app).then(() => setWaiting(Date.now())));
  const putKey = (entry: CatalogEntry | "composio", fields: Record<string, string>, done: () => void) =>
    entry === "composio"
      ? work("form", () => post<Status>(`/api/sources/${SOURCE}`, { fields }).then((s) => { setStatus(s); done(); }), "Composio connected")
      : work("form", () => put(`/api/connections/${entry.slug}`, { fields }).then(done), "Connected");
  const removeComposio = (done: () => void) => work("remove:composio", () => del<Status>(`/api/sources/${SOURCE}`).then((s) => { setStatus(s); done(); }), "Removed");
  const remove = (item: Item, done: () => void) => item.remove && work(`remove:${item.key}`, () => item.remove!().then(done), "Removed");
  const cancelSite = () => work("cancel", () => del<LoginsView>("/api/logins/browser").then(setLogins));
  const saveSite = () => work("save", () => post<LoginsView>("/api/logins/browser/save", {}).then(setLogins));

  const items: Item[] = [
    ...(own?.connections ?? []).map((c): Item => ({
      key: `catalog:${c.slug}`, id: c.slug, name: c.name, how: HOW[c.how], icon: MARK[c.how], again: c.state === "again",
      remove: () => del("/api/connections/" + c.slug),
      renew: c.how === "key" ? undefined : () => work(`renew:${c.slug}`, () => post<ConnectionAdded>("/api/connections", c.url ? { url: c.url } : { slug: c.slug }).then(added)),
    })),
    ...(composioApps ?? []).filter((a) => !own?.connections.some((c) => c.slug === a.app)).map((a): Item => ({ key: `composio:${a.app}`, id: a.app, name: a.name, how: INFO.name, icon: "layout-grid", again: false, logo: a.logo })),
    ...(logins?.logins ?? []).map(({ site }): Item => {
      const app = PERSONAL_APPS.find(a => a.site === site);
      return {
        key: `site:${site}`, id: site, name: app?.name ?? site, how: app ? site : "Website",
        icon: app?.icon ?? "globe", tone: app?.tone ?? "blue", again: false,
        remove: () => del<LoginsView>(`/api/logins/${encodeURIComponent(site)}`), renew: () => signIn(site),
      };
    }),
  ];
  return {
    status, logins, loginError, actionError, clearError: () => setActionError(""), items, keyed, source, busy, waiting: !!waiting,
    loaded: !!(status && own && logins) && (!keyed || composioApps !== null),
    cloud: !!status?.cloud,
    /** Where sessions and keys are stored (plan/50-shared-reach.md). */
    own: !!status?.own,
    /** Composio: true with its key in, false when it can be added (on any cloud, the shared one too: plan/50-shared-reach.md), null with none. */
    composio: status?.cloud ? keyed : null,
    signIn, connect, connectAddress, connectComposio, putKey, removeComposio, remove, cancelSite, saveSite,
  };
}
export type Apps = ReturnType<typeof useApps>;

/** Whether any app or site is connected, by any way: setup's Connections step ticks its bullet on it (plan/48-onboarding.md). */
export async function anyConnected(): Promise<boolean> {
  const [own, sites, status] = await Promise.all([
    get<Connections>("/api/connections").then((r) => r.connections.length > 0, () => false),
    get<LoginsView>("/api/logins").then((r) => (r.logins?.length ?? 0) > 0, () => false),
    get<Status>("/api/sources").catch(() => null),
  ]);
  if (own || sites) return true;
  if (!status?.sources.find((s) => s.source === SOURCE)?.connected) return false;
  return get<{ apps: SourceApp[] }>(`/api/sources/${SOURCE}/signed-in`).then((r) => r.apps.length > 0, () => false);
}

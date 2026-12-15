// What the Apps page and its row in Settings both read (plan/58-connections.md): every app and site the owner
// connected through Opal's catalog or its own browser. The cloud keeps the sign-ins.
import { type AppsView, type CatalogEntry, type ConnectionAdded, type ConnectionShown, type LoginsView } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { del, get, post, put } from "../api.ts";
import { getState, toast } from "../state.ts";
import { PERSONAL_APPS } from "./personal-apps.ts";
import { usePublishing } from "./published/store.ts";

type Connections = { cloud: boolean; own: boolean; connections: ConnectionShown[] };
/** One connected app or site. `key` is "<way>:<id>". */
export type Item = { key: string; id: string; name: string; how: string; tone?: string; again: boolean; icon: string; logo?: string | null; remove?: () => Promise<unknown>; renew?: () => void };
/** How long a sign-in in another tab is looked for. */
const WAIT_MS = 5 * 60_000;
const HOW = { link: "Opal catalog", key: "Key", address: "Address" } as const;
const MARK = { link: "link", key: "key", address: "server" } as const;

export function useApps(inPage = false) {
  const account = usePublishing(s => s.shelf?.account?.id);
  const [loginError, setLoginError] = useState("");
  const [own, setOwn] = useState<Connections | null>(null);
  const [logins, setLogins] = useState<LoginsView | null>(null);
  const [busy, setBusy] = useState("");
  const [actionError, setActionError] = useState("");
  const [waiting, setWaiting] = useState(0);
  const look = useRef<() => void>(() => undefined);
  const reads = useRef(0);
  const revision = useRef(0);
  const confirmed = own?.connections.filter(c => c.state === "on").map(c => [c.slug, c.at]);
  const connected = JSON.stringify(confirmed);
  useEffect(() => {
    if (connected && connected !== "[]" && getState().setups.some(c => c.target.kind === "app"))
      void post("/api/setup/requests/refresh").catch(() => undefined);
  }, [connected]);
  // A website and a direct connection always come from the same Apps revision.
  look.current = () => {
    const request = ++reads.current;
    void get<AppsView>("/api/apps/access").then(({ status, catalog, websites }) => {
      if (request !== reads.current || status.revision < revision.current) return;
      revision.current = status.revision;
      setOwn(status.catalogChecked ? catalog : null);
      setLogins(status.sitesChecked || websites.open ? websites : null);
      setLoginError(status.sitesChecked && status.catalogChecked ? "" : "Access check unavailable");
      dispatchEvent(new CustomEvent("egg:apps", { detail: status }));
    }, (e: Error) => {
      if (request !== reads.current) return;
      setOwn(null);
      setLogins(previous => previous?.open ? previous : null);
      setLoginError(e.message);
    });
  };
  useEffect(() => {
    setOwn(null); setLogins(null);
    look.current();
    const focus = () => look.current();
    const changed = (event: Event) => {
      const latest = (event as CustomEvent<number>).detail;
      if (latest <= revision.current) return;
      revision.current = latest;
      look.current();
    };
    addEventListener("egg:apps-changed", changed);
    addEventListener("focus", focus);
    return () => {
      reads.current++;
      removeEventListener("focus", focus);
      removeEventListener("egg:apps-changed", changed);
    };
  }, [account]);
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
  const putKey = (entry: CatalogEntry, fields: Record<string, string>, done: () => void) =>
    work("form", () => put(`/api/connections/${entry.slug}`, { fields }).then(done), "Connected");
  const remove = (item: Item, done: () => void) => item.remove && work(`remove:${item.key}`, () => item.remove!().then(done), "Removed");
  const cancelSite = () => work("cancel", () => del<LoginsView>("/api/logins/browser").then(setLogins));
  const saveSite = () => work("save", () => post<LoginsView>("/api/logins/browser/save", {}).then(view => {
    reads.current++;
    setLogins(view);
  }));

  const items: Item[] = [
    ...(own?.connections ?? []).map((c): Item => ({
      key: `catalog:${c.slug}`, id: c.slug, name: c.name, how: HOW[c.how], icon: MARK[c.how], again: c.state === "again",
      remove: () => del("/api/connections/" + c.slug),
      renew: c.how === "key" ? undefined : () => work(`renew:${c.slug}`, () => post<ConnectionAdded>("/api/connections", c.url ? { url: c.url } : { slug: c.slug }).then(added)),
    })),
    ...(logins?.logins ?? []).map(({ site }): Item => {
      const app = PERSONAL_APPS.find(a => a.site === site);
      return {
        key: `site:${site}`, id: site, name: app?.name ?? site, how: "Website",
        icon: app?.icon ?? "globe", tone: app?.tone ?? "blue", again: false,
        remove: () => del<LoginsView>(`/api/logins/${encodeURIComponent(site)}`), renew: () => signIn(site),
      };
    }),
  ];
  return {
    status: own, logins, loginError, actionError, clearError: () => setActionError(""), items, busy, waiting: !!waiting,
    loaded: !!(own && logins),
    cloud: !!own?.cloud, own: !!own?.own,
    signIn, connect, connectAddress, putKey, remove, cancelSite, saveSite,
  };
}
export type Apps = ReturnType<typeof useApps>;

/** Whether any app or site is connected, by any way: setup's Connections step ticks its bullet on it (plan/48-onboarding.md). */
export async function anyConnected(): Promise<boolean> {
  const view = await get<AppsView>("/api/apps/access").catch(() => null);
  return !!view && (view.catalog.connections.some(c => c.state === "on") || view.websites.logins.length > 0);
}

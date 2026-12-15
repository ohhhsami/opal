// The Apps page (plan/58-connections.md), full screen like the task board: what is connected, then every app in
// Opal's own catalog by kind, Composio's when its key is in, and an MCP address or a site
// typed in the search (plan/50-shared-reach.md). One app per dialog. Opened from Settings, Apps, and from
// setup's Connections step, which passes `onClose` (plan/48-onboarding.md). Labels and data only (E16).
import { Icon } from "@egg/blocks";
import { CATEGORIES, siteOf, type CatalogEntry, type SourceApp } from "@egg/schema";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { get } from "../api.ts";
import { go, toast } from "../state.ts";
import { AppDetail, CATEGORY, ConnectedTick, Mark, type Picked } from "./AppDetail.tsx";
import { SHARED } from "./Channels.tsx";
import { matchesPersonal, PERSONAL_APPS } from "./personal-apps.ts";
import { INFO, useApps } from "./useApps.ts";
import "./apps.css";

function keyOf(p: Picked | null): string {
  switch (p?.kind) {
    case "item": return p.item.key;
    case "entry": return `catalog:${p.entry.slug}`;
    case "composio-app": return `composio:${p.app.app}`;
    case "personal": return `site:${p.app.site}`;
    case "website": return `site:${p.site}`;
    case "composio": return "composio";
    default: return "";
  }
}

/** `onClose`: shown by setup, which it returns to. Without it the page belongs to Settings. `start`: open on that app. */
export function AppsPage({ onClose, start, searchFor }: { onClose?: () => void; start?: Picked; searchFor?: string } = {}) {
  const apps = useApps(true);
  const [search, setSearch] = useState(searchFor ?? "");
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [found, setFound] = useState<SourceApp[]>([]);
  const [picked, setPicked] = useState<Picked | null>(start ?? null);
  const words = search.trim();
  const close = onClose ?? (() => go({ overlay: "settings" }));
  // Reopening Apps during a browser sign-in returns to the same confirmation.
  const openSite = apps.logins?.open;
  useEffect(() => {
    if (!openSite) return;
    const app = PERSONAL_APPS.find(a => a.site === openSite);
    setPicked(app ? { kind: "personal", app } : { kind: "website", site: openSite });
  }, [openSite]);
  useEffect(() => {
    if (picked) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [picked]);
  useEffect(() => {
    const t = setTimeout(() => {
      if (apps.cloud) void get<{ apps: CatalogEntry[] }>(`/api/connections/catalog?q=${encodeURIComponent(words)}`).then((r) => setCatalog(r.apps), (e: Error) => toast(e.message));
      if (apps.keyed && words) void get<{ apps: SourceApp[] }>(`/api/sources/composio/apps?all=1&q=${encodeURIComponent(words)}`).then((r) => setFound(r.apps), () => setFound([]));
      else setFound([]);
    }, words ? 250 : 0);
    return () => clearTimeout(t);
  }, [apps.cloud, apps.keyed, words]);
  // Something new came in: start again from the whole catalog.
  const have = new Set(apps.items.map((i) => i.id));
  const list = useRef<HTMLDivElement>(null);
  const count = useRef<number | null>(null);
  useEffect(() => {
    if (!apps.loaded) return;
    if (count.current !== null && have.size > count.current) {
      setSearch("");
      list.current?.scrollTo(0, 0);
    }
    count.current = have.size;
  }, [apps.loaded, have.size]);

  // What is up close follows what it became: connected, changed, or gone.
  const pickedId = picked?.kind === "entry" ? picked.entry.slug : picked?.kind === "composio-app" ? picked.app.app : undefined;
  const now = apps.items.find((i) => i.key === keyOf(picked) || i.id === pickedId);
  const shown: Picked | null = now ? { kind: "item", item: now } : picked?.kind === "item" ? null : picked;
  const on = keyOf(shown);

  const lower = words.toLowerCase();
  const site = siteOf(words);
  const personal = PERSONAL_APPS.filter((app) => matchesPersonal(app, lower) || app.site === site);
  const personalSites = new Set<string>(personal.map((app) => app.site));
  const connected = apps.items.filter((i) => i.id === site || personalSites.has(i.id) || i.name.toLowerCase().includes(lower));
  const ours = catalog.filter((e) => !have.has(e.slug));
  const names = new Set(catalog.map((e) => e.slug));
  const theirs = found.filter((a) => !have.has(a.app) && !names.has(a.app));
  const address = /^https:\/\/\S+$/i.test(words) ? words : null;
  const composioTile = apps.composio !== null && (!lower || INFO.name.toLowerCase().includes(lower));

  const tile = (key: string, name: string, sub: string, mark: ReactNode, run: () => void, state?: "again" | "connected") => (
    <button type="button" key={key} className="apps-tile" aria-haspopup={key.startsWith("address:") ? undefined : "dialog"} data-bad={state === "again" || undefined} data-connected={state === "connected" || undefined} data-busy={apps.busy === key || undefined} disabled={!!apps.busy && apps.busy === key} onClick={run}>
      {mark}
      <span className="apps-tile-what"><span className="apps-tile-name">{name}</span><span className="apps-tile-sub">{sub}</span></span>
      {state === "connected" && <ConnectedTick />}
    </button>
  );
  const section = (id: string, label: string, tiles: ReactNode[], icon?: string) => tiles.length > 0 && (
    <section key={id} className="apps-section">
      <h3 className="apps-section-head">{icon && <Icon name={icon} size={14} />}{label}<span className="egg-num">{tiles.length}</span></h3>
      <div className="apps-grid" data-group={id}>{tiles}</div>
    </section>
  );

  const typed = [
    ...(site && !have.has(site) && !personalSites.has(site) ? [tile(`site:${site}`, site, "Sign in", <Mark icon="globe" tone="blue" />, () => setPicked({ kind: "website", site }))] : []),
    ...(apps.cloud && address ? [tile(`address:${address}`, address.replace(/^https:\/\//i, "").slice(0, 60), "MCP server", <Mark icon="server" tone="neutral" />, () => apps.connectAddress(address))] : []),
  ];
  const connectedTile = (i: (typeof connected)[number]) => tile(
    i.key, i.name, i.again ? "Sign in again" : i.how, <Mark logo={i.logo} icon={i.icon} tone={i.tone ?? "blue"} />,
    () => setPicked({ kind: "item", item: i }), i.again ? "again" : "connected",
  );
  const attention = connected.filter(i => i.again).map(connectedTile);
  const mine = connected.filter(i => !i.again).map(connectedTile);
  if (apps.keyed && composioTile) mine.push(tile("composio", INFO.name, "Key", <Mark icon="key" tone="violet" />, () => setPicked({ kind: "composio" }), "connected"));
  const kinds = CATEGORIES.map((c) => section(c, CATEGORY[c].label, ours.filter((e) => e.category === c).map((e) =>
    tile(`catalog:${e.slug}`, e.name, e.kind === "key" ? "Key" : "Sign in", <Mark icon={CATEGORY[c].icon} tone={CATEGORY[c].tone} />, () => setPicked({ kind: "entry", entry: e }))), CATEGORY[c].icon));
  const composio = [
    ...theirs.slice(0, 48).map((a) => tile(`composio:${a.app}`, a.name, INFO.name, <Mark logo={a.logo} icon="layout-grid" tone="violet" />, () => setPicked({ kind: "composio-app", app: a }))),
    ...(!apps.keyed && composioTile ? [tile("composio", INFO.name, "Key", <Mark icon="key" tone="violet" />, () => setPicked({ kind: "composio" }))] : []),
  ];
  const personalTiles = personal.filter((app) => !have.has(app.site)).map((app) =>
    tile(`site:${app.site}`, app.name, "Sign in", <Mark icon={app.icon} tone={app.tone} />, () => setPicked({ kind: "personal", app })));
  const empty = !typed.length && !mine.length && !attention.length && !personalTiles.length && !kinds.some(Boolean) && !composio.length;

  return (
    <div className="apps" role="dialog" aria-label="Apps" data-egg-panel>
      <header className="apps-head">
        {!onClose && <button type="button" className="egg-icon-button" aria-label="Settings" onClick={close}><Icon name="chevron-left" size={16} /></button>}
        <h2 className="apps-title">Apps</h2>
        <span className="apps-search">
          <Icon name="search" size={15} />
          <input className="well" value={search} placeholder="App or website" aria-label="Search" maxLength={200} spellCheck={false} autoFocus={!start} onChange={(e) => setSearch(e.target.value)} />
        </span>
        <button type="button" className="egg-icon-button" aria-label="Close" data-keys="esc" onClick={onClose ?? (() => go({ overlay: null }))}><Icon name="x" size={16} /></button>
      </header>
      {!shown && apps.logins?.failed && <p className="apps-error" role="alert">{apps.logins.failed}</p>}
      <div className="apps-list" ref={list}>
        {!words && <p className="apps-empty">Type any website to sign in through Opal’s browser.</p>}
        {section("typed", "Add", typed, "search")}
        {section("mine", "Connected", mine)}
        {section("attention", "Needs attention", attention)}
        {section("personal", "Personal", personalTiles, "user")}
        {apps.cloud && (
          <>
            {kinds}
            {section("composio", INFO.name, composio, "layout-grid")}
            {!apps.own && <p className="apps-empty">{SHARED}</p>}
          </>
        )}
        {empty && <p className="apps-empty">No matches</p>}
      </div>
      {shown && <AppDetail key={on} picked={shown} apps={apps} onClose={() => { apps.clearError(); setPicked(null); }} />}
    </div>
  );
}

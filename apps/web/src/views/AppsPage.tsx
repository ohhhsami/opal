// The Apps page (plan/58-connections.md), full screen like the task board: what is connected, then every app in
// Opal's own catalog by kind, and an MCP address or a site
// typed in the search (plan/50-shared-reach.md). One app per dialog. Opened from Settings, Apps, and from
// setup's Connections step, which passes `onClose` (plan/48-onboarding.md). Labels and data only (E16).
import { Icon } from "@egg/blocks";
import { CATEGORIES, personalWebsite, siteOf, type CatalogEntry } from "@egg/schema";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { get } from "../api.ts";
import { go, toast } from "../state.ts";
import { AppDetail, CATEGORY, ConnectedTick, Mark, type Picked } from "./AppDetail.tsx";
import { SHARED } from "./Channels.tsx";
import { matchesPersonal, PERSONAL_APPS, personalConnection } from "./personal-apps.ts";
import { useApps } from "./useApps.ts";
import "./apps.css";

function keyOf(p: Picked | null): string {
  switch (p?.kind) {
    case "item": return p.item.key;
    case "entry": return `catalog:${p.entry.slug}`;
    case "personal": return `site:${p.app.site}`;
    case "website": return `site:${p.site}`;
    default: return "";
  }
}

/** `onClose`: shown by setup, which it returns to. Without it the page belongs to Settings. `start`: open on that app. */
export function AppsPage({ onClose, start, searchFor }: { onClose?: () => void; start?: Picked; searchFor?: string } = {}) {
  const apps = useApps(true);
  const [search, setSearch] = useState(searchFor ?? "");
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [picked, setPicked] = useState<Picked | null>(start ?? null);
  const words = search.trim();
  const exact = personalWebsite(words);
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
  }, [picked, close]);
  useEffect(() => {
    let active = true;
    const t = setTimeout(() => {
      const query = encodeURIComponent(words);
      if (apps.cloud) void get<{ apps: CatalogEntry[] }>(`/api/connections/catalog?q=${query}`)
        .then(r => { if (active) setCatalog(r.apps); }, (e: Error) => { if (active) toast(e.message); });
    }, words ? 250 : 0);
    return () => { active = false; clearTimeout(t); };
  }, [apps.cloud, words]);
  // Something new came in: start again from the whole catalog.
  const { items } = apps;
  const have = new Set(items.map(i => i.id));
  const list = useRef<HTMLDivElement>(null);
  const count = useRef<number | null>(null);
  const total = items.length;
  useEffect(() => {
    if (!apps.loaded) return;
    if (count.current !== null && total > count.current) {
      setSearch("");
      list.current?.scrollTo(0, 0);
    }
    count.current = total;
  }, [apps.loaded, total]);

  // What is up close follows what it became: connected, changed, or gone.
  const pickedId = picked?.kind === "entry" ? picked.entry.slug : undefined;
  const now = picked?.kind === "personal" && picked.app.site !== openSite
    ? personalConnection(picked.app, apps.items)
    : items.find((i) => i.key === keyOf(picked) || i.id === pickedId);
  const shown: Picked | null = now ? { kind: "item", item: now, replacement: now.again ? catalog.find(c => c.slug === now.id && c.kind === "key") : undefined } : picked?.kind === "item" ? null : picked;
  const on = keyOf(shown);
  const closeDetail = () => { apps.clearError(); setPicked(null); };

  const lower = words.toLowerCase();
  const site = siteOf(words);
  const personal = PERSONAL_APPS.filter(app => matchesPersonal(app, lower) || app.site === exact?.site);
  const personalSites = new Set<string>(personal.map((app) => app.site));
  const connected = items.filter(i => {
    const app = personalWebsite(i.id);
    return i.id === site || (app && personalSites.has(app.site)) || i.name.toLowerCase().includes(lower);
  });
  const ours = catalog.filter(e => !have.has(e.slug));
  const address = /^https:\/\/\S+$/i.test(words) ? words : null;

  const tile = (key: string, name: string, sub: string, mark: ReactNode, run: () => void, state?: "again" | "connected") => (
    <button type="button" key={key} className="apps-tile" aria-haspopup={key.startsWith("address:") ? undefined : "dialog"} data-bad={state === "again" || undefined} data-busy={apps.busy === key || undefined} disabled={!!apps.busy && apps.busy === key} onClick={run}>
      {state === "connected" ? <ConnectedTick /> : mark}
      <span className="apps-tile-what"><span className="apps-tile-name">{name}</span><span className="apps-tile-sub">{sub}</span></span>
    </button>
  );
  const section = (id: string, label: string, tiles: ReactNode[], icon?: string) => tiles.length > 0 && (
    <section key={id} className="apps-section">
      <h3 className="apps-section-head">{icon && <Icon name={icon} size={14} />}{label}<span className="egg-num">{tiles.length}</span></h3>
      <div className="apps-grid">{tiles}</div>
    </section>
  );

  const typed = [
    ...(site && !have.has(site) && !personalSites.has(site) ? [tile(`site:${site}`, site, "Website", <Mark icon="globe" tone="blue" />, () => setPicked({ kind: "website", site }))] : []),
    ...(apps.cloud && address ? [tile(`address:${address}`, address.replace(/^https:\/\//i, "").slice(0, 60), "MCP server", <Mark icon="server" tone="neutral" />, () => apps.connectAddress(address))] : []),
  ];
  const connectedTile = (i: (typeof connected)[number]) => tile(
    i.key, i.name, i.again ? "Sign in again" : i.how, <Mark logo={i.logo} icon={i.icon} tone={i.tone ?? "blue"} />,
    () => setPicked({ kind: "item", item: i }), i.again ? "again" : "connected",
  );
  const attention = connected.filter(i => i.again).map(connectedTile);
  const mine = connected.filter(i => !i.again).map(connectedTile);
  const kinds = CATEGORIES.map((c) => section(c, CATEGORY[c].label, ours.filter((e) => e.category === c).map((e) =>
    tile(`catalog:${e.slug}`, e.name, e.kind === "key" ? "Key" : "Sign in", <Mark icon={CATEGORY[c].icon} tone={CATEGORY[c].tone} />, () => setPicked({ kind: "entry", entry: e }))), CATEGORY[c].icon));
  const personalTiles = personal.filter(app => !personalConnection(app, apps.items)).map((app) =>
    tile(`site:${app.site}`, app.name, "Website", <Mark icon={app.icon} tone={app.tone} />, () => setPicked({ kind: "personal", app })));
  const empty = !typed.length && !mine.length && !attention.length && !personalTiles.length && !kinds.some(Boolean);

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
        {section("mine", "Connected", mine, "check")}
        {section("attention", "Needs attention", attention)}
        {section("personal", "Personal", personalTiles, "user")}
        {apps.cloud && (
          <>
            {kinds}
            {!apps.own && <p className="apps-empty">{SHARED}</p>}
          </>
        )}
        {empty && <p className="apps-empty">No matches</p>}
      </div>
      {shown && <AppDetail key={on} picked={shown} apps={apps} onClose={closeDetail} />}
    </div>
  );
}

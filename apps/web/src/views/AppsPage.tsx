// The Apps page (plan/58-connections.md), full screen like the task board: what is connected, then every app in
// Opal's own catalog by kind, Composio's when its key is in, and an MCP address or, on the owner's own cloud, a site
// typed in the search (plan/50-shared-reach.md). One app up close on the side. Opened from Settings, Apps, and from
// setup's Connections step, which passes `onClose` (plan/48-onboarding.md). Labels and data only (E16).
import { Icon } from "@egg/blocks";
import { CATEGORIES, siteOf, type CatalogEntry, type SourceApp } from "@egg/schema";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { get } from "../api.ts";
import { go, toast } from "../state.ts";
import { AppDetail, CATEGORY, Mark, type Picked } from "./AppDetail.tsx";
import { SHARED } from "./Channels.tsx";
import { INFO, useApps } from "./useApps.ts";
import "./apps.css";

const keyOf = (p: Picked | null) =>
  !p ? "" : p.kind === "item" ? p.item.key : p.kind === "entry" ? `catalog:${p.entry.slug}` : p.kind === "composio-app" ? `composio:${p.app.app}` : "composio";

/** `onClose`: shown by setup, which it returns to. Without it the page belongs to Settings. `start`: open on that app. */
export function AppsPage({ onClose, start, searchFor }: { onClose?: () => void; start?: CatalogEntry; searchFor?: string } = {}) {
  const apps = useApps();
  const [search, setSearch] = useState(searchFor ?? "");
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [found, setFound] = useState<SourceApp[]>([]);
  const [picked, setPicked] = useState<Picked | null>(start ? { kind: "entry", entry: start } : null);
  const words = search.trim();
  const close = onClose ?? (() => go({ overlay: "settings" }));
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { if (picked) setPicked(null); else close(); } };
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
  const count = useRef(have.size);
  // Initial account lists arrive separately. Keep the requested search until the owner acts here.
  const acted = useRef(!searchFor);
  useEffect(() => { if (acted.current && have.size > count.current) setSearch(""); count.current = have.size; }, [have.size]);

  // What is up close follows what it became: connected, changed, or gone.
  const now = apps.items.find((i) => i.key === keyOf(picked) || (picked?.kind === "entry" && i.id === picked.entry.slug) || (picked?.kind === "composio-app" && i.id === picked.app.app));
  const shown: Picked | null = now ? { kind: "item", item: now } : picked?.kind === "item" ? null : picked;
  const on = keyOf(shown);

  const lower = words.toLowerCase();
  const connected = apps.items.filter((i) => !lower || i.name.toLowerCase().includes(lower));
  const ours = catalog.filter((e) => !have.has(e.slug));
  const names = new Set(catalog.map((e) => e.slug));
  const theirs = found.filter((a) => !have.has(a.app) && !names.has(a.app));
  const address = /^https:\/\/\S+$/i.test(words) ? words : null;
  const site = apps.own && !address && words.includes(".") ? siteOf(words) : null;
  const composioTile = apps.composio !== null && (!lower || INFO.name.toLowerCase().includes(lower));

  const tile = (key: string, name: string, sub: string, mark: ReactNode, run: () => void, bad?: boolean) => (
    <button type="button" key={key} className="apps-tile" aria-pressed={on === key} data-bad={bad || undefined} data-busy={apps.busy === key || undefined} disabled={!!apps.busy && apps.busy === key} onClick={run}>
      {mark}
      <span className="apps-tile-what"><span className="apps-tile-name">{name}</span><span className="apps-tile-sub">{sub}</span></span>
    </button>
  );
  const pick = (p: Picked) => setPicked(keyOf(p) === on ? null : p);
  const section = (id: string, label: string, tiles: ReactNode[], icon?: string) => tiles.length > 0 && (
    <section key={id} className="apps-section">
      <h3 className="apps-section-head">{icon && <Icon name={icon} size={14} />}{label}<span className="egg-num">{tiles.length}</span></h3>
      <div className="apps-grid">{tiles}</div>
    </section>
  );

  const typed = [
    ...(site && !have.has(site) ? [tile(`site:${site}`, site, "Sign in", <Mark icon="globe" tone="blue" />, () => apps.signIn(site))] : []),
    ...(address ? [tile(`address:${address}`, address.replace(/^https:\/\//i, "").slice(0, 60), "Connect", <Mark icon="server" tone="neutral" />, () => apps.connectAddress(address))] : []),
  ];
  const mine = [
    ...connected.map((i) => tile(i.key, i.name, i.again ? "Sign in again" : i.how, <Mark logo={i.logo} icon={i.icon} tone={i.again ? "red" : "green"} />, () => pick({ kind: "item", item: i }), i.again)),
    ...(apps.keyed && composioTile ? [tile("composio", INFO.name, "Key", <Mark icon="key" tone="violet" />, () => pick({ kind: "composio" }))] : []),
  ];
  const kinds = CATEGORIES.map((c) => section(c, CATEGORY[c].label, ours.filter((e) => e.category === c).map((e) =>
    tile(`catalog:${e.slug}`, e.name, e.kind === "key" ? "Key" : "Sign in", <Mark icon={CATEGORY[c].icon} tone={CATEGORY[c].tone} />, () => pick({ kind: "entry", entry: e }))), CATEGORY[c].icon));
  const composio = [
    ...theirs.slice(0, 48).map((a) => tile(`composio:${a.app}`, a.name, INFO.name, <Mark logo={a.logo} icon="layout-grid" tone="violet" />, () => pick({ kind: "composio-app", app: a }))),
    ...(!apps.keyed && composioTile ? [tile("composio", INFO.name, "Key", <Mark icon="key" tone="violet" />, () => pick({ kind: "composio" }))] : []),
  ];
  const empty = !typed.length && !mine.length && !kinds.some(Boolean) && !composio.length;

  return (
    <div className="apps" onClickCapture={() => { acted.current = true; }} role="dialog" aria-label="Apps" data-egg-panel>
      <header className="apps-head">
        {!onClose && <button type="button" className="egg-icon-button" aria-label="Settings" onClick={close}><Icon name="chevron-left" size={16} /></button>}
        <h2 className="apps-title">Apps</h2>
        {apps.cloud && (
          <span className="apps-search">
            <Icon name="search" size={15} />
            <input className="well" value={search} placeholder={apps.own ? "App, site or address" : "App or address"} aria-label="Search" maxLength={200} spellCheck={false} autoFocus onChange={(e) => setSearch(e.target.value)} />
          </span>
        )}
        <button type="button" className="egg-icon-button" aria-label="Close" data-keys="esc" onClick={onClose ?? (() => go({ overlay: null }))}><Icon name="x" size={16} /></button>
      </header>
      {apps.logins?.open && (
        <div className="apps-band">
          <span className="egg-pulse" /><span>{apps.logins.open}</span>
          <button type="button" className="egg-button" data-busy={apps.busy === "cancel" || undefined} disabled={!!apps.busy} onClick={apps.cancelSite}>Cancel</button>
          <button type="button" className="egg-button" data-tone="accent" data-busy={apps.busy === "save" || undefined} disabled={!!apps.busy} onClick={apps.saveSite}>Save</button>
        </div>
      )}
      {!apps.logins?.open && apps.logins?.failed && <div className="apps-band" data-bad><span>{apps.logins.failed}</span></div>}
      <div className="apps-body" data-open={shown ? "" : undefined}>
        <div className="apps-list">
          {apps.status && !apps.cloud && <p className="apps-empty">Set up the cloud first</p>}
          {apps.cloud && (
            <>
              {section("typed", "Add", typed, "search")}
              {section("mine", "Connected", mine, "check")}
              {kinds}
              {section("composio", INFO.name, composio, "layout-grid")}
              {!apps.own && <p className="apps-empty">{SHARED}</p>}
              {empty && <p className="apps-empty">None</p>}
            </>
          )}
        </div>
        {shown && <AppDetail key={keyOf(shown)} picked={shown} apps={apps} onClose={() => setPicked(null)} />}
      </div>
    </div>
  );
}

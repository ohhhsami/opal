// "An app" as what starts a routine (plan/41-app-events.md): pick the app, then what happens in it, then that
// event's few settings. An app the owner has not signed in to shows Connect, which opens its sign-in in the browser;
// this row looks again by itself until it is connected. Labels and data only (E16).
import { Icon } from "@egg/blocks";
import type { SourceApp, SourceAppDetail, SourceField, SourceTriggerState } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { get, post } from "../api.ts";
import { go, toast } from "../state.ts";

export type AppDraft = { id?: string; kind: "app"; source: "composio"; app: string; event: string; name: string; settings: Record<string, string | number | boolean> };
export const newAppDraft = (): AppDraft => ({ kind: "app", source: "composio", app: "", event: "", name: "", settings: {} });
/** An app trigger can be saved once it names an app and an event. The daemon checks the settings. */
export const appReady = (d: AppDraft): boolean => !!d.app && !!d.event;

const NO_KEY = "Add the key first";
/** How long a sign-in is waited for before this row stops looking. */
const WAIT_MS = 5 * 60_000;
const at = (d: Pick<AppDraft, "source">, rest: string) => `/api/sources/${d.source}/apps${rest}`;

/** Opens an app's sign-in in the browser. */
export const connectApp = (source: string, app: string): Promise<void> =>
  post<{ url: string }>(`/api/sources/${source}/apps/${encodeURIComponent(app)}/link`).then(({ url }) => void window.open(url, "_blank", "noopener"));

/** Why a trigger on a routine's card is not started yet, in a word. */
export const WAITS: Record<Exclude<SourceTriggerState, "on">, string> = { "no-source": "No key", "no-account": "Not connected", error: "Refused" };

const Logo = ({ app }: { app: SourceApp }) => (app.logo ? <img className="rt-app-logo" src={app.logo} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <Icon name="layout-grid" size={14} />);

function Setting({ field, value, change }: { field: SourceField; value: string | number | boolean | undefined; change: (v: string | number | boolean) => void }) {
  if (field.type === "toggle") return <button type="button" className="rt-chip" aria-pressed={value === true} onClick={() => change(value !== true)}>{value === true && <Icon name="check" size={12} />}{field.label}</button>;
  // The label stays in sight: a setting that arrives filled in would otherwise be a bare value.
  if (field.type === "choice") return <label className="rt-app-field"><span>{field.label}</span><select className="egg-input" value={String(value ?? "")} onChange={(e) => change(e.target.value)}>{!field.required && <option value="">Any</option>}{field.options!.map((o) => <option key={o} value={o}>{o}</option>)}</select></label>;
  return <label className="rt-app-field"><span>{field.label}</span><input className="egg-input" type={field.type === "number" ? "number" : "text"} value={String(value ?? "")} onChange={(e) => change(e.target.value)} /></label>;
}

export function AppTrigger({ draft, change }: { draft: AppDraft; change: (patch: Partial<AppDraft>) => void }) {
  const [search, setSearch] = useState("");
  const [apps, setApps] = useState<SourceApp[] | null>(null);
  const [detail, setDetail] = useState<SourceAppDetail | null>(null);
  const [noKey, setNoKey] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const failed = (e: Error) => { if (e.message === NO_KEY) setNoKey(true); else toast(e.message); };

  // The apps, a moment after the owner stops typing.
  useEffect(() => {
    if (draft.app) return;
    const t = setTimeout(() => void get<{ apps: SourceApp[] }>(at(draft, `?q=${encodeURIComponent(search.trim())}`)).then((r) => setApps(r.apps), failed), search ? 250 : 0);
    return () => clearTimeout(t);
  }, [draft.app, search]);

  // The picked app: its events, and whether it is connected. Looked at again while a sign-in is open.
  const look = useRef<() => void>(() => undefined);
  look.current = () => void get<SourceAppDetail>(at(draft, `/${encodeURIComponent(draft.app)}`)).then((d) => { setDetail(d); if (d.connected) setWaiting(0); }, failed);
  useEffect(() => { setDetail(null); if (draft.app) look.current(); }, [draft.app]);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => (Date.now() - waiting > WAIT_MS ? setWaiting(0) : look.current()), 2500);
    return () => clearInterval(t);
  }, [waiting]);

  if (noKey) return <><Icon name="layout-grid" size={14} /><button type="button" className="egg-button" onClick={() => go({ overlay: "settings" })}><Icon name="settings" size={13} />Add the key</button></>;
  if (!draft.app) {
    return (
      <div className="rt-app">
        <div className="rt-app-row"><Icon name="layout-grid" size={14} /><input className="egg-input" value={search} placeholder="App" aria-label="App" maxLength={60} autoFocus onChange={(e) => setSearch(e.target.value)} /></div>
        {apps && <div className="rt-app-row">{apps.slice(0, 18).map((a) => <button type="button" className="rt-chip" key={a.app} onClick={() => change({ app: a.app, event: "", name: a.name, settings: {} })}><Logo app={a} />{a.name}</button>)}{apps.length === 0 && <span className="egg-ink-3">None</span>}</div>}
      </div>
    );
  }
  const event = detail?.events.find((e) => e.event === draft.event);
  const pick = (id: string) => {
    const e = detail!.events.find((x) => x.event === id);
    change({ event: id, name: e ? `${detail!.name}: ${e.name}`.slice(0, 60) : draft.name, settings: Object.fromEntries((e?.fields ?? []).flatMap((f) => (f.value === undefined ? [] : [[f.key, f.value]]))) });
  };
  const connect = () => void connectApp(draft.source, draft.app).then(() => setWaiting(Date.now()), failed);
  return (
    <div className="rt-app">
      <div className="rt-app-row">
        <button type="button" className="rt-chip" aria-label="Change app" title="Change app" onClick={() => change({ app: "", event: "", name: "", settings: {} })}>{detail ? <Logo app={detail} /> : <Icon name="layout-grid" size={14} />}{detail?.name ?? draft.name ?? draft.app}</button>
        {detail && <select className="egg-input" aria-label="Event" value={draft.event} onChange={(e) => pick(e.target.value)}><option value="" disabled>When</option>{detail.events.map((e) => <option key={e.event} value={e.event}>{e.name}</option>)}</select>}
        {detail && (detail.connected ? <span className="rt-next egg-ink-3"><Icon name="check" size={12} />Connected</span>
          : <button type="button" className="egg-button" data-tone="accent" onClick={connect}>{waiting ? <span className="egg-pulse" /> : <Icon name="link" size={13} />}Connect</button>)}
      </div>
      {event && event.fields.length > 0 && <div className="rt-app-row">{event.fields.map((f) => <Setting key={f.key} field={f} value={draft.settings[f.key]} change={(v) => change({ settings: { ...draft.settings, [f.key]: v } })} />)}</div>}
    </div>
  );
}

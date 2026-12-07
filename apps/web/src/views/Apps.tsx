// Apps the owner signs in to (plan/41-app-events.md, plan/43-app-actions.md). The owner types the source's key once.
// It goes to the cloud that holds it, their own or else the shared one, which checks it and keeps it; this page
// never holds it. Then the apps signed in to, which Opal acts in and which, on the owner's own cloud, start routines
// and cloud hatchlings act in, and Add: any app the source signs in to, events or not.
// Labels and data only (E16).
import { SOURCE_INFO, type SourceApp, type SourceName, type SourceState } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { del, get, post } from "../api.ts";
import { toast } from "../state.ts";
import { SHARED } from "./Channels.tsx";
import { connectApp } from "./RoutineApp.tsx";
import { Link } from "./Settings.tsx";

type Status = { cloud: boolean; own: boolean; sources: SourceState[] };
const SOURCE: SourceName = "composio";
/** How long a sign-in is waited for before the row stops looking. */
const WAIT_MS = 5 * 60_000;

/** The apps signed in to, and Add. A sign-in opened here is looked for until it lands. */
function SignedIn() {
  const [apps, setApps] = useState<SourceApp[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<SourceApp[] | null>(null);
  const [waiting, setWaiting] = useState(0);
  const look = useRef<() => void>(() => undefined);
  look.current = () => void get<{ apps: SourceApp[] }>(`/api/sources/${SOURCE}/signed-in`).then((r) => setApps(r.apps), (e: Error) => toast(e.message));
  useEffect(() => look.current(), []);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => (Date.now() - waiting > WAIT_MS ? setWaiting(0) : look.current()), 2500);
    return () => clearInterval(t);
  }, [waiting]);
  useEffect(() => {
    if (!adding) return;
    const t = setTimeout(() => void get<{ apps: SourceApp[] }>(`/api/sources/${SOURCE}/apps?all=1&q=${encodeURIComponent(search.trim())}`).then((r) => setFound(r.apps), (e: Error) => toast(e.message)), search ? 250 : 0);
    return () => clearTimeout(t);
  }, [adding, search]);
  const have = new Set(apps?.map((a) => a.app));
  const connect = (app: string) => void connectApp(SOURCE, app).then(() => setWaiting(Date.now()), (e: Error) => toast(e.message));
  if (!apps) return null;
  return (
    <div className="link-pick" data-wrap>
      <div className="link-chips">
        {apps.map((a) => <span key={a.app} className="chip" data-on data-static>{a.name}</span>)}
        {!adding && <button type="button" className="chip" onClick={() => setAdding(true)}>Add</button>}
      </div>
      {adding && (
        <>
          <span className="link-search">
            <input className="well" value={search} placeholder="App" aria-label="App" maxLength={60} autoFocus onChange={(e) => setSearch(e.target.value)} />
            <button type="button" className="egg-button" onClick={() => { setAdding(false); setSearch(""); setFound(null); }}>Done</button>
          </span>
          {found && (
            <div className="link-chips">
              {found.filter((a) => !have.has(a.app)).slice(0, 24).map((a) => <button type="button" key={a.app} className="chip" onClick={() => connect(a.app)}>{a.name}</button>)}
              {found.length === 0 && <span className="egg-ink-3">None</span>}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function Apps() {
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  useEffect(() => void get<Status>("/api/sources").then(setStatus).catch(() => undefined), []);
  const info = SOURCE_INFO[SOURCE];
  const source = status?.sources.find((s) => s.source === SOURCE);
  const on = !!source?.connected;
  const ask = (which: string, work: () => Promise<Status>, said: string) => {
    if (busy) return;
    setBusy(which);
    void work().then((next) => { setStatus(next); setFields({}); setOpen(false); toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(""));
  };
  const filled = info.fields.every((f) => (fields[f.key] ?? "").trim());
  const state = !status ? "" : !status.cloud ? "Set up the cloud first" : !on ? "Not connected" : status.own ? `${info.name}, ${source!.deliveries} ${source!.deliveries === 1 ? "event" : "events"} this month` : info.name;
  return (
    <Link icon="layout-grid" label="Apps" state={state} ok={on ? true : null} action={status?.cloud && !open ? (on ? "Change" : "Connect") : undefined} onAction={() => setOpen(true)}>
      {open && !on && (
        <form className="link-form" data-stack onSubmit={(e) => { e.preventDefault(); if (filled) ask("connect", () => post<Status>(`/api/sources/${SOURCE}`, { fields }), "Connected"); }}>
          {info.fields.map((f, i) => <input key={f.key} className="well" type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} autoFocus={i === 0} placeholder={`${info.name} ${f.label}`} aria-label={`${info.name} ${f.label}`} value={fields[f.key] ?? ""} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />)}
          <span>
            <a className="egg-button" href={info.setup} target="_blank" rel="noreferrer">Get it</a>
            <button type="button" className="egg-button" disabled={!!busy} onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "connect" || undefined} disabled={!filled || !!busy}>Connect</button>
          </span>
        </form>
      )}
      {open && !on && status && !status.own && <div className="link-busy"><span>{SHARED}</span></div>}
      {open && on && (
        <div className="link-busy">
          <span>{info.name}</span>
          <button type="button" className="egg-button" disabled={!!busy} onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="egg-button" data-tone="red" data-busy={busy === "remove" || undefined} disabled={!!busy} onClick={() => ask("remove", () => del<Status>(`/api/sources/${SOURCE}`), "Removed")}>Remove</button>
        </div>
      )}
      {on && !open && <SignedIn />}
    </Link>
  );
}

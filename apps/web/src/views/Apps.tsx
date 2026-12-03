// Apps whose events can start a routine (plan/41-app-events.md). The owner types the source's key once. It goes to
// their own cloud, which checks it and keeps it; this page never holds it. Labels and data only (E16).
import { SOURCE_INFO, type SourceName, type SourceState } from "@egg/schema";
import { useEffect, useState } from "react";
import { del, get, post } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";

type Status = { cloud: boolean; sources: SourceState[] };
const SOURCE: SourceName = "composio";

export function Apps() {
  const [status, setStatus] = useState<Status | null>(null);
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => void get<Status>("/api/sources").then(setStatus).catch(() => undefined), []);
  const info = SOURCE_INFO[SOURCE];
  const source = status?.sources.find((s) => s.source === SOURCE);
  const on = !!source?.connected;
  const ask = (work: Promise<Status>, said: string) => {
    setBusy(true);
    void work.then((next) => { setStatus(next); setFields({}); setOpen(false); toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(false));
  };
  const filled = info.fields.every((f) => (fields[f.key] ?? "").trim());
  const state = !status ? "" : !status.cloud ? "Set up the cloud first" : on ? `${info.name}, ${source!.deliveries} ${source!.deliveries === 1 ? "event" : "events"} this month` : "Not connected";
  return (
    <Link icon="layout-grid" label="Apps" state={state} ok={on ? true : null} action={status?.cloud && !open ? (on ? "Change" : "Connect") : undefined} onAction={() => setOpen(true)}>
      {open && !on && (
        <form className="link-form" data-stack onSubmit={(e) => { e.preventDefault(); if (filled) ask(post<Status>(`/api/sources/${SOURCE}`, { fields }), "Connected"); }}>
          {info.fields.map((f, i) => <input key={f.key} className="well" type={f.secret ? "password" : "text"} autoComplete="off" spellCheck={false} autoFocus={i === 0} placeholder={`${info.name} ${f.label}`} aria-label={`${info.name} ${f.label}`} value={fields[f.key] ?? ""} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />)}
          <span>
            <a className="egg-button" href={info.setup} target="_blank" rel="noreferrer">Get it</a>
            <button type="button" className="egg-button" onClick={() => setOpen(false)}>Cancel</button>
            <button type="submit" className="egg-button" data-tone="accent" disabled={!filled || busy}>Connect</button>
          </span>
        </form>
      )}
      {open && on && (
        <div className="link-busy">
          <span>{info.name}</span>
          <button type="button" className="egg-button" onClick={() => setOpen(false)}>Cancel</button>
          <button type="button" className="egg-button" data-tone="red" disabled={busy} onClick={() => ask(del<Status>(`/api/sources/${SOURCE}`), "Removed")}>Remove</button>
        </div>
      )}
    </Link>
  );
}

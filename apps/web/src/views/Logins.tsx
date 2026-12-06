// Logins (plan/47-logins.md): sites the owner signed in to in Opal's own Chrome, for helpers. Sign in opens that
// Chrome at the site; Save, or closing its window, keeps the session in the owner's cloud. Never a password. Labels
// and data only (E16).
import { LOGINS_MAX, type LoginsView } from "@egg/schema";
import { useEffect, useState } from "react";
import { del, get, post } from "../api.ts";
import { toast } from "../state.ts";
import { Link } from "./Settings.tsx";

const day = (at: string): string => new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });

export function Logins() {
  const [state, setState] = useState<LoginsView | null>(null);
  const [adding, setAdding] = useState(false);
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => get<LoginsView>("/api/logins").then(setState).catch(() => undefined);
  useEffect(() => void load(), []);
  // While Opal's Chrome is open, closing its window saves: look again until it has.
  useEffect(() => {
    if (!state?.open) return;
    const t = setInterval(() => void load(), 2000);
    return () => clearInterval(t);
  }, [state?.open]);
  const send = (work: Promise<LoginsView>, said?: string) => {
    setBusy(true);
    void work.then((next) => { setState(next); setAdding(false); setSite(""); if (said && !next.failed) toast(said); }, (e: Error) => toast(e.message)).finally(() => setBusy(false));
  };
  const signIn = (to: string) => send(post<LoginsView>("/api/logins/browser", { site: to }));
  const logins = state?.logins ?? [];
  const status = !state ? "" : !state.cloud ? "Set up the cloud first" : state.open ? `Signing in to ${state.open}` : logins.length === 1 ? "1 site" : logins.length ? `${logins.length} sites` : "None";
  const canAdd = state?.cloud && !state.open && !adding && logins.length < LOGINS_MAX;
  return (
    <Link icon="key" label="Logins" state={status} ok={logins.length ? true : null} action={canAdd ? "Sign in" : undefined} onAction={() => setAdding(true)}>
      {state?.open && (
        <div className="link-busy">
          <span className="egg-pulse" /><span>{state.open}</span>
          <button type="button" className="egg-button" disabled={busy} onClick={() => send(del<LoginsView>("/api/logins/browser"))}>Cancel</button>
          <button type="button" className="egg-button" data-tone="accent" disabled={busy} onClick={() => send(post<LoginsView>("/api/logins/browser/save", {}), "Saved")}>Save</button>
        </div>
      )}
      {adding && !state?.open && (
        <form className="link-form" autoComplete="off" onSubmit={(e) => { e.preventDefault(); if (site.trim() && !busy) signIn(site); }}>
          <input className="well" placeholder="amazon.com" aria-label="Site" spellCheck={false} autoFocus value={site} onChange={(e) => setSite(e.target.value)} />
          <button type="button" className="egg-button" onClick={() => { setAdding(false); setSite(""); }}>Cancel</button>
          <button type="submit" className="egg-button" data-tone="accent" disabled={!site.trim() || busy}>Open</button>
        </form>
      )}
      {!state?.open && state?.failed && <div className="link-busy" data-bad><span>{state.failed}</span></div>}
      {!state?.open && logins.length > 0 && (
        <div className="link-pick" data-wrap>
          <ul className="wallet-cards" data-logins>
            {logins.map((l) => (
              <li key={l.site}>
                <span className="wallet-card-name">{l.site}<span>{day(l.at)}</span></span>
                <button type="button" className="chip" disabled={busy} onClick={() => signIn(l.site)}>Sign in again</button>
                <button type="button" className="chip" disabled={busy} onClick={() => send(del<LoginsView>(`/api/logins/${encodeURIComponent(l.site)}`), "Removed")}>Remove</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Link>
  );
}

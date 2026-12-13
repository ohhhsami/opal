import { useEffect, useState } from "react";
import { get, post } from "../api.ts";
import { toast } from "../state.ts";
import { Field } from "./LookFields.tsx";
import { openSetup } from "./open-setup.ts";

type App = { app: string; name: string; enabled: boolean; connection: string | null };
type Snapshot = { apps: App[]; available: boolean; workspace: string };
const path = "/api/heartbeat/apps";

export function HeartbeatApps() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState("");

  useEffect(() => {
    let current = true;
    setFailed(false);
    void get<Snapshot>(path).then(
      (data) => { if (current) setSnapshot(data); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [attempt]);

  async function toggle(app: App) {
    if (!snapshot || saving) return;
    setSaving(app.app);
    try {
      setSnapshot(await post<Snapshot>(path, {
        workspace: snapshot.workspace, app: app.app, enabled: !app.enabled, connection: app.connection,
      }));
    } catch (error) {
      toast((error as Error).message);
      setAttempt(n => n + 1);
    } finally {
      setSaving("");
    }
  }

  return <Field label="Heartbeat apps">
    {failed ? <button type="button" className="egg-button" onClick={() => setAttempt(attempt + 1)}>Retry app list</button>
      : !snapshot ? <span className="egg-ink-3" role="status">Checking connections…</span>
      : <span className="link-chips" role="group" aria-label="Apps checked by Heartbeat">
        {snapshot.apps.map((app) => <button key={app.app} type="button" className="chip"
          aria-pressed={app.enabled} data-on={app.enabled || undefined} aria-busy={saving === app.app || undefined}
          disabled={!!saving} onClick={() => void toggle(app)}>{app.name}</button>)}
        {!snapshot.available && <button type="button" className="egg-button" onClick={() => setAttempt(attempt + 1)}>Retry app list</button>}
        {snapshot.available && !snapshot.apps.length && <button type="button" className="egg-button" onClick={() => openSetup({ kind: "app", name: "" })}>Connect an app</button>}
      </span>}
  </Field>;
}

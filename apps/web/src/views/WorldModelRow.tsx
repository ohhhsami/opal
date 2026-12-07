import { useState } from "react";
import type { Status } from "../App.tsx";
import { Link } from "./Settings.tsx";

type Model = NonNullable<Status["worldModel"]>;

export function WorldModelRow({ saved, onSave }: { saved: Model | null; onSave(value: Model | null): Promise<unknown> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const edit = () => { setEndpoint(saved?.endpoint ?? "http://127.0.0.1:1234/v1"); setModel(saved?.model ?? ""); setOpen(true); };
  const save = async (value: Model | null) => {
    if (busy) return;
    setBusy(value ? "save" : "agent");
    try { await onSave(value); setOpen(false); }
    catch { /* Settings shows the daemon's error. */ }
    finally { setBusy(""); }
  };
  return <Link icon="monitor" label="World builder" state={saved?.model ?? "Coding agent"} ok={null} action={open ? undefined : saved ? "Configure" : "Use local model"} onAction={edit}>
    {open && <form className="link-form" onSubmit={e => { e.preventDefault(); void save({ endpoint, model }); }}>
      <input className="well" aria-label="Local Responses API base URL" type="url" value={endpoint} onChange={e => setEndpoint(e.target.value)} required />
      <input className="well" aria-label="Local model ID" placeholder="Model ID" value={model} onChange={e => setModel(e.target.value)} required />
      {saved && <button type="button" className="egg-button" data-busy={busy === "agent" || undefined} disabled={!!busy} onClick={() => void save(null)}>Use coding agent</button>}
      <button type="button" className="egg-button" disabled={!!busy} onClick={() => setOpen(false)}>Cancel</button>
      <button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "save" || undefined} disabled={!!busy || !model.trim()}>Save</button>
    </form>}
  </Link>;
}

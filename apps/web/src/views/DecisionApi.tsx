import { DECISION_APIS, type DecisionInput, type DecisionProvider, type DecisionStatus } from "@egg/schema";
import { useState } from "react";

export function decisionDraft(saved: DecisionStatus): DecisionInput {
  return { provider: saved.provider, accountId: saved.accountId };
}

export function DecisionFields({ saved, draft, onChange, setup = false }: {
  saved: DecisionStatus; draft: DecisionInput; onChange: (v: DecisionInput) => void; setup?: boolean;
}) {
  const { provider } = draft;
  const keyLabel = provider === "clef" ? "Workers AI API token" : provider === "jev" ? "TypeSafe API key" : "OpenAI decision key";
  return <>
    <label className="setup-field"><span className="egg-label">Decision API</span>
      <select className="egg-input" value={provider} onChange={e => onChange({ provider: e.target.value as DecisionProvider, accountId: saved.accountId })}>
        {Object.entries(DECISION_APIS).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>
    {provider === "clef" && <label className="setup-field"><span className="egg-label">Cloudflare account ID</span>
      <input className="egg-input" required pattern="[a-fA-F0-9]{32}" title="32 hexadecimal characters" autoComplete="off" spellCheck={false} value={draft.accountId ?? ""} onChange={e => onChange({ ...draft, accountId: e.target.value.trim() })} />
    </label>}
    {(!setup || provider !== "openai") && <label className="setup-field"><span className="egg-label">{keyLabel}</span>
      <input className="egg-input" type="password" autoComplete="off" required={!saved.saved[provider]}
        placeholder={saved.saved[provider] ? "Key saved" : undefined} value={draft.key ?? ""} onChange={e => onChange({ ...draft, key: e.target.value.trim() })} />
    </label>}
  </>;
}

export function DecisionForm({ saved, onSave, onCancel }: {
  saved: DecisionStatus; onSave: (input: DecisionInput) => Promise<void>; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() => decisionDraft(saved));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async () => {
    setBusy(true);
    setError("");
    try { await onSave(draft); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  return <form className="link-form" data-stack onSubmit={e => { e.preventDefault(); if (!busy) void submit(); }}>
    <DecisionFields draft={draft} saved={saved} onChange={setDraft} />
    {error && <small role="alert">{error}</small>}
    <span><button type="button" className="egg-button" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="submit" className="egg-button" data-tone="accent" data-busy={busy || undefined} disabled={busy}>Save</button></span>
  </form>;
}

// First launch connects an agent, sets up keys and names the workspace before opening the studio.
import { Icon } from "@egg/blocks";
import { useState } from "react";
import { post } from "../api.ts";
import { decisionDraft, DecisionFields } from "./DecisionApi.tsx";
import { Backdrop } from "./Backdrop.tsx";
import type { Status } from "../App.tsx";

export function Setup({ status, onDone }: { status: Status; onDone: (s: Status) => void }) {
  const [step, setStep] = useState(0);
  const [openai, setOpenai] = useState("");
  const [decision, setDecision] = useState(() => decisionDraft(status.decision));
  const [skipKeys, setSkipKeys] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const finish = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try { onDone(await post<Status>("/api/setup", { name: name.trim(), ...(skipKeys ? {} : { openai: openai.trim() || undefined, decision }) })); } catch (e) { setError((e as Error).message); setStep(1); } finally { setBusy(false); }
  };
  return (
    <div className="setup egg-surface">
      <Backdrop accent="#4a5cf0" dark={false} />
      <svg className="setup-orb" viewBox="0 0 160 200" aria-hidden>
        <defs>
          <radialGradient id="setup-orb-body" cx="36%" cy="28%" r="85%"><stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#ffffff" /><stop offset="1" stopColor="color-mix(in oklch, var(--egg-accent) 22%, white)" /></radialGradient>
          <linearGradient id="setup-orb-film" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd0e6" stopOpacity="0" /><stop offset="0.6" stopColor="#ffc2de" stopOpacity="0.35" /><stop offset="1" stopColor="#9fd8ff" stopOpacity="0.7" /></linearGradient>
          <radialGradient id="setup-orb-pool"><stop offset="0" stopColor="var(--egg-accent)" stopOpacity="0.4" /><stop offset="1" stopColor="var(--egg-accent)" stopOpacity="0" /></radialGradient>
          <radialGradient id="setup-orb-glint" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
        </defs>
        <ellipse className="setup-orb-pool" cx="80" cy="186" rx="58" ry="10" fill="url(#setup-orb-pool)" />
        <g className="setup-orb-body">
          <circle cx="80" cy="92" r="58" fill="url(#setup-orb-body)" />
          <circle cx="80" cy="92" r="58" fill="url(#setup-orb-film)" />
          <ellipse cx="60" cy="62" rx="20" ry="28" fill="url(#setup-orb-glint)" opacity="0.9" transform="rotate(-18 60 62)" />
        </g>
      </svg>
      <div className="setup-steps">{[0, 1, 2].map((i) => <span key={i} data-on={i <= step || undefined} />)}</div>
      {step === 0 && (
        <div className="setup-step">
          <div className="setup-line"><Icon name={status.agent.ok ? "check" : "x"} size={16} /><span>{status.agent.name[0]!.toUpperCase() + status.agent.name.slice(1)}</span><span className="egg-ink-3">{status.agent.ok ? "Connected" : "Not found"}</span></div>
          <button type="button" className="egg-button" data-tone="accent" onClick={() => setStep(1)}>Next</button>
        </div>
      )}
      {step === 1 && (
        <form className="setup-step" onSubmit={(e) => { e.preventDefault(); setSkipKeys(false); setError(""); setStep(2); }}>
          <label className="setup-field"><span className="egg-label">OpenAI key</span><input className="egg-input" type="password" autoFocus autoComplete="off" value={openai} onChange={(e) => setOpenai(e.target.value)} /></label>
          <DecisionFields saved={status.decision} draft={decision} onChange={setDecision} setup />
          {error && <small role="alert">{error}</small>}
          <div className="setup-row"><button type="button" className="egg-button" onClick={() => { setSkipKeys(true); setStep(2); }}>Skip</button><button type="submit" className="egg-button" data-tone="accent">Next</button></div>
        </form>
      )}
      {step === 2 && (
        <form className="setup-step" onSubmit={(e) => { e.preventDefault(); void finish(); }}>
          <label className="setup-field"><span className="egg-label">Workspace name</span><input className="egg-input setup-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
          <button type="submit" className="egg-button" data-tone="accent" disabled={!name.trim() || busy}>Start</button>
        </form>
      )}
    </div>
  );
}

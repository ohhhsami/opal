// First launch: connect an agent, add keys, name the egg. Then the room opens with one egg in it.
import { Icon } from "@egg/blocks";
import { useState } from "react";
import { post } from "../api.ts";
import { Backdrop } from "./Backdrop.tsx";
import type { Status } from "../App.tsx";

export function Setup({ status, onDone }: { status: Status; onDone: (s: Status) => void }) {
  const [step, setStep] = useState(0);
  const [openai, setOpenai] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const finish = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try { onDone(await post<Status>("/api/setup", { name: name.trim(), openai: openai.trim() || undefined })); } finally { setBusy(false); }
  };
  return (
    <div className="setup egg-surface">
      <Backdrop accent="#4a5cf0" dark={false} />
      <svg className="setup-egg" viewBox="0 0 160 200" aria-hidden>
        <defs>
          <radialGradient id="egg-body" cx="36%" cy="28%" r="85%"><stop offset="0" stopColor="#ffffff" /><stop offset="0.55" stopColor="#ffffff" /><stop offset="1" stopColor="color-mix(in oklch, var(--egg-accent) 22%, white)" /></radialGradient>
          <linearGradient id="egg-film" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffd0e6" stopOpacity="0" /><stop offset="0.6" stopColor="#ffc2de" stopOpacity="0.35" /><stop offset="1" stopColor="#9fd8ff" stopOpacity="0.7" /></linearGradient>
          <radialGradient id="egg-pool"><stop offset="0" stopColor="var(--egg-accent)" stopOpacity="0.4" /><stop offset="1" stopColor="var(--egg-accent)" stopOpacity="0" /></radialGradient>
          <radialGradient id="egg-glint" cx="50%" cy="50%" r="50%"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#ffffff" stopOpacity="0" /></radialGradient>
        </defs>
        <ellipse className="setup-egg-pool" cx="80" cy="186" rx="58" ry="10" fill="url(#egg-pool)" />
        <g className="setup-egg-body">
          <path d="M80 10c32 0 58 47 58 94a58 58 0 0 1-116 0C22 57 48 10 80 10Z" fill="url(#egg-body)" />
          <path d="M80 10c32 0 58 47 58 94a58 58 0 0 1-116 0C22 57 48 10 80 10Z" fill="url(#egg-film)" />
          <ellipse cx="60" cy="62" rx="20" ry="28" fill="url(#egg-glint)" opacity="0.9" transform="rotate(-18 60 62)" />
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
        <form className="setup-step" onSubmit={(e) => { e.preventDefault(); setStep(2); }}>
          <label className="setup-field"><span className="egg-label">OpenAI key</span><input className="egg-input" type="password" autoFocus autoComplete="off" value={openai} onChange={(e) => setOpenai(e.target.value)} /></label>
          <div className="setup-row"><button type="button" className="egg-button" onClick={() => setStep(2)}>Skip</button><button type="submit" className="egg-button" data-tone="accent">Next</button></div>
        </form>
      )}
      {step === 2 && (
        <form className="setup-step" onSubmit={(e) => { e.preventDefault(); void finish(); }}>
          <label className="setup-field"><span className="egg-label">Name</span><input className="egg-input setup-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} /></label>
          <button type="submit" className="egg-button" data-tone="accent" disabled={!name.trim() || busy}>Hatch</button>
        </form>
      )}
    </div>
  );
}

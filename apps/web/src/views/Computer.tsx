// A hatchling's computer: a tile at the top of its page that says whether the machine is missing, asleep, waking or at work, and opens
// the full window. The full window shows the screen as large as the room allows, with Watching and Take control.
import { Icon } from "@egg/blocks";
import { modelQuotaLabel, type CloudState } from "@egg/schema";
import { type ReactNode, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { get } from "../api.ts";
import { Screen, type ScreenStatus } from "./Screen.tsx";

const STATE: Record<CloudState["status"], string> = {
  asleep: "Asleep", waking: "Waking", idle: "Awake", running: "Working", "waiting-approval": "Needs you", "over-budget": "Over budget", error: "Error",
};

function Quota({ state }: { state: CloudState | null }) {
  const quota = modelQuotaLabel(state?.lastRun?.outcome);
  if (!quota) return null;
  const auth = state?.machine.thinksWith;
  const access = auth?.by === "key" ? (auth.agent === "codex" ? "OpenAI API key" : "Anthropic API key")
    : auth?.by === "sign-in" || auth?.by === "token" ? (auth.agent === "codex" ? "ChatGPT subscription" : "Claude subscription") : undefined;
  return <span className="computer-quota" role="status"><strong>{quota}</strong>
    {access && <small>Configured access · {access}</small>}
  </span>;
}

export function ComputerTile({ hatchling, state, open, missing = false }: { hatchling: string; state: CloudState | null; open: () => void; missing?: boolean }) {
  const status = state?.status ?? "asleep";
  if (missing) return (
    <button type="button" className="computer-tile" onClick={open} aria-label="Give it a computer">
      <span className="computer-thumb"><Icon name="plus" size={22} /></span>
      <span className="computer-text"><span>Computer</span><span className="egg-ink-3 computer-state">None</span></span>
    </button>
  );
  const awake = status !== "asleep" && status !== "error";
  return (
    <button type="button" className="computer-tile" data-awake={awake || undefined} onClick={open} aria-label={["Open its computer", modelQuotaLabel(state?.lastRun?.outcome)].filter(Boolean).join(", ")}>
      <span className="computer-thumb">
        {/* A live picture only while it is at work: it is awake then anyway, and watching keeps it awake. */}
        {status === "running" ? <Screen hatchling={hatchling} control={false} /> : <Icon name={awake ? "monitor" : "moon"} size={22} />}
      </span>
      <span className="computer-text">
        <span>Computer</span>
        <span className="egg-ink-3 computer-state">{awake && <span className="egg-pulse" />}{STATE[status]}</span>
        <Quota state={state} />
      </span>
      <Icon name="maximize-2" size={14} />
    </button>
  );
}

const LABEL: Record<ScreenStatus, string> = { waking: "Waking the computer", live: "Live", asleep: "Not answering" };

/** The screen, full window. Esc or the corner button closes it. `taking` opens it in control; `answer` sits in its top bar. */
export function ComputerWindow({ hatchling, name, close, taking = false, answer, cloudState }: { hatchling: string; name: string; close: () => void; taking?: boolean; answer?: ReactNode; cloudState?: CloudState | null }) {
  const [polled, setPolled] = useState<CloudState | null>(null);
  useEffect(() => {
    if (cloudState !== undefined) return;
    let closed = false;
    const load = () => void get<CloudState>(`/api/cloud/${hatchling}/state`).then(s => { if (!closed) setPolled(s); }).catch(() => undefined);
    load();
    const timer = setInterval(load, 5000);
    return () => { closed = true; clearInterval(timer); };
  }, [hatchling, cloudState]);
  const [control, setControl] = useState(taking);
  const [status, setStatus] = useState<ScreenStatus>("waking");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !control) close(); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [close, control]);
  return createPortal(
    <div className="computer-window" role="dialog" aria-label={`${name}'s computer`}>
      <div className="computer-window-top">
        <span className="computer-window-name">{name}</span>
        <span className="egg-ink-3 computer-state" data-status={status}>{status !== "asleep" && <span className="egg-pulse" />}{LABEL[status]}</span>
        <Quota state={cloudState === undefined ? polled : cloudState} />
        <span className="rt-grow" />
        {answer}
        <button type="button" className="egg-icon-button" aria-label="Close" title="Close" onClick={close}><Icon name="minimize-2" size={16} /></button>
      </div>
      <div className="computer-window-screen" data-status={status}>
        <Screen hatchling={hatchling} control={control} attempt={attempt} onStatus={setStatus} />
        {status !== "live" && (
          <div className="computer-window-wait">
            {status === "waking" ? <span className="egg-ink-2">{LABEL.waking}</span>
              : <button type="button" className="egg-button" onClick={() => setAttempt((n) => n + 1)}><Icon name="refresh-cw" size={13} />Try again</button>}
          </div>
        )}
      </div>
      <div className="computer-window-mode" role="group">
        <button type="button" aria-pressed={!control} onClick={() => setControl(false)}><Icon name="video" size={14} />Watching</button>
        <button type="button" aria-pressed={control} onClick={() => setControl(true)}><Icon name="hand" size={14} />Take control</button>
      </div>
    </div>,
    document.body,
  );
}

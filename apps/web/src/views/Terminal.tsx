// A helper's cloud computer. A provider can have both a CLI login here and a shared API key.
import { Icon } from "@egg/blocks";
import { AGENT_PROVIDER, API_KEY, CLAUDE_TOKEN, CLI_ACCOUNT, type CloudAgent, type CloudModel, type CloudState, type ModelCredential } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import { get } from "../api.ts";
import { openSetup } from "./open-setup.ts";
import "./screen.css";
import { TerminalView, type TerminalStatus } from "./TerminalView.tsx";

type Access = { main: CloudAgent; shared: ModelCredential[] | null; choice?: CloudModel };
type Machine = CloudState["machine"];
type Tab = CloudAgent | "shell";
type Selection = { tab: Tab; action?: "sign-in" | "sign-out" };
const LABEL: Record<TerminalStatus, string> = { connecting: "Connecting", live: "Live", ended: "Ended. Open again", asleep: "Not connected. Try again" };
const NAME = { claude: "Claude", codex: "ChatGPT" };

function connection(agent: CloudAgent, machine: Machine, { shared, choice }: Access) {
  const used = machine.thinksWith?.agent === agent ? machine.thinksWith.by : undefined;
  const signed = machine.signedIn?.includes(agent) ?? (used === "sign-in");
  const token = agent === "claude" && (shared?.includes(CLAUDE_TOKEN) || used === "token");
  const key = shared?.includes(AGENT_PROVIDER[agent]) || used === "key";
  const method = choice?.agent === agent ? choice.access : undefined;
  const ready = method === "key" ? key : method === "subscription" ? signed || token : signed || token || key;
  return { signed, token, key, method, ready, used };
}

export function Terminal({ hatchling, name, machine, main, onEnded, startSignIn }: {
  hatchling: string; name: string; machine?: Machine; main?: CloudAgent; onEnded?: () => void; startSignIn?: CloudAgent;
}) {
  const [access, setAccess] = useState<Access>();
  const [picked, setPicked] = useState<Selection | undefined>(() => startSignIn && { tab: startSignIn, action: "sign-in" });
  const [attempt, setAttempt] = useState(0);
  const seenSignIn = useRef(startSignIn);
  useEffect(() => {
    let closed = false;
    void get<Access>("/api/cloud/terminal").then(result => { if (!closed) setAccess(result); }).catch(() => {
      if (!closed) setAccess({ main: main ?? startSignIn ?? "claude", shared: null });
    });
    return () => { closed = true; };
  }, [hatchling]);

  const open = (tab: Tab, action?: Selection["action"]) => { setPicked({ tab, action }); setAttempt(n => n + 1); };
  useEffect(() => {
    if (startSignIn && startSignIn !== seenSignIn.current) open(startSignIn, "sign-in");
    seenSignIn.current = startSignIn;
  }, [startSignIn]);

  const first = access?.main ?? main;
  const tab = picked?.tab ?? first;
  const agent = tab === "shell" ? undefined : tab;
  const info = agent && machine && access && connection(agent, machine, access);
  // A direct request for CLI sign-in is independent of the API key. Never infer a login from an unknown state.
  const needsLogin = info && !info.signed && (picked?.action === "sign-in" ||
    (access?.shared && !info.ready && (!access.choice || info.method === "subscription")));
  const command = tab === "shell" ? "shell" : picked?.action === "sign-out" ? "sign-out" : needsLogin ? "sign-in" : undefined;
  const key = `${hatchling}:${tab}:${command}:${attempt}`;
  const [seen, setSeen] = useState<{ key: string; status: TerminalStatus }>({ key, status: "connecting" });
  const status = seen.key === key ? seen.status : "connecting";
  const query = agent && command ? new URLSearchParams({ do: command, agent }) : "";
  const url = `/api/cloud/${encodeURIComponent(hatchling)}/shell?${query}`;
  const agents: CloudAgent[] = first ? [first, first === "codex" ? "claude" : "codex"] : [];

  return (
    <div className="terminal-pane">
      <div className="screen-bar terminal-bar">
        <span className="screen-mode" role="group" aria-label="Terminal">
          {agents.map(id => {
            const state = access && machine && connection(id, machine, access);
            const subscription = !!(state?.signed || state?.token);
            return (
              <button type="button" key={id} data-ready={state?.ready || undefined} aria-pressed={tab === id} onClick={() => open(id)}>
                <Icon name={subscription ? "check-circle" : "key"} size={13} filled={subscription} />{NAME[id]}
              </button>
            );
          })}
          <button type="button" aria-pressed={tab === "shell"} onClick={() => open("shell")}>Shell</button>
        </span>
        {command && <button type="button" className="screen-dot" data-status={status === "ended" ? "asleep" : status} aria-label={LABEL[status]} disabled={status === "connecting" || status === "live"} onClick={() => setAttempt(n => n + 1)} />}
      </div>
      {agent && info && <div className="terminal-access" role="status">
        <span className="egg-ink-2">{name}’s cloud computer</span>
        {info.key && <span>{API_KEY[agent]} · Shared{info.used === "key" && " · In use"}</span>}
        {!info.key && info.method === "key" && access?.shared && <button type="button" className="egg-button" data-tone="accent"
          onClick={() => openSetup({ kind: "model-key", provider: AGENT_PROVIDER[agent] })}>Add {API_KEY[agent]}</button>}
        {command ? <strong>{command === "sign-in" ? "Sign in to" : "Sign out of"} {CLI_ACCOUNT[agent]}</strong>
          : <div className="terminal-method">
            <span>{CLI_ACCOUNT[agent]} · {info.signed ? "Signed in" : info.token ? "Shared subscription" : info.key || info.method === "key" ? "Optional" : "Signed out"}
              {(info.used === "sign-in" || info.used === "token") && " · In use"}</span>
            {info.signed
              ? <button type="button" className="egg-button" onClick={() => open(agent, "sign-out")}>Sign out</button>
              : !info.token && <button type="button" className="egg-button" onClick={() => open(agent, "sign-in")}>Sign in to {NAME[agent]}</button>}
          </div>}
        {info.signed && info.token && <span>Claude · Shared subscription</span>}
        {!access?.shared && !info.ready && !command && <span className="egg-ink-2">Connection unknown</span>}
      </div>}
      {command ? <TerminalView url={url} session={key} waking="Waking the machine. The first time takes a few minutes."
        onStatus={(next, of) => setSeen({ key: of, status: next })} onEnded={onEnded} />
        : !info && <span className="egg-pulse" />}
    </div>
  );
}

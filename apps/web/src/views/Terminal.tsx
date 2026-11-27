// A hatchling's terminal: a real shell on its cloud computer, live. It is also where an agent is signed in on
// that one machine: the sign-in prints a link, the owner opens it here and pastes the code back.
import { Icon } from "@egg/blocks";
import type { CloudAgent, CloudState } from "@egg/schema";
import { useEffect, useRef, useState } from "react";
import "./screen.css";
import { TerminalView, type TerminalStatus } from "./TerminalView.tsx";

type Session = { what: "shell" } | { what: "sign-in" | "sign-out"; agent: CloudAgent };
const LABEL: Record<TerminalStatus, string> = { connecting: "Connecting", live: "Live", ended: "Ended. Open again", asleep: "Not connected. Try again" };
const AGENTS: { agent: CloudAgent; name: string }[] = [{ agent: "claude", name: "Claude" }, { agent: "codex", name: "ChatGPT" }];

export function Terminal({ hatchling, machine, onEnded, startSignIn }: { hatchling: string; machine?: CloudState["machine"]; onEnded?: () => void; startSignIn?: CloudAgent }) {
  const [session, setSession] = useState<Session>(() => startSignIn ? { what: "sign-in", agent: startSignIn } : { what: "shell" });
  const [attempt, setAttempt] = useState(0);
  const seenSignIn = useRef(startSignIn);
  const key = `${hatchling}:${session.what}:${"agent" in session ? session.agent : ""}:${attempt}`;
  const [seen, setSeen] = useState<{ key: string; status: TerminalStatus }>({ key, status: "connecting" });
  const status = seen.key === key ? seen.status : "connecting";
  // The daemon relays this to the cloud and adds the token. What runs is fixed there; the page only names it.
  const query = new URLSearchParams(session.what === "shell" ? {} : { do: session.what, agent: session.agent });
  const url = `/api/cloud/${encodeURIComponent(hatchling)}/shell?${query}`;

  const signedIn = machine?.signedIn ?? [];
  const open = (next: Session) => { setSession(next); setAttempt((n) => n + 1); };
  useEffect(() => {
    if (startSignIn && startSignIn !== seenSignIn.current) {
      setSession({ what: "sign-in", agent: startSignIn });
      setAttempt((n) => n + 1);
    }
    seenSignIn.current = startSignIn;
  }, [startSignIn]);
  return (
    <div className="terminal-pane">
      <div className="screen-bar terminal-bar">
        <span className="screen-mode" role="group">
          <button type="button" aria-pressed={session.what === "shell"} onClick={() => open({ what: "shell" })}>Shell</button>
          {AGENTS.map(({ agent, name }) => {
            const inside = signedIn.includes(agent);
            return (
              <button type="button" key={agent} data-signed={inside || undefined} aria-pressed={"agent" in session && session.agent === agent}
                aria-label={inside ? `Signed in to ${name}. Sign out` : `Sign in to ${name}`} onClick={() => open({ what: inside ? "sign-out" : "sign-in", agent })}>
                <Icon name={inside ? "check-circle" : "key"} size={13} filled={inside} />{name}
              </button>
            );
          })}
        </span>
        <button type="button" className="screen-dot" data-status={status === "ended" ? "asleep" : status} aria-label={LABEL[status]} disabled={status === "connecting" || status === "live"} onClick={() => setAttempt((n) => n + 1)} />
      </div>
      <TerminalView url={url} session={key} waking="Waking the machine. The first time takes a few minutes." onStatus={(next, of) => setSeen({ key: of, status: next })} onEnded={onEnded} />
    </div>
  );
}

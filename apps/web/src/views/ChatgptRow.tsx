// The owner's ChatGPT subscription, beside the model keys. Signing in on this Mac runs OpenAI's own
// `codex login` in a terminal here: it opens the browser, and Codex keeps the sign-in. Each cloud hatchling is
// signed in on its own machine, in its Terminal, which a press here opens.
import { useEffect, useRef, useState } from "react";
import { get } from "../api.ts";
import type { Status } from "../App.tsx";
import { type ChatgptWhere, chatgptState } from "../chatgpt.ts";
import { go, setState } from "../state.ts";
import { Link } from "./Settings.tsx";
import { TerminalView } from "./TerminalView.tsx";

export function ChatgptRow({ mac, open, onOpen, onStatus }: { mac: boolean; open: boolean; onOpen: (open: boolean) => void; onStatus: (s: Status) => void }) {
  const [cloud, setCloud] = useState<ChatgptWhere["cloud"]>([]);
  const [session, setSession] = useState<{ what: "in" | "out"; n: number; running: boolean } | null>(null);
  const look = () => void get<ChatgptWhere>("/api/chatgpt").then((w) => setCloud(w.cloud)).catch(() => undefined);
  useEffect(look, [open]);
  const well = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) well.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [open, session?.n]);
  const start = (what: "in" | "out") => setSession((s) => ({ what, n: (s?.n ?? 0) + 1, running: true }));
  const ended = () => {
    setSession((s) => s && { ...s, running: false });
    void get<Status>("/api/status").then(onStatus).catch(() => undefined);
  };
  const shut = () => { setSession(null); onOpen(false); };
  // The hatchling's page opens on its Terminal with the sign-in already started, as it does when a run needs one.
  const signIn = (hatchling: string) => { setState({ cloudAuth: { hatchling, agent: "codex" } }); go({ overlay: "hatchling", subject: hatchling }); };
  const busy = !!session?.running;
  return (
    <Link icon="sparkles" label="ChatGPT subscription" state={chatgptState({ mac, cloud })} ok={mac || cloud.some((h) => h.signedIn) ? true : null}
      action={open ? undefined : "Manage"} onAction={() => onOpen(true)}>
      {open && (
        <div className="link-term" ref={well}>
          {session && <TerminalView url={`/api/chatgpt/terminal?do=${session.what}`} session={`chatgpt:${session.what}:${session.n}`} small onEnded={ended} />}
          {cloud.length > 0 && (
            <div className="link-pick" data-wrap data-flush>
              <span>ChatGPT · Codex CLI on each cloud computer</span>
              <span className="link-chips">
                {cloud.map((h) => h.signedIn === null
                  ? <button type="button" key={h.id} className="chip" onClick={look}>{h.name} · Check again</button>
                  : h.signedIn
                  ? <span key={h.id} className="chip" data-on data-static>{h.name} · Signed in</span>
                  : <button type="button" key={h.id} className="chip" aria-label={`Sign in to ChatGPT on ${h.name}’s cloud computer`} onClick={() => signIn(h.id)}>{h.name} · Sign in</button>)}
              </span>
            </div>
          )}
          <div className="link-form" data-end>
            {!busy && mac && <button type="button" className="egg-button" onClick={() => start("out")}>Sign out on this Mac</button>}
            {!busy && !mac && <button type="button" className="egg-button" data-tone="accent" onClick={() => start("in")}>Sign in on this Mac</button>}
            <button type="button" className="egg-button" onClick={shut}>{busy ? "Cancel" : "Done"}</button>
          </div>
        </div>
      )}
    </Link>
  );
}

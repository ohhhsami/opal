// A hatchling's screen: the desktop of its cloud computer, live. Watching by default. Taking over hands it the
// keyboard and pointer, to sign in somewhere or pass a check a hatchling must not pass itself.
import { useEffect, useRef, useState } from "react";
import "./screen.css";

type Status = "connecting" | "live" | "asleep";
const LABEL: Record<Status, string> = { connecting: "Connecting", live: "Live", asleep: "Asleep" };

// noVNC ships no types. This is the part of its RFB class the screen uses.
type Rfb = {
  viewOnly: boolean;
  scaleViewport: boolean;
  background: string;
  focus(): void;
  disconnect(): void;
  addEventListener(type: "connect" | "disconnect" | "credentialsrequired", listener: () => void): void;
};
type RfbClass = new (target: HTMLElement, url: string) => Rfb;

/** Loaded when a screen is first opened, so the main bundle does not carry it. */
// @ts-expect-error noVNC ships no types.
const loadRfb = (): Promise<RfbClass> => import("@novnc/novnc").then((m) => m.default as RfbClass);

export function Screen({ hatchling }: { hatchling: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [control, setControl] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const session = `${hatchling}:${control}:${attempt}`;
  const [seen, setSeen] = useState<{ session: string; status: Status }>({ session, status: "connecting" });
  const status = seen.session === session ? seen.status : "connecting";

  useEffect(() => {
    if (!host.current) return;
    // Each connection draws into its own element, so an old one never lingers under a new one.
    const view = document.createElement("div");
    view.className = "screen-view";
    host.current.append(view);
    let rfb: Rfb | null = null;
    let over = false;
    const report = (next: Status) => { if (!over) setSeen({ session, status: next }); };
    void loadRfb().then((RFB) => {
      if (over) return;
      // The daemon relays this to the cloud and adds the token. `control` picks the interactive port there.
      const scheme = location.protocol === "https:" ? "wss" : "ws";
      const made = new RFB(view, `${scheme}://${location.host}/api/cloud/${encodeURIComponent(hatchling)}/screen${control ? "?control=1" : ""}`);
      rfb = made;
      made.viewOnly = !control;
      made.scaleViewport = true;
      made.background = "none";
      made.addEventListener("connect", () => { report("live"); if (control && !over) made.focus(); });
      made.addEventListener("credentialsrequired", () => made.disconnect());
      made.addEventListener("disconnect", () => { rfb = null; report("asleep"); });
    }).catch(() => report("asleep"));
    return () => { over = true; rfb?.disconnect(); view.remove(); };
  }, [hatchling, control, attempt, session]);

  return (
    <div className="screen-pane">
      <div className="screen-bar">
        <span className="screen-mode" role="group">
          <button type="button" aria-pressed={!control} onClick={() => setControl(false)}>Watching</button>
          <button type="button" aria-pressed={control} onClick={() => setControl(true)}>Take over</button>
        </span>
        <button type="button" className="screen-dot" data-status={status} aria-label={LABEL[status]} title={LABEL[status]} disabled={status !== "asleep"} onClick={() => setAttempt((n) => n + 1)} />
      </div>
      <div className="screen-frame" ref={host} />
    </div>
  );
}

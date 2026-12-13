// Opal using this computer's apps (plan/55-computer-use.md): the switch, and in Opal.app what macOS allows it.
import { useEffect } from "react";
import { get } from "../api.ts";
import type { Status } from "../App.tsx";
import { Field, Seg } from "./LookFields.tsx";

export function ComputerRow({ status, onStatus, busy, value, onPick }: { status: Status; onStatus: (s: Status) => void; busy: boolean; value: "on" | "off"; onPick: (v: "on" | "off") => void }) {
  const c = status.computer;
  // The answer to macOS's question comes back while Opal is away in System Settings: look again on return.
  useEffect(() => {
    if (!c?.on) return;
    const again = () => void get<Status>("/api/status").then(onStatus).catch(() => undefined);
    const t = c.version ? null : setInterval(again, 3000);
    addEventListener("focus", again);
    return () => { removeEventListener("focus", again); if (t) clearInterval(t); };
  }, [c?.on, c?.version]);
  const allowed = c?.allowed;
  const all = !!allowed?.accessibility && !!allowed?.screen;
  return <>
    <Field id="setup-computer" label="Computer"><Seg options={[{ id: "off", label: "Off" }, { id: "on", label: "Opal uses apps" }] as const} value={value} busy={busy} onPick={onPick} /></Field>
    {c?.on && <Field label="Allowed">
      {!c.version ? <span className="egg-ink-2">{c.failed ? "Could not fetch" : "Fetching"}</span>
        // Only Opal.app that started this daemon says what macOS allows, and can ask. Elsewhere macOS asks on first use.
        : all || !allowed ? <span className="egg-ink-2">{all ? "Accessibility, Screen" : "Asked on first use"}</span>
        : <button type="button" className="egg-button" data-tone="accent" onClick={() => window.open("opal-app:computer")}>Allow</button>}
    </Field>}
  </>;
}

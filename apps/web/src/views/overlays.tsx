// Quiet sheets over the room: the search palette, the timeline and settings.
import { Icon, SearchBox, useEgg } from "@egg/blocks";
import { serialise, type TimelineEntry } from "@egg/schema";
import { type ReactNode, useEffect, useState } from "react";
import { get, post } from "../api.ts";
import type { Status } from "../App.tsx";
import { go, toast, useStore } from "../state.ts";

export function Sheet({ children, wide, onClose }: { children: ReactNode; wide?: boolean; onClose?: () => void }) {
  const close = onClose ?? (() => go({ overlay: null }));
  return (
    <div className="sheet-back" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="sheet egg-surface" data-wide={wide || undefined} data-egg-panel role="dialog">{children}</div>
    </div>
  );
}

/** One shortcut opens it. It searches pages, records, hatchlings and actions, and is the fastest way to move. */
export function Palette() {
  return <Sheet><SearchBox autoFocus onDone={() => go({ overlay: null })} /></Sheet>;
}

const when = (at: string) => {
  const d = new Date(at), now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

/** One timeline that merges both histories: what changed, who did it, and why. Undo is one step. */
export function Timeline() {
  const rt = useEgg();
  const [entries, setEntries] = useState<TimelineEntry[]>([]);
  const commit = useStore((s) => s.commit);
  const load = () => void get<{ entries: TimelineEntry[] }>("/api/timeline").then((r) => setEntries(r.entries));
  useEffect(load, [commit]);
  const who = (actor: string) => (actor === "user" ? "You" : rt.definition.hatchlings[actor]?.name ?? (actor === "h_first" ? "Hatchling" : actor === "egg" ? "Egg" : actor));
  const undo = (id: string) => void post(`/api/timeline/${id}/undo`).then(load).catch((e: Error) => toast(e.message));
  return (
    <Sheet wide>
      <div className="timeline">
        {entries.map((e) => (
          <div className="timeline-row" key={e.id} data-undone={e.undone || undefined}>
            <span className="egg-ink-3 egg-num timeline-when">{when(e.at)}</span>
            <span className="timeline-what"><span>{e.summary}</span>{e.reason && e.reason !== e.summary && <span className="egg-ink-3">{e.reason}</span>}</span>
            <span className="egg-ink-2">{who(e.actor)}</span>
            {!e.undone && <button type="button" className="egg-icon-button" aria-label="Undo" onClick={() => undo(e.id)}><Icon name="undo-2" size={14} /></button>}
          </div>
        ))}
      </div>
    </Sheet>
  );
}

const ACCENTS = ["blue", "violet", "green", "amber", "red", "ink"] as const;

/** A theme only remaps tokens. The user can recolour and retype the whole egg; hatchlings cannot. */
export function Settings({ status, onStatus }: { status: Status; onStatus: (s: Status) => void }) {
  const rt = useEgg();
  const egg = rt.definition.egg;
  const [keys, setKeys] = useState({ openai: "", cloudUrl: "", cloudToken: "" });
  const theme = (patch: Partial<typeof egg.theme>) => void rt.edit([{ path: "egg.json", content: serialise({ ...egg, theme: { ...egg.theme, ...patch } }) }], "Change the theme");
  const save = async () => {
    const filled = Object.fromEntries(Object.entries(keys).filter(([, v]) => v.trim()));
    if (!Object.keys(filled).length) return;
    onStatus(await post<Status>("/api/settings", { keys: filled }));
    setKeys({ openai: "", cloudUrl: "", cloudToken: "" });
    toast("Saved");
  };
  const row = (label: string, body: ReactNode) => <div className="egg-prop"><span className="egg-label">{label}</span>{body}</div>;
  const pick = <T extends string>(options: readonly T[], value: T, on: (v: T) => void) => <span className="settings-pick">{options.map((o) => <button type="button" key={o} className="egg-chip egg-chip-button" aria-pressed={o === value} onClick={() => on(o)}>{o[0]!.toUpperCase() + o.slice(1)}</button>)}</span>;
  return (
    <Sheet>
      <div className="settings">
        {row("Colour", <span className="settings-pick">{ACCENTS.map((a) => <button type="button" key={a} className="settings-swatch" data-egg-accent={a} aria-pressed={a === egg.theme.accent} aria-label={a} onClick={() => theme({ accent: a })} />)}</span>)}
        {row("Mode", pick(["auto", "light", "dark"] as const, egg.theme.mode, (mode) => theme({ mode })))}
        {row("Type", pick(["sans", "serif", "mono"] as const, egg.theme.type, (type) => theme({ type })))}
        {row("Density", pick(["cosy", "compact"] as const, egg.theme.density, (density) => theme({ density })))}
        <div className="egg-menu-gap" />
        {row(status.agent.name[0]!.toUpperCase() + status.agent.name.slice(1), <span className="egg-ink-2">{status.agent.ok ? "Connected" : "Not found"}</span>)}
        {row("Voice", <input className="egg-input" type="password" autoComplete="off" placeholder={status.keys.voice ? "Connected" : "OpenAI key"} value={keys.openai} onChange={(e) => setKeys({ ...keys, openai: e.target.value })} onBlur={() => void save()} />)}
        {row("Cloud", <input className="egg-input" placeholder={status.keys.cloud ? "Connected" : "Worker address"} value={keys.cloudUrl} onChange={(e) => setKeys({ ...keys, cloudUrl: e.target.value })} onBlur={() => void save()} />)}
        {row("Cloud token", <input className="egg-input" type="password" autoComplete="off" placeholder={status.keys.cloud ? "Connected" : ""} value={keys.cloudToken} onChange={(e) => setKeys({ ...keys, cloudToken: e.target.value })} onBlur={() => void save()} />)}
      </div>
    </Sheet>
  );
}

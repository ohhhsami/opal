// Settings: how the egg looks, and what it is connected to. A theme only remaps tokens. The user can recolour
// and retype the whole egg; hatchlings cannot.
import { Icon, useEgg } from "@egg/blocks";
import { serialise } from "@egg/schema";
import { type ReactNode, useState } from "react";
import { post } from "../api.ts";
import type { Status } from "../App.tsx";
import { go, toast, useStore } from "../state.ts";
import { Sheet } from "./overlays.tsx";

const ACCENTS = ["blue", "violet", "green", "amber", "red", "ink"] as const;
const name = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** One choice out of a few, each with its own small picture. */
export function Seg<T extends string>({ options, value, onPick }: { options: readonly { id: T; label: string; icon?: string }[]; value: T; onPick: (v: T) => void }) {
  return <span className="seg" role="group">{options.map((o) => <button type="button" key={o.id} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>{o.icon && <Icon name={o.icon} size={15} filled={o.id === value} />}{o.label}</button>)}</span>;
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => <div className="field"><span className="field-name">{label}</span>{children}</div>;

/** Something Egg is connected to. Its form opens in place, and only when you ask for it. */
function Link({ icon, label, state, ok, action, onAction, children }: { icon: string; label: string; state: string; ok: boolean | null; action?: string; onAction?: () => void; children?: ReactNode }) {
  return (
    <div className="link">
      <div className="link-row">
        <span className="link-icon"><Icon name={icon} size={18} /></span>
        <span className="link-what"><span className="link-name">{label}</span><span className="link-state" data-state={ok === null ? undefined : ok ? "ok" : "bad"}>{state}</span></span>
        {action && <button type="button" className="egg-button" onClick={onAction}>{action}</button>}
      </div>
      {children}
    </div>
  );
}

export function Settings({ status, onStatus }: { status: Status; onStatus: (s: Status) => void }) {
  const rt = useEgg();
  const egg = rt.definition.egg;
  const hands = useStore((s) => s.hands);
  const [open, setOpen] = useState<null | "voice" | "cloud">(null);
  const [keys, setKeys] = useState({ openai: "", cloudUrl: "", cloudToken: "" });
  const theme = (patch: Partial<typeof egg.theme>) => void rt.edit([{ path: "egg.json", content: serialise({ ...egg, theme: { ...egg.theme, ...patch } }) }], "Change the theme");
  const shut = () => { setOpen(null); setKeys({ openai: "", cloudUrl: "", cloudToken: "" }); };
  const save = async (which: (keyof typeof keys)[]) => {
    const filled = Object.fromEntries(which.map((k) => [k, keys[k].trim()]).filter(([, v]) => v));
    if (!Object.keys(filled).length) return;
    try { onStatus(await post<Status>("/api/settings", { keys: filled })); shut(); toast("Saved"); } catch (e) { toast((e as Error).message); }
  };
  const set = (k: keyof typeof keys) => (e: { target: { value: string } }) => setKeys({ ...keys, [k]: e.target.value });

  return (
    <Sheet title="Settings" wide>
      <section className="group">
        <h3 className="group-name">Look</h3>
        <Field label="Colour"><span className="swatches">{ACCENTS.map((a) => <button type="button" key={a} className="swatch" data-egg-accent={a} aria-pressed={a === egg.theme.accent} aria-label={name(a)} onClick={() => theme({ accent: a })} />)}</span></Field>
        <Field label="Mode"><Seg options={[{ id: "auto", label: "Auto", icon: "sun-moon" }, { id: "light", label: "Light", icon: "sun" }, { id: "dark", label: "Dark", icon: "moon" }] as const} value={egg.theme.mode} onPick={(mode) => theme({ mode })} /></Field>
        <Field label="Type"><span className="faces">{(["sans", "serif", "mono"] as const).map((t) => <button type="button" key={t} className="face" data-face={t} aria-pressed={t === egg.theme.type} onClick={() => theme({ type: t })}><b>Ag</b><span>{name(t)}</span></button>)}</span></Field>
        <Field label="Density"><Seg options={[{ id: "cosy", label: "Cosy", icon: "rows-3" }, { id: "compact", label: "Compact", icon: "rows-4" }] as const} value={egg.theme.density} onPick={(density) => theme({ density })} /></Field>
      </section>

      <section className="group">
        <h3 className="group-name">Connected</h3>
        <Link icon="bot" label={name(status.agent.name)} state={status.agent.ok ? "Connected" : "Not found"} ok={status.agent.ok} />
        <Link icon="mic" label="Voice" state={status.keys.voice ? "Connected" : "No key"} ok={status.keys.voice ? true : null} action={open === "voice" ? undefined : status.keys.voice ? "Replace" : "Add key"} onAction={() => setOpen("voice")}>
          {open === "voice" && (
            <form className="link-form" onSubmit={(e) => { e.preventDefault(); void save(["openai"]); }}>
              <input className="well" type="password" autoComplete="off" autoFocus placeholder="OpenAI key" value={keys.openai} onChange={set("openai")} />
              <button type="button" className="egg-button" onClick={shut}>Cancel</button>
              <button type="submit" className="egg-button" data-tone="accent" disabled={!keys.openai.trim()}>Save</button>
            </form>
          )}
        </Link>
        <Link icon="cloud" label="Cloud" state={status.keys.cloud ? "Connected" : "Not set"} ok={status.keys.cloud ? true : null} action={open === "cloud" ? undefined : status.keys.cloud ? "Replace" : "Connect"} onAction={() => setOpen("cloud")}>
          {open === "cloud" && (
            <form className="link-form" data-stack onSubmit={(e) => { e.preventDefault(); void save(["cloudUrl", "cloudToken"]); }}>
              <input className="well" autoFocus placeholder="Worker address" value={keys.cloudUrl} onChange={set("cloudUrl")} />
              <input className="well" type="password" autoComplete="off" placeholder="Token" value={keys.cloudToken} onChange={set("cloudToken")} />
              <span><button type="button" className="egg-button" onClick={shut}>Cancel</button><button type="submit" className="egg-button" data-tone="accent" disabled={!keys.cloudUrl.trim() && !keys.cloudToken.trim()}>Save</button></span>
            </form>
          )}
        </Link>
        <Link icon="hand" label="Hands" state={hands ? "On" : "Off"} ok={hands ? true : null} action="Set up" onAction={() => go({ overlay: "hands" })} />
      </section>
    </Sheet>
  );
}

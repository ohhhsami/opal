// Settings: how the egg looks, and what it is connected to. A theme only remaps tokens. The user can recolour
// and retype the whole egg; hatchlings cannot.
import { Icon, useEgg } from "@egg/blocks";
import { serialise } from "@egg/schema";
import { type ReactNode, useEffect, useState } from "react";
import { get, post } from "../api.ts";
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
  const [open, setOpen] = useState<null | "openai" | "anthropic">(null);
  const [key, setKey] = useState("");
  const theme = (patch: Partial<typeof egg.theme>) => void rt.edit([{ path: "egg.json", content: serialise({ ...egg, theme: { ...egg.theme, ...patch } }) }], "Change the theme");
  const shut = () => { setOpen(null); setKey(""); };
  const send = async (body: { keys?: Record<string, string>; settings?: Record<string, unknown> }, said = "Saved") => {
    try { onStatus(await post<Status>("/api/settings", body)); shut(); toast(said); } catch (e) { toast((e as Error).message); }
  };
  // Setting the cloud up runs in the background. While it does, ask how it is going.
  const setup = status.cloudSetup ?? { status: "idle", step: "", detail: "" };
  useEffect(() => {
    if (setup.status !== "running") return;
    const t = setInterval(() => void get<Status>("/api/status").then(onStatus).catch(() => undefined), 1500);
    return () => clearInterval(t);
  }, [setup.status]);
  const connect = () => void post<Status>("/api/cloud/setup").then(onStatus).catch((e: Error) => toast(e.message));
  const cloud = status.keys.cloud;
  const thinks = (agent: "claude" | "codex") => {
    if (!status.keys[agent === "claude" ? "anthropic" : "openai"]) return toast(agent === "claude" ? "Add an Anthropic key first" : "Add an OpenAI key first");
    void send({ settings: { cloudAgent: agent } }, "Saved");
  };
  const keyRow = (id: "openai" | "anthropic", label: string) => (
    <Link icon="key-round" label={label} state={status.keys[id] ? "Key saved" : "No key"} ok={status.keys[id] ? true : null} action={open === id ? undefined : status.keys[id] ? "Replace" : "Add key"} onAction={() => { setKey(""); setOpen(id); }}>
      {open === id && (
        <form className="link-form" onSubmit={(e) => { e.preventDefault(); if (key.trim()) void send({ keys: { [id]: key.trim() } }); }}>
          <input className="well" type="password" autoComplete="off" autoFocus placeholder={`${label} key`} value={key} onChange={(e) => setKey(e.target.value)} />
          <button type="button" className="egg-button" onClick={shut}>Cancel</button>
          <button type="submit" className="egg-button" data-tone="accent" disabled={!key.trim()}>Save</button>
        </form>
      )}
    </Link>
  );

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
        <h3 className="group-name">Model keys</h3>
        {keyRow("openai", "OpenAI")}
        {keyRow("anthropic", "Anthropic")}
      </section>

      <section className="group">
        <h3 className="group-name">Connected</h3>
        <Link icon="bot" label={name(status.agent.name)} state={status.agent.ok ? "Connected" : "Not found"} ok={status.agent.ok} />
        <Link icon="cloud" label="Cloud"
          state={cloud ? "Connected" : setup.status === "running" ? setup.step || "Starting" : setup.status === "failed" ? setup.detail || "It did not finish" : "Not set up"}
          ok={cloud ? true : setup.status === "failed" ? false : null}
          action={cloud || setup.status === "running" ? undefined : setup.status === "failed" ? "Try again" : "Set up"} onAction={connect}>
          {setup.status === "running" && !cloud && <div className="link-busy"><span className="egg-pulse" /><span>{setup.detail || "A Cloudflare sign-in may open in your browser"}</span></div>}
          {cloud && (
            <div className="link-pick">
              <span>Hatchlings there think with</span>
              <Seg options={[{ id: "claude", label: "Claude" }, { id: "codex", label: "OpenAI" }] as const} value={(status.cloudAgent ?? "claude") as "claude" | "codex"} onPick={thinks} />
            </div>
          )}
        </Link>
        <Link icon="hand" label="Hands" state={hands ? "On" : "Off"} ok={hands ? true : null} action="Set up" onAction={() => go({ overlay: "hands" })} />
      </section>
    </Sheet>
  );
}

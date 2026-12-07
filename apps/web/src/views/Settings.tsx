// Settings: how the egg looks, and what it is connected to. A theme only remaps tokens. The user can recolour
// and retype the whole egg; hatchlings cannot.
import { WorldModelRow } from "./WorldModelRow.tsx";
import { DecisionForm } from "./DecisionApi.tsx";
import { AccountRow } from "./published/Account.tsx";
import { Icon, useEgg } from "@egg/blocks";
import { DECISION_APIS, familyOf, isTier, serialise, TIER_NAMES, TIERS, VENDORS } from "@egg/schema";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { get, post } from "../api.ts";
import type { Status } from "../App.tsx";
import { isClaudeToken, tokenIn } from "../claude-token.ts";
import { setFormats, useFormats } from "../formats.ts";
import { voiceChanged } from "../stage/voice.ts";
import { go, setState, toast, useStore } from "../state.ts";
import { Apps } from "./Apps.tsx";
import { Wallet } from "./Wallet.tsx";
import { Logins } from "./Logins.tsx";
import { Channels } from "./Channels.tsx";
import { ChatgptRow } from "./ChatgptRow.tsx";
import { People } from "./People.tsx";
import { Sheet } from "./overlays.tsx";
import { TerminalView } from "./TerminalView.tsx";

const ACCENTS = ["blue", "violet", "green", "amber", "red", "ink"] as const;
const name = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** A model id as a person says it: claude-opus-5-5 is Opus 5.5. Anything else stays as it is. */
export const modelName = (id: string) => { const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id); return m ? `${name(m[1]!)} ${m[2]}.${m[3]}` : id; };

/** When a limit lifts: the time today, else the day and time. */
const until = (iso: string) => { const d = new Date(iso); const today = d.toDateString() === new Date().toDateString(); return d.toLocaleString(undefined, today ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric", minute: "2-digit" }); };

/** One choice out of a few, each with its own small picture. */
export function Seg<T extends string>({ options, value, onPick, busy }: { options: readonly { id: T; label: string; icon?: string }[]; value: T; onPick: (v: T) => void; busy?: boolean }) {
  return <span className="seg" role="group">{options.map((o) => <button type="button" key={o.id} aria-pressed={o.id === value} aria-busy={busy && o.id === value ? true : undefined} disabled={busy} onClick={() => onPick(o.id)}>{o.icon && <Icon name={o.icon} size={15} filled={o.id === value} />}{o.label}</button>)}</span>;
}

const Field = ({ label, children }: { label: string; children: ReactNode }) => <div className="field"><span className="field-name">{label}</span>{children}</div>;

/** Something Egg is connected to. Its form opens in place, and only when you ask for it. */
export function Link({ icon, label, state, ok, action, onAction, busy, children }: { icon: string; label: string; state: string; ok: boolean | null; action?: string; onAction?: () => void; busy?: boolean; children?: ReactNode }) {
  return (
    <div className="link">
      <div className="link-row">
        <span className="link-icon"><Icon name={icon} size={18} /></span>
        <span className="link-what"><span className="link-name">{label}</span><span className="link-state" data-state={ok === null ? undefined : ok ? "ok" : "bad"}>{state}</span></span>
        {action && <button type="button" className="egg-button" data-busy={busy || undefined} disabled={busy} onClick={onAction}>{action}</button>}
      </div>
      {children}
    </div>
  );
}

/**
 * The owner's Claude subscription for cloud hatchlings: one token, kept like a key, used by every one of them.
 * Getting one runs Anthropic's own `claude setup-token` in a terminal here. The owner approves in their browser,
 * the program shows the token, and the owner chooses to keep it.
 */
function ClaudeToken({ saved, onSave }: { saved: boolean; onSave: (token: string, said: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [typed, setTyped] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const shut = () => { setOpen(false); setTyped(""); setShown(null); };
  const token = typed.trim() || shown || "";
  // The terminal opens under the row, further down than the sheet shows. It and its buttons are brought into view.
  const well = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) well.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [open, shown]);
  const [busy, setBusy] = useState("");
  const keep = (value: string, said: string) => { if (busy) return; setBusy(value ? "save" : "remove"); void onSave(value, said).then(shut, () => undefined).finally(() => setBusy("")); };
  return (
    <Link icon="sparkles" label="Claude subscription" state={saved ? "Token saved" : "No token saved"} ok={saved ? true : null} action={open ? undefined : saved ? "Replace" : "Get token"} onAction={() => { setAttempt((n) => n + 1); setOpen(true); }}>
      {open && (
        <div className="link-term" ref={well}>
          <TerminalView url="/api/claude-token/terminal" session={`token:${attempt}`} small onScreen={(lines) => setShown(tokenIn(lines))} />
          <form className="link-form" onSubmit={(e) => { e.preventDefault(); if (isClaudeToken(token)) keep(token.replace(/\s+/g, ""), "Saved"); }}>
            <input className="well" type="password" autoComplete="off" placeholder={shown ? "Token found above" : "Or paste a token"} value={typed} onChange={(e) => setTyped(e.target.value)} />
            {saved && <button type="button" className="egg-button" data-busy={busy === "remove" || undefined} disabled={!!busy} onClick={() => keep("", "Removed")}>Remove</button>}
            <button type="button" className="egg-button" disabled={!!busy} onClick={shut}>Cancel</button>
            <button type="submit" className="egg-button" data-tone="accent" data-busy={busy === "save" || undefined} disabled={!isClaudeToken(token) || !!busy}>{shown && !typed.trim() ? "Use this token" : "Save"}</button>
          </form>
        </div>
      )}
    </Link>
  );
}

export function Settings({ status, onStatus }: { status: Status; onStatus: (s: Status) => void }) {
  const rt = useEgg();
  const egg = rt.definition.egg;
  const formats = useFormats();
  const hands = useStore((s) => s.hands);
  const [open, setOpen] = useState<null | "openai" | "anthropic" | "decision">(null);
  const [key, setKey] = useState("");
  const [chatgpt, setChatgpt] = useState(false);
  // A theme change is saved to the workspace and comes back by sync: until it does, the pick shows at once and waits.
  const [picked, setPicked] = useState<Partial<typeof egg.theme>>({});
  const looks = { ...egg.theme, ...picked };
  const waiting = (k: keyof typeof egg.theme) => k in picked;
  const themeBusy = Object.keys(picked).length > 0;
  useEffect(() => {
    setPicked((p) => { const left = Object.fromEntries(Object.entries(p).filter(([k, v]) => egg.theme[k as keyof typeof egg.theme] !== v)); return Object.keys(left).length === Object.keys(p).length ? p : left; });
  }, [egg.theme]);
  const theme = (patch: Partial<typeof egg.theme>) => {
    if (themeBusy) return;
    setPicked((p) => ({ ...p, ...patch }));
    rt.edit([{ path: "egg.json", content: serialise({ ...egg, theme: { ...looks, ...patch } }) }], "Change the theme").catch((e: Error) => {
      setPicked((p) => Object.fromEntries(Object.entries(p).filter(([k]) => !(k in patch))));
      toast(e.message);
    });
  };
  const [saving, setSaving] = useState<Record<string, string>>({});
  const shown = <T extends string>(field: string, now: T) => (saving[field] ?? now) as T;
  const holding = (field: string) => field in saving;
  const hold = (field: string, value: string, work: () => Promise<unknown>) => {
    if (holding(field)) return;
    setSaving((s) => ({ ...s, [field]: value }));
    void work().catch(() => undefined).finally(() => setSaving(({ [field]: _, ...rest }) => rest));
  };
  const shut = () => { setOpen(null); setKey(""); };
  const send = async (body: { keys?: Record<string, string>; settings?: Record<string, unknown> }, said = "Saved") => {
    try { const st = await post<Status>("/api/settings", body); onStatus(st); shut(); toast(said); return st; } catch (e) { toast((e as Error).message); throw e; }
  };
  // Setting the cloud up runs in the background. While it does, ask how it is going.
  const setup = status.cloudSetup ?? { status: "idle", step: "", detail: "" };
  useEffect(() => {
    if (setup.status !== "running") return;
    const t = setInterval(() => void get<Status>("/api/status").then(onStatus).catch(() => undefined), 1500);
    return () => clearInterval(t);
  }, [setup.status]);
  const cloud = status.keys.cloud;
  // With a cloud connected, the same deploy runs again as an update: the address and the token stay.
  // Opal's model and the helpers': a tier, kept when the brain changes. Helpers by the work move with each task (E18).
  const family = familyOf(status.agent.name);
  const pickModel = (m: { thinker?: string | null; helper?: string | null }) => send({ settings: { models: { ...status.models, ...m } } });
  const connect = () => hold("cloud", "", () => post<Status>(cloud ? "/api/cloud/update" : "/api/cloud/setup").then(onStatus).catch((e: Error) => toast(e.message)));
  // Whether the worker is the build this copy carries is asked when Settings opens, and after a deploy ends.
  useEffect(() => {
    if (cloud && setup.status !== "running") void get<Status>("/api/cloud/build").then(onStatus).catch(() => undefined);
  }, [cloud, setup.status]);
  const thinks = (agent: "claude" | "codex") => {
    if (agent === "claude" && !status.keys.anthropic && !status.keys.claudeToken) return toast("Add a Claude subscription token or an Anthropic key first");
    // OpenAI with no key is the ChatGPT subscription, which is signed in on each machine: its row opens to show where.
    const bySignIn = agent === "codex" && !status.keys.openai;
    hold("cloudAgent", agent, () => send({ settings: { cloudAgent: agent } }, bySignIn ? "Sign each helper in to ChatGPT" : "Saved").then(() => { if (bySignIn) setChatgpt(true); }));
  };
  // What hears you: the hosted voice, which also speaks, or ears on this computer, which only listen.
  const hears = (ears: "live" | "local") => hold("ears", ears, () => send({ settings: { ears } }).then((st) => { setState({ ears, voice: ears === "local" || !!status.keys.openai, speaks: st.speaks ?? null }); voiceChanged(); }));
  const talks = (on: boolean) => hold("speaks", on ? "on" : "off", () => send({ settings: { speaks: on } }).then((st) => { setState({ speaks: on ? st.speaks ?? null : null }); voiceChanged(); }));
  const keyRow = (id: "openai" | "anthropic", label: string) => (
    <Link icon="key-round" label={label} state={status.keys[id] ? "Key saved" : "No key"} ok={status.keys[id] ? true : null} action={open === id ? undefined : status.keys[id] ? "Replace" : "Add key"} onAction={() => { setKey(""); setOpen(id); }}>
      {open === id && (
        <form className="link-form" onSubmit={(e) => { e.preventDefault(); if (key.trim()) hold("key", id, () => send({ keys: { [id]: key.trim() } })); }}>
          <input className="well" type="password" autoComplete="off" autoFocus placeholder={`${label} key`} value={key} onChange={(e) => setKey(e.target.value)} />
          <button type="button" className="egg-button" disabled={holding("key")} onClick={shut}>Cancel</button>
          <button type="submit" className="egg-button" data-tone="accent" data-busy={holding("key") || undefined} disabled={!key.trim() || holding("key")}>Save</button>
        </form>
      )}
    </Link>
  );

  return (
    <Sheet title="Settings" wide>
      <section className="group">
        <h3 className="group-name">Look</h3>
        <Field label="Colour"><span className="swatches">{ACCENTS.map((a) => <button type="button" key={a} className="swatch" data-egg-accent={a} aria-pressed={a === looks.accent} aria-busy={waiting("accent") && a === looks.accent ? true : undefined} disabled={themeBusy} aria-label={name(a)} onClick={() => theme({ accent: a })} />)}</span></Field>
        <Field label="Mode"><Seg options={[{ id: "auto", label: "Auto", icon: "sun-moon" }, { id: "light", label: "Light", icon: "sun" }, { id: "dark", label: "Dark", icon: "moon" }, { id: "time", label: "Time Mode", icon: "clock" }] as const} value={looks.mode} busy={themeBusy} onPick={(mode) => theme({ mode })} /></Field>
        <Field label="Type"><span className="faces">{(["sans", "serif", "mono"] as const).map((t) => <button type="button" key={t} className="face" data-face={t} aria-pressed={t === looks.type} aria-busy={waiting("type") && t === looks.type ? true : undefined} disabled={themeBusy} onClick={() => theme({ type: t })}><b>Ag</b><span>{name(t)}</span></button>)}</span></Field>
        <Field label="Density"><Seg options={[{ id: "cosy", label: "Cosy", icon: "rows-3" }, { id: "compact", label: "Compact", icon: "rows-4" }] as const} value={looks.density} busy={themeBusy} onPick={(density) => theme({ density })} /></Field>
        <Field label="Time"><Seg options={[{ id: "12", label: "11:30am" }, { id: "24", label: "23:30" }] as const} value={formats.clock} onPick={(clock) => setFormats({ clock })} /></Field>
        <Field label="Degrees"><Seg options={[{ id: "c", label: "°C" }, { id: "f", label: "°F" }] as const} value={formats.degrees} onPick={(degrees) => setFormats({ degrees })} /></Field>
      </section>

      <section className="group">
        <h3 className="group-name">Model keys</h3>
        {keyRow("openai", "OpenAI")}
        {keyRow("anthropic", "Anthropic")}
        <Link icon="key-round" label="Decision API" state={DECISION_APIS[status.decision.provider] + (status.keys.judge ? " · Key saved" : " · No key")} ok={status.keys.judge || null}
          action={open === "decision" ? undefined : "Configure"} onAction={() => { setKey(""); setOpen("decision"); }}>
          {open === "decision" && <DecisionForm saved={status.decision} onCancel={shut} onSave={async input => {
            onStatus(await post<Status>("/api/settings/decision", input)); shut(); toast("Saved");
          }} />}
        </Link>
        <ClaudeToken saved={!!status.keys.claudeToken} onSave={async (claudeToken, said) => { await send({ keys: { claudeToken } }, said); }} />
        <ChatgptRow mac={!!status.keys.chatgpt} open={chatgpt} onOpen={setChatgpt} onStatus={onStatus} />
        <Field label="Budget"><Seg options={[{ id: "off", label: "Off" }, { id: "on", label: "Each helper's" }] as const} value={shown("budget", status.budget ? "on" : "off")} busy={holding("budget")} onPick={(v) => hold("budget", v, () => send({ settings: { budget: v === "on" } }))} /></Field>
        <Field label="Heartbeat"><Seg options={[{ id: "off", label: "Off" }, { id: "on", label: "15 min" }] as const} value={shown("heartbeat", status.heartbeat === false ? "off" : "on")} busy={holding("heartbeat")} onPick={(v) => hold("heartbeat", v, () => send({ settings: { heartbeat: v === "on" } }))} /></Field>
        <Field label="Polish"><Seg options={[{ id: "off", label: "Off" }, { id: "on", label: "6 h" }] as const} value={shown("polish", status.polish === false ? "off" : "on")} busy={holding("polish")} onPick={(v) => hold("polish", v, () => send({ settings: { polish: v === "on" } }))} /></Field>
      </section>

      <section className="group">
        <h3 className="group-name">Connections</h3>
        <Field label="Voice"><Seg options={[{ id: "live", label: "GPT-Live", icon: "cloud" }, { id: "local", label: "This Mac", icon: "monitor" }] as const} value={shown("ears", status.ears ?? "live")} busy={holding("ears")} onPick={hears} /></Field>
        {status.ears === "local" && <Field label="Speaks"><Seg options={[{ id: "on", label: "Aloud" }, { id: "off", label: "Text" }] as const} value={shown("speaks", status.speaks ? "on" : "off")} busy={holding("speaks")} onPick={(v) => talks(v === "on")} /></Field>}
        <Field label="Coding agent"><Seg options={[{ id: "claude", label: "Claude" }, { id: "codex", label: "Codex" }] as const} value={shown("agent", status.agent.name === "codex" ? "codex" : "claude")} busy={holding("agent")} onPick={(agent) => hold("agent", agent, () => send({ settings: { agent } }, "Saved"))} /></Field>
        <WorldModelRow saved={status.worldModel ?? null} onSave={worldModel => send({ settings: { worldModel } })} />
        {family && <Field label="Opal"><Seg options={TIERS.map((t) => ({ id: t, label: TIER_NAMES[family][t] }))} value={shown("thinker", isTier(status.models.thinker) ? status.models.thinker : "high")} busy={holding("thinker")} onPick={(thinker) => hold("thinker", thinker, () => pickModel({ thinker }))} /></Field>}
        {family && <Field label="Helpers"><Seg options={[{ id: "auto" as const, label: "By the work" }, ...TIERS.map((t) => ({ id: t, label: TIER_NAMES[family][t] }))]} value={shown("helper", isTier(status.models.helper) ? status.models.helper : "auto")} busy={holding("helper")} onPick={(helper) => hold("helper", helper, () => pickModel({ helper: helper === "auto" ? null : helper }))} /></Field>}
        {family && <Field label="On a limit"><Seg options={[{ id: "same", label: "Same brain" }, { id: "any", label: "Any brain" }] as const} value={shown("otherBrain", status.otherBrain === false ? "same" : "any")} busy={holding("otherBrain")} onPick={(v) => hold("otherBrain", v, () => send({ settings: { otherBrain: v === "any" } }))} /></Field>}
        {!!status.limits?.length && <Field label="Limited"><span className="egg-ink-2">{status.limits.map((l) => `${VENDORS.find((v) => v.family === l.scope)?.name ?? name(l.scope)} until ${until(l.until)}`).join(", ")}</span></Field>}
        <Link icon="bot" label={name(status.agent.name)} state={status.agent.ok ? (status.agent.name === "codex" ? (status.keys.chatgpt ? "ChatGPT subscription" : "Detected") : status.thinker ? modelName(status.thinker) : "Detected") : status.agent.detail || "Not found"} ok={status.agent.ok} />
        <AccountRow />
        <Link icon="cloud" label="Cloud"
          state={setup.status === "running" ? setup.step || "Starting" : setup.status === "failed" ? setup.detail || "It did not finish" : cloud ? "Configured" : "Not set up"}
          ok={setup.status === "failed" ? false : cloud ? true : null}
          action={setup.status === "running" ? undefined : setup.status === "failed" ? "Try again" : !cloud ? "Set up" : status.cloudUpdate ? "Update" : undefined} busy={holding("cloud")} onAction={connect}>
          {setup.status === "running" && <div className="link-busy"><span className="egg-pulse" /><span>{setup.detail || "A Cloudflare sign-in may open in your browser"}</span></div>}
          {cloud && (
            <div className="link-pick">
              <span>Cloud helpers use</span>
              <Seg options={[{ id: "claude", label: "Claude" }, { id: "codex", label: "OpenAI" }] as const} value={shown("cloudAgent", (status.cloudAgent ?? "claude") as "claude" | "codex")} busy={holding("cloudAgent")} onPick={thinks} />
            </div>
          )}
        </Link>
        <Channels />
        <People />
        <Apps />
        <Wallet />
        <Logins />
        <Link icon="hand" label="Hands" state={hands ? "On" : "Off"} ok={hands ? true : null} action="Set up" onAction={() => go({ overlay: "hands" })} />
      </section>
    </Sheet>
  );
}

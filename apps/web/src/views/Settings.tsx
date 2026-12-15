// Settings: how the egg looks, and what it is connected to. A theme only remaps tokens. The user can recolour
// and retype the whole egg; hatchlings cannot.
import { CLOUD_CHOICES, cloudChoice } from "../cloud-model.ts";
import { WorldModelRow } from "./WorldModelRow.tsx";
import { OwnerPriorities } from "./OwnerPriorities.tsx";
import { DecisionForm } from "./DecisionApi.tsx";
import { usePublishing } from "./published/store.ts";
import { AccountRow } from "./published/Account.tsx";
import { Icon, useEgg } from "@egg/blocks";
import { Field, Look, Seg } from "./LookFields.tsx";
import { DECISION_APIS, familyOf, isTier, serialise, TIER_NAMES, TIERS, VENDORS } from "@egg/schema";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { get, post } from "../api.ts";
import type { Status } from "../App.tsx";
import { isClaudeToken, tokenIn } from "../claude-token.ts";
import { voiceChanged } from "../stage/voice.ts";
import { go, setState, toast, useStore } from "../state.ts";
import { Apps } from "./Apps.tsx";
import { HeartbeatApps } from "./HeartbeatApps.tsx";
import { Wallet } from "./Wallet.tsx";
import { Memory } from "./Memory.tsx";
import { CloudComputers } from "./CloudComputers.tsx";
import { Channels } from "./Channels.tsx";
import { ChatgptRow } from "./ChatgptRow.tsx";
import { ComputerRow } from "./ComputerRow.tsx";
import { People } from "./People.tsx";
import { Sheet } from "./overlays.tsx";
import { TerminalView } from "./TerminalView.tsx";
import "./settings.css";

const name = (s: string) => s[0]!.toUpperCase() + s.slice(1);
/** A model id as a person says it: claude-opus-5-5 is Opus 5.5. Anything else stays as it is. */
export const modelName = (id: string) => { const m = /^claude-([a-z]+)-(\d+)-(\d+)/.exec(id); return m ? `${name(m[1]!)} ${m[2]}.${m[3]}` : id; };

/** When a limit lifts: the time today, else the day and time. */
const until = (iso: string) => { const d = new Date(iso); const today = d.toDateString() === new Date().toDateString(); return d.toLocaleString(undefined, today ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric", minute: "2-digit" }); };

/** Something Egg is connected to. Its form opens in place, and only when you ask for it. */
export function Link({ id, icon, label, state, ok, action, onAction, busy, children }: { id?: string; icon: string; label: string; state: string; ok: boolean | null; action?: string; onAction?: () => void; busy?: boolean; children?: ReactNode }) {
  return (
    <div id={id} className="link">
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

/** Settings is four pages, one at a time, picked from a side column. The page last open opens again. */
const PAGES = [
  { id: "general", label: "General", icon: "settings" },
  { id: "helpers", label: "Helpers", icon: "bot" },
  { id: "look", label: "Look", icon: "sun-moon" },
  { id: "memory", label: "Memory", icon: "bookmark" },
] as const;
type Page = (typeof PAGES)[number]["id"];
let lastPage: Page = "general";

export function Settings({ status, onStatus }: { status: Status; onStatus: (s: Status) => void }) {
  const rt = useEgg();
  const egg = rt.definition.egg;
  const hands = useStore((s) => s.hands);
  const target = useStore(s => s.nav.setupTarget);
  const toPage = target?.kind === "model-usage" || target?.kind === "heartbeat" || target?.kind === "polish" || target?.kind === "computer" || target?.kind === "model-key" ? "helpers" : "general";
  const [page, setPage] = useState<Page>(target ? toPage : lastPage);
  useEffect(() => {
    if (target) setPage(toPage);
    if (target?.kind === "model-key") { setKey(""); setOpen(target.provider); }
  }, [target, toPage]);
  useEffect(() => {
    if (target && page === toPage) document.getElementById(`setup-${target.kind}`)?.scrollIntoView({ block: "nearest" });
  }, [target, toPage, page]);
  const turn = (p: Page) => { lastPage = p; setPage(p); };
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
  const account = usePublishing(s => s.shelf?.account?.id);
  const shared = !cloud && !!account;
  // With a cloud connected, the same deploy runs again as an update: the address and the token stay.
  // Opal's model and the helpers': a tier, kept when the brain changes. Helpers by the work move with each task (E18).
  const family = familyOf(status.agent.name);
  const pickModel = (m: { thinker?: string | null; helper?: string | null }) => send({ settings: { models: { ...status.models, ...m } } });
  const connect = () => hold("cloud", "", () => post<Status>(cloud ? "/api/cloud/update" : "/api/cloud/setup").then(onStatus).catch((e: Error) => toast(e.message)));
  // Whether the worker is the build this copy carries is asked when Settings opens, and after a deploy ends.
  useEffect(() => {
    if (cloud && setup.status !== "running") void get<Status>("/api/cloud/build").then(onStatus).catch(() => undefined);
  }, [cloud, setup.status]);
  const chosen = CLOUD_CHOICES.find(c => c.agent === status.cloudAgent && c.access === status.cloudAccess);
  const thinks = (id: string) => {
    const settings = cloudChoice(id);
    const missing = (id === "openai" || id === "anthropic") && !status.keys[id] ? id : null;
    hold("cloudAgent", id, () => send({ settings }).then(() => {
      if (id === "chatgpt") { turn("helpers"); setChatgpt(true); }
      if (missing) { turn("helpers"); setOpen(missing); }
    }));
  };
  // What hears you: the hosted voice, which also speaks, or ears on this computer, which only listen.
  const hears = (ears: "live" | "local") => hold("ears", ears, () => send({ settings: { ears } }).then((st) => { setState({ ears, voice: ears === "local" || st.keys.voice, speaks: st.speaks ?? null }); voiceChanged(); }));
  const talks = (on: boolean) => hold("speaks", on ? "on" : "off", () => send({ settings: { speaks: on } }).then((st) => { setState({ speaks: on ? st.speaks ?? null : null }); voiceChanged(); }));
  const keyRow = (id: "openai" | "anthropic", label: string) => (
    <Link id={target?.kind === "model-key" && target.provider === id ? "setup-model-key" : undefined} icon="key-round" label={label + " API key"} state={status.keys[id] ? "Key saved" : "No key"} ok={status.keys[id] ? true : null} action={open === id ? undefined : status.keys[id] ? "Replace" : "Add key"} onAction={() => { setKey(""); setOpen(id); }}>
      {open === id && (
        <form className="link-form" onSubmit={(e) => { e.preventDefault(); if (key.trim()) hold("key", id, () => send({ keys: { [id]: key.trim() } })); }}>
          <input className="well" type="password" autoComplete="off" autoFocus placeholder={`${label} key`} value={key} onChange={(e) => setKey(e.target.value)} />
          <button type="button" className="egg-button" disabled={holding("key")} onClick={shut}>Cancel</button>
          <button type="submit" className="egg-button" data-tone="accent" data-busy={holding("key") || undefined} disabled={!key.trim() || holding("key")}>Save</button>
        </form>
      )}
    </Link>
  );

  const sections: Record<Page, ReactNode> = {
    general: <>
      <section className="group">
        <h3 className="group-name">Personalization</h3>
        <OwnerPriorities />
      </section>
      <section className="group">
        <h3 className="group-name">Voice</h3>
        <Field label="Voice"><Seg options={[{ id: "live", label: "GPT-Live", icon: "cloud" }, { id: "local", label: "This Mac", icon: "monitor" }] as const} value={shown("ears", status.ears ?? "live")} busy={holding("ears")} onPick={hears} /></Field>
        {status.ears === "local" && <Field label="Speaks"><Seg options={[{ id: "on", label: "Aloud" }, { id: "off", label: "Text" }] as const} value={shown("speaks", status.speaks ? "on" : "off")} busy={holding("speaks")} onPick={(v) => talks(v === "on")} /></Field>}
      </section>
      <section className="group">
        <h3 className="group-name">Connections</h3>
        <AccountRow />
        <Link id="setup-cloud" icon="cloud" label="Cloud"
          state={setup.status === "running" ? setup.step || "Starting" : setup.status === "failed" ? setup.detail || "It did not finish" : cloud ? "Configured" : shared ? "Opal’s shared cloud" : "Optional"}
          ok={setup.status === "failed" ? false : cloud || shared ? true : null}
          action={setup.status === "running" ? undefined : setup.status === "failed" ? "Try again" : !cloud ? shared ? "Self-host" : "Set up" : status.cloudUpdate ? "Update" : undefined} busy={holding("cloud")} onAction={connect}>
          {setup.status === "running" && <div className="link-busy"><span className="egg-pulse" /><span>{setup.detail || "A Cloudflare sign-in may open in your browser"}</span></div>}
          {(cloud || shared) && (
            <div className="link-pick" data-wrap>
              <span>Cloud helpers · {chosen ? chosen.access === "key" ? "Shared API key" : chosen.id === "chatgpt" ? "Codex CLI sign-in per computer" : "Claude Code sign-in or shared token" : "Automatic"}</span>
              <Seg options={CLOUD_CHOICES} value={shown("cloudAgent", chosen?.id ?? "")} busy={holding("cloudAgent")} onPick={thinks} />
            </div>
          )}
          {shared && <CloudComputers key={account + (target?.kind === "computers" ? target.hatchling : "")} target={target?.kind === "computers" ? target : undefined} />}
        </Link>
        <Channels key={String(account) + (target?.kind === "channel" ? target.name : "")} requested={target?.kind === "channel" ? target.name : undefined} />
        <People key={account} />
        <Apps />
        <Wallet key={account} />
        <Link icon="hand" label="Hands" state={hands ? "On" : "Off"} ok={hands ? true : null} action="Set up" onAction={() => go({ overlay: "hands" })} />
      </section>
    </>,
    helpers: <>
      <section className="group">
        <h3 className="group-name">Work</h3>
        <Field label="Budget"><Seg options={[{ id: "off", label: "Off" }, { id: "on", label: "Each helper's" }] as const} value={shown("budget", status.budget ? "on" : "off")} busy={holding("budget")} onPick={(v) => hold("budget", v, () => send({ settings: { budget: v === "on" } }))} /></Field>
        <Field id="setup-heartbeat" label="Heartbeat"><Seg options={[{ id: "off", label: "Off" }, { id: "on", label: "15 min" }] as const} value={shown("heartbeat", status.heartbeat === false ? "off" : "on")} busy={holding("heartbeat")} onPick={(v) => hold("heartbeat", v, () => send({ settings: { heartbeat: v === "on" } }))} /></Field>
        <HeartbeatApps />
        <Field id="setup-polish" label="Polish"><Seg options={[{ id: "off", label: "Off" }, { id: "on", label: "6 h" }] as const} value={shown("polish", status.polish === false ? "off" : "on")} busy={holding("polish")} onPick={(v) => hold("polish", v, () => send({ settings: { polish: v === "on" } }))} /></Field>
        <ComputerRow status={status} onStatus={onStatus} value={shown("computer", status.computer?.on ? "on" : "off") as "on" | "off"} busy={holding("computer")} onPick={(v) => hold("computer", v, () => send({ settings: { computer: v === "on" } }))} />
      </section>
      <section className="group">
        <h3 className="group-name">Connections</h3>
        <Link icon="bot" label={name(status.agent.name)} state={status.agent.ok ? (status.agent.name === "codex" ? (status.keys.chatgpt ? "ChatGPT subscription" : "Detected") : status.thinker ? modelName(status.thinker) : "Detected") : status.agent.detail || "Not found"} ok={status.agent.ok} />
        <ClaudeToken saved={!!status.keys.claudeToken} onSave={async (claudeToken, said) => { await send({ keys: { claudeToken } }, said); }} />
        <ChatgptRow mac={!!status.keys.chatgpt} open={chatgpt} onOpen={setChatgpt} onStatus={onStatus} />
        <WorldModelRow saved={status.worldModel ?? null} onSave={worldModel => send({ settings: { worldModel } })} />
      </section>
      <section className="group">
        <h3 className="group-name">Models</h3>
        <Field label="Coding agent"><Seg options={[{ id: "claude", label: "Claude" }, { id: "codex", label: "Codex" }] as const} value={shown("agent", status.agent.name === "codex" ? "codex" : "claude")} busy={holding("agent")} onPick={(agent) => hold("agent", agent, () => send({ settings: { agent } }, "Saved"))} /></Field>
        {family && <Field label="Opal"><Seg options={[{ id: "auto" as const, label: "By the work" }, ...TIERS.map((t) => ({ id: t, label: TIER_NAMES[family][t] }))]} value={shown("thinker", isTier(status.models.thinker) ? status.models.thinker : "auto")} busy={holding("thinker")} onPick={(thinker) => hold("thinker", thinker, () => pickModel({ thinker: thinker === "auto" ? null : thinker }))} /></Field>}
        {family && <Field label="Helpers"><Seg options={[{ id: "auto" as const, label: "By the work" }, ...TIERS.map((t) => ({ id: t, label: TIER_NAMES[family][t] }))]} value={shown("helper", isTier(status.models.helper) ? status.models.helper : "auto")} busy={holding("helper")} onPick={(helper) => hold("helper", helper, () => pickModel({ helper: helper === "auto" ? null : helper }))} /></Field>}
        {family && <Field label="On a limit"><Seg options={[{ id: "same", label: "Same brain" }, { id: "any", label: "Any brain" }] as const} value={shown("otherBrain", status.otherBrain === false ? "same" : "any")} busy={holding("otherBrain")} onPick={(v) => hold("otherBrain", v, () => send({ settings: { otherBrain: v === "any" } }))} /></Field>}
        {!!status.limits?.length && <Field label="Limited"><span className="egg-ink-2">{status.limits.map((l) => `${VENDORS.find((v) => v.family === l.scope)?.name ?? name(l.scope)} until ${until(l.until)}`).join(", ")}</span></Field>}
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
      </section>
    </>,
    memory: <Memory />,
    look: <section className="group"><Look looks={looks} busy={themeBusy} waiting={waiting} onTheme={theme} /></section>,
  };

  return (
    <Sheet title="Settings" wide>
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings">
          {PAGES.map((p) => (
            <button key={p.id} type="button" className="settings-nav-item" aria-current={page === p.id ? "page" : undefined} onClick={() => turn(p.id)}>
              <Icon name={p.icon} size={16} /><span>{p.label}</span>
            </button>
          ))}
        </nav>
        <div className="settings-page" key={page}>{sections[page]}</div>
      </div>
    </Sheet>
  );
}

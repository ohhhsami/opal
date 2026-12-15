// A hatchling up close. On top: its creature (which opens the floating choice of creature), its name and job, and its
// computer, which opens its screen full window. Talk below the sheet. In tabs: its routines, work in progress, runs,
// its growth (where it stands and what it could do next), activity, library, approvals, a terminal, and in About its
// charter (responsibility, access, outcome, initiative) and reach.
// With no computer yet, a tab gives it one.
import { surfaceContext } from "../stage/screen.ts";
import { focusProps } from "../focus.ts";
import { Icon, QueuePoints, PressNote, StageGlyph, useEgg, usePressing } from "@egg/blocks";
import { approvalLabel, AGENT_PROVIDER, API_KEY, CLI_ACCOUNT, type CloudModel, STAGE_NAMES, VENDORS, TIER_NAMES, TIERS, type Tier } from "@egg/schema";
import type { ActivityEntry, Approval, CloudAgent, CloudState, LibraryFile } from "@egg/schema";
import { type FormEvent, type WheelEvent, useEffect, useRef, useState } from "react";
import { del, get, post } from "../api.ts";
import { go, setState as setAppState, talkTo, toast, useStore } from "../state.ts";
import { ComputerTile, ComputerWindow, RunFailure } from "./Computer.tsx";
import { GrowthBody } from "./Growth.tsx";
import { PetChooser } from "./PetPicker.tsx";
import { VoiceChooser } from "./VoicePicker.tsx";
import { PersonalityChooser } from "./PersonalityPicker.tsx";
import { NoComputer, type Profile, Routines, Work } from "./HatchlingRoutine.tsx";
import { EvolutionTab } from "./EvolutionTab.tsx";
import { RunHistory } from "./RunHistory.tsx";
import { Sheet } from "./overlays.tsx";
import { Seg } from "./LookFields.tsx";
import { HelperCharter } from "./HelperCharter.tsx";
import { CloudAnswers } from "./CloudAnswers.tsx";
import { openSetup } from "./open-setup.ts";
import { Terminal } from "./Terminal.tsx";
import { allowCloud } from "../waiting.ts";
import { Face } from "../stage/Face.tsx";
import { nameOf } from "../stage/floor.ts";

/** What a cloud hatchling thinks with, by how it pays: a sign-in made on its own machine, the subscription token that serves every hatchling, or a key. */
const THINKER = { claude: { "sign-in": "Claude Code CLI · Signed in", token: "Claude · Shared subscription", key: "Anthropic API key" }, codex: { "sign-in": "ChatGPT · Codex CLI", token: "ChatGPT", key: "OpenAI API key" } } as const;

type HelperState = CloudState & { modelNeeded?: CloudModel };

type Tab = "routines" | "work" | "runs" | "growth" | "evolution" | "computer" | "activity" | "library" | "approvals" | "terminal" | "about";

export function Hatchling({ id, open }: { id: string; open?: Tab }) {
  const rt = useEgg();
  if (!rt.definition.hatchlings[id]) return null;
  return (
    <Sheet wide after={<button type="button" className="egg-button sheet-cta" data-tone="accent" onClick={() => talkTo(id, "", surfaceContext())}><Icon name="message-circle" size={16} />Talk to {nameOf(rt.definition, id)}</button>}>
      <HatchlingDetails id={id} open={open} />
    </Sheet>
  );
}

/** Everything in a hatchling's window, without the window: also the right side of the chats page. */
export function HatchlingDetails({ id, open }: { id: string; open?: Tab }) {
  const rt = useEgg();
  const h = rt.definition.hatchlings[id];
  const cloudOn = useStore((s) => s.cloud);
  const authPrompt = useStore((s) => s.cloudAuth?.hatchling === id ? s.cloudAuth : null);
  const [tab, setTab] = useState<Tab>(open ?? "routines");
  const ideas = useStore((s) => s.growth[id]?.paths.filter((p) => p.status === "suggested").length ?? 0);
  const [autoSignIn, setAutoSignIn] = useState<CloudAgent | null>(null);
  const [screen, setScreen] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [state, setState] = useState<HelperState | null>(null);
  const [activity, setActivity] = useState<ActivityEntry[]>([]);
  const [library, setLibrary] = useState<LibraryFile[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [fresh, setFresh] = useState(0);
  const [parting, setParting] = useState(false);
  const cloud = h?.runs === "cloud+local" && cloudOn;
  const call = <T,>(what: string) => get<T>(`/api/cloud/${id}/${what}`);
  useEffect(() => {
    void get<Profile>(`/api/hatchlings/${id}/profile`).then(setProfile).catch(() => undefined);
    if (!cloud) {
      if (tab === "library") void call<{ files: LibraryFile[] }>("library").then(r => setLibrary(r.files)).catch(() => undefined);
      return;
    }
    const load = () => {
      void call<HelperState>("state").then(setState).catch(() => undefined);
      if (tab === "activity") void call<{ entries: ActivityEntry[] }>("activity").then((r) => setActivity(r.entries.slice(-60).reverse())).catch(() => undefined);
      if (tab === "library") void call<{ files: LibraryFile[] }>("library").then((r) => setLibrary(r.files)).catch(() => undefined);
      if (tab === "approvals") void call<{ approvals: Approval[] }>("approvals").then((r) => setApprovals(r.approvals.filter((a) => a.status === "waiting"))).catch(() => undefined);
    };
    load();
    const t = setInterval(() => { load(); void get<Profile>(`/api/hatchlings/${id}/profile`).then(setProfile).catch(() => undefined); }, 5000);
    return () => clearInterval(t);
  }, [id, tab, cloud, fresh]);
  useEffect(() => {
    if (!authPrompt) return;
    setTab("terminal");
    setAutoSignIn(authPrompt.agent);
    setAppState({ cloudAuth: null });
  }, [authPrompt]);
  if (!h) return null;
  const think = cloud ? state?.machine.thinksWith : undefined;
  const name = nameOf(rt.definition, id);
  const need = cloud && tab !== "terminal" ? state?.modelNeeded : undefined;
  const names = (refs: string[]) => refs.map((r) => (r === "*" ? "Everything" : rt.definition.collections[r.split(".")[0]!]?.name ?? r)).filter((v, i, l) => l.indexOf(v) === i).join(", ") || "–";
  const working = (profile?.work.waiting.length ?? 0) + (profile?.work.running ? 1 : 0);
  const tabs: Tab[] = cloud ? ["routines", "work", "runs", "growth", "evolution", "activity", "library", "approvals", "terminal", "about"] : h.kind === "first" ? ["routines", "work", "runs", "growth", "evolution", "library", "about"] : ["routines", "work", "runs", "growth", "evolution", "library", "computer", "about"];
  const changed = () => setFresh((n) => n + 1);
  const time = (at: string) => new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  return (
    <>
      <div className="hatchling">
        <header className="hatchling-head">
          {h.kind === "first" ? <Face id={id} size={76} /> : <PetChooser id={id} />}
          <div className="hatchling-title">
            {h.kind === "first" ? <div className="growth-name">{name}</div> : <HelperName id={id} name={name} />}
            <div className="egg-ink-2">{h.job}</div><GrowthChip id={id} open={() => setTab("growth")} /><div className="hatchling-voice">{h.kind !== "first" && <VoiceChooser id={id} />}<PersonalityChooser id={id} /></div>
          </div>
          {cloud ? <ComputerTile hatchling={id} state={state} open={() => setScreen(true)} /> : h.kind !== "first" && <ComputerTile hatchling={id} state={null} missing open={() => setTab("computer")} />}
        </header>
        {cloud && <RunFailure state={state} />}
        {need && <div className="terminal-method">
          <span className="egg-ink-2">{name}’s cloud computer</span>
          {need.access === "key"
            ? <button className="egg-button" data-tone="accent" onClick={() => openSetup({ kind: "model-key", provider: AGENT_PROVIDER[need.agent] })}>Add {API_KEY[need.agent]}</button>
            : <button className="egg-button" data-tone="accent" onClick={() => { setAutoSignIn(need.agent); setTab("terminal"); }}>Sign in to {CLI_ACCOUNT[need.agent]}</button>}
        </div>}
        {tabs.length > 1 && <div className="egg-tabs-strip hatchling-tabs" role="tablist" onWheel={sideways}>{tabs.map((t) => <button type="button" key={t} role="tab" className="egg-tab" aria-selected={t === tab} onClick={(e) => { setAutoSignIn(null); setTab(t); e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); }}>{t[0]!.toUpperCase() + t.slice(1)}{t === "work" && working > 0 && <span className="egg-num routine-count">{working}</span>}{t === "growth" && ideas > 0 && <span className="egg-num routine-count">{ideas}</span>}</button>)}</div>}
        <div className="hatchling-body" data-opal-list={["work", "growth", "approvals"].includes(tab) || undefined}>
          {tab === "routines" && profile && <Routines id={id} name={nameOf(rt.definition, id)} p={profile} cloud={cloud} teach={cloud ? "yes" : h.kind === "first" ? "no" : "computer"} needComputer={() => setTab("computer")} running={profile.work.running?.request ?? null} changed={changed} />}
          {tab === "work" && profile && <Work p={profile} />}
          {tab === "growth" && <div className="growth hatchling-grows"><GrowthBody subject={id} name={nameOf(rt.definition, id)} /></div>}
          {tab === "computer" && profile && <NoComputer id={id} p={profile} changed={changed} />}
          {tab === "evolution" && <EvolutionTab key={id} id={id} />}
          {tab === "runs" && <RunHistory hatchling={id} />}
          {tab === "activity" && activity.map((a) => <div className="timeline-row" key={a.seq}><span className="egg-ink-3 timeline-when">{time(a.at)}</span><span className="timeline-what"><span>{a.text}</span></span><span className="egg-ink-2">{a.kind}</span></div>)}
          {tab === "library" && library.map((f) => <div className="timeline-row" key={f.id ?? f.key}><span className="egg-ink-3 timeline-when">{time(f.at)}</span><a className="egg-link timeline-what" href={f.local && f.id ? `/api/files/${f.id}` : `/api/cloud/${id}/file?key=${encodeURIComponent(f.id ?? f.key)}`} target="_blank" rel="noreferrer">{f.name}</a><span className="egg-ink-2 egg-num">{Math.ceil(f.size / 1024)} KB</span></div>)}
          {tab === "approvals" && approvals.map((a) => <CloudAsk key={a.id} hatchling={id} name={nameOf(rt.definition, id)} a={a} done={changed} />)}
          {tab === "about" && (
            <div className="hatchling-about">
              <HelperCharter id={id} />
              <dl className="hatchling-facts">
                <dt>Reads</dt><dd>{names(h.scope.read)}</dd>
                <dt>Changes</dt><dd>{names(h.scope.write)}</dd>
                <dt>Why</dt><dd>{h.why}</dd>
                {profile?.thinks?.family && <><dt>Model</dt><dd><ModelPick id={id} first={h.kind === "first"} family={profile.thinks.family} own={profile.thinks.own} changed={changed} /></dd></>}
                {think && <><dt>Thinks with</dt><dd><span data-tone={think.by === "nothing" ? "red" : undefined} className={think.by === "nothing" ? "egg-chip" : undefined}>{think.by === "nothing" ? need ? need.access === "key" ? API_KEY[need.agent] + " needed" : CLI_ACCOUNT[need.agent] + " sign-in needed" : "Checking access" : THINKER[think.agent][think.by]}</span></dd></>}
              </dl>
              {h.kind !== "first" && (parting
                ? <div className="hatchling-part"><button type="button" className="egg-button" onClick={() => setParting(false)}>Keep</button><button type="button" className="egg-button" data-tone="red" onClick={() => void del(`/api/hatchlings/${id}`).then(() => go({ overlay: null, subject: null })).catch((e: Error) => toast(e.message))}><Icon name="arrow-up-right" size={16} />Let {h.name ?? "it"} go</button></div>
                : <button type="button" className="egg-button" onClick={() => setParting(true)}><Icon name="arrow-up-right" size={16} />Let go</button>)}
            </div>
          )}
          {tab === "terminal" && <Terminal hatchling={id} name={name} main={VENDORS.find(v => v.family === profile?.thinks?.family)?.agent} machine={state?.machine} startSignIn={autoSignIn ?? undefined} onEnded={() => { setAutoSignIn(null); setTimeout(() => setFresh((n) => n + 1), 2500); }} />}
        </div>
      </div>
      {screen && <ComputerWindow hatchling={id} cloudState={state} name={nameOf(rt.definition, id)} close={() => setScreen(false)} />}
    </>
  );
}

/** The tabs scroll sideways when they do not fit; a mouse wheel turned up or down moves them too. */
function sideways(e: WheelEvent<HTMLDivElement>) {
  const el = e.currentTarget;
  if (el.scrollWidth <= el.clientWidth || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
  el.scrollLeft += e.deltaY;
}

function HelperName({ id, name }: { id: string; name: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const close = () => { setDraft(null); requestAnimationFrame(() => edit.current?.focus()); };
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const next = draft?.trim();
    if (!next || saving) return;
    if (next === name) { close(); return; }
    setSaving(true);
    try {
      await post(`/api/hatchlings/${id}/name`, { name: next });
      close();
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  if (draft === null) return (
    <div className="hatchling-name growth-name">
      <span>{name}</span>
      <button ref={edit} type="button" className="egg-icon-button" aria-label="Edit helper name" onClick={() => setDraft(name)}><Icon name="pen" size={15} /></button>
    </div>
  );
  return (
    <form className="hatchling-name growth-name" onSubmit={save} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); if (!saving) close(); } }}>
      <input className="egg-input" aria-label="Helper name" maxLength={24} value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus onFocus={(e) => e.currentTarget.select()} readOnly={saving} />
      <button type="submit" className="egg-icon-button" aria-label="Save helper name" disabled={saving || !draft.trim()}><Icon name="check" size={16} /></button>
      <button type="button" className="egg-icon-button" aria-label="Cancel rename" disabled={saving} onClick={close}><Icon name="x" size={14} /></button>
    </form>
  );
}

/** Its own model. Unset follows the work (a helper) or Settings (Opal). Changed while it works, the work moves there now. */
function ModelPick({ id, first, family, own, changed }: { id: string; first: boolean; family: "claude" | "openai"; own: Tier | null; changed: () => void }) {
  const pick = (model: Tier | "auto") => void post(`/api/hatchlings/${id}/model`, { model }).then(changed).catch((e: Error) => toast(e.message));
  return <Seg options={[{ id: "auto" as const, label: first ? "Settings" : "By the work" }, ...TIERS.map((t) => ({ id: t, label: TIER_NAMES[family][t] }))]} value={own ?? "auto"} onPick={pick} />;
}

/** What its cloud computer asks. The pressed answer turns until the cloud took it, and a refusal says why. */
function CloudAsk({ hatchling, name, a, done }: { hatchling: string; name: string; a: Approval; done: () => void }) {
  const k = usePressing();
  const allow = (decision: "once" | "always" | "deny") => k.press(decision, () => allowCloud(hatchling, a.id, decision).finally(done));
  return (
    <div className="egg-proposal" {...focusProps("approval", a.id, approvalLabel(a.action))}>
      <div className="egg-proposal-main"><span className="egg-proposal-title">{approvalLabel(a.action)}</span><QueuePoints className="egg-ink-2" text={a.detail} /></div>
      <CloudAnswers hatchling={hatchling} name={name} a={a} k={k} answer={allow} />
      <PressNote p={k} />
    </div>
  );
}

/** Where this hatchling stands, under its job: pressing it shows its growth, here in its own window. */
function GrowthChip({ id, open }: { id: string; open: () => void }) {
  const g = useStore((s) => s.growth[id]);
  const stage = g?.stage ?? "egg";
  return (
    <button type="button" className="hatchling-growth" aria-label="Growth" onClick={open}>
      <StageGlyph stage={stage} size={15} dot={g?.fresh} /><span>{STAGE_NAMES[stage]}</span>
    </button>
  );
}

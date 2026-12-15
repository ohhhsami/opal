// A hatchling's routines and its work in progress. Each routine is one job: what it does, what starts it, when it
// next runs; any of them runs now on a press. Also what it has waiting for the owner. Labels and data only (E16).
import { Icon, ProposalRow, QueuePoints } from "@egg/blocks";
import type { LessonStep, Proposal, Run, SourceTriggerState, Tier } from "@egg/schema";
import { useState } from "react";
import { post } from "../api.ts";
import { go, toast } from "../state.ts";
import { connectApp, WAITS } from "./RoutineApp.tsx";
import { RoutineEditor } from "./RoutineEditor.tsx";
import { TeachWindow } from "./Teach.tsx";
import { signIn } from "./published/store.ts";
import "./routines.css";

/** `app` is an app trigger as it is kept; `state` is where it stands at its source, when the cloud could say. */
export type TriggerView = { id: string; kind: "time" | "records" | "webhook" | "build" | "app"; text: string; url: string | null; every?: string; app?: { source: string; app: string; event: string; name: string; settings: Record<string, string | number | boolean> }; state?: SourceTriggerState };
export type RoutineView = { id: string; name: string; do: string; steps: string[]; dos: string[]; donts: string[]; lesson: LessonStep[] | null; paused: boolean; when: TriggerView[]; next: string | null; last: string | null };
export type Profile = {
  thinks?: { family: "claude" | "openai" | null; own: Tier | null };
  routines: RoutineView[];
  work: { running: Run | null; waiting: Proposal[]; deferred: { what: string; why: string }[] };
  computer: "yes" | "possible" | "sign-in" | "no-cloud";
};

const ICON: Record<TriggerView["kind"], string> = { time: "clock", records: "database", webhook: "link", build: "hammer", app: "layout-grid" };
const when = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** How many taught steps a card shows before it only counts the rest. */
const SHOWN = 5;

/** `teach`: this hatchling can be taught, or has no computer yet (then Teach leads to giving it one), or never (Opal). */
export function Routines({ id, name, p, cloud, teach, needComputer, running, changed }: { id: string; name: string; p: Profile; cloud: boolean; teach: "yes" | "computer" | "no"; needComputer: () => void; running: string | null; changed: () => void }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [teaching, setTeaching] = useState<RoutineView | null>(null);
  /** A lesson just recorded, waiting in the editor for the owner to look it over. */
  const [draft, setDraft] = useState<{ routine: string; steps: LessonStep[] } | null>(null);
  const learn = (r: RoutineView) => (teach === "yes" ? setTeaching(r) : needComputer());
  const taught = (steps: LessonStep[] | null) => { const r = teaching; setTeaching(null); if (r && steps) { setDraft({ routine: r.id, steps }); setEditing(r.id); } };
  const act = (work: Promise<unknown>, said?: string) => void work.then(() => { if (said) toast(said); changed(); }).catch((e: Error) => toast(e.message));
  const save = (r: RoutineView, patch: Partial<RoutineView>) => post(`/api/hatchlings/${id}/routines`, { id: r.id, name: r.name, do: r.do, steps: r.steps, paused: r.paused, when: r.when.map((t) => ({ id: t.id, kind: t.kind, every: t.every, name: t.text.replace(/^Webhook: /, ""), ...t.app })), ...patch });
  const closed = (saved: boolean) => { setEditing(null); setDraft(null); if (saved) changed(); };
  return (
    <div className="rt-list">
      {p.routines.map((r) => editing === r.id ? <RoutineEditor key={r.id} hatchling={id} routine={r} cloud={cloud} taught={draft?.routine === r.id ? draft.steps : undefined} done={closed} /> : (
        <div className="rt-card" key={r.id} data-paused={r.paused || undefined}>
          <div className="rt-head">
            <span className="rt-name">{r.name}</span>
            <span className="egg-ink-3 rt-next">{r.paused ? "Paused" : running?.startsWith(`Routine "${r.name}"`) ? <><span className="egg-pulse" />Running</> : r.next ? `Next ${when(r.next)}` : r.when.length ? null : "When asked"}</span>
            <span className="rt-grow" />
            {teach !== "no" && <button type="button" className="egg-icon-button" aria-label="Teach" title="Teach" onClick={() => learn(r)}><Icon name="graduation-cap" size={14} /></button>}
            <button type="button" className="egg-icon-button" aria-label="Run now" title="Run now" onClick={() => act(post(`/api/hatchlings/${id}/run`, { routine: r.id }), "Started")}><Icon name="play" size={14} /></button>
            <button type="button" className="egg-icon-button" aria-label={r.paused ? "Resume" : "Pause"} title={r.paused ? "Resume" : "Pause"} onClick={() => act(save(r, { paused: !r.paused }))}><Icon name={r.paused ? "refresh-cw" : "square"} size={13} /></button>
            <button type="button" className="egg-icon-button" aria-label="Edit" title="Edit" onClick={() => setEditing(r.id)}><Icon name="pen" size={13} /></button>
          </div>
          {r.when.length > 0 && <div className="rt-when">{r.when.map((t) => (
            <span className="rt-chip" key={t.id}>
              <Icon name={ICON[t.kind]} size={13} />{t.text}
              {t.url && <button type="button" className="rt-chip-act" aria-label="Copy address" title="Copy address" onClick={() => void navigator.clipboard.writeText(t.url!).then(() => toast("Copied"))}><Icon name="copy" size={12} /></button>}
              {t.app && t.state && t.state !== "on" && <span className="egg-ink-3">{WAITS[t.state]}</span>}
              {t.app && t.state === "no-account" && <button type="button" className="rt-chip-act" aria-label="Connect" title="Connect" onClick={() => void connectApp(t.app!.source, t.app!.app).catch((e: Error) => toast(e.message))}><Icon name="link" size={12} /></button>}
              {t.app && t.state === "no-source" && <button type="button" className="rt-chip-act" aria-label="Add the key" title="Add the key" onClick={() => go({ overlay: "settings" })}><Icon name="settings" size={12} /></button>}
            </span>
          ))}</div>}
          {r.lesson ? <ol className="rt-steps">{r.lesson.slice(0, SHOWN).map((s, i) => <li key={i}>{s.say}</li>)}{r.lesson.length > SHOWN && <li className="egg-ink-3 rt-more">{r.lesson.length - SHOWN} more</li>}</ol>
            : r.steps.length ? <ol className="rt-steps">{r.steps.map((s) => <li key={s}>{s}</li>)}</ol> : <div className="egg-ink-2 rt-do">{r.do}</div>}
          {(r.dos.length > 0 || r.donts.length > 0) && <div className="rt-when">
            {r.dos.map((x) => <span className="egg-chip rt-rule" data-tone="green" key={`do-${x}`}><Icon name="check" size={12} />{x}</span>)}
            {r.donts.map((x) => <span className="egg-chip rt-rule" data-tone="red" key={`dont-${x}`}><Icon name="x" size={12} />{x}</span>)}
          </div>}
        </div>
      ))}
      {editing === "new" ? <RoutineEditor hatchling={id} routine={null} cloud={cloud} done={closed} />
        : <button type="button" className="egg-button rt-new" onClick={() => setEditing("new")}><Icon name="plus" size={13} />Routine</button>}
      {teaching && <TeachWindow hatchling={id} routine={teaching} name={name} done={taught} />}
    </div>
  );
}

export function Work({ p }: { p: Profile }) {
  const { running, waiting, deferred } = p.work;
  if (!running && !waiting.length && !deferred.length) return <div className="egg-ink-3 routine-empty">Nothing in progress</div>;
  return (
    <div className="routine">
      {running && <section><div className="routine-label"><span className="egg-pulse" />Now</div><div className="routine-line"><span>{running.title || running.request.split("\n")[0]?.slice(0, 80)}</span>{running.queue && <QueuePoints text={running.queue} />}{running.note && <span className="egg-ink-3">{running.note}</span>}</div></section>}
      {waiting.length > 0 && <section><div className="routine-label"><Icon name="check" size={14} />Waiting for you</div><div className="egg-proposals">{waiting.map((x) => <ProposalRow key={x.id} p={x} />)}</div></section>}
      {deferred.length > 0 && <section><div className="routine-label"><Icon name="history" size={14} />Later</div>{deferred.map((d) => <div className="routine-line" key={d.what}><span>{d.what}</span><QueuePoints className="egg-ink-3" text={d.why} /></div>)}</section>}
    </div>
  );
}

/** For a hatchling with no computer of its own: give it one, or sign in to Opal (the shared cloud) first. */
export function NoComputer({ id, p, changed }: { id: string; p: Profile; changed: () => void }) {
  if (p.computer === "sign-in") return <div className="routine-line"><span className="egg-ink-2">Works on this Mac</span><button type="button" className="egg-button" data-tone="accent" onClick={() => void signIn().then(changed)}><Icon name="user" size={13} />Sign in to Opal for a computer</button></div>;
  if (p.computer === "no-cloud") return <div className="routine-line"><span className="egg-ink-2">No cloud connected</span><button type="button" className="egg-button" onClick={() => go({ overlay: "settings" })}><Icon name="settings" size={13} />Connect</button></div>;
  return <div className="routine-line"><span className="egg-ink-2">Works on this Mac</span><button type="button" className="egg-button" data-tone="accent" onClick={() => void post(`/api/hatchlings/${id}/computer`).then(changed).catch((e: Error) => toast(e.message))}><Icon name="monitor" size={13} />Give it a computer</button></div>;
}

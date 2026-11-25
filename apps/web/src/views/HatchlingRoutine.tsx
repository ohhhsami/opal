// A hatchling's routines and its work in progress. Each routine is one job: what it does, what starts it, when it
// next runs; any of them runs now on a press. Also what it has waiting for the owner. Labels and data only (E16).
import { Icon, ProposalRow } from "@egg/blocks";
import type { Proposal, Run } from "@egg/schema";
import { useState } from "react";
import { post } from "../api.ts";
import { go, toast } from "../state.ts";
import { RoutineEditor } from "./RoutineEditor.tsx";
import "./routines.css";

export type TriggerView = { id: string; kind: "time" | "records" | "webhook" | "build"; text: string; url: string | null; every?: string };
export type RoutineView = { id: string; name: string; do: string; steps: string[]; paused: boolean; when: TriggerView[]; next: string | null; last: string | null };
export type Profile = {
  routines: RoutineView[];
  work: { running: Run | null; waiting: Proposal[]; deferred: { what: string; why: string }[] };
  computer: "yes" | "possible" | "no-cloud";
};

const ICON: Record<TriggerView["kind"], string> = { time: "clock", records: "database", webhook: "link", build: "hammer" };
const when = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export function Routines({ id, p, cloud, running, changed }: { id: string; p: Profile; cloud: boolean; running: string | null; changed: () => void }) {
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const act = (work: Promise<unknown>, said?: string) => void work.then(() => { if (said) toast(said); changed(); }).catch((e: Error) => toast(e.message));
  const save = (r: RoutineView, patch: Partial<RoutineView>) => post(`/api/hatchlings/${id}/routines`, { id: r.id, name: r.name, do: r.do, steps: r.steps, paused: r.paused, when: r.when.map((t) => ({ id: t.id, kind: t.kind, every: t.every, name: t.text.replace(/^Webhook: /, "") })), ...patch });
  const closed = (saved: boolean) => { setEditing(null); if (saved) changed(); };
  return (
    <div className="rt-list">
      {p.routines.map((r) => editing === r.id ? <RoutineEditor key={r.id} hatchling={id} routine={r} cloud={cloud} done={closed} /> : (
        <div className="rt-card" key={r.id} data-paused={r.paused || undefined}>
          <div className="rt-head">
            <span className="rt-name">{r.name}</span>
            <span className="egg-ink-3 rt-next">{r.paused ? "Paused" : running?.startsWith(`Routine "${r.name}"`) ? <><span className="egg-pulse" />Running</> : r.next ? `Next ${when(r.next)}` : r.when.length ? null : "When asked"}</span>
            <span className="rt-grow" />
            <button type="button" className="egg-icon-button" aria-label="Run now" title="Run now" onClick={() => act(post(`/api/hatchlings/${id}/run`, { routine: r.id }), "Started")}><Icon name="play" size={14} /></button>
            <button type="button" className="egg-icon-button" aria-label={r.paused ? "Resume" : "Pause"} title={r.paused ? "Resume" : "Pause"} onClick={() => act(save(r, { paused: !r.paused }))}><Icon name={r.paused ? "refresh-cw" : "square"} size={13} /></button>
            <button type="button" className="egg-icon-button" aria-label="Edit" title="Edit" onClick={() => setEditing(r.id)}><Icon name="pen" size={13} /></button>
          </div>
          {r.when.length > 0 && <div className="rt-when">{r.when.map((t) => (
            <span className="rt-chip" key={t.id}>
              <Icon name={ICON[t.kind]} size={13} />{t.text}
              {t.url && <button type="button" className="rt-chip-act" aria-label="Copy address" title="Copy address" onClick={() => void navigator.clipboard.writeText(t.url!).then(() => toast("Copied"))}><Icon name="copy" size={12} /></button>}
            </span>
          ))}</div>}
          {r.steps.length ? <ol className="rt-steps">{r.steps.map((s) => <li key={s}>{s}</li>)}</ol> : <div className="egg-ink-2 rt-do">{r.do}</div>}
        </div>
      ))}
      {editing === "new" ? <RoutineEditor hatchling={id} routine={null} cloud={cloud} done={closed} />
        : <button type="button" className="egg-button rt-new" onClick={() => setEditing("new")}><Icon name="plus" size={13} />Routine</button>}
    </div>
  );
}

export function Work({ p }: { p: Profile }) {
  const { running, waiting, deferred } = p.work;
  if (!running && !waiting.length && !deferred.length) return <div className="egg-ink-3 routine-empty">Nothing in progress</div>;
  return (
    <div className="routine">
      {running && <section><div className="routine-label"><span className="egg-pulse" />Now</div><div className="routine-line"><span>{running.request}</span>{running.note && <span className="egg-ink-3">{running.note}</span>}</div></section>}
      {waiting.length > 0 && <section><div className="routine-label"><Icon name="check" size={14} />Waiting for you</div><div className="egg-proposals">{waiting.map((x) => <ProposalRow key={x.id} p={x} />)}</div></section>}
      {deferred.length > 0 && <section><div className="routine-label"><Icon name="history" size={14} />Later</div>{deferred.map((d) => <div className="routine-line" key={d.what}><span>{d.what}</span><span className="egg-ink-3">{d.why}</span></div>)}</section>}
    </div>
  );
}

/** For a hatchling with no computer of its own: give it one, or connect a cloud first. */
export function NoComputer({ id, p, changed }: { id: string; p: Profile; changed: () => void }) {
  if (p.computer === "no-cloud") return <div className="routine-line"><span className="egg-ink-2">No cloud connected</span><button type="button" className="egg-button" onClick={() => go({ overlay: "settings" })}><Icon name="settings" size={13} />Connect</button></div>;
  return <div className="routine-line"><span className="egg-ink-2">Works on this Mac</span><button type="button" className="egg-button" data-tone="accent" onClick={() => void post(`/api/hatchlings/${id}/computer`).then(changed).catch((e: Error) => toast(e.message))}><Icon name="monitor" size={13} />Give it a computer</button></div>;
}

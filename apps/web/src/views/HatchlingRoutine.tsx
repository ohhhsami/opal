// A hatchling's routine and its work in progress: when it runs, what each run does, what wakes it, and what
// it has waiting for the owner. Labels and data only (E16).
import { Icon, ProposalRow } from "@egg/blocks";
import type { Proposal, Run } from "@egg/schema";
import { useState } from "react";
import { del, post } from "../api.ts";
import { go, toast } from "../state.ts";

export type Profile = {
  routine: { every: string; next: string | null; steps: string[]; watches: { id: string; kind: "records" | "webhook"; text: string; url: string | null }[] };
  work: { running: Run | null; waiting: Proposal[]; deferred: { what: string; why: string }[] };
  computer: "yes" | "possible" | "no-cloud";
};

const when = (at: string) => new Date(at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });

export function Routine({ id, p, cloud, changed }: { id: string; p: Profile; cloud: boolean; changed: () => void }) {
  const [hook, setHook] = useState("");
  const act = (work: Promise<unknown>) => void work.then(changed).catch((e: Error) => toast(e.message));
  return (
    <div className="routine">
      <section>
        <div className="routine-label"><Icon name="clock" size={14} />Runs</div>
        <div className="routine-line"><span>{p.routine.every}</span>{p.routine.next && <span className="egg-ink-3">Next {when(p.routine.next)}</span>}</div>
      </section>
      <section>
        <div className="routine-label"><Icon name="list" size={14} />Each run</div>
        <ol className="routine-steps">{p.routine.steps.map((s) => <li key={s}>{s}</li>)}</ol>
      </section>
      <section>
        <div className="routine-label"><Icon name="bell" size={14} />Wakes when</div>
        {p.routine.watches.map((w) => (
          <div className="routine-line" key={w.id}>
            <Icon name={w.kind === "webhook" ? "link" : "database"} size={14} />
            <span>{w.text}</span>
            {w.url && <button type="button" className="egg-button" onClick={() => void navigator.clipboard.writeText(w.url!).then(() => toast("Copied"))}><Icon name="copy" size={13} />Address</button>}
            <button type="button" className="egg-icon-button" aria-label="Remove" onClick={() => act(del(`/api/hatchlings/${id}/watch/${w.id}`))}><Icon name="x" size={14} /></button>
          </div>
        ))}
        <div className="routine-line">
          {!p.routine.watches.some((w) => w.kind === "records") && <button type="button" className="egg-button" onClick={() => act(post(`/api/hatchlings/${id}/watch`, { kind: "records" }))}><Icon name="database" size={13} />Its records change</button>}
          {cloud && <>
            <input className="egg-input routine-input" value={hook} placeholder="Webhook name" onChange={(e) => setHook(e.target.value)} />
            <button type="button" className="egg-button" disabled={!hook.trim()} onClick={() => { act(post(`/api/hatchlings/${id}/watch`, { kind: "webhook", name: hook })); setHook(""); }}><Icon name="plus" size={13} />Webhook</button>
          </>}
        </div>
      </section>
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

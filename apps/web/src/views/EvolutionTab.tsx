import { Icon } from "@egg/blocks";
import type { EvolutionHistory, EvolutionTrial, EvolutionUse } from "@egg/schema";
import { useEffect, useState } from "react";
import { get, post } from "../api.ts";
import { toast } from "../state.ts";

const date = (at: string) => new Date(at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const status = { active: "In use", testing: "Testing", rejected: "Kept parent", superseded: "Replaced", reverted: "Reverted", interrupted: "Interrupted" };

export function EvolutionTab({ id }: { id: string }) {
  const base = `/api/hatchlings/${encodeURIComponent(id)}/evolution`;
  const [history, setHistory] = useState<EvolutionHistory | null>(null);
  const [failed, setFailed] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try { const data = await get<EvolutionHistory>(base); if (alive) { setHistory(data); setFailed(false); } }
      catch { if (alive) setFailed(true); }
      if (alive) timer = setTimeout(() => void load(), 5000);
    }
    void load();
    return () => { alive = false; clearTimeout(timer); };
  }, [base, refresh]);
  if (failed) return <p role="status" className="egg-ink-3">Evolution history unavailable</p>;
  if (!history) return <p role="status" className="egg-ink-3">Loading history…</p>;
  if (!history.trials.length) return <p className="egg-ink-3">No trials yet</p>;
  return history.trials.map(t => <Entry key={t.id} trial={t} parent={history.trials.find(p => p.id === t.parent)} base={base} changed={() => setRefresh(i => i + 1)} />);
}

function Entry({ trial: t, parent, base, changed }: { trial: EvolutionTrial; parent?: EvolutionTrial; base: string; changed: () => void }) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const revert = async () => {
    setSaving(true);
    try { await post(`${base}/${t.id}/revert`); }
    catch (e) { toast((e as Error).message); }
    finally { setSaving(false); changed(); }
  };
  return <details className="run-history-disclosure" onToggle={e => { if (e.target === e.currentTarget) setOpen(e.currentTarget.open); }}>
    <summary className="timeline-row">
      <time className="timeline-when egg-ink-3" dateTime={t.at}>{date(t.at)}</time>
      <span className="timeline-what"><strong>{t.title ?? "Search before a full read"}</strong><span className="egg-ink-2">{t.model} · Generation {t.generation ?? 1}</span></span>
      <span>{status[t.status]} <Icon className="run-history-chevron" name="chevron-down" size={12} /></span>
    </summary>
    {open && <div className="run-history-details evolution-details">
      <div><h4>Parent</h4><p>{parent ? `#${parent.id} · ${parent.title ?? "Search before a full read"}` : "Built-in instructions"}</p>
        {parent && <p className="egg-ink-2">{parent.instruction}</p>}</div>
      {t.instruction && <div><h4>Candidate</h4><p>{t.instruction}</p></div>}
      <p>{t.reason}</p><small className="egg-ink-3">#{t.id} · {t.agent}{typeof t.proposalUsd === "number" && ` · Proposal $${t.proposalUsd.toFixed(5)}`}</small>
      {t.arms.length > 0 && <table><thead><tr><th>Comparison</th><th>Instruction</th><th>Check</th><th>Tokens</th><th>API cost</th><th>Tool calls</th></tr></thead>
        <tbody>{t.arms.map(a => <tr key={a.set+a.policy}><td>{a.set === "trial" ? "Trial" : "Fresh cases"}</td><td>{a.policy === "original" ? "Parent" : "Candidate"}</td><td>{a.checks ? <details><summary>{a.passed ? "Passed" : "Failed"}</summary>{Object.entries(a.checks).map(([name, ok]) => <div key={name}>{name} · {ok ? "Passed" : "Failed"}</div>)}</details> : a.passed ? "Passed" : "Failed"}</td><td>{a.tokens?.toLocaleString() ?? "Unknown"}</td><td>{a.usd === null ? "Unknown" : "$"+a.usd.toFixed(5)}</td><td>{a.calls}</td></tr>)}</tbody></table>}
      <h4>Runs that prompted the trial</h4>{t.evidence.map(r => <RunLine key={r.id} run={r} />)}
      {(t.status === "active" || t.status === "superseded" || t.status === "reverted") && <Uses path={`${base}/${t.id}/runs`} />}
      {t.revertedAt && <p>Reverted {date(t.revertedAt)}</p>}
      {t.status === "active" && <button type="button" disabled={saving} className="egg-button" onClick={() => void revert()}>{parent ? "Restore parent" : "Restore original"}</button>}
    </div>}
  </details>;
}
function RunLine({ run }: { run: EvolutionUse }) {
  return <p title={run.id}><time className="egg-ink-3" dateTime={run.at}>{date(run.at)}</time> · {run.request}
    {run.status && <small className="egg-ink-3"> · {run.status}{run.tokens !== undefined && ` · ${run.tokens.toLocaleString()} tokens`}</small>}</p>;
}
function Uses({ path }: { path: string }) {
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<EvolutionUse[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let alive = true;
    setRows(null); setError(false);
    void get<EvolutionUse[]>(path+"?offset="+offset).then(data => { if (alive) setRows(data); }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [path, offset]);
  return <><h4>Runs given this instruction</h4>{error ? <p>Runs unavailable</p> : rows === null ? <p>Loading…</p> : !rows.length ? <p>None yet</p> : rows.slice(0,20).map(r => <RunLine key={r.id} run={r} />)}
    {offset > 0 && <button className="egg-button" onClick={() => setOffset(n => n-20)}>Newer</button>}
    {rows && rows.length > 20 && <button className="egg-button" onClick={() => setOffset(n => n+20)}>Older</button>}</>;
}

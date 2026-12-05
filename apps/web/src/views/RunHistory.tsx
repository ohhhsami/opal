import { Icon, QueuePoints } from "@egg/blocks";
import type { Run, RunDetails } from "@egg/schema";
import { useEffect, useState } from "react";
import { get } from "../api.ts";
import { useStore } from "../state.ts";
import "./run-history.css";

const started = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const saved = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });

export function RunHistory({ hatchling }: { hatchling: string }) {
  const live = useStore((s) => s.runsOf[hatchling]);
  const requests = useStore((s) => s.requests);
  const [runs, setRuns] = useState<Run[] | "unavailable" | null>(null);
  useEffect(() => {
    let current = true;
    void get<{ runs: Run[] }>(`/api/runs?hatchling=${encodeURIComponent(hatchling)}`)
      .then((result) => { if (current) setRuns(result.runs); })
      .catch(() => { if (current) setRuns((now) => now ?? "unavailable"); });
    return () => { current = false; };
  }, [hatchling, live, requests]);

  if (runs === null) return <p className="egg-ink-3" role="status">Loading runs…</p>;
  if (runs === "unavailable") return <p className="egg-ink-3" role="status">Run history unavailable</p>;
  if (!runs.length) return <p className="egg-ink-3">No runs yet</p>;
  return runs.map((run) => run.status === "failed" || run.status === "stopped" || run.status === "over-budget"
    ? <InterruptedRun key={run.id} run={run} />
    : <div className="timeline-row" key={run.id}><RunSummary run={run} note={run.note} /></div>);
}

function RunSummary({ run, note }: { run: Run; note?: string | null }) {
  const status = run.unfinished ? (run.unfinished.status === "waiting" ? "Waiting" : "Incomplete") : run.status === "stopped" && run.note === "Continued after a restart" ? "Continued" : run.status === "over-budget" ? "Over budget" : run.status[0]!.toUpperCase() + run.status.slice(1);
  return <>
    <time className="egg-ink-3 timeline-when" dateTime={run.startedAt}>{started.format(new Date(run.startedAt))}</time>
    <div className="timeline-what"><span>{run.title || run.request.split(/\r?\n/)[0]?.slice(0, 80)}</span>{(run.unfinished?.said || run.unfinished?.note || note) && <QueuePoints className="egg-ink-3" text={run.unfinished?.said || run.unfinished?.note || note || ""} />}</div>
    <span className="egg-ink-2">{status}</span>
  </>;
}

function InterruptedRun({ run }: { run: Run }) {
  const [open, setOpen] = useState(false);
  return (
    <details name="run-history" className="run-history-disclosure" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="timeline-row" title="Run details">
        <RunSummary run={run} />
        <Icon name="chevron-down" className="run-history-chevron" size={14} />
      </summary>
      {open && <Details id={run.id} />}
    </details>
  );
}

function Details({ id }: { id: string }) {
  const [details, setDetails] = useState<RunDetails | "unavailable" | null>(null);
  useEffect(() => {
    let current = true;
    void get<RunDetails>(`/api/runs/${encodeURIComponent(id)}/details`)
      .then((result) => { if (current) setDetails(result); })
      .catch(() => { if (current) setDetails("unavailable"); });
    return () => { current = false; };
  }, [id]);

  if (details === null) return <p className="run-history-details egg-ink-3" role="status">Loading details…</p>;
  if (details === "unavailable") return <p className="run-history-details egg-ink-3" role="status">Details unavailable</p>;
  const { failure, note, lastSave } = details;
  return (
    <dl className="run-history-details">
      <div>
        <dt>{failure ? "Failure" : "Run note"}</dt>
        <dd className="run-history-message">{failure ?? note ?? "No detail recorded"}</dd>
      </div>
      <div>
        <dt>Last confirmed save</dt>
        <dd>{lastSave ? <>
          <div>{lastSave.summary}{lastSave.undone && <span className="egg-ink-2"> · Undone</span>}</div>
          {lastSave.reason && lastSave.reason !== lastSave.summary && <div className="egg-ink-2">{lastSave.reason}</div>}
          <time className="egg-ink-3" dateTime={lastSave.at}>{saved.format(new Date(lastSave.at))}</time>
        </> : "No save recorded"}</dd>
      </div>
    </dl>
  );
}

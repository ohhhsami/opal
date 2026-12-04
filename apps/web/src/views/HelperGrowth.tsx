import { Icon } from "@egg/blocks";
import type { GrowthPath } from "@egg/schema";
import { useId, useRef, useState } from "react";
import { post } from "../api.ts";
import { Face } from "../stage/Face.tsx";
import { nameOf } from "../stage/floor.ts";
import { toast, useStore } from "../state.ts";
import "./helper-growth.css";

export function HelperGrowth({ helpers }: { helpers: string[] }) {
  return (
    <aside className="helper-growth egg-surface" aria-labelledby="helper-growth-title">
      <h3 id="helper-growth-title">Helper growth</h3>
      {helpers.map((id, i) => <HelperTasks key={id} id={id} first={i === 0} />)}
    </aside>
  );
}

function HelperTasks({ id, first }: { id: string; first: boolean }) {
  const name = useStore((s) => nameOf(s.definition, id));
  const record = useStore((s) => s.growth[id]);
  const paths = record?.paths ?? [];
  const tasks = paths.filter((p) => p.status === "suggested" || p.status === "approved");
  const done = paths.filter((p) => p.status === "built").length;
  const total = done + tasks.length;
  return (
    <details className="helper-growth-group" name="helper-growth" open={first}>
      <summary>
        <Face id={id} size={24} />
        <span className="helper-growth-name">{name}</span>
        <Icon name="chevron-down" className="helper-growth-chevron" size={14} />
        {total > 0 && <span className="helper-growth-count">
          <progress value={done} max={total} aria-label={`${name}'s growth tasks completed`} />
          <span className="egg-num egg-ink-3" aria-label={`${done} of ${total} tasks complete`}>{done}/{total}</span>
        </span>}
      </summary>
      <div className="helper-growth-body">
        {tasks.length > 0 ? (
          <ul>{tasks.map((task) => <GrowthTask key={task.id} helper={id} name={name} task={task} />)}</ul>
        ) : <span className="egg-ink-3">No open suggestions</span>}
      </div>
    </details>
  );
}

function GrowthTask({ helper, name, task }: { helper: string; name: string; task: GrowthPath }) {
  const tip = useRef<HTMLDivElement>(null);
  const tipId = useId();
  const [sending, setSending] = useState(false);
  const working = sending || task.status === "approved";
  const run = async () => {
    if (working) return;
    setSending(true);
    try {
      await post(`/api/growth/${helper}/grow`, { path: task.id });
    } catch (error) {
      toast((error as Error).message);
    } finally {
      setSending(false);
    }
  };
  return (
    <li className="helper-task" onPointerEnter={(e) => { if (e.pointerType !== "touch") tip.current?.showPopover({ source: e.currentTarget }); }}
      onPointerLeave={(e) => { if (!e.currentTarget.matches(":has(:focus-visible)")) tip.current?.hidePopover(); }}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) tip.current?.showPopover({ source: e.currentTarget }); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) tip.current?.hidePopover(); }}>
      <button type="button" className="helper-task-title" popoverTarget={tipId} popoverTargetAction="show" aria-describedby={tipId}>
        {task.title}<small>{task.estTokens ? `≈ ${task.estTokens.toLocaleString()} tokens` : "Free"}</small>
      </button>
      <button type="button" className="egg-button helper-task-run" disabled={working} aria-label={`Run ${task.title}`} data-tip=""
        aria-describedby={tipId} onClick={() => void run()}>{working ? "Working" : "Run"}</button>
      <div id={tipId} ref={tip} className="helper-task-tip" popover="hint" role="tooltip">
        <strong>{task.by === "self" ? name : "Opal"}</strong>
        <span>{task.why}</span>
        {task.unlocks && task.unlocks !== task.why && <span className="egg-ink-2">{task.unlocks}</span>}
      </div>
    </li>
  );
}

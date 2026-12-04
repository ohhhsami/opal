import { Icon } from "@egg/blocks";
import { Face } from "../stage/Face.tsx";
import { nameOf } from "../stage/floor.ts";
import { go, useStore } from "../state.ts";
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
          <ul>{tasks.map((task) => <li key={task.id}>
            <span>{task.title}</span>
            {task.status === "approved" && <small className="egg-ink-3">Approved</small>}
          </li>)}</ul>
        ) : <span className="egg-ink-3">No open suggestions</span>}
        <button type="button" className="egg-bare helper-growth-open" aria-label={`${name}'s growth details`} onClick={() => go({ overlay: "growth", subject: id })}>
          Growth details <Icon name="arrow-up-right" size={12} />
        </button>
      </div>
    </details>
  );
}

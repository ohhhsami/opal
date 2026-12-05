import { focusProps } from "../focus.ts";
import { Icon } from "@egg/blocks";
import type { GrowthPath } from "@egg/schema";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { post } from "../api.ts";
import { Face } from "../stage/Face.tsx";
import { nameOf } from "../stage/floor.ts";
import { toast, useStore } from "../state.ts";
import { refreshGrowth } from "../sync.ts";
import { GrowthExplanation } from "./GrowthExplanation.tsx";
import "./helper-growth.css";

export function HelperGrowth({ helpers }: { helpers: string[] }) {
  const [selection, setSelection] = useState<string>();
  const [picker, setPicker] = useState<"closed" | "hover" | "open">("closed");
  const pill = useRef<HTMLButtonElement>(null);
  const gridId = useId();
  const selected = selection && helpers.includes(selection) ? selection : undefined;
  const name = useStore((s) => selected ? nameOf(s.definition, selected) : "");
  const showGrid = !selected || picker !== "closed";

  useLayoutEffect(() => { pill.current?.focus({ preventScroll: true }); }, [selected]);

  return (
    <aside className="helper-growth egg-surface" aria-label="Helper growth"
      onPointerLeave={() => setPicker((p) => p === "hover" ? "closed" : p)}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPicker("closed"); }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && selected && showGrid) {
          e.stopPropagation();
          setPicker("closed");
          pill.current?.focus({ preventScroll: true });
        }
      }}>
      {selected ? (
        <button ref={pill} type="button" className="helper-growth-pill"
          aria-label={`Choose helper, current helper ${name}`} aria-expanded={showGrid} aria-controls={gridId}
          onPointerEnter={(e) => { if (e.pointerType === "mouse") setPicker((p) => p === "closed" ? "hover" : p); }}
          onClick={() => setPicker((p) => p === "open" ? "closed" : "open")}>
          <Face id={selected} size={22} /><span>{name}</span><Icon name="chevron-down" size={14} />
        </button>
      ) : <h3>Helper growth</h3>}
      <div className="helper-growth-grid" id={gridId} hidden={!showGrid}
        onFocus={() => { if (selected) setPicker("open"); }}>
        {helpers.map((id) => <HelperTile key={id} id={id} selected={selected === id} choose={() => {
          setSelection(id);
          setPicker("closed");
          pill.current?.focus({ preventScroll: true });
        }} />)}
      </div>
      {selected && <HelperTasks key={selected} id={selected} name={name} hidden={showGrid} />}
    </aside>
  );
}

function HelperTile({ id, selected, choose }: { id: string; selected: boolean; choose: () => void }) {
  const name = useStore((s) => nameOf(s.definition, id));
  const paths = useStore((s) => s.growth[id]?.paths);
  const total = paths?.filter((p) => p.status !== "declined").length ?? 0;
  const done = paths?.filter((p) => p.status === "built").length ?? 0;
  return (
    <button type="button" className="helper-growth-tile" aria-current={selected || undefined}
      aria-label={`${name}, ${done} of ${total} tasks complete`} onClick={choose}>
      <Face id={id} size={30} />
      <span className="helper-growth-name">{name}</span>
      <span className="helper-growth-count" aria-hidden="true">
        <progress value={done} max={total || 1} /><span className="egg-num">{done}/{total}</span>
      </span>
    </button>
  );
}

function HelperTasks({ id, name, hidden }: { id: string; name: string; hidden: boolean }) {
  const paths = useStore((s) => s.growth[id]?.paths);
  const tasks = paths?.filter((p) => p.status === "suggested" || p.status === "approved") ?? [];
  return (
    <div className="helper-growth-body" aria-label={`${name} tasks`} hidden={hidden}>
      {tasks.length > 0 ? (
        <ul>{tasks.map((task) => <GrowthTask key={task.id} helper={id} name={name} task={task} />)}</ul>
      ) : <span className="egg-ink-3">No open suggestions</span>}
    </div>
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
      await refreshGrowth().catch(() => undefined);
      setSending(false);
    }
  };
  return (
    <li className="helper-task" onPointerEnter={(e) => { if (e.pointerType !== "touch") tip.current?.showPopover({ source: e.currentTarget }); }}
      onPointerLeave={(e) => { if (!e.currentTarget.matches(":has(:focus-visible)")) tip.current?.hidePopover(); }}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) tip.current?.showPopover({ source: e.currentTarget }); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) tip.current?.hidePopover(); }}>
      <button {...focusProps("task", task.id, task.title)} type="button" className="helper-task-title" popoverTarget={tipId} popoverTargetAction="show" aria-describedby={tipId}>
        {task.title}
        <small>{task.issue ?? task.why}</small>
      </button>
      <button type="button" className="egg-button helper-task-run" disabled={working} aria-label={`${working ? "Working on" : "Run"} ${task.title}`} data-tip=""
        aria-describedby={tipId} onClick={() => void run()}>{working ? "Working" : "Run"}</button>
      <div id={tipId} ref={tip} className="helper-task-tip" popover="hint" role="tooltip">
        <GrowthExplanation path={task} helper owner={task.by === "self" ? name : "Opal"} />
      </div>
    </li>
  );
}

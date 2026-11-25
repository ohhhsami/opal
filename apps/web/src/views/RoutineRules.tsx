// The parts of a routine the owner sets beside its words: the steps it was taught, to reword or take out, and
// two short lists, what it must always do and what it must never do. Labels only (E16).
import { Icon } from "@egg/blocks";
import type { LessonStep } from "@egg/schema";
import { STEP_ICON } from "./Teach.tsx";

/** The taught steps. A step's words can change; what it does is as recorded. */
export function TaughtSteps({ steps, change }: { steps: LessonStep[]; change: (next: LessonStep[] | null) => void }) {
  const set = (next: LessonStep[]) => change(next.length ? next : null);
  return (
    <div className="rt-rules">
      <div className="rt-rules-head"><Icon name="graduation-cap" size={14} /><span>Taught</span><span className="egg-ink-3 egg-num">{steps.length}</span><span className="rt-grow" />
        <button type="button" className="egg-icon-button" aria-label="Forget the lesson" title="Forget" onClick={() => change(null)}><Icon name="trash-2" size={13} /></button>
      </div>
      <div className="rt-taught">
        {steps.map((s, i) => (
          <div className="rt-line" key={i}>
            <span className="egg-ink-3 rt-line-icon"><Icon name={STEP_ICON[s.act]} size={13} /></span>
            <input className="egg-input" value={s.say} maxLength={120} aria-label={`Step ${i + 1}`} onChange={(e) => set(steps.map((x, j) => (j === i ? { ...x, say: e.target.value } : x)))} />
            <button type="button" className="egg-icon-button" aria-label="Remove step" onClick={() => set(steps.filter((_, j) => j !== i))}><Icon name="x" size={12} /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A short list of rules in the owner's words. The empty line at the end adds one. */
export function Lines({ label, icon, tone, lines, change }: { label: string; icon: string; tone: "green" | "red"; lines: string[]; change: (next: string[]) => void }) {
  const rows = lines.length < 8 ? [...lines, ""] : lines;
  return (
    <div className="rt-rules">
      <div className="rt-rules-head" data-tone={tone}><Icon name={icon} size={14} /><span>{label}</span></div>
      {rows.map((line, i) => (
        <div className="rt-line" key={i}>
          <input className="egg-input" value={line} maxLength={120} placeholder={i === lines.length ? "Add" : undefined} aria-label={`${label} ${i + 1}`}
            onChange={(e) => change(i === lines.length ? [...lines, e.target.value] : lines.map((x, j) => (j === i ? e.target.value : x)))}
            onBlur={() => { if (lines.some((x) => !x.trim())) change(lines.filter((x) => x.trim())); }} />
          {i < lines.length && <button type="button" className="egg-icon-button" aria-label="Remove" onClick={() => change(lines.filter((_, j) => j !== i))}><Icon name="x" size={12} /></button>}
        </div>
      ))}
    </div>
  );
}

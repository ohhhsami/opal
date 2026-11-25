// Writing one routine: its name, what it does, and what starts it. A time, records changing, a build or a webhook,
// as many as it needs; none means it runs when asked. Labels only (E16).
import { Icon } from "@egg/blocks";
import { useState } from "react";
import { del, post } from "../api.ts";
import { toast } from "../state.ts";
import type { RoutineView } from "./HatchlingRoutine.tsx";

type Repeat = "hourly" | "daily" | "weekdays" | "weekly" | "once";
type Draft =
  | { id?: string; kind: "time"; repeat: Repeat; day: string; date: string; time: string }
  | { id?: string; kind: "records" }
  | { id?: string; kind: "build" }
  | { id?: string; kind: "webhook"; name: string };

const REPEATS: [Repeat, string][] = [["hourly", "Every hour"], ["daily", "Every day"], ["weekdays", "Weekdays"], ["weekly", "Every week"], ["once", "Once"]];
const DAYS: [string, string][] = [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]];
const pad = (n: number) => String(n).padStart(2, "0");
const today = () => { const d = new Date(Date.now() + 86400_000); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

function fromEvery(id: string | undefined, every: string): Draft {
  const base = { id, kind: "time" as const, day: "mon", date: today(), time: "09:00" };
  if (every === "hourly") return { ...base, repeat: "hourly" };
  let m = /^(daily|weekdays) (\d{2}:\d{2})$/.exec(every);
  if (m) return { ...base, repeat: m[1] as Repeat, time: m[2]! };
  m = /^weekly (\w{3}) (\d{2}:\d{2})$/.exec(every);
  if (m) return { ...base, repeat: "weekly", day: m[1]!, time: m[2]! };
  m = /^once (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})$/.exec(every);
  if (m) return { ...base, repeat: "once", date: m[1]!, time: m[2]! };
  return { ...base, repeat: "daily" };
}

function toEvery(d: Extract<Draft, { kind: "time" }>): string {
  if (d.repeat === "hourly") return "hourly";
  if (d.repeat === "weekly") return `weekly ${d.day} ${d.time}`;
  if (d.repeat === "once") return `once ${d.date} ${d.time}`;
  return `${d.repeat} ${d.time}`;
}

function draftsOf(r: RoutineView | null): Draft[] {
  if (!r) return [fromEvery(undefined, "daily 09:00")];
  return r.when.map((t): Draft => (t.kind === "time" ? fromEvery(t.id, t.every ?? "daily 09:00") : t.kind === "webhook" ? { id: t.id, kind: "webhook", name: t.text.replace(/^Webhook: /, "") } : { id: t.id, kind: t.kind }));
}

export function RoutineEditor({ hatchling, routine, cloud, done }: { hatchling: string; routine: RoutineView | null; cloud: boolean; done: (saved: boolean) => void }) {
  const [name, setName] = useState(routine?.name ?? "");
  const [does, setDoes] = useState(routine?.do ?? "");
  const [when, setWhen] = useState<Draft[]>(() => draftsOf(routine));
  const [busy, setBusy] = useState(false);
  const set = (i: number, patch: Partial<Draft>) => setWhen((w) => w.map((d, j) => (j === i ? ({ ...d, ...patch } as Draft) : d)));
  const add = (d: Draft) => setWhen((w) => (w.length >= 6 ? w : [...w, d]));
  const has = (kind: Draft["kind"]) => when.some((d) => d.kind === kind);
  const ready = does.trim().length > 0 && when.every((d) => d.kind !== "webhook" || d.name.trim());
  const act = (work: Promise<unknown>) => { setBusy(true); void work.then(() => done(true)).catch((e: Error) => toast(e.message)).finally(() => setBusy(false)); };
  const save = () => act(post(`/api/hatchlings/${hatchling}/routines`, {
    id: routine?.id, name: name.trim() || does.trim().split(/\s+/).slice(0, 3).join(" "), do: does, steps: routine?.steps, paused: routine?.paused,
    when: when.map((d) => (d.kind === "time" ? { id: d.id, kind: "time", every: toEvery(d) } : d)),
  }));

  return (
    <div className="rt-card rt-edit">
      <input className="egg-input rt-name-input" value={name} placeholder="Name" maxLength={40} onChange={(e) => setName(e.target.value)} autoFocus={!routine} />
      <textarea className="egg-input rt-do-input" value={does} placeholder="What it does" maxLength={1000} rows={3} onChange={(e) => setDoes(e.target.value)} />
      <div className="rt-when-edit">
        {when.map((d, i) => (
          <div className="rt-trigger" key={d.id ?? `new-${i}`}>
            {d.kind === "time" && <>
              <Icon name="clock" size={14} />
              <select className="egg-input" value={d.repeat} onChange={(e) => set(i, { repeat: e.target.value as Repeat })}>{REPEATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              {d.repeat === "weekly" && <select className="egg-input" value={d.day} onChange={(e) => set(i, { day: e.target.value })}>{DAYS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
              {d.repeat === "once" && <input className="egg-input" type="date" value={d.date} onChange={(e) => set(i, { date: e.target.value })} />}
              {d.repeat !== "hourly" && <input className="egg-input" type="time" value={d.time} onChange={(e) => set(i, { time: e.target.value || "09:00" })} />}
            </>}
            {d.kind === "records" && <><Icon name="database" size={14} /><span>Its records change</span></>}
            {d.kind === "build" && <><Icon name="hammer" size={14} /><span>After each build</span></>}
            {d.kind === "webhook" && <><Icon name="link" size={14} /><input className="egg-input" value={d.name} placeholder="Webhook name" maxLength={40} onChange={(e) => set(i, { name: e.target.value })} /></>}
            <button type="button" className="egg-icon-button" aria-label="Remove" onClick={() => setWhen((w) => w.filter((_, j) => j !== i))}><Icon name="x" size={13} /></button>
          </div>
        ))}
        {when.length === 0 && <div className="rt-trigger egg-ink-3"><Icon name="hand" size={14} /><span>When asked</span></div>}
        <div className="rt-add">
          <button type="button" className="egg-button" onClick={() => add(fromEvery(undefined, "daily 09:00"))}><Icon name="plus" size={13} />Time</button>
          {!has("records") && <button type="button" className="egg-button" onClick={() => add({ kind: "records" })}><Icon name="plus" size={13} />Records change</button>}
          {!has("build") && <button type="button" className="egg-button" onClick={() => add({ kind: "build" })}><Icon name="plus" size={13} />After a build</button>}
          {cloud && <button type="button" className="egg-button" onClick={() => add({ kind: "webhook", name: "" })}><Icon name="plus" size={13} />Webhook</button>}
        </div>
      </div>
      <div className="rt-foot">
        {routine && <button type="button" className="egg-button" data-tone="red" disabled={busy} onClick={() => act(del(`/api/hatchlings/${hatchling}/routines/${routine.id}`))}><Icon name="trash-2" size={13} />Delete</button>}
        <span className="rt-grow" />
        <button type="button" className="egg-button" disabled={busy} onClick={() => done(false)}>Cancel</button>
        <button type="button" className="egg-button" data-tone="accent" disabled={busy || !ready} onClick={save}><Icon name="check" size={13} />Save</button>
      </div>
    </div>
  );
}

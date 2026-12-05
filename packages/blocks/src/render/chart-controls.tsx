import { CHART_GROUPABLE, CHART_KINDS, CHART_LABELS, NUMERIC, type ChartKind, type Collection, type View } from "@egg/schema";
import { useRef, useState } from "react";
import { Icon } from "../core/icon.tsx";
import { Layer } from "../core/layer.tsx";

type Settings = NonNullable<View["layouts"]["chart"]>;
const functions = { count: "Count", sum: "Total", avg: "Average", min: "Minimum", max: "Maximum" } as const;

export function ChartControls({ collection, settings, save }: { collection: Collection; settings: Settings; save: (next: Settings) => void }) {
  const at = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const fields = collection.fields.filter((f) => !f.hidden);
  const measures = fields.filter((f) => NUMERIC.includes(f.type) || f.type === "formula" || f.id === settings.measure);
  return <>
    <select className="egg-chart-picker" aria-label="Chart type" value={settings.kind} onChange={(e) => save({ ...settings, kind: e.target.value as ChartKind })}>
      {CHART_KINDS.map((kind) => <option key={kind} value={kind}>{CHART_LABELS[kind]}</option>)}
    </select>
    <button ref={at} type="button" className="egg-icon-button" aria-label="Chart settings" title="Chart settings" onClick={() => setOpen(true)}><Icon name="settings" size={14} /></button>
    {open && <Layer kind="dialog" size="small" title="Chart settings" from={at.current} onClose={() => setOpen(false)}>
      <div className="egg-chart-settings">
        <label>Group by<select aria-label="Group by" className="egg-input" value={settings.groupBy} onChange={(e) => save({ ...settings, groupBy: e.target.value })}>
          {collection.fields.filter((f) => f.id === settings.groupBy || (!f.hidden && CHART_GROUPABLE.includes(f.type))).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select></label>
        <label>Measure<select aria-label="Measure" className="egg-input" value={settings.measure ? settings.fn + "/" + settings.measure : "count"} onChange={(e) => {
          const [fn, measure] = e.target.value.split("/");
          save({ ...settings, fn: fn as Settings["fn"], measure, target: undefined });
        }}>
          <option value="count">Record count</option>
          {measures.map((f) => <optgroup key={f.id} label={f.name}>{Object.entries(functions).map(([id, label]) =>
            <option key={id} value={id + "/" + f.id}>{label} · {f.name}</option>)}</optgroup>)}
        </select></label>
        {settings.kind === "running-total" && <label>Budget<input className="egg-input" type="number" min="0" step="any" placeholder="Optional" defaultValue={settings.target}
          onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} onBlur={(e) => {
            const target = e.currentTarget.value === "" ? undefined : e.currentTarget.valueAsNumber;
            if (e.currentTarget.validity.valid && target !== settings.target) save({ ...settings, target });
          }} /></label>}
      </div>
    </Layer>}
  </>;
}

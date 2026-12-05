import type { Collection } from "@egg/schema";
import { useRef, useState } from "react";
import { Icon } from "../core/icon.tsx";
import { Layer } from "../core/layer.tsx";
import { useEgg } from "../core/runtime.ts";

const spending = [
  ["Glass beads", "How much went to each category?", "Show this month’s spending by category as a glass-beads chart."],
  ["Category flow", "Where did my money go this month?", "Draw a flow chart of spending by category this month."],
  ["Calendar heatmap", "Which days cost the most?", "Show this month's daily net spending as a calendar-heatmap."],
  ["Running total", "How close am I to my budget?", "Chart this month's running total of daily spending. Use my recorded monthly budget if there is one."],
  ["Period comparison", "Which categories cost more?", "Use a CompareChart page block for category totals this month to date and the same days last month. Show both amounts and their difference."],
] as const;
const general = [
  ["Pareto", "Which groups contribute most?", "Show contributions by group as a Pareto chart if the measure is nonnegative."],
  ["Line", "What changed over time?", "Chart the measured values in date order."],
  ["Histogram", "How spread out are the values?", "Show the distribution of the measured values as a histogram."],
] as const;

export function ChartIdeas({ collection }: { collection: Collection }) {
  const rt = useEgg();
  const at = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const money = collection.fields.some((f) => !f.hidden && f.type === "money");
  const title = money ? "Spending charts" : "Chart ideas";
  return <>
    <button type="button" ref={at} className="egg-button egg-chart-ideas-open egg-view-tool" onClick={() => setOpen(true)} aria-haspopup="dialog">
      <Icon name="chart-line" size={13} />Chart ideas
    </button>
    {open && <Layer kind="dialog" size="small" title={title} from={at.current} onClose={() => setOpen(false)}>
      <div className="egg-chart-ideas">{(money ? spending : general).map(([label, question, task]) =>
        <button type="button" key={label} aria-label={"Ask Opal: " + question} onClick={() => {
          setOpen(false);
          rt.ask(question, `Use the records in ${collection.name} (${collection.id}). ${task}${money ? " Keep currencies separate. Use the workspace's treatment of refunds and transfers." : ""}`);
          rt.open({ stage: true });
        }}><span>{question}</span><small>{label}</small></button>)}</div>
    </Layer>}
  </>;
}

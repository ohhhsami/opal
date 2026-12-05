import { useState } from "react";
import { GroupsChart } from "../../../../packages/blocks/src/render/layouts/groups-chart.tsx";
import { categories, october } from "./examples.ts";

export function BeadSample({ large }: { large: boolean }) {
  const [month, setMonth] = useState<"October" | "November">("November");
  return <div className="bead-sample sample-plot egg-chart-block">
    <div className="bead-months" role="group" aria-label="Month">
      {(["October", "November"] as const).map(m => <button type="button" key={m} aria-pressed={month === m} onClick={() => setMonth(m)}>{m}</button>)}
    </div>
    <GroupsChart key={month} kind="glass-beads" currency="SGD" groups={month === "November" ? categories : october} height={large ? 320 : 192} />
  </div>;
}

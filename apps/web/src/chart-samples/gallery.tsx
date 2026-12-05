import { useAppearance } from "../use-appearance.ts";
import { GlassKey } from "../../../../packages/blocks/src/render/layouts/chart-glass.tsx";
import { groupFill } from "../../../../packages/blocks/src/render/layouts/chart-data.ts";
import { BeadSample } from "./bead-sample.tsx";
import { CHART_LABELS } from "@egg/schema";
import { createRoot } from "react-dom/client";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { GroupsChart } from "../../../../packages/blocks/src/render/layouts/groups-chart.tsx";
import { PeriodComparison } from "../../../../packages/blocks/src/render/compare-chart.tsx";
import { categories, october, reading, samples, sections, type SampleKind } from "./examples.ts";
import "@egg/blocks/styles.css";
import "@fontsource-variable/geist/index.css";
import "@fontsource/instrument-serif/latin-400.css";
import "./gallery.css";

const nameOf = (kind: SampleKind) => kind === "compare" ? "Period comparison" : CHART_LABELS[kind];

function Example({ kind, large = false }: { kind: SampleKind; large?: boolean }) {
  if (kind === "glass-beads") return <BeadSample large={large} />;
  if (kind === "compare") return <PeriodComparison label="Amount by category"
    previous={{ label: "October", groups: october, currency: "SGD", additive: true }}
    current={{ label: "November", groups: categories, currency: "SGD", additive: true }} />;
  const { data, count, target } = samples[kind];
  return <div className="egg-chart-block sample-plot"><GroupsChart kind={kind} groups={data} target={target} currency={count ? undefined : "SGD"} height={large ? 320 : 192} /></div>;
}

function Gallery() {
  const [selected, select] = useState<SampleKind | null>(null);
  const [mode, setMode] = useState<"auto" | "light" | "dark">("auto");
  const { dark } = useAppearance(mode);
  useLayoutEffect(() => { document.documentElement.dataset.eggMode = dark ? "dark" : "light"; }, [dark]);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (selected) dialog.current?.showModal(); }, [selected]);
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);
  return <>
    <header><div className="gallery-title"><h1>Spending charts</h1>
      <button type="button" className="gallery-appearance" aria-pressed={dark} onClick={() => setMode(dark ? "light" : "dark")}>Dark mode</button>
    </div><p>21 charts · Sample expenses in Singapore dollars</p>
      <ul className="sample-key" aria-label="Category colours">{categories.map(c =>
        <li key={c.key}><GlassKey tone={groupFill(c.key, c.tone)} />{c.label}</li>)}</ul>
      <nav aria-label="Chart sections">{sections.map(({title, kinds}) =>
        <a key={title} href={"#section-" + kinds[0]}>{title} <small>{kinds.length}</small></a>)}</nav>
    </header>
    {sections.map(({ title, kinds }) => <section key={title} id={"section-" + kinds[0]}><h2>{title}</h2>
      <div className="sample-grid">{kinds.map(kind => <article key={kind} id={kind} data-sample={kind}>
        <h3><button onClick={() => select(kind)} aria-label={"Expand " + nameOf(kind)}>{nameOf(kind)} <span aria-hidden>↗</span></button></h3>
        <p>{samples[kind].question}</p><Example kind={kind} />
      </article>)}</div></section>)}
    <dialog ref={dialog} onClose={() => select(null)}>{selected && <>
      <div className="sample-heading"><h2>{nameOf(selected)}</h2><button autoFocus onClick={() => dialog.current?.close()}>Close</button></div>
      <p>{reading[selected]}</p><Example kind={selected} large />
    </>}</dialog>
  </>;
}
createRoot(document.getElementById("samples")!).render(<Gallery />);

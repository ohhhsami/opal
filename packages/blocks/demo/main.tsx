// Mounts each collection layout with fake data and a stub runtime. Not part of the app.
import { CHART_KINDS, type ChartKind, type Collection, type EggRecord, type Op, runQuery, type View, viewQuery } from "@egg/schema";
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { layoutOf } from "../src/core/layouts.ts";
import { type EggRuntime, RuntimeProvider } from "../src/core/runtime.ts";
import "../src/render/layouts/index.ts";
import "../src/styles/index.css";

const STATUS = [{ id: "o_todo", name: "To do" }, { id: "o_doing", name: "Doing", tone: "blue" as const }, { id: "o_review", name: "Review", tone: "amber" as const }, { id: "o_done", name: "Done", tone: "green" as const }];
const collection: Collection = {
  id: "c_orders", name: "Orders", title: "f_name",
  fields: [
    { id: "f_name", name: "Name", type: "text" },
    { id: "f_status", name: "Status", type: "select", options: STATUS },
    { id: "f_due", name: "Due", type: "date" },
    { id: "f_total", name: "Total", type: "money", currency: "EUR" },
    { id: "f_owner", name: "Owner", type: "person" },
    { id: "f_done", name: "Paid", type: "checkbox" },
    { id: "f_span", name: "Dates", type: "date-range" },
    { id: "f_progress", name: "Progress", type: "progress" },
    { id: "f_photo", name: "Photo", type: "image" },
  ],
};
const NAMES = ["Walnut desk", "Oak shelf", "Linen sofa", "Brass lamp", "Wool rug", "Pine bench", "Glass vase", "Steel stool"];
const PEOPLE = ["Dana", "Ravi", "Mei", "Tomas"];
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
function make(count: number): EggRecord[] {
  return Array.from({ length: count }, (_, i) => {
    const start = ((i * 7) % 90) - 30;
    return {
      id: `r_${i}`, collection: "c_orders", createdAt: `2026-01-01T00:00:${String(i).padStart(6, "0")}`, updatedAt: "", createdBy: "user",
      data: {
        f_name: `${NAMES[i % NAMES.length]} ${i + 1}`, f_status: i % 9 === 0 ? null : STATUS[i % 4]!.id, f_due: i % 11 === 0 ? null : day(start), f_total: 40 + ((i * 37) % 900),
        f_owner: PEOPLE[i % 4], f_done: i % 3 === 0, f_span: { start: day(start), end: day(start + 2 + (i % 12)) }, f_progress: (i * 13) % 101, f_photo: i % 5 === 4 ? [] : [{ id: `img${i % 6}`, name: "Photo" }],
      },
    };
  });
}
const swatch = (id: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 30"><rect width="40" height="30" fill="oklch(0.86 0.06 ${Number(id.slice(3)) * 60})"/><circle cx="${10 + Number(id.slice(3)) * 4}" cy="15" r="7" fill="oklch(0.7 0.1 ${Number(id.slice(3)) * 60})"/></svg>`)}`;

const LAYOUTS = ["table", "list", "cards", "gallery", "board", "calendar", "timeline", "chart"] as const;

function Demo() {
  const [records, setRecords] = useState(() => make(2000));
  const [layout, setLayout] = useState<string>("table");
  const [dark, setDark] = useState(false);
  const [log, setLog] = useState("");
  const [size, setSize] = useState({ w: 920, h: 460 });
  const [view, setView] = useState<View>({
    id: "v_orders_main", collection: "c_orders", layout: "table", fields: [], sort: [], summary: { f_total: "sum", f_name: "count" },
    layouts: { board: { groupBy: "f_status" }, calendar: { date: "f_due" }, timeline: { start: "f_span" }, chart: { kind: "bar", groupBy: "f_status", fn: "sum", measure: "f_total" }, gallery: { cover: "f_photo" } },
  });
  const rt = useMemo(() => ({
    definition: { collections: { c_orders: collection }, views: {} },
    useRecords: (c: string) => (c === "c_orders" ? records : []),
    useRecord: (id: string) => records.find((r) => r.id === id),
    labelOf: (id: string) => String(records.find((r) => r.id === id)?.data.f_name ?? id),
    ops: async (ops: Op[]) => {
      setLog(JSON.stringify(ops));
      setRecords((list) => list.map((r) => { const op = ops.find((o) => o.op === "record.update" && o.id === r.id); return op && op.op === "record.update" ? { ...r, data: { ...r.data, ...op.set } } : r; }));
    },
    open: (target: unknown) => setLog(`open ${JSON.stringify(target)}`),
    setFocus: () => undefined, use: () => undefined, toast: (t: string) => setLog(t), fileUrl: swatch, upload: async () => ({ id: "img1", name: "Photo" }),
    edit: async () => undefined, structure: { preview: async () => ({ summary: "", destructive: false, columns: { before: [], after: [] }, rows: [] }), apply: async () => undefined },
    dark,
  }) as unknown as EggRuntime, [records, dark]);
  const rows = useMemo(() => { const r = runQuery(viewQuery(view), records, { collection, labelOf: rt.labelOf }); return r.kind === "rows" ? r.rows : []; }, [records, view]);
  const showChart = (kind: ChartKind) => {
    const usesDates = kind === "running-total" || kind === "calendar-heatmap";
    const groupBy = usesDates ? "f_due" : kind === "scatter" ? "f_progress" : "f_status";
    setView((v) => ({ ...v, filter: usesDates ? { all: [{ field: "f_due", empty: false }] } : null,
      layouts: { ...v.layouts, chart: { ...v.layouts.chart!, kind, groupBy } } }));
  };
  const Layout = layoutOf(layout)!;
  return (
    <RuntimeProvider value={rt}>
      <div className="egg-surface" data-egg-mode={dark ? "dark" : undefined} style={{ minHeight: "100vh", padding: 16, background: "var(--egg-room)" }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
          {LAYOUTS.map((l) => <button key={l} type="button" className="egg-button" data-tone={l === layout ? "accent" : undefined} onClick={() => setLayout(l)}>{l}</button>)}
          {[0, 40, 2000].map((n) => <button key={n} type="button" className="egg-button" id={`n${n}`} onClick={() => setRecords(make(n))}>{n}</button>)}
          {CHART_KINDS.map((k) => <button key={k} type="button" className="egg-button" onClick={() => showChart(k)}>{k}</button>)}
          {["f_status", "f_owner", "f_done"].map((f) => <button key={f} type="button" className="egg-button" onClick={() => setView((v) => ({ ...v, layouts: { ...v.layouts, board: { groupBy: f } } }))}>{f}</button>)}
          {["f_due", "f_span"].map((f) => <button key={f} type="button" className="egg-button" onClick={() => setView((v) => ({ ...v, layouts: { ...v.layouts, calendar: { date: f } } }))}>cal {f}</button>)}
          <button type="button" className="egg-button" onClick={() => setDark(!dark)}>dark</button>
          <button type="button" className="egg-button" onClick={() => setSize((s) => (s.w === 920 ? { w: 420, h: 360 } : { w: 920, h: 460 }))}>size</button>
        </div>
        <div data-egg-panel style={{ width: size.w, padding: 16, borderRadius: 18, background: "var(--egg-surface)" }}>
          <Layout view={view} collection={collection} rows={rows} fields={collection.fields} height={size.h} address="page:p_demo/view:v_orders_main" saveView={(patch) => setView((v) => ({ ...v, ...patch }))} />
        </div>
        <pre id="log" style={{ fontSize: 11, whiteSpace: "pre-wrap" }}>{log}</pre>
      </div>
    </RuntimeProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Demo />);

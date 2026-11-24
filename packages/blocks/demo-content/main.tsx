// Mounts the content blocks on a real Surface with a stub runtime. Not part of the app.
import type { Component, Page } from "@egg/schema";
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { type EggRuntime, RuntimeProvider } from "../src/core/runtime.ts";
import { Surface } from "../src/core/surface.tsx";
import { blockOf } from "../src/defs/index.ts";
import "../src/render/layout.tsx";
import "../src/render/content-index.ts";
import "../src/styles/index.css";
import { PAGES } from "./pages.ts";

const swatch = (id: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 50"><rect width="80" height="50" fill="oklch(0.86 0.06 ${id.length * 40})"/><circle cx="30" cy="25" r="14" fill="oklch(0.7 0.1 ${id.length * 40})"/></svg>`)}`;

function check(components: Component[]) {
  for (const c of components) {
    const result = blockOf(c.component)?.schema.safeParse(c);
    if (!result) console.error(`demo: no block ${c.component}`);
    else if (!result.success) console.error(`demo: ${c.id} ${result.error.message}`);
  }
}

function Demo() {
  const [pages, setPages] = useState(PAGES);
  const [at, setAt] = useState(() => new URLSearchParams(location.search).get("page") ?? "text");
  const [dark, setDark] = useState(false);
  const [editable, setEditable] = useState(true);
  const [log, setLog] = useState<string[]>([]);
  const rt = useMemo(() => ({
    definition: { collections: {}, views: {} },
    useData: () => ({}), useRecords: () => [], useQuery: () => undefined, useRecord: () => undefined, labelOf: (id: string) => id,
    edit: async (changes: { path: string; content: string | null }[], reason: string) => {
      for (const change of changes) {
        if (!change.content) continue;
        const page = JSON.parse(change.content) as Page;
        check(page.components);
        const before = pages[page.id]?.components ?? [];
        const changed = page.components.filter((c) => JSON.stringify(c) !== JSON.stringify(before.find((b) => b.id === c.id)));
        setLog((l) => [`${reason}: ${changed.map((c) => JSON.stringify(c)).join(" ")}`, ...l].slice(0, 6));
        setPages((all) => ({ ...all, [page.id]: page }));
      }
    },
    setFocus: () => undefined, use: () => undefined, ask: () => undefined, open: () => undefined,
    toast: (text: string) => setLog((l) => [`toast: ${text}`, ...l]),
    fileUrl: swatch, upload: async (file: File) => ({ id: "att_uploaded", name: file.name }),
    proposals: [], growth: {}, activity: {}, dark,
  }) as unknown as EggRuntime, [pages, dark]);
  const page = pages[at]!;
  check(page.components);
  return (
    <RuntimeProvider value={rt}>
      <div className="egg-surface" data-egg-mode={dark ? "dark" : undefined} style={{ minHeight: "100vh", padding: 16, background: "var(--egg-room)" }}>
        <div style={{ display: "flex", gap: 6, marginBottom: 12, flexWrap: "wrap" }}>
          {Object.keys(pages).map((id) => <button key={id} type="button" className="egg-button" data-tone={id === at ? "accent" : undefined} onClick={() => setAt(id)}>{id}</button>)}
          <button type="button" className="egg-button" id="dark" onClick={() => setDark(!dark)}>dark</button>
          <button type="button" className="egg-button" id="editable" onClick={() => setEditable(!editable)}>{editable ? "editable" : "read-only"}</button>
        </div>
        <div className="egg-surface" data-egg-panel style={{ width: 660, padding: "24px 40px", borderRadius: 18, background: "var(--egg-surface)", boxShadow: "0 12px 40px -12px var(--egg-shadow)" }}>
          <Surface key={at} page={page} components={page.components} data={{}} address={`page:${page.id}`} editable={editable} />
        </div>
        <pre id="log" style={{ font: "11px/1.5 ui-monospace, monospace", whiteSpace: "pre-wrap", color: "var(--egg-ink-2)", maxWidth: 840 }}>{log.join("\n")}</pre>
      </div>
    </RuntimeProvider>
  );
}

createRoot(document.getElementById("root")!).render(<Demo />);

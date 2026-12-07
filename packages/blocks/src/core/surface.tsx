// Renders an A2UI surface with Egg's blocks. The components are untouched when records change:
// only the data model updates.
import { type Collection, type Component, type EggRecord, type Page, serialise } from "@egg/schema";
import { type ReactNode, useId, useMemo } from "react";
import { BlockFrame } from "./block-frame.tsx";
import { rendererOf } from "./registry.ts";
import { useShowRevealed } from "./reveal.ts";
import { SurfaceProvider, type SurfaceCtx, useEgg, useSurface } from "./runtime.ts";

function Block({ id }: { id: string }) {
  const s = useSurface();
  const c = s.components.get(id);
  // A child that has not arrived yet renders nothing, or what the surface holds its place with: components
  // may stream in one at a time.
  if (!c) return <>{s.placeholder?.(id) ?? null}</>;
  const Renderer = rendererOf(c.component);
  if (!Renderer) return null;
  return <BlockFrame c={c}><Renderer c={c} /></BlockFrame>;
}

/** Brings the place search asked for into view, once it is drawn. */
function Shown() { useShowRevealed(); return null; }

type Props = {
  /** The page being shown, or null for a stage card. */
  page: Page | null;
  components: Component[];
  data: Page["data"];
  address: string;
  record?: EggRecord | null;
  collection?: Collection | null;
  editable?: boolean;
  /** Drawn in the place of a block that is named but not written yet. */
  placeholder?: (id: string) => ReactNode;
  children?: ReactNode;
  /** For components that are not a page's: where an edit goes. A delivered record saves into its body. */
  onChange?: (components: Component[], reason: string) => void;
  deck?: SurfaceCtx["deck"];
  flow?: boolean;
};

export function Surface({ page, components, data, address, record = null, collection = null, editable = false, placeholder, onChange, deck, flow }: Props) {
  const rt = useEgg();
  const values = rt.useData(data);
  const map = useMemo(() => new Map(components.map((c) => [c.id, c])), [components]);
  const scope = useId();
  const save = (next: Component[], reason: string, extra: { path: string; content: string | null }[] = [], moreData?: Page["data"]) => {
    if (!page) { onChange?.(next, reason); return; }
    const nextPage: Page = { ...page, data: { ...page.data, ...(moreData ?? {}) }, components: next };
    void rt.edit([...extra, { path: `pages/${page.id}.json`, content: serialise(nextPage) }], reason).catch((e: Error) => rt.toast(e.message.split("\n")[0]!.replace(/^\S+ \[[^\]]+\] /, "")));
  };
  const ctx: SurfaceCtx = {
    page, address, record, collection, editable: editable && (!!page || !!onChange), components: map,
    model: { data: values, record: record?.data ?? {} },
    patch: (id, props, reason = "Edit") => save(components.map((c) => (c.id === id ? ({ ...c, ...props } as Component) : c)), reason),
    restructure: save,
    render: (id) => <Block key={id} id={id} />,
    placeholder,
    deck,
    flow,
    scope,
  };
  return <SurfaceProvider value={ctx}><Shown /><Block id="root" /></SurfaceProvider>;
}

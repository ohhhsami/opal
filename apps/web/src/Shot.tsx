// One page alone, at the size of a panel, for a picture of it: the polish pass opens `?shot=<page id>` in headless
// Chrome to see the page as the owner does (plan/42-polish.md). Nothing in it can be pressed or counted as use, and
// no room, voice or hands start. `?w=` and `?h=` set the panel size. When it is drawn, `data-shot="ready"` says so.
import { useEffect } from "react";
import { EggProvider } from "./runtime.tsx";
import { useStore } from "./state.ts";
import { PagePanel } from "./views/panels.tsx";

const params = () => new URLSearchParams(location.search);
/** The page a picture is wanted of, if this load is for one. */
export const shotOf = (): string | null => params().get("shot");

const size = (key: string, lo: number, hi: number, fallback: number) => {
  const n = Number(params().get(key));
  return Number.isFinite(n) && n > 0 ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback;
};

export function Shot({ id, dark }: { id: string; dark: boolean }) {
  const page = useStore((s) => s.definition.pages[id]);
  const width = size("w", 400, 1600, 960), height = size("h", 300, 1200, 820);
  // Blocks fill in a frame or two after the records arrive: the picture waits for that.
  useEffect(() => {
    const t = setTimeout(() => { document.documentElement.dataset.shot = page ? "ready" : "missing"; }, 600);
    return () => clearTimeout(t);
  }, [page]);
  if (!page) return <div className="app-blank" />;
  return (
    <EggProvider dark={dark} quiet>
      <div className="egg-room shot" data-path="flat">
        <div className="shot-panel" style={{ width, height }}><PagePanel page={page} live={false} /></div>
      </div>
    </EggProvider>
  );
}

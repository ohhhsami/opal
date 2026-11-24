import { ICON_PATHS } from "./icon-paths.ts";

/** An icon by name from the fixed set. `filled` draws the solid form, for a state that is on. Unknown names draw nothing. */
export function Icon({ name, size = 16, filled = false, className }: { name: string | undefined; size?: number; filled?: boolean; className?: string }) {
  const art = name ? ICON_PATHS[name] : undefined;
  if (!art) return null;
  const [grid, regular, solid] = art;
  return <svg className={className} width={size} height={size} viewBox={`0 0 ${grid} ${grid}`} fill="currentColor" aria-hidden dangerouslySetInnerHTML={{ __html: filled ? solid : regular }} />;
}

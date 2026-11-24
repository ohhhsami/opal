import { ICON_PATHS } from "./icon-paths.ts";

/** An icon by name from the fixed set. Unknown names draw nothing. */
export function Icon({ name, size = 16, className }: { name: string | undefined; size?: number; className?: string }) {
  const paths = name ? ICON_PATHS[name] : undefined;
  if (!paths) return null;
  return <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden dangerouslySetInnerHTML={{ __html: paths }} />;
}

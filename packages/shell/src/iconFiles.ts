/** The whole outline set (lucide), one file per icon. Kept in its own chunk: the list is long. */
const files = import.meta.glob<string>("../node_modules/lucide-static/icons/*.svg", { query: "?raw", import: "default" });

export function loadFile(name: string): Promise<string | null> {
  const load = files[`../node_modules/lucide-static/icons/${name}.svg`];
  return load ? load().catch(() => null) : Promise.resolve(null);
}

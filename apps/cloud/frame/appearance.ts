// A direct visit follows the device. In Opal the home window sends its resolved setting.
const system = matchMedia("(prefers-color-scheme: dark)");
const initial = document.documentElement.dataset.eggMode;
let owner = parent !== window && (initial === "dark" || initial === "light") ? initial === "dark" : undefined;
const listeners = new Set<(dark: boolean) => void>();
export const isDark = (): boolean => owner ?? system.matches;

function apply(): void {
  const dark = isDark();
  const root = document.documentElement;
  const mode = dark ? "dark" : "light";
  if (root.dataset.eggMode === mode) return;
  root.dataset.eggMode = mode;
  for (const listener of listeners) listener(dark);
}

apply();
system.addEventListener("change", apply);
if (parent !== window) {
  addEventListener("message", (event) => {
    if (event.source !== parent || event.data?.type !== "egg:appearance") return;
    const mode = event.data.mode;
    if (mode !== "dark" && mode !== "light") return;
    owner = mode === "dark";
    apply();
  });
}

export function watchAppearance(listener: (dark: boolean) => void): () => void {
  listeners.add(listener);
  listener(isDark());
  return () => { listeners.delete(listener); };
}

// In Opal the iframe supplies the resolved colour scheme. A direct visit follows the device.
export const appearance = matchMedia("(prefers-color-scheme: dark)");

export function watchAppearance(apply: (dark: boolean) => void): () => void {
  const update = () => apply(appearance.matches);
  update();
  appearance.addEventListener("change", update);
  return () => appearance.removeEventListener("change", update);
}

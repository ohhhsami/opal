// The light in the room. A white studio is only alive if light moves through it, so behind everything there is
// a slow field of light: white, with colour pooling softly where it falls off, and a fine grain like paper.
// It is a shader (Paper Shaders), not a picture, and it takes its colours from the egg's accent.
import { MeshGradient } from "@paper-design/shaders-react";
import { useMemo, useSyncExternalStore } from "react";
import { lightPalette } from "./studio-colours.ts";
import "./backdrop.css";

export { glowPalette, lightPalette } from "./studio-colours.ts";

const motionQuery = "(prefers-reduced-motion: reduce)";
function watchMotion(update: () => void) {
  const media = matchMedia(motionQuery);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
const reducedMotion = () => matchMedia(motionQuery).matches;

export function Backdrop({ accent, dark, still }: { accent: string; dark: boolean; still?: boolean }) {
  const colors = useMemo(() => lightPalette(accent, dark), [accent, dark]);
  const reduced = useSyncExternalStore(watchMotion, reducedMotion);
  return (
    <div className="backdrop" aria-hidden>
      <MeshGradient className="backdrop-light" colors={colors} distortion={0.72} swirl={0.18} speed={still || reduced ? 0 : 0.22} grainMixer={dark ? 0.62 : 0.38} grainOverlay={0} />
      <div className="backdrop-grain" />
    </div>
  );
}

// The light in the room. A white studio is only alive if light moves through it, so behind everything there is
// a slow field of light: white, with colour pooling softly where it falls off, and a fine grain like paper.
// It is a shader (Paper Shaders), not a picture, and it takes its colours from the egg's accent.
import { MeshGradient } from "@paper-design/shaders-react";
import { useMemo, useSyncExternalStore } from "react";
import "./backdrop.css";

const motionQuery = "(prefers-reduced-motion: reduce)";
function watchMotion(update: () => void) {
  const media = matchMedia(motionQuery);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}
const reducedMotion = () => matchMedia(motionQuery).matches;

/** A colour maker around an accent's hue. Hex, because that is what the shader library reads. */
function around(accent: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent);
  const [r, g, b] = m ? [m[1]!, m[2]!, m[3]!].map((x) => parseInt(x, 16) / 255) : [0.3, 0.4, 0.9];
  const max = Math.max(r!, g!, b!), min = Math.min(r!, g!, b!);
  const d = max - min;
  const h = d === 0 ? 250 : max === r ? ((g! - b!) / d) * 60 : max === g ? ((b! - r!) / d + 2) * 60 : ((r! - g!) / d + 4) * 60;
  const grey = d < 0.06;
  return (turn: number, sat: number, light: number) => {
    const hh = (((h + turn) % 360 + 360) % 360) / 360, ss = grey ? 0 : sat / 100, ll = light / 100;
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss, pp = 2 * ll - q;
    const ch = (t: number) => { t = (t + 1) % 1; const v = t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; return Math.round(v * 255).toString(16).padStart(2, "0"); };
    return `#${ch(hh + 1 / 3)}${ch(hh)}${ch(hh - 1 / 3)}`;
  };
}

/** The room's light around an accent hue: by day white with pastel pools, by night deep ink with slow glows. */
export function lightPalette(accent: string, dark: boolean): string[] {
  const c = around(accent);
  return dark
    ? [c(20, 45, 5), c(20, 45, 5), c(20, 50, 7), c(0, 80, 22), c(42, 75, 18), c(-48, 75, 14)]
    : ["#ffffff", "#ffffff", "#ffffff", c(0, 100, 93), c(38, 100, 94), c(-165, 100, 93), c(75, 100, 95)];
}

/** The vivid run of colour for a glow: the accent and its neighbours. */
export function glowPalette(accent: string, turn = 0): string[] {
  const c = around(accent);
  return [c(turn, 95, 62), c(turn + 45, 95, 68), c(turn - 40, 95, 64), c(turn + 90, 95, 72)];
}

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

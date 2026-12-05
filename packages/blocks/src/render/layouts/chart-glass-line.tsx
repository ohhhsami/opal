import { useGlassMaterial } from "./glass-material.ts";

const beadArtwork = new URL("../../assets/beads/glass-1.webp", import.meta.url).href;

export function GlassLineDefs({ id }: { id: string }) {
  const maps = useGlassMaterial();
  return <defs>
    {/* Use the viewport so a level series or a horizontal step still has a paintable stroke. */}
    <linearGradient id={id + "-stroke"} gradientUnits="userSpaceOnUse" x1="6%" x2="100%" y1="0" y2="0">
      <stop stopColor="var(--egg-glass-iris)" />
      <stop offset=".27" stopColor="var(--egg-glass-thread)" />
      <stop offset=".49" stopColor="var(--egg-glass-aqua)" />
      <stop offset=".69" stopColor="var(--egg-glass-thread)" />
      <stop offset=".88" stopColor="var(--egg-glass-orchid)" />
      <stop offset="1" stopColor="var(--egg-glass-iris)" />
    </linearGradient>
    <pattern id={id + "-pearl"} width="1" height="1" viewBox="0 0 1 1">
      <g style={{ isolation: "isolate" }}>
        <rect width="1" height="1" fill="var(--egg-glass-thread)" />
        <image width="1" height="1" href={maps?.sphere ?? beadArtwork} style={{ mixBlendMode: "luminosity" }} />
      </g>
    </pattern>
  </defs>;
}

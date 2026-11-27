// The art of a slide: a living shader from a fixed set, in the slide's tone, with an icon over it, or a picture.
// A hatchling picks a kind by name; it never writes a shader. Only a visual near the screen holds a WebGL context.
import { DotOrbit, GodRays, GrainGradient, MeshGradient, Metaballs, NeuroNoise, SmokeRing, Swirl, Voronoi, Warp, Waves } from "@paper-design/shaders-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "../core/icon.tsx";
import { useEgg } from "../core/runtime.ts";

export const TONES = ["green", "amber", "red", "blue", "violet"] as const;
export type Tone = (typeof TONES)[number];
export const VISUALS = ["mesh", "grain", "orbit", "metaballs", "warp", "swirl", "smoke", "rays", "cells", "neuro", "waves"] as const;
export type VisualKind = (typeof VISUALS)[number];

/** Each tone as light: a pale ground, two bright notes and a deep one. No grey anywhere. */
const PALETTE: Record<Tone, [string, string, string, string]> = {
  green: ["#ecfbf3", "#6ee7b7", "#22c55e", "#0e9f6e"],
  amber: ["#fff7e6", "#fcd34d", "#fb923c", "#f97316"],
  red: ["#fff0f1", "#fda4af", "#fb7185", "#e11d48"],
  blue: ["#eef4ff", "#93c5fd", "#60a5fa", "#4f46e5"],
  violet: ["#f6f0ff", "#c4b5fd", "#a78bfa", "#7c3aed"],
};

/** Mounts only while on or beside the screen, so a long deck never runs out of WebGL contexts. */
function useNear(): [React.RefObject<HTMLDivElement | null>, boolean] {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Inside a deck the scroller clips, so it is the root: the next and the last page are near too.
    const root = el.closest<HTMLElement>(".egg-deck-scroll");
    const io = new IntersectionObserver(([e]) => setNear(!!e?.isIntersecting), { root, rootMargin: "100% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, near];
}

function Shader({ kind, tone }: { kind: VisualKind; tone: Tone }) {
  const [ground, light, mid, deep] = PALETTE[tone];
  const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Started mid-flow, so a visual arrives already moving and spread out, never as a blank first frame.
  const common = { className: "egg-visual-shader", speed: still ? 0 : 0.35, frame: 24_000 };
  switch (kind) {
    case "grain": return <GrainGradient {...common} colorBack={ground} colors={[light, mid, deep]} softness={0.7} intensity={0.25} noise={0.2} shape="blob" />;
    case "orbit": return <DotOrbit {...common} colorBack={ground} colors={[light, mid, deep]} size={0.6} sizeRange={0.4} spreading={0.6} />;
    case "metaballs": return <Metaballs {...common} colorBack={ground} colors={[mid, deep, light, mid]} count={9} size={0.9} />;
    case "warp": return <Warp {...common} colors={[ground, light, mid, deep]} proportion={0.45} softness={1} distortion={0.25} swirl={0.8} />;
    case "swirl": return <Swirl {...common} colorBack={ground} colors={[light, mid, deep]} bandCount={4} twist={0.3} softness={0.6} />;
    case "smoke": return <SmokeRing {...common} colorBack={ground} colors={[light, mid, deep]} thickness={0.6} radius={0.3} />;
    case "rays": return <GodRays {...common} colorBack={ground} colorBloom={mid} colors={[light, mid, deep, light]} intensity={0.9} density={0.35} bloom={0.6} midIntensity={0.5} midSize={0.25} spotty={0.3} offsetY={-0.5} />;
    case "cells": return <Voronoi {...common} colors={[light, mid, deep]} colorGap={ground} colorGlow={light} gap={0.04} glow={0.6} distortion={0.3} />;
    case "neuro": return <NeuroNoise {...common} colorBack={ground} colorMid={mid} colorFront={light} brightness={0.1} contrast={0.4} />;
    case "waves": return <Waves {...common} colorBack={ground} colorFront={mid} frequency={0.5} amplitude={0.4} spacing={0.8} softness={0.5} />;
    default: return <MeshGradient {...common} colors={[ground, light, mid, deep]} distortion={0.8} swirl={0.3} grainMixer={0} grainOverlay={0} />;
  }
}

/** A picture kept in the egg, or at an https address. */
export function Picture({ src, alt }: { src: string; alt?: string }) {
  const rt = useEgg();
  const url = /^https:\/\//.test(src) ? src : rt.fileUrl(src);
  return <img className="egg-visual-image" src={url} alt={alt ?? ""} loading="lazy" decoding="async" />;
}

/** The art panel: a picture, or a shader with the icon set over it. */
export function Visual({ kind, tone, icon, image, children }: { kind?: VisualKind; tone: Tone; icon?: string; image?: string; children?: ReactNode }) {
  const [ref, near] = useNear();
  return (
    <div ref={ref} className="egg-visual" data-tone={tone}>
      {image ? <Picture src={image} /> : near && <Shader kind={kind ?? "mesh"} tone={tone} />}
      {icon && !image && <span className="egg-visual-icon"><Icon name={icon} size={56} /></span>}
      {children}
    </div>
  );
}

import { useId, type CSSProperties } from "react";

export function GlassKey({ tone, texture }: { tone: string; texture?: string }) {
  // Change the reflection with the glass colour, so its miniature uses the same cut.
  const cut = Array.from(tone).reduce((sum, c) => sum + c.charCodeAt(0), 0) % 3;
  return <span data-glass={texture ? "webgl" : undefined} data-cut={cut} aria-hidden="true" className="egg-bead" style={{ "--bead-tone": tone, "--bead-texture": texture && `url("${texture}")` } as CSSProperties}><i /></span>;
}

/** Each plot owns its SVG paints so several charts can use the same category on one page. */
export function useGlassPaint(tones: string[]) {
  const prefix = useId();
  const colours = [...new Set(tones)];
  const ids = new Map(colours.map((tone, i) => [tone, prefix + "-" + i]));
  const film = (tone: string) => `url(#${ids.get(tone)}-film)`;
  const bead = (tone: string) => `url(#${ids.get(tone)}-bead)`;
  const defs = <defs>{colours.map(tone => {
    const id = ids.get(tone);
    const tint = (percent: number) => `color-mix(in oklab, ${tone} ${percent}%, var(--egg-chart-paper))`;
    return <g key={tone}>
      <linearGradient id={id + "-film"} x1="0" y1="0" x2="1" y2=".35">
        <stop stopColor={tint(48)} /><stop offset=".16" stopColor={tint(82)} />
        <stop offset=".56" stopColor={tone} /><stop offset=".87" stopColor={tint(77)} />
        <stop offset="1" stopColor={tint(48)} />
      </linearGradient>
      <radialGradient id={id + "-bead"} cx=".46" cy=".49" r=".58" fx=".29" fy=".23">
        <stop stopColor={tint(12)} /><stop offset=".22" stopColor={tint(60)} /><stop offset=".63" stopColor={tone} />
        <stop offset=".84" stopColor={tint(78)} /><stop offset=".94" stopColor={tint(40)} /><stop offset="1" stopColor={tone} />
      </radialGradient>
    </g>;
  })}</defs>;
  return { defs, film, bead };
}

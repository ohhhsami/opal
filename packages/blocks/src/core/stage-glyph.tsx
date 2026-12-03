// The maturity marker: a stage glyph, plus a dot when there is a new suggestion. It never shows a number.
// The glyph is an orb growing: a small orb, a big one, two orbiting each other, a big one with orbs around it,
// then a network.
import type { Stage } from "@egg/schema";
import type { ReactNode } from "react";

/** A small orb that goes round: filled, so it reads at 16px. */
const moon = (x: number, y: number, r = 1.9) => <circle key={`${x},${y}`} cx={x} cy={y} r={r} fill="currentColor" stroke="none" />;
const at = (r: number, a: number): [number, number] => [12 + r * Math.cos((a * Math.PI) / 180), 12 + r * Math.sin((a * Math.PI) / 180)];
/** Part of an orbit round the centre, from one angle to another, drawn thin. */
const arc = (r: number, from: number, to: number) => {
  const [x1, y1] = at(r, from), [x2, y2] = at(r, to);
  return <path key={from} d={`M${x1.toFixed(2)} ${y1.toFixed(2)}A${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`} strokeWidth="1.1" opacity="0.6" />;
};

/** Two orbs on one orbit, opposite each other, the orbit broken where each sits. */
const PAIR = [-40, 140].map((a) => at(7.6, a));
/** The network: a hub, nodes of different sizes, and the links between them. */
const NODES: [number, number, number][] = [[4.6, 6.2, 2.1], [14.2, 3.4, 1.6], [20.4, 9.6, 2], [18.6, 19.2, 1.7], [9.2, 20.2, 2.1], [3.4, 14.6, 1.5]];
const LINKS: [number, number][] = [[-1, 0], [-1, 2], [-1, 3], [-1, 4], [0, 1], [1, 2], [2, 3], [4, 5], [5, 0]];
const node = (i: number): [number, number] => (i < 0 ? [12, 12] : [NODES[i]![0], NODES[i]![1]]);

const GLYPH: Record<Stage, ReactNode> = {
  egg: <circle cx="12" cy="12" r="4.2" />,
  hatched: <><circle cx="12" cy="12" r="8" /><path d="M7.6 10.2a4.8 4.8 0 0 1 3-3" /></>,
  fledgling: <>{arc(7.6, -8, 108)}{arc(7.6, 172, 288)}{PAIR.map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.1" />)}</>,
  flying: <><circle cx="12" cy="12" r="9.6" strokeWidth="1" opacity="0.45" /><circle cx="12" cy="12" r="4.8" />{[-62, 58, 172].map((a) => moon(...at(9.6, a), 2))}</>,
  soaring: <>
    {LINKS.map(([a, b]) => <line key={`${a}-${b}`} x1={node(a)[0]} y1={node(a)[1]} x2={node(b)[0]} y2={node(b)[1]} strokeWidth="1.1" opacity={a < 0 ? 1 : 0.55} />)}
    <circle cx="12" cy="12" r="3.4" fill="currentColor" />
    {NODES.map(([x, y, r]) => moon(x, y, r))}
  </>,
};

export function StageGlyph({ stage, dot, size = 16 }: { stage: Stage; dot?: boolean; size?: number }) {
  return (
    <span className="egg-stage" data-stage={stage}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden>{GLYPH[stage]}</svg>
      {dot && <span className="egg-stage-dot" />}
    </span>
  );
}

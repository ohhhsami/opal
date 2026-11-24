// The maturity marker: a stage glyph, plus a dot when there is a new suggestion. It never shows a number.
import type { Stage } from "@egg/schema";

const GLYPH: Record<Stage, string> = {
  egg: "M12 3c3.5 0 6.5 5 6.5 10a6.5 6.5 0 0 1-13 0C5.5 8 8.500 3 12 3Z",
  hatched: "M5.5 13.500 8 11l2 2.500 2-2.500 2 2.500 2-2.500 2.500 2.500A6.500 6.500 0 0 1 5.500 13.500ZM9.500 7.500a2.500 2.500 0 0 1 5 0",
  fledgling: "M7 16a5 5 0 0 1 9-3l3-1-2 3.500A5 5 0 0 1 7 16Zm5-9a2.200 2.200 0 1 1 0 4.400A2.200 2.200 0 0 1 12 7Z",
  flying: "M3 12c3-1 5-3 6-6 1 3 2 4 3 5 1-1 2-2 3-5 1 3 3 5 6 6-3 0-5 1-6 3l-3 4-3-4c-1-2-3-3-6-3Z",
  soaring: "M2 11c4-2 7-4 10-8 3 4 6 6 10 8-4 0-7 1-10 4-3-3-6-4-10-4Zm7 8 3-2 3 2-3 2-3-2Z",
};

export function StageGlyph({ stage, dot, size = 16 }: { stage: Stage; dot?: boolean; size?: number }) {
  return (
    <span className="egg-stage" data-stage={stage}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden><path d={GLYPH[stage]} /></svg>
      {dot && <span className="egg-stage-dot" />}
    </span>
  );
}

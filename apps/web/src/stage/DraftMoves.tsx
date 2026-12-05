import { type CreatureDraft as Draft, CREATURE_MOVES, type CreatureMove } from "@egg/schema";
import { type CreatureStage, type RoomActivity, ROOM_ACTIVITIES, FELT, mountCreatureStage, OUTLINE, prefersReducedMotion } from "@egg/shell";
import { useEffect, useRef, useState } from "react";

export function DraftMoves({ draft, dark, room }: { draft: Draft; dark: boolean; room: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<CreatureStage | null>(null);
  const [move, setMove] = useState<CreatureMove | null>(null);
  const [activity, setActivity] = useState<RoomActivity | null>(null);

  useEffect(() => {
    if (!canvas.current) return;
    const s = mountCreatureStage(canvas.current, { stage: 3, spin: 0.5, still: prefersReducedMotion() });
    stage.current = s;
    return () => { stage.current = null; s.dispose(); };
  }, []);
  useEffect(() => { stage.current?.setDark(dark); }, [dark]);
  // A draft written again arrives as the same id with a new document: it is made again in front of the owner.
  useEffect(() => { stage.current?.set(draft.doc, draft.doc.look.style === "outline" ? OUTLINE : FELT); }, [draft.doc]);

  useEffect(() => {
    setMove(null);
    setActivity(null);
    stage.current?.play(null);
  }, [room]);
  const play = (m: CreatureMove) => {
    const next = m === move ? null : m;
    setMove(next);
    stage.current?.play(next);
  };
  const previewRoom = (next: RoomActivity) => {
    if (next === activity) { setActivity(null); stage.current?.play(null); }
    else { setActivity(next); stage.current?.room(next); }
  };
  return <>
    <canvas ref={canvas} className="creature-draft-stage" />
    <div className="link-chips creature-draft-moves" role="group" aria-label={room ? "Room activities" : "Moves"}>
      {room ? (Object.keys(ROOM_ACTIVITIES) as RoomActivity[]).map(a =>
        <button type="button" key={a} className="chip" aria-pressed={activity === a} onClick={() => previewRoom(a)}>{a}</button>
      ) : CREATURE_MOVES.filter(m => m !== "stand").map(m =>
        <button type="button" key={m} className="chip" aria-pressed={m === move} onClick={() => play(m)}>{m[0]!.toUpperCase() + m.slice(1)}</button>
      )}
    </div>
  </>;
}

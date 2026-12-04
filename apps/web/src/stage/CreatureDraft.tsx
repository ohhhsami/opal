// The turntable (plan/37-creatures.md, Making one): what a hatchling has just written, turning, with its moves as
// chips. Drag turns it. Keep makes it the hatchling's body, or the owner's figure in the world; until then nothing
// is anyone's. Asking for a change in the thread makes it again here. A hatchling's body shows its voice too.
import { Icon, useEgg } from "@egg/blocks";
import { CREATURE_MOVES, type CreatureDraft as Draft, type CreatureMove } from "@egg/schema";
import { type CreatureStage, drawCreatureThumbnail, FELT, mountCreatureStage, OUTLINE, prefersReducedMotion } from "@egg/shell";
import { useEffect, useRef, useState } from "react";
import { del, post } from "../api.ts";
import "../creatures.css";
import { toast, useStore } from "../state.ts";
import { nameOf } from "./floor.ts";
import { VoiceChooser } from "../views/VoicePicker.tsx";

export function CreatureDrafts() {
  const drafts = useStore((s) => s.creatureDrafts);
  const draft = drafts[drafts.length - 1];
  return draft ? <Turntable key={draft.id} draft={draft} /> : null;
}

function Turntable({ draft }: { draft: Draft }) {
  const { dark } = useEgg();
  const definition = useStore((s) => s.definition);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<CreatureStage | null>(null);
  const [move, setMove] = useState<CreatureMove | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!canvas.current) return;
    const s = mountCreatureStage(canvas.current, { stage: 3, spin: 0.5, still: prefersReducedMotion() });
    stage.current = s;
    return () => { stage.current = null; s.dispose(); };
  }, []);
  useEffect(() => { stage.current?.setDark(dark); }, [dark]);
  // A draft written again arrives as the same id with a new document: it is made again in front of the owner.
  useEffect(() => { stage.current?.set(draft.doc, draft.doc.look.style === "outline" ? OUTLINE : FELT); }, [draft.doc]);

  const play = (m: CreatureMove) => { const next = m === move ? null : m; setMove(next); stage.current?.play(next); };
  const keep = async () => {
    setBusy(true);
    try {
      const thumbnail = await drawCreatureThumbnail(draft.doc, draft.for === "me" ? OUTLINE : undefined).catch(() => undefined);
      await post(`/api/creatures/drafts/${draft.id}/keep`, { thumbnail, at: draft.at });
      toast("Kept");
    } catch (e) { toast((e as Error).message); setBusy(false); }
  };
  const whose = draft.for === "me" ? "You" : draft.hatchling ? nameOf(definition, draft.hatchling) : "";
  return (
    <aside className="creature-draft" aria-label="New creature">
      <div className="creature-draft-head">
        <span className="creature-draft-name">{draft.doc.name || "New creature"}</span>
        {whose && <span className="egg-ink-3">{whose}</span>}
        <button type="button" className="chip" aria-label="Not this one" title="Not this one" onClick={() => void del(`/api/creatures/drafts/${draft.id}`).catch(() => undefined)}><Icon name="x" size={14} /></button>
      </div>
      <canvas ref={canvas} className="creature-draft-stage" />
      <div className="link-chips creature-draft-moves" role="group" aria-label="Moves">
        {CREATURE_MOVES.filter((m) => m !== "stand").map((m) => <button type="button" key={m} className="chip" aria-pressed={m === move} onClick={() => play(m)}>{m[0]!.toUpperCase() + m.slice(1)}</button>)}
      </div>
      {draft.for === "hatchling" && draft.hatchling && definition.hatchlings[draft.hatchling] && <div className="creature-draft-voice"><span className="egg-ink-3">Voice</span><VoiceChooser id={draft.hatchling} /></div>}
      <button type="button" className="egg-button sheet-cta" disabled={busy} onClick={() => void keep()}><Icon name="check" size={15} />Keep</button>
    </aside>
  );
}

// Making a creature: one field, what it should be, and optionally something to go by: the creature it is now, or
// a 3D file dropped in. The hatchling answers with ideas first (plan/37-creatures.md, Making one).
import { Icon } from "@egg/blocks";
import type { CreatureRef } from "@egg/schema";
import { REFERENCE_FILES } from "@egg/shell";
import { useRef, useState } from "react";
import { openTalk, toast } from "../state.ts";
import { askForCreature, type GoBy } from "./creature-make.ts";

export function CreatureMake({ whose, now, done, back }: { whose: { id: string; name: string }; now: CreatureRef; done: () => void; back: () => void }) {
  const [what, setWhat] = useState("");
  const [goBy, setGoBy] = useState<GoBy>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const take = (f: File | undefined) => {
    if (!f) return;
    if (!REFERENCE_FILES.some((x) => f.name.toLowerCase().endsWith(x))) return toast(`A 3D file: ${REFERENCE_FILES.join(" ")}`);
    setGoBy({ file: f });
  };
  const ask = async () => {
    setBusy(true);
    // Its conversation opens: the ideas come there, and the owner picks or says more there.
    try { const talk = await askForCreature(whose, what, goBy); done(); openTalk(talk); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  const byNow = !!goBy && "ref" in goBy;
  return (
    <form className="pet-make" data-over={over || undefined} onSubmit={(e) => { e.preventDefault(); void ask(); }}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }}>
      <div className="pet-make-head">
        <button type="button" className="chip" onClick={back} aria-label="Back"><Icon name="chevron-left" size={14} /></button>
        <span>New body for {whose.name}</span>
      </div>
      <textarea className="well" rows={2} autoFocus placeholder="What should it be" value={what} maxLength={600} onChange={(e) => setWhat(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(); } }} />
      <div className="link-chips" role="group" aria-label="Go by">
        <button type="button" className="chip" aria-pressed={byNow} onClick={() => setGoBy(byNow ? null : { ref: now, name: now })}><Icon name="copy" size={14} />Go by this one</button>
        <button type="button" className="chip" aria-pressed={!!goBy && "file" in goBy} onClick={() => (goBy && "file" in goBy ? setGoBy(null) : file.current?.click())}>
          <Icon name="upload" size={14} />{goBy && "file" in goBy ? goBy.file.name : "3D file"}
        </button>
        <input ref={file} type="file" hidden accept={REFERENCE_FILES.join(",")} onChange={(e) => { take(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <button type="submit" className="egg-button sheet-cta" disabled={busy}><Icon name="sparkles" size={15} />{busy ? "Asking" : "Make"}</button>
    </form>
  );
}

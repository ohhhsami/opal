// The turntable (plan/37-creatures.md, Making one): what a hatchling has just written, turning, with its moves as
// chips. Drag turns it. Keep makes it the hatchling's body, or the owner's figure in the world; until then nothing
// is anyone's. Asking for a change in the thread makes it again here. A hatchling's body shows its voice too.
import { Icon, useEgg } from "@egg/blocks";
import type { CreatureDraft as Draft } from "@egg/schema";
import { drawCreatureThumbnail, OUTLINE } from "@egg/shell";
import { useMemo, useState } from "react";
import { del, post } from "../api.ts";
import "../creatures.css";
import { toast, useStore } from "../state.ts";
import { nameOf } from "./floor.ts";
import { VoiceChooser } from "../views/VoicePicker.tsx";
import { glowPalette } from "../views/Backdrop.tsx";
import { DraftMoves } from "./DraftMoves.tsx";
import { DraftPortrait } from "./DraftPortrait.tsx";

const HELPER_VIEWS = ["Body", "Room", "Wisp", "PNG"] as const;
const FIGURE_VIEWS = ["Body", "PNG"] as const;

export function CreatureDrafts({ accent }: { accent: string }) {
  const drafts = useStore((s) => s.creatureDrafts);
  const draft = drafts[drafts.length - 1];
  return draft ? <Turntable key={draft.id} draft={draft} accent={accent} /> : null;
}

function Turntable({ draft, accent }: { draft: Draft; accent: string }) {
  const { dark } = useEgg();
  const definition = useStore((s) => s.definition);
  const helpers = Object.keys(definition.hatchlings).filter(id => id !== "h_first");
  const hue = Math.min(helpers.indexOf(draft.hatchling ?? "") + 1, 3) * 70;
  const colours = useMemo(() => glowPalette(accent, hue), [accent, hue]);
  const [view, setView] = useState<(typeof HELPER_VIEWS)[number]>("Body");
  const [busy, setBusy] = useState(false);
  const thumbnail = useMemo(() => {
    let picture: Promise<string> | undefined;
    return () => picture ??= drawCreatureThumbnail(draft.doc, draft.for === "me" ? OUTLINE : undefined)
      .catch(error => { picture = undefined; throw error; });
  }, [draft.doc, draft.for]);
  const keep = async () => {
    setBusy(true);
    try {
      const png = await thumbnail();
      await post(`/api/creatures/drafts/${draft.id}/keep`, { thumbnail: png, at: draft.at });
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
      <div className="seg draft-views" role="group" aria-label="Creature preview">
        {(draft.for === "me" ? FIGURE_VIEWS : HELPER_VIEWS).map(v => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{v}</button>)}
      </div>
      {view === "Body" || view === "Room"
        ? <DraftMoves draft={draft} dark={dark} room={view === "Room"} />
        : <DraftPortrait key={draft.at + view} view={view} doc={draft.doc} dark={dark} colours={colours} thumbnail={thumbnail} />}
      {draft.for === "hatchling" && draft.hatchling && definition.hatchlings[draft.hatchling] && <div className="creature-draft-voice"><span className="egg-ink-3">Voice</span><VoiceChooser id={draft.hatchling} /></div>}
      <button type="button" className="egg-button sheet-cta" disabled={busy} onClick={() => void keep()}><Icon name="check" size={15} />Keep</button>
    </aside>
  );
}

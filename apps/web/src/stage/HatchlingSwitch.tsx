// The blob resting by the line is the hatchling you are talking to. Pressing it lists every hatchling, and
// picking one opens its conversation. Each one's glyph opens how it has grown.
import { Icon, StageGlyph } from "@egg/blocks";
import { creaturePortrait, type Species } from "@egg/shell";
import { useEffect, useRef, useState } from "react";
import { speciesOf } from "../species.ts";
import { go, talkTo, useStore } from "../state.ts";

const KIND: Record<string, string> = { first: "Hatchling", keeper: "Keeper", tidier: "Tidier", analyst: "Analyst", reviewer: "Reviewer", grounder: "Grounder", researcher: "Researcher" };
const BUSY = ["queued", "running", "checking", "waiting"];

function Face({ species }: { species: Species }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => { let live = true; void creaturePortrait(species).then((u) => live && setUrl(u)).catch(() => undefined); return () => { live = false; }; }, [species]);
  return <span className="switch-face">{url && <img src={url} alt="" />}</span>;
}

export function HatchlingSwitch() {
  const definition = useStore((s) => s.definition);
  const growth = useStore((s) => s.growth);
  const running = useStore((s) => s.running);
  const nav = useStore((s) => s.nav);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const now = nav.to && definition.hatchlings[nav.to] ? nav.to : "h_first";
  const all = Object.values(definition.hatchlings).sort((a, b) => (a.kind === "first" ? -1 : b.kind === "first" ? 1 : 0));
  const pick = (id: string) => { pop.current?.hidePopover(); talkTo(id); };
  const grown = (id: string) => { pop.current?.hidePopover(); go({ overlay: "growth", subject: id }); };
  return (
    <>
      <button type="button" className="blob-switch" popoverTarget="hatchling-switch" aria-expanded={open} aria-label="Hatchlings" />
      <div ref={pop} id="hatchling-switch" popover="auto" className="switch-pop" onToggle={(e) => setOpen((e as unknown as ToggleEvent).newState === "open")}>
        {open && all.map((h) => (
          <div key={h.id} className="switch-row" aria-current={h.id === now || undefined} data-busy={BUSY.includes(running[h.id] ?? "") || undefined}>
            <button type="button" className="switch-pick" onClick={() => pick(h.id)}>
              <Face species={speciesOf(definition, h.id) as Species} /><span>{h.name ?? KIND[h.kind] ?? "Hatchling"}</span>
              {h.id === now && <Icon name="check" size={14} />}
            </button>
            <button type="button" className="egg-icon-button" aria-label="Growth" onClick={() => grown(h.id)}><StageGlyph stage={growth[h.id]?.stage ?? "egg"} size={16} dot={growth[h.id]?.fresh} /></button>
          </div>
        ))}
      </div>
    </>
  );
}

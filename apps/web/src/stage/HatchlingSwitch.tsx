// The blob resting by the line is the hatchling you are talking to. Pressing it lists every hatchling, and
// picking one opens its conversation. Each one's glyph opens how it has grown. A hatchling that has something for
// you while another has the floor waits as a face above the blob: pressing it, or saying its name, turns to it.
import { Icon, StageGlyph } from "@egg/blocks";
import { useRef, useState } from "react";
import { go, talkTo, useStore } from "../state.ts";
import { Face, hatchlingName } from "./Face.tsx";

const BUSY = ["queued", "running", "checking", "waiting", "paused"];
/** How many waiting faces show (E18). */
const FACES = 3;

export function HatchlingSwitch() {
  const definition = useStore((s) => s.definition);
  const growth = useStore((s) => s.growth);
  const running = useStore((s) => s.running);
  const nav = useStore((s) => s.nav);
  const raised = useStore((s) => s.raised);
  const waiting = Object.keys(raised).filter((id) => definition.hatchlings[id]).sort((a, b) => raised[a]!.at - raised[b]!.at);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const now = nav.talk ? null : nav.to && definition.hatchlings[nav.to] ? nav.to : "h_first";
  const all = Object.values(definition.hatchlings).sort((a, b) => (a.kind === "first" ? -1 : b.kind === "first" ? 1 : 0));
  const pick = (id: string) => { pop.current?.hidePopover(); talkTo(id); };
  const grown = (id: string) => { pop.current?.hidePopover(); go({ overlay: "growth", subject: id }); };
  return (
    <>
      <button type="button" className="blob-switch" popoverTarget="hatchling-switch" aria-expanded={open} aria-label="Hatchlings" data-tip={hatchlingName(definition, now ?? "h_first")} />
      {waiting.length > 0 && <div className="raised">{waiting.slice(0, FACES).map((id) => (
        <button key={id} type="button" className="raised-face" aria-label={`Turn to ${hatchlingName(definition, id)}`} data-tip={hatchlingName(definition, id)} onClick={() => talkTo(id)}><Face id={id} size={26} /></button>
      ))}</div>}
      <div ref={pop} id="hatchling-switch" popover="auto" className="switch-pop" onToggle={(e) => setOpen((e as unknown as ToggleEvent).newState === "open")}>
        {open && all.map((h) => (
          <div key={h.id} className="switch-row" aria-current={h.id === now || undefined} data-busy={BUSY.includes(running[h.id] ?? "") || undefined} data-raised={!!raised[h.id] || undefined}>
            <button type="button" className="switch-pick" onClick={() => pick(h.id)}>
              <Face id={h.id} /><span>{hatchlingName(definition, h.id)}</span>
              {h.id === now && <Icon name="check" size={14} />}
            </button>
            <button type="button" className="egg-icon-button" aria-label="Growth" onClick={() => grown(h.id)}><StageGlyph stage={growth[h.id]?.stage ?? "egg"} size={16} dot={growth[h.id]?.fresh} /></button>
          </div>
        ))}
      </div>
    </>
  );
}

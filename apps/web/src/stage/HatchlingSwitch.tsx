// The blob resting by the line is the hatchling you are talking to. Pressing it lists every hatchling, and
// picking one opens its conversation. Each one's glyph opens how it has grown, and the last button its sheet. A hatchling that has something for
// you while another has the floor waits as its own creature beside the blob (wisp/Wisps.tsx), and has a dot here.
import { Icon, StageGlyph } from "@egg/blocks";
import { useRef, useState } from "react";
import { go, talkTo, useStore } from "../state.ts";
import { Face, hatchlingName } from "./Face.tsx";

const BUSY = ["queued", "running", "checking", "waiting", "paused"];

export function HatchlingSwitch() {
  const definition = useStore((s) => s.definition);
  const growth = useStore((s) => s.growth);
  const running = useStore((s) => s.running);
  const nav = useStore((s) => s.nav);
  const raised = useStore((s) => s.raised);
  const pop = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const now = nav.talk ? null : nav.to && definition.hatchlings[nav.to] ? nav.to : "h_first";
  const all = Object.values(definition.hatchlings).sort((a, b) => (a.kind === "first" ? -1 : b.kind === "first" ? 1 : 0));
  const pick = (id: string) => { pop.current?.hidePopover(); talkTo(id); };
  const grown = (id: string) => { pop.current?.hidePopover(); go({ overlay: "growth", subject: id }); };
  const details = (id: string) => { pop.current?.hidePopover(); go({ overlay: "hatchling", subject: id }); };
  return (
    <>
      <button type="button" className="blob-switch" popoverTarget="hatchling-switch" aria-expanded={open} aria-label="Hatchlings" data-tip={hatchlingName(definition, now ?? "h_first")} />
      <div ref={pop} id="hatchling-switch" popover="auto" className="switch-pop" onToggle={(e) => setOpen((e as unknown as ToggleEvent).newState === "open")}>
        {open && all.map((h) => (
          <div key={h.id} className="switch-row" aria-current={h.id === now || undefined} data-busy={BUSY.includes(running[h.id] ?? "") || undefined} data-raised={!!raised[h.id] || undefined}>
            <button type="button" className="switch-pick" onClick={() => pick(h.id)}>
              <Face id={h.id} /><span>{hatchlingName(definition, h.id)}</span>
              {h.id === now && <Icon name="check" size={14} />}
            </button>
            <button type="button" className="egg-icon-button" aria-label="Growth" onClick={() => grown(h.id)}><StageGlyph stage={growth[h.id]?.stage ?? "egg"} size={16} dot={growth[h.id]?.fresh} /></button>
            <button type="button" className="egg-icon-button" aria-label="Details" onClick={() => details(h.id)}><Icon name="more-horizontal" size={16} /></button>
          </div>
        ))}
      </div>
    </>
  );
}

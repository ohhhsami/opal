// Which creature a hatchling is. Its picture opens a panel floating over the page (nothing below moves), with a dense
// grid of small pictures of the creatures themselves, one click to pick. Resting on one shows it large in the
// hatchling's picture. Past a couple of dozen species a filter appears. Escape or a click outside closes it.
// Kept in the hatchling's file, so the room, the cursor and every device agree.
import { useEgg } from "@egg/blocks";
import { HATCHLING_SPECIES } from "@egg/schema";
import { creaturePortrait, type Species } from "@egg/shell";
import { useEffect, useId, useRef, useState } from "react";
import { post } from "../api.ts";
import { speciesOf } from "../species.ts";
import { toast } from "../state.ts";

const ALL = HATCHLING_SPECIES as readonly Species[];
const FILTER_FROM = 24;
const label = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** A species' picture, once drawn. */
function usePortrait(s: Species): string | undefined {
  const [pic, setPic] = useState<{ s: Species; url: string }>();
  useEffect(() => { let live = true; void creaturePortrait(s).then((url) => live && setPic({ s, url })).catch(() => undefined); return () => { live = false; }; }, [s]);
  return pic?.s === s ? pic.url : undefined;
}

/** The hatchling's picture, and the floating choice of creature it opens. */
export function PetChooser({ id, size = "large" }: { id: string; size?: "large" | "small" }) {
  const rt = useEgg();
  const pop = useId().replace(/:/g, "");
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState<Species | null>(null);
  const shown = peek ?? speciesOf(rt.definition, id);
  const pic = usePortrait(shown);
  return (
    <>
      <button type="button" className="pet-face" data-size={size} popoverTarget={pop} aria-expanded={open} aria-label={`Creature: ${label(shown)}`} title="Change creature">
        {pic && <img src={pic} alt="" />}
      </button>
      <div ref={panel} id={pop} popover="auto" className="pet-pop" onToggle={(e) => { const o = (e as unknown as ToggleEvent).newState === "open"; setOpen(o); if (!o) setPeek(null); }}>
        {open && <PetPicker id={id} peek={setPeek} picked={() => panel.current?.hidePopover()} />}
      </div>
    </>
  );
}

function Choice({ s, now, pick, peek }: { s: Species; now: boolean; pick: (s: Species) => void; peek?: (s: Species | null) => void }) {
  const pic = usePortrait(s);
  return (
    <button type="button" className="pet-choice" aria-pressed={now} title={label(s)} aria-label={label(s)} onClick={() => pick(s)}
      onPointerEnter={() => peek?.(s)} onPointerLeave={() => peek?.(null)} onFocus={() => peek?.(s)} onBlur={() => peek?.(null)}>
      {pic && <img src={pic} alt="" />}
    </button>
  );
}

export function PetPicker({ id, picked, peek }: { id: string; picked?: () => void; peek?: (s: Species | null) => void }) {
  const rt = useEgg();
  const now = speciesOf(rt.definition, id);
  const [find, setFind] = useState("");
  const shown = find ? ALL.filter((s) => s.includes(find.trim().toLowerCase())) : ALL;
  const pick = (species: Species) => {
    if (species !== now) void post(`/api/hatchlings/${id}/species`, { species }).catch((e: Error) => toast(e.message));
    peek?.(null);
    picked?.();
  };
  return (
    <div className="pet-picker">
      {ALL.length > FILTER_FROM && <input className="well pet-find" placeholder="Find" value={find} autoFocus onChange={(e) => setFind(e.target.value)} />}
      <div className="pet-grid" role="group" aria-label="Creature">
        {shown.map((s) => <Choice key={s} s={s} now={s === now} pick={pick} peek={peek} />)}
      </div>
    </div>
  );
}

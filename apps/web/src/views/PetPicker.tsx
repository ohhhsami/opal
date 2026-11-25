// Which creature a hatchling is, chosen by the owner from pictures of the creatures themselves. Kept in the
// hatchling's file, so the room, the cursor and every device agree.
import { useEgg } from "@egg/blocks";
import { HATCHLING_SPECIES } from "@egg/schema";
import { creaturePortraits, type Species } from "@egg/shell";
import { useEffect, useState } from "react";
import { post } from "../api.ts";
import { speciesOf } from "../species.ts";
import { toast } from "../state.ts";

const label = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function usePortraits(): Partial<Record<Species, string>> {
  const [pics, setPics] = useState<Partial<Record<Species, string>>>({});
  useEffect(() => { void creaturePortraits().then(setPics).catch(() => undefined); }, []);
  return pics;
}

/** The hatchling's own picture, which opens the choice. */
export function PetFace({ id, open, onClick }: { id: string; open: boolean; onClick: () => void }) {
  const rt = useEgg();
  const pics = usePortraits();
  const now = speciesOf(rt.definition, id);
  return (
    <button type="button" className="pet-face" aria-expanded={open} aria-label={`Creature: ${label(now)}`} title="Change creature" onClick={onClick}>
      {pics[now] && <img src={pics[now]} alt="" />}
    </button>
  );
}

export function PetPicker({ id, picked }: { id: string; picked?: () => void }) {
  const rt = useEgg();
  const pics = usePortraits();
  const now = speciesOf(rt.definition, id);
  const pick = (species: string) => {
    if (species !== now) void post(`/api/hatchlings/${id}/species`, { species }).catch((e: Error) => toast(e.message));
    picked?.();
  };
  return (
    <div className="pet-grid" role="group" aria-label="Creature">
      {HATCHLING_SPECIES.map((s) => (
        <button type="button" key={s} className="pet-choice" aria-pressed={s === now} onClick={() => pick(s)}>
          <span className="pet-pic">{pics[s as Species] && <img src={pics[s as Species]} alt="" />}</span>
          <span>{label(s)}</span>
        </button>
      ))}
    </div>
  );
}

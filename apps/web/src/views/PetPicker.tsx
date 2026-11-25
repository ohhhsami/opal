// Which creature a hatchling is, chosen by the owner. Kept in the hatchling's file, so the room, the cursor and
// every device agree.
import { useEgg } from "@egg/blocks";
import { HATCHLING_SPECIES } from "@egg/schema";
import { post } from "../api.ts";
import { speciesOf } from "../species.ts";
import { toast } from "../state.ts";

const label = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function PetPicker({ id }: { id: string }) {
  const rt = useEgg();
  const now = speciesOf(rt.definition, id);
  const pick = (species: string) => { if (species !== now) void post(`/api/hatchlings/${id}/species`, { species }).catch((e: Error) => toast(e.message)); };
  return (
    <span className="seg pet-picker" role="group" aria-label="Creature">
      {HATCHLING_SPECIES.map((s) => <button type="button" key={s} aria-pressed={s === now} onClick={() => pick(s)}>{label(s)}</button>)}
    </span>
  );
}

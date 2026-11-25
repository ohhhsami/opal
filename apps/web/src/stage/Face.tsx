// A hatchling's face: the picture of its creature, small. Used wherever a hatchling has to be told apart at a glance.
import type { Definition } from "@egg/schema";
import { creaturePortrait, type Species } from "@egg/shell";
import { useEffect, useState } from "react";
import { speciesOf } from "../species.ts";
import { useStore } from "../state.ts";

const KIND: Record<string, string> = { first: "Hatchling", keeper: "Keeper", tidier: "Tidier", analyst: "Analyst", reviewer: "Reviewer", grounder: "Grounder", researcher: "Researcher" };

export const hatchlingName = (d: Definition, id: string): string => { const h = d.hatchlings[id]; return h ? h.name ?? KIND[h.kind] ?? "Hatchling" : "Hatchling"; };

export function Face({ id, size = 28 }: { id: string; size?: number }) {
  const species = useStore((s) => speciesOf(s.definition, id)) as Species;
  const [url, setUrl] = useState<string>();
  useEffect(() => { let live = true; void creaturePortrait(species).then((u) => live && setUrl(u)).catch(() => undefined); return () => { live = false; }; }, [species]);
  return <span className="hface" style={{ width: size, height: size }}>{url && <img src={url} alt="" />}</span>;
}

/** Several faces overlapping, for a conversation between hatchlings. */
export function Faces({ ids, size = 28 }: { ids: string[]; size?: number }) {
  return <span className="hfaces">{ids.slice(0, 3).map((id) => <Face key={id} id={id} size={size} />)}</span>;
}

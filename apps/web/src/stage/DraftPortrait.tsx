import type { CreatureDoc } from "@egg/schema";
import { useEffect, useState } from "react";
import { fittedDraft } from "../wisp/fitted.ts";
import type { WispPet } from "../wisp/pets.ts";
import { Wisp } from "../wisp/Wisp.tsx";

const home = () => ({ x: 0, y: 0 });
const rest = () => null;

export function DraftPortrait({ view, doc, dark, colours, thumbnail }: { view: "Wisp" | "PNG"; doc: CreatureDoc; dark: boolean; colours: string[]; thumbnail: () => Promise<string> }) {
  const [picture, setPicture] = useState<WispPet | string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    const pending = view === "Wisp" ? fittedDraft(doc) : thumbnail();
    pending.then(result => {
      if (live) { setPicture(result); setFailed(!result); }
    }, () => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [doc, thumbnail, view]);
  return <div className="creature-draft-stage draft-portrait" role="img" aria-label={doc.name + " " + view} aria-busy={!picture && !failed}>
    {typeof picture === "string" ? <img src={picture} width={128} height={128} alt="" />
      : picture ? <div className="draft-wisp"><Wisp shape="rest" goal={rest} home={home} colours={colours} dark={dark} pet={picture} /></div>
      : <span>{failed ? "Preview unavailable" : "Rendering…"}</span>}
  </div>;
}

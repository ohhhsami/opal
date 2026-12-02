// Which creature a hatchling is. Its picture opens a panel floating over the page (nothing below moves): the packs
// as tabs (Egg, which is the ten, the Monsters and the figures in one list, and Yours), a dense grid of the creatures' own pictures, one click to pick. Resting on one
// shows it large in the hatchling's picture. Yours also makes a new one, or takes one from a file. Under the grid,
// the creature picked can be saved, and a made one opened to others or removed (plan/37-creatures.md).
import { Icon, useEgg } from "@egg/blocks";
import { CREATURE_FILE, type CreatureRef } from "@egg/schema";
import { creatureGlb, creaturePortrait, creatureText, creaturesVersion, fileName, onCreatures, type PackName, packs, resolveCreature, saveFile } from "@egg/shell";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { del, post } from "../api.ts";
import { drawnAs, seedOf, speciesOf } from "../species.ts";
import "../creatures.css";
import { toast } from "../state.ts";
import { nameOf as hatchlingName } from "../stage/floor.ts";
import { CreatureMake } from "./CreatureMake.tsx";

const FILTER_FROM = 24;
const TABS: PackName[] = ["Egg", "Yours"];

/** A creature's picture, once drawn. */
function usePortrait(ref: CreatureRef): string | undefined {
  const made = useSyncExternalStore(onCreatures, creaturesVersion);
  const [pic, setPic] = useState<{ ref: CreatureRef; url: string }>();
  useEffect(() => { let live = true; void creaturePortrait(ref).then((url) => live && setPic({ ref, url })).catch(() => undefined); return () => { live = false; }; }, [ref, made]);
  return pic?.ref === ref ? pic.url : undefined;
}

/** The hatchling's picture, and the floating choice of creature it opens. */
export function PetChooser({ id, size = "large" }: { id: string; size?: "large" | "small" }) {
  const rt = useEgg();
  const pop = useId().replace(/:/g, "");
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState<CreatureRef | null>(null);
  const shown = peek ?? drawnAs(rt.definition, id);
  const pic = usePortrait(shown);
  const name = nameOf(shown);
  return (
    <>
      <button type="button" className="pet-face" data-size={size} popoverTarget={pop} aria-expanded={open} aria-label={`Creature: ${name}`} title="Change creature">
        {pic && <img src={pic} alt="" />}
      </button>
      <div ref={panel} id={pop} popover="auto" className="pet-pop" onToggle={(e) => { const o = (e as unknown as ToggleEvent).newState === "open"; setOpen(o); if (!o) setPeek(null); }}>
        {open && <PetPicker id={id} peek={setPeek} picked={() => panel.current?.hidePopover()} />}
      </div>
    </>
  );
}

function nameOf(ref: CreatureRef): string {
  for (const p of packs()) { const c = p.creatures.find((x) => x.ref === ref); if (c) return c.name; }
  return ref[0]!.toUpperCase() + ref.slice(1);
}

function Choice({ cref: r, name, now, pick, peek }: { cref: CreatureRef; name: string; now: boolean; pick: (r: CreatureRef) => void; peek?: (r: CreatureRef | null) => void }) {
  const pic = usePortrait(r);
  return (
    <button type="button" className="pet-choice" aria-pressed={now} title={name} aria-label={name} onClick={() => pick(r)}
      onPointerEnter={() => peek?.(r)} onPointerLeave={() => peek?.(null)} onFocus={() => peek?.(r)} onBlur={() => peek?.(null)}>
      {pic && <img src={pic} alt="" />}
    </button>
  );
}

export function PetPicker({ id, picked, peek }: { id: string; picked?: () => void; peek?: (r: CreatureRef | null) => void }) {
  const rt = useEgg();
  useSyncExternalStore(onCreatures, creaturesVersion);
  const now = speciesOf(rt.definition, id);
  const [tab, setTab] = useState<PackName>(() => resolveCreature(now, seedOf(rt.definition, id)).pack);
  const [making, setMaking] = useState(false);
  const [find, setFind] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const all = packs().find((p) => p.name === tab)?.creatures ?? [];
  const shown = find ? all.filter((c) => c.name.toLowerCase().includes(find.trim().toLowerCase())) : all;
  const pick = (species: CreatureRef) => {
    if (species !== now) void post(`/api/hatchlings/${id}/species`, { species }).catch((e: Error) => toast(e.message));
    peek?.(null);
    picked?.();
  };
  const fromFile = async (f: File) => {
    try {
      const doc = JSON.parse(await f.text()) as unknown;
      await post("/api/creatures", { doc, hatchling: id });
      picked?.();
    } catch (e) { toast((e as Error).message || "Not a creature file"); }
  };
  if (making) return <CreatureMake whose={{ id, name: hatchlingName(rt.definition, id) }} now={now} done={() => { setMaking(false); picked?.(); }} back={() => setMaking(false)} />;
  return (
    <div className="pet-picker">
      <div className="pet-head">
        <span className="seg" role="group" aria-label="Pack">
          {TABS.map((t) => <button type="button" key={t} aria-pressed={t === tab} onClick={() => { setTab(t); setFind(""); }}>{t}</button>)}
        </span>
        {all.length > FILTER_FROM && <input className="well pet-find" placeholder="Find" value={find} onChange={(e) => setFind(e.target.value)} />}
      </div>
      <div className="pet-grid" role="group" aria-label={tab}>
        {tab === "Yours" && (
          <>
            <button type="button" className="pet-choice pet-add" title="Make" aria-label="Make" onClick={() => setMaking(true)}><Icon name="sparkles" size={20} /></button>
            <button type="button" className="pet-choice pet-add" title="From file" aria-label="From file" onClick={() => file.current?.click()}><Icon name="upload" size={20} /></button>
            <input ref={file} type="file" hidden accept={`${CREATURE_FILE.ext},.json`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromFile(f); }} />
          </>
        )}
        {shown.map((c) => <Choice key={c.ref} cref={c.ref} name={c.name} now={c.ref === now} pick={pick} peek={peek} />)}
      </div>
      <Picked refNow={now} />
    </div>
  );
}

/** What can be done with the creature picked: save it, and for a made one, open it to others or remove it. */
function Picked({ refNow }: { refNow: CreatureRef }) {
  const resolved = resolveCreature(refNow);
  const [busy, setBusy] = useState(false);
  if (!resolved.known) return null;
  const doc = resolved.doc;
  const name = doc?.name || nameOf(refNow);
  const model = async () => {
    setBusy(true);
    try { saveFile(fileName(name, ".glb"), await creatureGlb(doc ?? refNow, { stage: 3 }), "model/gltf-binary"); } catch (e) { toast((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="pet-picked">
      <span className="pet-picked-name">{name}</span>
      <span className="link-chips">
        {doc && <button type="button" className="chip" onClick={() => saveFile(fileName(name), creatureText(doc), CREATURE_FILE.type)}><Icon name="arrow-down" size={14} />File</button>}
        <button type="button" className="chip" disabled={busy} onClick={() => void model()}><Icon name="arrow-down" size={14} />Model</button>
        {doc && <button type="button" className="chip" aria-pressed={doc.open} title="Others may take a copy" onClick={() => void post(`/api/creatures/${doc.id}/open`, { open: !doc.open }).catch((e: Error) => toast(e.message))}><Icon name={doc.open ? "globe" : "lock"} size={14} filled={doc.open} />{doc.open ? "Open" : "Closed"}</button>}
        {doc && <button type="button" className="chip" onClick={() => void del(`/api/creatures/${doc.id}`).catch((e: Error) => toast(e.message))}><Icon name="trash-2" size={14} />Remove</button>}
      </span>
    </div>
  );
}

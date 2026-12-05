// Which creature a hatchling is. Its portrait opens the body picker. Yours can also make or import a creature.
// Under the grid, the chosen creature can be saved, and a made one opened to others or removed (plan/37-creatures.md).
import { Icon, useEgg } from "@egg/blocks";
import { clampCreature, CREATURE_FILE, type CreatureRef } from "@egg/schema";
import { creatureGlb, creatureText, creaturesVersion, eggCreatureThumbnail, fileName, onCreatures, ownedCreature, type PackName, packs, resolveCreature, saveFile, watchPickerPortraits, withCreatureThumbnail } from "@egg/shell";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { del, post } from "../api.ts";
import { drawnAs, seedOf, speciesOf } from "../species.ts";
import "../creatures.css";
import { toast } from "../state.ts";
import { nameOf as hatchlingName } from "../stage/floor.ts";
import { CreatureMake } from "./CreatureMake.tsx";

const FILTER_FROM = 24;
const TABS: PackName[] = ["Built-in", "Yours"];

const thumbnail = (ref: CreatureRef, dark: boolean) => ownedCreature(ref)?.thumbnail ?? eggCreatureThumbnail(ref, "/creature-thumbnails", dark);

/** The hatchling's portrait opens a modal over its window. */
export function PetChooser({ id, size = "large" }: { id: string; size?: "large" | "small" }) {
  const rt = useEgg();
  const title = useId();
  const panel = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [making, setMaking] = useState(false);
  useSyncExternalStore(onCreatures, creaturesVersion);
  const shown = drawnAs(rt.definition, id);
  const pic = thumbnail(shown, rt.dark);
  const name = nameOf(shown);
  const show = () => { panel.current?.showModal(); setOpen(true); };
  const close = () => panel.current?.close();
  return (
    <>
      <button type="button" className="pet-face" data-custom={!!ownedCreature(shown) || undefined} data-size={size} onClick={show} aria-haspopup="dialog" aria-expanded={open} aria-label={`Creature: ${name}`} title="Change creature">
        {pic && <img src={pic} alt="" />}
      </button>
      <dialog ref={panel} className="creature-picker egg-surface" data-making={making || undefined} closedby="any" aria-labelledby={title} onClose={() => { setOpen(false); setMaking(false); }} onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape" && !e.nativeEvent.isComposing) { e.preventDefault(); close(); }
      }}>
        <header className="creature-picker-head">
          {making && <button type="button" className="egg-icon-button" onClick={() => setMaking(false)} aria-label="Back to bodies"><Icon name="chevron-left" size={18} /></button>}
          <h2 id={title}>{making ? `New body for ${hatchlingName(rt.definition, id)}` : "Choose a body"}</h2>
          <button type="button" className="egg-icon-button" onClick={close} aria-label="Close"><Icon name="x" size={18} /></button>
        </header>
        {open && <PetPicker id={id} picked={close} making={making} make={() => setMaking(true)} />}
      </dialog>
    </>
  );
}

function nameOf(ref: CreatureRef): string {
  for (const p of packs()) { const c = p.creatures.find((x) => x.ref === ref); if (c) return c.name; }
  return ref[0]!.toUpperCase() + ref.slice(1);
}

function PetPicker({ id, picked, making, make }: { id: string; picked: () => void; making: boolean; make: () => void }) {
  const rt = useEgg();
  const made = useSyncExternalStore(onCreatures, creaturesVersion);
  const now = speciesOf(rt.definition, id);
  const [tab, setTab] = useState<PackName>(() => resolveCreature(now, seedOf(rt.definition, id)).pack);
  const [find, setFind] = useState("");
  const file = useRef<HTMLInputElement>(null);
  const grid = useRef<HTMLDivElement>(null);
  const all = packs().find((p) => p.name === tab)?.creatures ?? [];
  const query = find.trim().toLowerCase();
  const shown = query ? all.filter((c) => c.name.toLowerCase().includes(query)) : all;
  const revision = tab === "Yours" ? made : null;
  useEffect(() => {
    if (grid.current) return watchPickerPortraits(grid.current, (ref) => thumbnail(ref, rt.dark));
  }, [tab, query, revision, making, rt.dark]);
  const filter = (value: string) => {
    if (grid.current) grid.current.scrollTop = 0;
    setFind(value);
  };
  const pick = (species: CreatureRef) => {
    if (species !== now) void post(`/api/hatchlings/${id}/species`, { species }).catch((e: Error) => toast(e.message));
    picked();
  };
  const fromFile = async (f: File) => {
    try {
      const doc = await withCreatureThumbnail(clampCreature(JSON.parse(await f.text())).doc);
      await post("/api/creatures", { doc, hatchling: id });
      picked();
    } catch (e) { toast((e as Error).message || "Not a creature file"); }
  };
  if (making) return <CreatureMake whose={{ id, name: hatchlingName(rt.definition, id) }} now={now} done={picked} />;
  return (
    <div className="creature-picker-body">
      <div className="creature-picker-tools">
        <span className="seg" role="group" aria-label="Pack">
          {TABS.map((t) => <button type="button" key={t} aria-pressed={t === tab} onClick={() => { setTab(t); setFind(""); }}>{t}</button>)}
        </span>
        {all.length > FILTER_FROM && <input className="well creature-picker-find" type="search" aria-label="Find a creature" placeholder="Find" value={find} onChange={(e) => filter(e.target.value)} />}
      </div>
      <div className="creature-picker-grid" key={tab} ref={grid} role="group" aria-label={tab}>
        {tab === "Yours" && (
          <>
            <button type="button" className="creature-picker-choice pet-add" onClick={make}><span className="creature-picker-preview"><Icon name="sparkles" size={22} /></span>Make</button>
            <button type="button" className="creature-picker-choice pet-add" onClick={() => file.current?.click()}><span className="creature-picker-preview"><Icon name="upload" size={22} /></span>From file</button>
            <input ref={file} type="file" hidden accept={`${CREATURE_FILE.ext},.json`} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void fromFile(f); }} />
          </>
        )}
        {shown.map((c) => (
          <button type="button" key={tab === "Yours" ? `${c.ref}/${made}` : c.ref} className="creature-picker-choice" aria-pressed={c.ref === now} title={c.name} onClick={() => pick(c.ref)}>
            <span key={rt.dark ? "dark" : "light"} className="creature-picker-preview" data-portrait={c.ref} data-portrait-state="pending" aria-hidden="true" />
            <span className="creature-picker-name">{c.name}</span>
          </button>
        ))}
        {query && !shown.length && <p className="creature-picker-empty">No matching creatures</p>}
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

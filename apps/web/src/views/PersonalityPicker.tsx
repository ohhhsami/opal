// How a helper or Opal comes across (plan/51-personality.md). Its chip opens a floating panel: the one that goes
// with its body, none, and the personalities a family at a time. Picking one lets its voice follow. The pen opens
// the words it talks by, for the owner to rewrite as their own.
import { Icon, useEgg } from "@egg/blocks";
import { loreOf, MANNER_MAX, NO_PERSONALITY, PERSONALITIES, PERSONALITY_FAMILIES, personalityChoice, personalityFor, type PersonalityFamily } from "@egg/schema";
import { useId, useState } from "react";
import { post } from "../api.ts";
import { speciesOf } from "../species.ts";
import { toast } from "../state.ts";

export function PersonalityChooser({ id }: { id: string }) {
  const rt = useEgg();
  const pop = useId().replace(/:/g, "");
  const h = rt.definition.hatchlings[id];
  const opal = h?.kind === "first";
  const body = opal ? null : speciesOf(rt.definition, id);
  const now = personalityFor(h, body);
  const choice = personalityChoice(h);
  // What it has when nothing is chosen: its body's, and for Opal or a made body none.
  const fitted = opal ? undefined : loreOf(body)?.personality;
  const [open, setOpen] = useState(false);
  const [family, setFamily] = useState<PersonalityFamily>(now?.family ?? "warm");
  // The words it talks by, while the owner rewrites them. Null when the list is shown.
  const [words, setWords] = useState<string | null>(null);
  const pick = (personality: string) => void post(`/api/hatchlings/${id}/personality`, { personality }).catch((e: Error) => toast(e.message));
  const write = (manner: string) => void post(`/api/hatchlings/${id}/manner`, { manner }).then(() => setWords(null), (e: Error) => toast(e.message));
  return (
    <>
      <button type="button" className="chip voice-now" popoverTarget={pop} aria-expanded={open} aria-label="Personality"><Icon name={now?.own ? "pen" : "heart"} size={12} />{now?.name ?? "Plain"}</button>
      <div id={pop} popover="auto" className="pet-pop persona-pop" onToggle={(e) => { const o = (e as unknown as ToggleEvent).newState === "open"; setOpen(o); setWords(null); if (o && now) setFamily(now.family); }}>
        {open && (
          <div className="voice-picker">
            <div className="link-chips" role="group" aria-label="Its own">
              {fitted && <button type="button" className="chip" aria-pressed={choice === "fitted"} title={fitted.manner} onClick={() => pick("")}><Icon name="paw-print" size={12} />{fitted.name}</button>}
              <button type="button" className="chip" aria-pressed={!now} onClick={() => pick(fitted ? NO_PERSONALITY : "")}>Plain</button>
              <button type="button" className="chip persona-edit" aria-pressed={words !== null} onClick={() => setWords(words === null ? now?.manner ?? "" : null)}><Icon name="pen" size={12} />Edit</button>
            </div>
            {words !== null && (
              <form className="persona-words" onSubmit={(e) => { e.preventDefault(); write(words); }}>
                <textarea autoFocus rows={5} maxLength={MANNER_MAX} value={words} placeholder="How it talks" aria-label="How it talks" onChange={(e) => setWords(e.target.value)} />
                <div className="pet-make-actions">
                  {h?.manner && <button type="button" className="chip" onClick={() => write("")}>Reset</button>}
                  <button type="submit" className="egg-button" data-tone="accent" disabled={words.trim() === (now?.manner ?? "")}>Save</button>
                </div>
              </form>
            )}
            {words === null && <>
            <div className="persona-families" role="tablist" aria-label="Kinds">
              {PERSONALITY_FAMILIES.map((f) => <button type="button" key={f.id} role="tab" aria-selected={f.id === family} onClick={() => setFamily(f.id)}>{f.name}</button>)}
            </div>
            <div className="link-chips persona-nine" role="group" aria-label={PERSONALITY_FAMILIES.find((f) => f.id === family)?.name}>
              {PERSONALITIES.filter((p) => p.family === family).map((p) => (
                <button type="button" key={p.id} className="chip" aria-pressed={choice === "chosen" && now?.id === p.id} title={p.manner} onClick={() => pick(p.id)}>{p.name}</button>
              ))}
            </div>
            </>}
          </div>
        )}
      </div>
    </>
  );
}

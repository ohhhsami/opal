// How a hatchling sounds. Its row opens a panel floating over the page: the cute voices, the others, and the
// example lines. Pressing a voice picks it and says hello in it; pressing a line says it in the voice picked.
// `VoicePicker` alone is what the making of a creature shows when its body is not one of Egg's own.
import { Icon, useEgg } from "@egg/blocks";
import { CUTE_TONES, toneFor, VOICE_TONES, type VoiceTone } from "@egg/schema";
import { useEffect, useId, useRef, useState } from "react";
import { post } from "../api.ts";
import { VOICE_SAMPLES, type VoiceSampleId } from "../stage/voice-samples/lines.ts";
import { playSample, stopSample } from "../stage/voice-samples/play.ts";
import { speciesOf } from "../species.ts";
import { toast } from "../state.ts";

const OTHER = VOICE_TONES.filter((t) => !(CUTE_TONES as readonly string[]).includes(t));
const label = (t: VoiceTone) => t === "chirpy" ? "Bright" : t[0]!.toUpperCase() + t.slice(1);

export function VoicePicker({ value, pick }: { value: VoiceTone; pick: (tone: VoiceTone) => void }) {
  const [saying, setSaying] = useState<VoiceSampleId | null>(null);
  const say = (id: VoiceSampleId, tone: VoiceTone) => { setSaying(id); void playSample(id, tone).finally(() => setSaying((s) => (s === id ? null : s))); };
  useEffect(() => () => stopSample(), []);
  const chip = (t: VoiceTone) => <button type="button" key={t} className="chip" aria-pressed={t === value} onClick={() => { pick(t); say("hi", t); }}>{label(t)}</button>;
  return (
    <div className="voice-picker">
      <div className="link-chips" role="group" aria-label="Cute voices">{CUTE_TONES.map(chip)}</div>
      <div className="link-chips" role="group" aria-label="Other voices">{OTHER.map(chip)}</div>
      <div className="voice-lines" role="group" aria-label="Hear it">
        {VOICE_SAMPLES.map((s) => (
          <button type="button" key={s.id} className="voice-line" aria-pressed={saying === s.id} onClick={() => say(s.id, value)}>
            <Icon name="play" size={14} filled={saying === s.id} /><span>{s.text}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** A hatchling's voice, as a row: its name, and the floating picker it opens. */
export function VoiceChooser({ id }: { id: string }) {
  const rt = useEgg();
  const pop = useId().replace(/:/g, "");
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const now = toneFor(rt.definition.hatchlings[id], speciesOf(rt.definition, id));
  const pick = (tone: VoiceTone) => { if (tone !== now) void post(`/api/hatchlings/${id}/tone`, { tone }).catch((e: Error) => toast(e.message)); };
  return (
    <>
      <button type="button" className="chip voice-now" popoverTarget={pop} aria-expanded={open}><Icon name="play" size={12} />{label(now)}</button>
      <div ref={panel} id={pop} popover="auto" className="pet-pop voice-pop" onToggle={(e) => { const o = (e as unknown as ToggleEvent).newState === "open"; setOpen(o); if (!o) stopSample(); }}>
        {open && <VoicePicker value={now} pick={pick} />}
      </div>
    </>
  );
}

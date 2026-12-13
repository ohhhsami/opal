// How Opal looks and how it writes times and degrees: the rows of Settings' Look, also on setup's name step
// (plan/48-onboarding.md). The theme is the workspace's; times and degrees are this computer's (formats.ts).
import { Icon } from "@egg/blocks";
import type { EggFile } from "@egg/schema";
import type { ReactNode } from "react";
import { setFormats, useFormats } from "../formats.ts";

export type Looks = EggFile["theme"];
export const ACCENTS = ["blue", "violet", "green", "amber", "red", "ink"] as const;
const name = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** One choice out of a few, each with its own small picture. */
export function Seg<T extends string>({ options, value, onPick, busy }: { options: readonly { id: T; label: string; icon?: string }[]; value: T; onPick: (v: T) => void; busy?: boolean }) {
  return <span className="seg" role="group">{options.map((o) => <button type="button" key={o.id} aria-pressed={o.id === value} aria-busy={busy && o.id === value ? true : undefined} disabled={busy} onClick={() => onPick(o.id)}>{o.icon && <Icon name={o.icon} size={15} filled={o.id === value} />}{o.label}</button>)}</span>;
}

export const Field = ({ id, label, children }: { id?: string; label: string; children: ReactNode }) => <div id={id} className="field"><span className="field-name">{label}</span>{children}</div>;

/** Colour, mode, type, density, time and degrees. `waiting` says which theme choice is still being saved. */
export function Look({ looks, onTheme, busy = false, waiting = () => false }: { looks: Looks; onTheme: (patch: Partial<Looks>) => void; busy?: boolean; waiting?: (k: keyof Looks) => boolean }) {
  const formats = useFormats();
  return (
    <>
      <Field label="Colour"><span className="swatches">{ACCENTS.map((a) => <button type="button" key={a} className="swatch" data-egg-accent={a} aria-pressed={a === looks.accent} aria-busy={waiting("accent") && a === looks.accent ? true : undefined} disabled={busy} aria-label={name(a)} onClick={() => onTheme({ accent: a })} />)}</span></Field>
      <Field label="Mode"><span className="field-with-info"><Seg options={[{ id: "auto", label: "Auto", icon: "sun-moon" }, { id: "light", label: "Light", icon: "sun" }, { id: "dark", label: "Dark", icon: "moon" }, { id: "time", label: "Time Mode", icon: "clock" }] as const} value={looks.mode} busy={busy} onPick={(mode) => onTheme({ mode })} />
        <span className="field-info" tabIndex={0} role="img" aria-label="Time Mode: dark at night, light by day" data-tip="Time Mode: dark at night, light by day"><Icon name="info" size={16} /></span></span></Field>
      <Field label="Type"><span className="faces">{(["sans", "serif", "mono"] as const).map((t) => <button type="button" key={t} className="face" data-face={t} aria-pressed={t === looks.type} aria-busy={waiting("type") && t === looks.type ? true : undefined} disabled={busy} onClick={() => onTheme({ type: t })}><b>Ag</b><span>{name(t)}</span></button>)}</span></Field>
      <Field label="Density"><Seg options={[{ id: "cosy", label: "Cosy", icon: "rows-3" }, { id: "compact", label: "Compact", icon: "rows-4" }] as const} value={looks.density} busy={busy} onPick={(density) => onTheme({ density })} /></Field>
      <Field label="Time"><Seg options={[{ id: "12", label: "11:30am" }, { id: "24", label: "23:30" }] as const} value={formats.clock} onPick={(clock) => setFormats({ clock })} /></Field>
      <Field label="Degrees"><Seg options={[{ id: "c", label: "°C" }, { id: "f", label: "°F" }] as const} value={formats.degrees} onPick={(degrees) => setFormats({ degrees })} /></Field>
    </>
  );
}

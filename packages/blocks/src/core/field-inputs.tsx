// The ways one field can be entered when a list or a box is not the best way: a segmented choice, radios, chips,
// a switch, a stepper or a slider. A field's `input` picks one. In a form, Egg picks for it when the choice is
// small, so a few options are one press, not two (E16).
import type { Field, FieldInput } from "@egg/schema";
import type { ReactNode } from "react";
import { toneOf } from "./field-editor.tsx";
import { Icon } from "./icon.tsx";

/** The input a field uses here: its own, or in a form the one that saves a press. */
export function inputOf(field: Field, inForm: boolean): FieldInput | undefined {
  if (field.input) return field.input;
  if (!inForm) return undefined;
  const n = field.options?.length ?? 0;
  if (field.type === "select" && n > 0 && n <= 4) return "segmented";
  if (field.type === "multi-select" && n > 0 && n <= 6) return "chips";
  if (field.type === "checkbox") return "switch";
  return undefined;
}

const rangeOf = (field: Field): [number, number] => [0, field.max ?? (field.type === "rating" ? 5 : 100)];
const stepOf = (field: Field) => (field.decimals ? 10 ** -field.decimals : 1);
const round = (n: number, field: Field) => Number(n.toFixed(field.decimals ?? 0));

/** An input drawn in place, always visible. Null when the field's input is not one of these. */
export function inlineInput(field: Field, value: unknown, onChange: (v: unknown) => void, input: FieldInput | undefined): ReactNode {
  const options = field.options ?? [];
  switch (input) {
    case "segmented":
      return <span className="egg-segmented" role="radiogroup" aria-label={field.name}>{options.map((o) => <button type="button" role="radio" key={o.id} aria-checked={value === o.id} aria-pressed={value === o.id} onClick={() => onChange(value === o.id ? null : o.id)}>{o.name}</button>)}</span>;
    case "radio":
      return <span className="egg-radios" role="radiogroup" aria-label={field.name}>{options.map((o, i) => <button type="button" role="radio" key={o.id} className="egg-radio" data-tone={toneOf(o, i)} aria-checked={value === o.id} onClick={() => onChange(value === o.id ? null : o.id)}><span className="egg-radio-dot" />{o.name}</button>)}</span>;
    case "chips": {
      const list = Array.isArray(value) ? (value as string[]) : [];
      return <span className="egg-chip-set" role="group" aria-label={field.name}>{options.map((o, i) => <button type="button" key={o.id} className="egg-chip egg-chip-toggle" data-tone={toneOf(o, i)} aria-pressed={list.includes(o.id)} onClick={() => onChange(list.includes(o.id) ? list.filter((x) => x !== o.id) : [...list, o.id])}>{list.includes(o.id) && <Icon name="check" size={11} />}{o.name}</button>)}</span>;
    }
    case "switch":
      return <button type="button" role="switch" className="egg-switch" aria-checked={value === true} aria-label={field.name} onClick={() => onChange(value !== true)}><span /></button>;
    case "stepper": {
      const n = typeof value === "number" ? value : 0;
      const step = stepOf(field);
      return (
        <span className="egg-stepper">
          <button type="button" className="egg-icon-button" aria-label="Less" onClick={() => onChange(round(n - step, field))}><Icon name="minus" size={13} /></button>
          <input className="egg-input egg-num" type="number" aria-label={field.name} step={step} value={typeof value === "number" ? value : ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
          <button type="button" className="egg-icon-button" aria-label="More" onClick={() => onChange(round(n + step, field))}><Icon name="plus" size={13} /></button>
          {field.unit && <span className="egg-unit">{field.unit}</span>}
        </span>
      );
    }
    case "slider": {
      const [min, max] = rangeOf(field);
      const n = typeof value === "number" ? value : min;
      return (
        <span className="egg-slider" style={{ ["--at" as string]: `${((n - min) / (max - min || 1)) * 100}%` }}>
          <input type="range" aria-label={field.name} min={min} max={max} step={stepOf(field)} value={n} onChange={(e) => onChange(Number(e.target.value))} />
          <span className="egg-num">{typeof value === "number" ? `${value}${field.unit ? ` ${field.unit}` : field.type === "progress" ? "%" : ""}` : ""}</span>
        </span>
      );
    }
    default: return null;
  }
}

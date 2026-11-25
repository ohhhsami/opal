// The small controls that say how something looks: colour, word size, weight, alignment, a shape's form and
// fill, a line's width, a sticker's icon. The tool column uses them for what comes next; the bar over a picked
// set uses the same ones for what is picked.
import { Icon } from "@egg/blocks";
import { INK_COLOURS, type InkColour } from "@egg/schema";
import type { ReactNode } from "react";
import { INK_VAR } from "./ink-colours.ts";
import { type Style, WIDTHS } from "./whiteboard.ts";

/** The icons a sticker can be. Never emoji: meaning is carried by an icon from the set. */
export const STICKERS = ["star", "heart", "check", "x", "flag", "lightbulb", "triangle-alert", "rocket", "trophy", "target", "pin", "sparkles", "bell", "lock", "eye-off", "sprout"] as const;

const name = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function Colours({ value, onPick }: { value: InkColour | undefined; onPick: (c: InkColour) => void }) {
  return <span className="ctl-row">{INK_COLOURS.map((c) => <button type="button" key={c} className="board-colour" aria-label={c === "ink" ? "Black" : name(c)} aria-pressed={value === c} style={{ "--ink": INK_VAR[c] } as React.CSSProperties} onClick={() => onPick(c)} />)}</span>;
}

function Choice<T extends string | number>({ options, value, onPick, label }: { options: readonly { id: T; label: ReactNode; tip: string }[]; value: T | undefined; onPick: (v: T) => void; label: string }) {
  return <span className="ctl-row" role="group" aria-label={label}>{options.map((o) => <button type="button" key={String(o.id)} className="ctl" aria-label={o.tip} data-tip={o.tip} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>{o.label}</button>)}</span>;
}

export const Sizes = ({ value, onPick }: { value: Style["size"] | undefined; onPick: (v: Style["size"]) => void }) =>
  <Choice label="Size" value={value} onPick={onPick} options={(["s", "m", "l", "xl"] as const).map((s) => ({ id: s, label: <span className="ctl-text">{s.toUpperCase()}</span>, tip: { s: "Small", m: "Medium", l: "Large", xl: "Extra large" }[s] }))} />;

export const Forms = ({ value, onPick }: { value: Style["shape"] | undefined; onPick: (v: Style["shape"]) => void }) =>
  <Choice label="Shape" value={value} onPick={onPick} options={[
    { id: "rect", label: <svg width="16" height="16" aria-hidden><rect x="2" y="3.5" width="12" height="9" rx="2.5" /></svg>, tip: "Rectangle" },
    { id: "ellipse", label: <svg width="16" height="16" aria-hidden><ellipse cx="8" cy="8" rx="6" ry="4.6" /></svg>, tip: "Ellipse" },
    { id: "diamond", label: <svg width="16" height="16" aria-hidden><polygon points="8,2 14,8 8,14 2,8" /></svg>, tip: "Diamond" },
  ]} />;

export const Fills = ({ value, onPick }: { value: Style["fill"] | undefined; onPick: (v: Style["fill"]) => void }) =>
  <Choice label="Fill" value={value} onPick={onPick} options={[
    { id: "tint", label: <span className="ctl-swatch" data-fill="tint" />, tip: "Tint" },
    { id: "solid", label: <span className="ctl-swatch" data-fill="solid" />, tip: "Solid" },
    { id: "none", label: <span className="ctl-swatch" data-fill="none" />, tip: "Outline" },
  ]} />;

export const Widths = ({ value, onPick }: { value: number | undefined; onPick: (v: number) => void }) =>
  <Choice label="Width" value={value} onPick={onPick} options={WIDTHS.map((w) => ({ id: w, label: <span className="ctl-width" style={{ height: w }} />, tip: `${w} px` }))} />;

export const Aligns = ({ value, onPick }: { value: "left" | "center" | "right" | undefined; onPick: (v: "left" | "center" | "right") => void }) =>
  <Choice label="Align" value={value} onPick={onPick} options={(["left", "center", "right"] as const).map((a) => ({ id: a, label: <span className="ctl-align" data-align={a}><i /><i /><i /></span>, tip: name(a === "center" ? "centre" : a) }))} />;

export const Stickers = ({ value, onPick }: { value: string | undefined; onPick: (v: string) => void }) =>
  <span className="ctl-grid" role="group" aria-label="Icon">{STICKERS.map((i) => <button type="button" key={i} className="ctl" aria-label={name(i.replace(/-\d$/, "").replace(/-/g, " "))} aria-pressed={i === value} onClick={() => onPick(i)}><Icon name={i} size={16} filled={i === value} /></button>)}</span>;

export const Bold = ({ value, onPick }: { value: boolean | undefined; onPick: (v: boolean) => void }) =>
  <button type="button" className="ctl" aria-label="Bold" data-tip="Bold" aria-pressed={!!value} onClick={() => onPick(!value)}><b className="ctl-text">B</b></button>;

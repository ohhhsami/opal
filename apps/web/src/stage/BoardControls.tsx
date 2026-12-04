// The small controls that say how something looks: colour, the words' size, face, marks and place, a shape's
// form, fill and outline, a line's width, breaks and heads, a sticker's icon. The tool column uses them for
// what comes next; the bar over a picked set uses the same ones for what is picked.
import { Icon } from "@egg/blocks";
import { BOARD_SHAPES, type BoardItem, type BoardShape, INK_COLOURS, type InkColour } from "@egg/schema";
import type { ReactNode } from "react";
import { INK_VAR } from "./ink-colours.ts";
import { shapePath } from "./shapes.ts";
import { type Style, WIDTHS } from "./whiteboard.ts";

/** The icons a sticker can be. Never emoji: meaning is carried by an icon from the set. */
export const STICKERS = [
  "star", "heart", "check", "x", "check-circle", "triangle-alert", "flag", "pin", "lightbulb", "sparkles", "rocket", "trophy",
  "target", "bell", "lock", "key", "shield", "eye-off", "bookmark", "tag", "clock", "calendar", "user", "users",
  "message-circle", "mail", "phone", "gift", "wallet", "book", "globe", "map-pin", "camera", "music", "coffee", "hammer",
  "sun", "moon", "cloud", "leaf", "sprout", "paw-print", "bot", "sparkles",
] as const;

const name = (s: string) => s[0]!.toUpperCase() + s.slice(1);
type Dash = "solid" | "dashed" | "dotted";

export function Colours({ value, onPick }: { value: InkColour | undefined; onPick: (c: InkColour) => void }) {
  return <span className="ctl-colours" role="group" aria-label="Colour">{INK_COLOURS.map((c) => <button type="button" key={c} className="board-colour" aria-label={c === "ink" ? "Black" : name(c)} aria-pressed={value === c} style={{ "--ink": INK_VAR[c] } as React.CSSProperties} onClick={() => onPick(c)} />)}</span>;
}

function Choice<T extends string | number>({ options, value, onPick, label, grid = false }: { options: readonly { id: T; label: ReactNode; tip: string }[]; value: T | undefined; onPick: (v: T) => void; label: string; grid?: boolean }) {
  return <span className={grid ? "ctl-grid" : "ctl-row"} role="group" aria-label={label}>{options.map((o) => <button type="button" key={String(o.id)} className="ctl" aria-label={o.tip} data-tip={o.tip} aria-pressed={o.id === value} onClick={() => onPick(o.id)}>{o.label}</button>)}</span>;
}

const SIZE_TIP = { auto: "Fit", s: "Small", m: "Medium", l: "Large", xl: "Extra large" } as const;
/** `auto`, on a sticky note, makes the words as large as the paper allows. */
export const Sizes = ({ value, onPick, auto = false }: { value: Style["size"] | "auto" | undefined; onPick: (v: Style["size"] | "auto") => void; auto?: boolean }) =>
  <Choice label="Size" value={value} onPick={onPick} options={([...(auto ? ["auto"] as const : []), "s", "m", "l", "xl"] as const).map((s) => ({ id: s, label: <span className="ctl-text">{s === "auto" ? "Fit" : s.toUpperCase()}</span>, tip: SIZE_TIP[s] }))} />;

export const Faces = ({ value, onPick }: { value: BoardItem["face"]; onPick: (v: NonNullable<BoardItem["face"]>) => void }) =>
  <Choice label="Face" value={value ?? "sans"} onPick={onPick} options={(["sans", "serif", "mono"] as const).map((f) => ({ id: f, label: <span className="ctl-text" data-face={f}>Ag</span>, tip: { sans: "Plain", serif: "Serif", mono: "Typewriter" }[f] }))} />;

const FORM_TIP: Record<BoardShape, string> = { rect: "Rectangle", pill: "Pill", ellipse: "Ellipse", diamond: "Diamond", triangle: "Triangle", hexagon: "Hexagon", star: "Star", bubble: "Speech" };
export const formGlyph = (shape: BoardShape | undefined) => <svg width="18" height="16" aria-hidden><path className="ctl-form" d={shapePath(shape, 18, shape === "rect" || shape === "pill" || shape === "bubble" || !shape ? 13 : 16, 1.5)} transform={shape === "rect" || shape === "pill" || !shape ? "translate(0 1.5)" : undefined} /></svg>;
export const Forms = ({ value, onPick }: { value: BoardShape | undefined; onPick: (v: BoardShape) => void }) =>
  <Choice grid label="Shape" value={value} onPick={onPick} options={BOARD_SHAPES.map((s) => ({ id: s, label: formGlyph(s), tip: FORM_TIP[s] }))} />;

export const Fills = ({ value, onPick }: { value: Style["fill"] | undefined; onPick: (v: Style["fill"]) => void }) =>
  <Choice label="Fill" value={value} onPick={onPick} options={[
    { id: "tint", label: <span className="ctl-swatch" data-fill="tint" />, tip: "Tint" },
    { id: "solid", label: <span className="ctl-swatch" data-fill="solid" />, tip: "Solid" },
    { id: "none", label: <span className="ctl-swatch" data-fill="none" />, tip: "Outline" },
  ]} />;

export const Widths = ({ value, onPick, label = "Width", widths = WIDTHS }: { value: number | undefined; onPick: (v: number) => void; label?: string; widths?: readonly number[] }) =>
  <Choice label={label} value={value} onPick={onPick} options={widths.map((w) => ({ id: w, label: <span className="ctl-width" style={{ height: Math.min(w, 10) }} />, tip: `${w} px` }))} />;

/** Unbroken, dashed or dotted: for a line, and for a shape's outline. */
export const Dashes = ({ value, onPick }: { value: Dash | undefined; onPick: (v: Dash) => void }) =>
  <Choice label="Line" value={value ?? "solid"} onPick={onPick} options={(["solid", "dashed", "dotted"] as const).map((d) => ({ id: d, label: <svg width="18" height="16" aria-hidden><path className="ctl-dash" d="M2 8H16" strokeDasharray={d === "dashed" ? "4 3" : d === "dotted" ? "0.1 3.4" : undefined} /></svg>, tip: { solid: "Unbroken", dashed: "Dashed", dotted: "Dotted" }[d] }))} />;

export const Heads = ({ value, onPick }: { value: Style["heads"] | undefined; onPick: (v: Style["heads"]) => void }) =>
  <Choice label="Heads" value={value ?? "end"} onPick={onPick} options={([["none", "M3 8H15", "No head"], ["end", "M3 8H15M11 4.5L15 8L11 11.5", "One head"], ["both", "M3 8H15M11 4.5L15 8L11 11.5M7 4.5L3 8L7 11.5", "Two heads"]] as const).map(([id, d, tip]) => ({ id, label: <svg width="18" height="16" aria-hidden><path className="ctl-dash" d={d} /></svg>, tip }))} />;

type Side = "left" | "center" | "right";
export const Aligns = ({ value, onPick }: { value: Side | undefined; onPick: (v: Side) => void }) =>
  <Choice label="Align" value={value} onPick={onPick} options={(["left", "center", "right"] as const).map((a) => ({ id: a, label: <span className="ctl-align" data-align={a}><i /><i /><i /></span>, tip: name(a === "center" ? "centre" : a) }))} />;

type Level = "top" | "middle" | "bottom";
export const VAligns = ({ value, onPick }: { value: Level | undefined; onPick: (v: Level) => void }) =>
  <Choice label="Place" value={value ?? "middle"} onPick={onPick} options={(["top", "middle", "bottom"] as const).map((a) => ({ id: a, label: <span className="ctl-valign" data-valign={a}><i /><i /></span>, tip: name(a) }))} />;

export const Stickers = ({ value, onPick }: { value: string | undefined; onPick: (v: string) => void }) =>
  <span className="ctl-grid" data-wide role="group" aria-label="Icon">{STICKERS.map((i) => <button type="button" key={i} className="ctl" aria-label={name(i.replace(/-/g, " "))} aria-pressed={i === value} onClick={() => onPick(i)}><Icon name={i} size={16} filled={i === value} /></button>)}</span>;

type Mark = "bold" | "italic" | "underline" | "strike";
/** Bold, italic, underlined, struck through: each on or off. */
export const Marks = ({ value, onPick, only }: { value: Partial<Record<Mark, boolean>>; onPick: (mark: Mark, on: boolean) => void; only?: readonly Mark[] }) =>
  <span className="ctl-row" role="group" aria-label="Marks">{(["bold", "italic", "underline", "strike"] as const).filter((m) => !only || only.includes(m)).map((m) => (
    <button type="button" key={m} className="ctl" aria-label={m === "strike" ? "Struck through" : name(m)} data-tip={m === "strike" ? "Struck through" : name(m)} aria-pressed={!!value[m]} onClick={() => onPick(m, !value[m])}><span className="ctl-text" data-mark={m}>{{ bold: "B", italic: "I", underline: "U", strike: "S" }[m]}</span></button>
  ))}</span>;

/** A control that opens a small sheet of choices under it. One is open at a time. */
export function Pop({ id, open, onOpen, label, glyph, children }: { id: string; open: string | null; onOpen: (id: string | null) => void; label: string; glyph: ReactNode; children: ReactNode }) {
  const on = open === id;
  return (
    <span className="board-pop-at">
      <button type="button" className="ctl" aria-label={label} data-tip={on ? undefined : label} aria-expanded={on} onClick={() => onOpen(on ? null : id)}>{glyph}</button>
      {on && <div className="board-pop egg-surface" role="group" aria-label={label}>{children}</div>}
    </span>
  );
}

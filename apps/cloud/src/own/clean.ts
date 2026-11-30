// The small rules every part of a scene is brought into line by (plan/36-own-worlds.md): a number into its range,
// a colour, a material, a screen's page with nothing in it that runs, a screen's state as plain JSON. Pure.
import { FACINGS, OWN_LIMITS, TEXTURES, type Facing, type Material, type Vec } from "@egg/schema/own-world";

export type Bag = Record<string, unknown>;
/** The value as an object with keys, or null when it is anything else. */
export const bagOf = (v: unknown): Bag | null => (v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Bag) : null);

const TURN = Math.PI * 2;
const round = (n: number, places: number): number => { const f = 10 ** places; return Math.round(n * f) / f; };

/** A number brought into its range and rounded. Anything that is not a number is the fallback. */
export function num(v: unknown, min: number, max: number, fallback: number, places = 4): number {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? round(Math.max(min, Math.min(max, n)), places) : fallback;
}

/** Three numbers, written as [x, y, z] or { x, y, z }. Each one that is missing takes its own fallback. */
export function vec(v: unknown, fallback: Vec, min: number, max: number, places = 4): Vec {
  const o = bagOf(v);
  const at = (i: number, k: string): unknown => (Array.isArray(v) ? v[i] : o ? o[k] : undefined);
  return [num(at(0, "x"), min, max, fallback[0], places), num(at(1, "y"), min, max, fallback[1], places), num(at(2, "z"), min, max, fallback[2], places)];
}
/** Where a thing is: its middle, in units. */
export const place = (v: unknown, fallback: Vec): Vec => vec(v, fallback, -4096, 4096);
export const size3 = (v: unknown, fallback: Vec): Vec => vec(v, fallback, 0.1, 1024);
/** A turn round each axis, in radians. */
export const turn3 = (v: unknown): Vec => vec(v, [0, 0, 0], -TURN, TURN, 6);
export const turn1 = (v: unknown): number => num(v, -TURN, TURN, 0, 6);

export const colour = (v: unknown, fallback: string): string => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : fallback);
export const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
export const flag = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);

/** Words as they may be shown: no control characters, one space between words, cut to length. */
export function words(v: unknown, max: number): string {
  if (typeof v !== "string" && typeof v !== "number") return "";
  // eslint-disable-next-line no-control-regex
  return String(v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function material(v: unknown, fallback: string): Material {
  const o = bagOf(v) ?? {};
  return { color: colour(o.color, fallback), texture: oneOf(o.texture, TEXTURES, "none"), glow: num(o.glow, 0, 8, 0) };
}
/** Only what was written of a material: a rule changes a colour and leaves the texture alone. */
export function someMaterial(v: unknown): Partial<Material> {
  const o = bagOf(v) ?? {};
  const out: Partial<Material> = {};
  if (typeof o.color === "string" && colour(o.color, "") !== "") out.color = colour(o.color, "");
  if (TEXTURES.includes(o.texture as never)) out.texture = o.texture as Material["texture"];
  if (o.glow !== undefined && Number.isFinite(num(o.glow, 0, 8, NaN))) out.glow = num(o.glow, 0, 8, 0);
  return out;
}

export function facing(v: unknown): Facing {
  if (v === "upright_billboard" || v === "billboard_y") return "upright";
  return oneOf(v, FACINGS, "fixed");
}

/** An id as a scene keeps it: short, lower case, safe in an address and in a key of the shared state. */
export const isSlug = (v: unknown): v is string => typeof v === "string" && /^[a-z0-9_-]{1,48}$/.test(v);

const SCRIPT_BLOCK = /<script\b[\s\S]*?<\/script\s*>/gi;
const SCRIPT_TAG = /<\/?script\b[^>]*>?/gi;
const OUTSIDE_TAG = /<\/?(?:iframe|object|embed|link|meta|base)\b[^>]*>?/gi;
const HANDLER = /(?:\s+|(["'/]))on[a-z0-9_-]*\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi;
const SCRIPT_ADDRESS = /javascript\s*:/gi;
const strip = (html: string): string => html.replace(SCRIPT_BLOCK, "").replace(SCRIPT_TAG, "").replace(OUTSIDE_TAG, "").replace(HANDLER, (_all, kept?: string) => kept ?? "").replace(SCRIPT_ADDRESS, "");

/**
 * A screen's page: HTML and CSS, nothing that runs and nothing fetched into it. Script blocks, tags that bring another
 * page or file in, `on...=` attributes and `javascript:` are taken out. Taking a piece out can join two halves into a
 * new one, so it is done until nothing changes; a page that keeps changing is kept as its words alone.
 */
export function cleanHtml(v: unknown): string {
  let html = typeof v === "string" ? v.slice(0, OWN_LIMITS.html) : "";
  for (let pass = 0; pass < 12; pass += 1) {
    const next = strip(html);
    if (next === html) return html;
    html = next;
  }
  return html.replace(/[<>]/g, "");
}

const NOT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const STATE = { depth: 5, text: 2000, items: 64, key: 64 };

/** A value as plain JSON: five levels deep, strings and lists cut. What is deeper, or is not JSON, is null. */
export function plain(v: unknown, depth = 0): unknown {
  if (v === null || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return v.slice(0, STATE.text);
  if (typeof v !== "object" || depth >= STATE.depth) return null;
  if (Array.isArray(v)) return v.slice(0, STATE.items).map((item) => plain(item, depth + 1));
  const out: Bag = {};
  for (const [k, item] of Object.entries(v).slice(0, STATE.items)) {
    const key = k.slice(0, STATE.key);
    if (key && !NOT_KEYS.has(key)) out[key] = plain(item, depth + 1);
  }
  return out;
}
/** A screen's state: always an object. */
export const plainState = (v: unknown): Record<string, unknown> => (bagOf(v) ? (plain(v) as Record<string, unknown>) : {});

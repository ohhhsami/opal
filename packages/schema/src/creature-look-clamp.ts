// The clamps a look is brought into range with (plan/37-creatures.md): each brings a value in, never refuses, and
// says what it changed. No imports.
export type Raw = Record<string, unknown>;
export const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;

/** Clamps as they go, and say what they changed. */
export function clamper(fixed: string[]) {
  const said = (where: string, what: string) => {
    if (fixed.length < 24) fixed.push(`${where}: ${what}`);
  };
  const object = (v: unknown): Raw => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : {});
  const number = (v: unknown, least: number, most: number, otherwise: number, where: string): number => {
    if (v === undefined) return otherwise;
    if (typeof v !== "number" || !Number.isFinite(v)) {
      said(where, `not a number, ${otherwise} used`);
      return otherwise;
    }
    if (v < least || v > most) said(where, `${v} brought to ${Math.min(most, Math.max(least, v))}`);
    return Math.min(most, Math.max(least, v));
  };
  const colour = (v: unknown, otherwise: string, where: string): string => {
    if (v === undefined) return otherwise;
    if (typeof v !== "string" || !HEX.test(v)) {
      said(where, `not a colour like #ff4f3a, ${otherwise} used`);
      return otherwise;
    }
    const h = v.toLowerCase();
    return h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h;
  };
  const oneOf = <T extends string>(v: unknown, all: readonly T[], otherwise: T, where: string): T => {
    if (all.includes(v as T)) return v as T;
    if (v !== undefined) said(where, `not one of ${all.join(", ")}; ${otherwise} used`);
    return otherwise;
  };
  const list = (v: unknown, most: number, where: string): unknown[] => {
    if (v === undefined) return [];
    if (!Array.isArray(v)) {
      said(where, "not a list, left out");
      return [];
    }
    if (v.length > most) said(where, `cut to ${most}`);
    return v.slice(0, most);
  };
  /** Two or three numbers. One number alone is taken for each, so a size may be said once. */
  const numbers = <N extends 2 | 3>(v: unknown, n: N, least: number, most: number, otherwise: number, where: string) => {
    if (v !== undefined && !Array.isArray(v) && typeof v !== "number") said(where, `not ${n} numbers, ${otherwise} used`);
    return Array.from({ length: n }, (_, i) => number(Array.isArray(v) ? v[i] : typeof v === "number" ? v : undefined, least, most, otherwise, where)) as N extends 2 ? [number, number] : [number, number, number];
  };
  return { said, object, number, colour, oneOf, list, numbers };
}

export type Clamper = ReturnType<typeof clamper>;

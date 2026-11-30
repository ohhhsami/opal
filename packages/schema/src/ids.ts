// Stable ids. An id never changes and is never reused; names are free to change.
import { z } from "zod";

const alphabet = "0123456789abcdefghjkmnpqrstvwxyz";

export function shortId(length = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}

export const newId = (prefix: IdPrefix): string => `${prefix}_${shortId()}`;

export type IdPrefix = "c" | "f" | "o" | "p" | "v" | "h" | "r" | "run" | "gp" | "pr" | "card" | "file" | "rec" | "rq";

const idOf = (prefix: string) => z.string().regex(new RegExp(`^${prefix}_[a-z0-9_]{1,48}$`), `must look like ${prefix}_name`);

export const CollectionId = idOf("c");
export const FieldId = idOf("f");
export const OptionId = idOf("o");
export const PageId = idOf("p");
export const ViewId = idOf("v");
export const HatchlingId = idOf("h");
export const RecordId = idOf("r");
export const RunId = idOf("run");

/** Lowercase, underscore-separated slug for building ids from names. */
export function slug(name: string): string {
  const s = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return s.slice(0, 32) || shortId(6);
}

/** A fractional order key between two keys, for sibling ordering without renumbering. */
export function orderBetween(a?: string | null, b?: string | null): string {
  const digits = "abcdefghijklmnopqrstuvwxyz";
  const lo = a ?? "";
  const hi = b ?? "";
  let out = "";
  for (let i = 0; ; i++) {
    const x = i < lo.length ? digits.indexOf(lo[i]!) : 0;
    const y = i < hi.length ? digits.indexOf(hi[i]!) : digits.length;
    if (y - x > 1) return out + digits[Math.floor((x + y) / 2)];
    out += digits[x];
  }
}

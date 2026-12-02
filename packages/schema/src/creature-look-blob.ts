// Blobs (plan/38-figure-look.md): a few balls that move by themselves and melt into one surface wherever they
// come near, as a cloud does, or water, or wax in a lamp. Written as data a hatchling writes. No imports but the clamps.
import type { Clamper } from "./creature-look-clamp.ts";

export const BLOB_LIMITS = { sets: 3, balls: 16, colours: 6 } as const;

/**
 * How the balls of a blob move. `drift`: wandering about the middle, a cloud that boils. `orbit`: round one large
 * ball, joining it and leaving it. `drip`: falling from one large ball and shrinking away, as water does. `rise`:
 * up from one large ball and gone, as steam, foam or a boiling pot.
 */
export const BLOB_KINDS = ["drift", "orbit", "drip", "rise"] as const;
export type BlobKind = (typeof BLOB_KINDS)[number];

/** Places and sizes in the creature's units. */
export type Blob = {
  kind: BlobKind;
  /** The anchor it moves with. `pos` is still where it is on the creature. */
  at: string;
  pos: [number, number, number];
  count: number;
  /** How large each ball is. The one large ball of `orbit`, `drip` and `rise` is half as large again. */
  size: number;
  /** Each ball takes the next. Where two meet, the larger has the say. */
  colours: string[];
  /** How far from the middle the balls go, each way. */
  reach: [number, number, number];
  /** How fast, 1 being its usual pace. */
  speed: number;
  /** 0: balls barely join. 1: they run together from far off, as a single soft mass. */
  melt: number;
  line: boolean;
};

export function blob(c: Clamper, raw: unknown, where: string, anchors: readonly string[] | undefined, ink: string): Blob {
  const r = c.object(raw);
  let at = typeof r.at === "string" && /^[a-zA-Z]{1,16}$/.test(r.at) ? r.at : "body";
  if (anchors && !anchors.includes(at)) at = "body";
  if (r.at !== undefined && at !== r.at) c.said(`${where}.at`, "not an anchor, body used");
  const colours = c.list(r.colours, BLOB_LIMITS.colours, `${where}.colours`).map((v, i) => c.colour(v, ink, `${where}.colours[${i}]`));
  return {
    kind: c.oneOf(r.kind, BLOB_KINDS, "drift", `${where}.kind`),
    at,
    pos: c.numbers(r.pos, 3, -3, 3, 0, `${where}.pos`),
    count: Math.round(c.number(r.count, 1, BLOB_LIMITS.balls, 6, `${where}.count`)),
    size: c.number(r.size, 0.03, 0.6, 0.15, `${where}.size`),
    colours: colours.length ? colours : [ink],
    reach: c.numbers(r.reach, 3, 0, 1.5, 0.2, `${where}.reach`),
    speed: c.number(r.speed, 0, 4, 1, `${where}.speed`),
    melt: c.number(r.melt, 0, 1, 0.5, `${where}.melt`),
    line: r.line !== false,
  };
}

// Pins: pages, and single records opened as a page, kept at the top of the rail. The owner pins as many as they like. Hatchlings share a few places.
import { z } from "zod";

/** How many pages hatchlings may keep pinned between them. The owner's pins are not counted. */
export const MAX_HATCHLING_PINS = 3;
/** A page the owner unpinned from a hatchling is not pinned again by one for this many days. */
export const PIN_REST_DAYS = 30;

export const Pin = z.strictObject({
  /** A page's id, or a record's: a record opens as a page and is pinned the same way. */
  page: z.string().regex(/^[pr]_[a-z0-9_]{1,48}$/),
  /** "user", or the id of the hatchling that pinned it. */
  by: z.string(),
  /** A hatchling's reason, in a few words. Shown when the pin is pointed at. */
  why: z.string().max(60).optional(),
  /** The last day a hatchling's pin stays, for something time sensitive. */
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  at: z.string(),
});
export type Pin = z.infer<typeof Pin>;

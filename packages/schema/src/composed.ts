// A record a hatchling delivers carries its own design: a flat A2UI component list from Egg's catalogue, in a
// format chosen for the content. It lives in the record's body, beside the owner's notes (plan/29-delivered-records.md).
import { z } from "zod";
import type { Collection, Field } from "./collection.ts";
import { Component } from "./page.ts";

export const PRESENT_FORMATS = ["document", "presentation", "action"] as const;
export type PresentFormat = (typeof PRESENT_FORMATS)[number];

export const Composition = z.strictObject({
  format: z.enum(PRESENT_FORMATS),
  components: z.array(Component).min(1).max(120),
  notes: z.string().max(20_000).optional(),
});
export type Composition = z.infer<typeof Composition>;

/** The design a record's body holds, or null when the body is plain notes or empty. */
export function compositionOf(body: unknown): Composition | null {
  const r = Composition.safeParse(body);
  return r.success ? r.data : null;
}

/** The owner's notes on a record, whether the body is plain text or a design with notes beside it. */
export function notesOf(body: unknown): string {
  if (typeof body === "string") return body;
  return compositionOf(body)?.notes ?? "";
}

/** The body after the owner edits the notes: a design keeps its components. */
export function withNotes(body: unknown, notes: string): unknown {
  const c = compositionOf(body);
  return c ? { ...c, notes } : notes;
}

/** Past this, text in one value is a wall to be designed, not a value to show in a row. */
export const LONG_TEXT = 80;

/** A text field that reads as prose: set to long, or holding a value too long or too many lines for one row. */
export function isLongText(field: Field, value: unknown): boolean {
  if (field.type !== "text") return false;
  if (field.input === "long") return true;
  return typeof value === "string" && (value.length > LONG_TEXT || value.includes("\n"));
}

/** A record of a collection that presents its records still waiting for its design. */
export function needsDesign(collection: Collection | undefined, body: unknown): boolean {
  return !!collection?.present && !compositionOf(body);
}

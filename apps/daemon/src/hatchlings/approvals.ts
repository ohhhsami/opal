// What a helper on this Mac may do alone, what asks first and what it may not do, read from its charter's access
// (plan/56-helper-charter.md). By default adding and changing records asks nobody; removing a record, touching a
// money field, and a change that removes or retypes structure ask, until the owner says not to ask about that again:
// by "Always" on a card, in their own words, or in the helper window.
import { type AccessLevel, type AccessRow, ACCESS_ROWS, assistantName, charterOf, type Definition, type Hatchling, levelOf, type Op, type Proposal, withAccess } from "@egg/schema";
import type { Services } from "../services.ts";
import { save } from "./profile.ts";

/** The access rows a change on this Mac falls under: what the owner can stop, or start, being asked about here. */
export const WAIVABLE = ["records.change", "records.remove", "money", "structure"] as const satisfies readonly AccessRow[];
export type Waivable = (typeof WAIVABLE)[number];
/** Cards held before the charter named the removal of records by its op. */
const OLD_NAMES: Record<string, Waivable> = { "record.delete": "records.remove" };

/** The fields an op writes. */
function written(op: Op, collectionOf: (id: string) => string | undefined): { collection?: string; fields: string[] } {
  if (op.op === "record.create") return { collection: op.collection, fields: Object.keys(op.data ?? {}) };
  if (op.op === "record.update") return { collection: collectionOf(op.id), fields: Object.keys(op.set ?? {}) };
  if (op.op === "link.set") return { collection: collectionOf(op.from), fields: [op.field] };
  return { fields: [] };
}

/** The rows a batch touches. */
function rowsOf(ops: Op[], def: Definition, collectionOf: (id: string) => string | undefined): Set<Waivable> {
  const rows = new Set<Waivable>();
  for (const op of ops) {
    rows.add(op.op === "record.delete" ? "records.remove" : "records.change");
    const w = written(op, collectionOf);
    const fields = w.collection ? def.collections[w.collection]?.fields ?? [] : [];
    if (w.fields.some((id) => fields.find((f) => f.id === id)?.type === "money")) rows.add("money");
  }
  return rows;
}

/** What in a batch needs the owner's yes. Empty means it applies at once. */
export function asksFor(h: Hatchling, ops: Op[], def: Definition, collectionOf: (id: string) => string | undefined): Waivable[] {
  return [...rowsOf(ops, def, collectionOf)].filter((r) => levelOf(h, r) === "ask");
}

/** What in a batch this helper may not do at all, as the owner reads it. Empty means it may. */
export function refusedFor(h: Hatchling, ops: Op[], def: Definition, collectionOf: (id: string) => string | undefined): string[] {
  return [...rowsOf(ops, def, collectionOf)].filter((r) => levelOf(h, r) === "never").map((r) => ACCESS_ROWS[r].label);
}

/** Reasons the gate holds a change that are not about structure: a hatchling, the house rules, the egg's settings. They always ask. */
const notStructure = (r: string) => /hatchling|house rules|egg's settings/i.test(r);

/** What a held change asks about, so "Always" knows what it stops asking. */
export const structureAsks = (reasons: string[]): Waivable[] => (reasons.some((r) => !notStructure(r)) ? ["structure"] : []);

/** The gate's reasons once the owner's "no need to ask" about structure is counted. */
export function structureWaived(h: Hatchling, reasons: string[]): string[] {
  return levelOf(h, "structure") === "do" ? reasons.filter(notStructure) : reasons;
}

/** A change this helper may not make: it removes or retypes structure and its access says never. */
export const structureRefused = (h: Hatchling, reasons: string[]): boolean => levelOf(h, "structure") === "never" && reasons.some((r) => !notStructure(r));

/** What "Always" on a card stops asking about. */
export const asksOf = (p: Proposal): Waivable[] =>
  p.kind === "data-ops" || p.kind === "definition" ? ((p.payload as { asks?: string[] }).asks ?? []).map((k) => OLD_NAMES[k] ?? (k as Waivable)) : [];

/** The kinds the older approval list waived, by row: cleared when the row is set, so the charter alone decides. */
const OLD_KINDS: Partial<Record<AccessRow, string>> = { "records.remove": "record.delete", money: "money", structure: "structure" };

/** One helper's access, row by row, as the owner or their words set it. */
export async function setAccess(s: Services, id: string, rows: AccessRow[], level: AccessLevel, author?: string): Promise<Hatchling> {
  const h = s.egg.definition.hatchlings[id];
  if (!h) throw new Error(`No assistant ${id}`);
  let next: Hatchling = { ...h };
  for (const row of rows) {
    const old = OLD_KINDS[row];
    if (old) next = { ...next, approval: { auto: next.approval.auto.filter((k) => k !== old), ask: next.approval.ask.filter((k) => k !== old) } };
    next = { ...next, charter: withAccess(next, row, level) };
  }
  if (rows.every((r) => charterOf(h).levels[r] === level)) return h;
  const words = rows.map((r) => ACCESS_ROWS[r].label.toLowerCase()).join(", ");
  const said = level === "do" ? "no longer asks about" : level === "ask" ? "asks again about" : "no longer may";
  return save(s, next, `${assistantName(h)} ${said} ${words}`, author);
}

/** The owner said not to ask this helper about these again, or to ask again. */
export const setAsking = (s: Services, id: string, about: Waivable[], ask: boolean, author?: string): Promise<Hatchling> =>
  setAccess(s, id, about, ask ? "ask" : "do", author);

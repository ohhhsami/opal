// What a hatchling on this Mac asks before doing (decided by the owner on 2026-11-30). Adding and changing records
// asks nobody. Removing a record, touching a money field, and a change that removes or retypes structure ask,
// until the owner says not to ask about that again: by "Always" on a card, or in their own words.
import { assistantName, type ApprovalKind, type Definition, type Hatchling, type Op, type Proposal } from "@egg/schema";
import type { Services } from "../services.ts";
import { save } from "./profile.ts";

/** What the owner can stop being asked about. */
export const WAIVABLE = ["record.delete", "money", "structure"] as const satisfies readonly ApprovalKind[];
export type Waivable = (typeof WAIVABLE)[number];

const waived = (h: Hatchling, k: ApprovalKind) => h.approval.auto.includes(k);

/** The fields an op writes. */
function written(op: Op, collectionOf: (id: string) => string | undefined): { collection?: string; fields: string[] } {
  if (op.op === "record.create") return { collection: op.collection, fields: Object.keys(op.data ?? {}) };
  if (op.op === "record.update") return { collection: collectionOf(op.id), fields: Object.keys(op.set ?? {}) };
  if (op.op === "link.set") return { collection: collectionOf(op.from), fields: [op.field] };
  return { fields: [] };
}

/** What in a batch needs the owner's yes. Empty means it applies at once. */
export function asksFor(h: Hatchling, ops: Op[], def: Definition, collectionOf: (id: string) => string | undefined): Waivable[] {
  const asks = new Set<Waivable>();
  for (const op of ops) {
    if (op.op === "record.delete" && !waived(h, "record.delete")) asks.add("record.delete");
    const w = written(op, collectionOf);
    const fields = w.collection ? def.collections[w.collection]?.fields ?? [] : [];
    if (!waived(h, "money") && w.fields.some((id) => fields.find((f) => f.id === id)?.type === "money")) asks.add("money");
  }
  return [...asks];
}

/** Reasons the gate holds a change that are not about structure: a hatchling, the house rules, the egg's settings. They always ask. */
const notStructure = (r: string) => /hatchling|house rules|egg's settings/i.test(r);

/** What a held change asks about, so "Always" knows what it stops asking. */
export const structureAsks = (reasons: string[]): Waivable[] => (reasons.some((r) => !notStructure(r)) ? ["structure"] : []);

/** The gate's reasons once the owner's "no need to ask" about structure is counted. */
export function structureWaived(h: Hatchling, reasons: string[]): string[] {
  return waived(h, "structure") ? reasons.filter(notStructure) : reasons;
}

/** What "Always" on a card stops asking about. */
export const asksOf = (p: Proposal): Waivable[] =>
  p.kind === "data-ops" || p.kind === "definition" ? ((p.payload as { asks?: Waivable[] }).asks ?? []) : [];

/** The owner said not to ask this hatchling about these again, or to ask again. */
export async function setAsking(s: Services, id: string, about: Waivable[], ask: boolean, author?: string): Promise<Hatchling> {
  const h = s.egg.definition.hatchlings[id];
  if (!h) throw new Error(`No assistant ${id}`);
  const auto = ask ? h.approval.auto.filter((k) => !about.includes(k as Waivable)) : [...new Set([...h.approval.auto, ...about])];
  const asked = ask ? [...new Set([...h.approval.ask, ...about])] : h.approval.ask.filter((k) => !about.includes(k as Waivable));
  const words = about.map((k) => (k === "record.delete" ? "removing records" : k)).join(", ");
  return save(s, { ...h, approval: { auto, ask: asked } }, `${assistantName(h)} ${ask ? "asks again about" : "no longer asks about"} ${words}`, author);
}

// A block is two things: a schema (here) and a React renderer (in ../render). The schema is the single source
// for the A2UI catalogue file, the short catalogue a hatchling reads, and the checker's rules.
import { z } from "zod";
import type { Prop } from "./props.ts";

export type Family =
  | "text" | "field" | "collection" | "summary" | "record" | "input" | "layout" | "navigation"
  | "sheet" | "presentation" | "media" | "hatchling" | "feedback";

export type RowsContext = { rowsOf: (id: string) => number; viewRows?: number };

export type BlockDef = {
  name: string;
  family: Family;
  oneLine: string;
  useWhen: string;
  notFor?: string;
  /** Where the block may sit. Omitted means anywhere. "Surface" means it may be the root. */
  allowedParents?: string[];
  props: Record<string, Prop>;
  /** Props a user can change in place. */
  editable: string[];
  /** Height in rows, for the fit check. A row is one line of content. */
  rows: number | ((props: Record<string, unknown>, ctx: RowsContext) => number);
  /** Counts toward limits the checker enforces. */
  tags?: ("summary" | "explains" | "embed" | "form-step" | "long-read" | "user-text")[];
  schema: z.ZodType;
};

const common = {
  id: z.string(),
  component: z.string(),
  "@metadata": z.strictObject({ extensions: z.strictObject({ why: z.string().max(200).optional() }) }).optional(),
};

const registry = new Map<string, BlockDef>();

export function defineBlock(def: Omit<BlockDef, "schema">): BlockDef {
  if (registry.has(def.name)) throw new Error(`Block ${def.name} is defined twice`);
  if (!/^[A-Z][A-Za-z0-9]*$/.test(def.name) || def.name === "Surface") throw new Error(`Bad block name ${def.name}`);
  for (const key of def.editable) if (!(key in def.props)) throw new Error(`${def.name}: editable prop ${key} does not exist`);
  // Unknown properties are errors: the object is strict.
  const schema = z.strictObject({ ...common, component: z.literal(def.name), ...Object.fromEntries(Object.entries(def.props).map(([k, p]) => [k, p.schema])) });
  const block: BlockDef = { ...def, schema };
  registry.set(def.name, block);
  return block;
}

export const blockOf = (name: string): BlockDef | undefined => registry.get(name);
export const allBlocks = (): BlockDef[] => [...registry.values()];
export const blocksOf = (family: Family): BlockDef[] => allBlocks().filter((b) => b.family === family);

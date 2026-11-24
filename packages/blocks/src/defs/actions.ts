// Behaviour is declared, never coded. An action names a function from this list; the checker rejects any other.
import { z } from "zod";
import type { Prop } from "./props.ts";

export const FUNCTIONS = {
  open: { describe: "Go to a page", args: z.strictObject({ page: z.string().regex(/^p_[a-z0-9_]+$/) }) },
  openRecord: { describe: "Open one record as a page", args: z.strictObject({ record: z.union([z.string(), z.strictObject({ "@path": z.string() })]) }) },
  createRecord: { describe: "Create a record, optionally with starting values keyed by field id", args: z.strictObject({ collection: z.string().regex(/^c_[a-z0-9_]+$/), data: z.record(z.string(), z.unknown()).optional() }) },
  setField: { describe: "Set one field of the record in context, or of a named record", args: z.strictObject({ record: z.union([z.string(), z.strictObject({ "@path": z.string() })]).optional(), field: z.string().regex(/^f_[a-z0-9_]+$/), value: z.unknown() }) },
  runHatchling: { describe: "Ask a hatchling to do a task", args: z.strictObject({ hatchling: z.string().regex(/^h_[a-z0-9_]+$/), task: z.string().max(200) }) },
  openStage: { describe: "Open the stage to talk with the hatchling", args: z.strictObject({}) },
} as const;
export type FunctionName = keyof typeof FUNCTIONS;

const call = z.strictObject({ "@call": z.enum(Object.keys(FUNCTIONS) as [FunctionName, ...FunctionName[]]), args: z.record(z.string(), z.unknown()).default({}) });
export const ActionSchema = z.strictObject({ functionCall: call });
export type Action = z.infer<typeof ActionSchema>;

export const action = (): Prop => {
  const make = (schema: z.ZodType, isOptional: boolean): Prop => ({ schema, meta: { kind: "action" }, isOptional, optional: () => make(schema.optional(), true) });
  return make(ActionSchema, false);
};

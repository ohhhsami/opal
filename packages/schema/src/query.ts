// A query is data, so the checker can verify it and the daemon can compile it.
import { z } from "zod";
import { CollectionId, FieldId } from "./ids.ts";
import { DATE_WINDOWS } from "./dates.ts";

const scalar = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const Condition = z.strictObject({
  field: FieldId,
  is: scalar.optional(),
  isNot: scalar.optional(),
  in: z.array(scalar).optional(),
  contains: z.string().optional(),
  gt: z.union([z.number(), z.string()]).optional(),
  gte: z.union([z.number(), z.string()]).optional(),
  lt: z.union([z.number(), z.string()]).optional(),
  lte: z.union([z.number(), z.string()]).optional(),
  within: z.enum(DATE_WINDOWS as [string, ...string[]]).optional(),
  empty: z.boolean().optional(),
});
export type Condition = z.infer<typeof Condition>;

export type Filter = { all: (Condition | Filter)[] } | { any: (Condition | Filter)[] };
export const Filter: z.ZodType<Filter> = z.lazy(() =>
  z.union([
    z.strictObject({ all: z.array(z.union([Condition, Filter])) }),
    z.strictObject({ any: z.array(z.union([Condition, Filter])) }),
  ]),
);

export const Sort = z.strictObject({ field: FieldId, dir: z.enum(["asc", "desc"]).default("asc") });
export type Sort = z.infer<typeof Sort>;

export const Aggregate = z.strictObject({
  fn: z.enum(["count", "sum", "avg", "min", "max"]),
  field: FieldId.optional(),
});
export type Aggregate = z.infer<typeof Aggregate>;

export const QuerySpec = z.strictObject({
  collection: CollectionId,
  filter: Filter.nullable().optional(),
  sort: z.array(Sort).optional(),
  group: FieldId.optional(),
  aggregate: Aggregate.optional(),
  search: z.string().max(200).optional(),
  limit: z.number().int().min(1).max(5000).optional(),
});
export type QuerySpec = z.infer<typeof QuerySpec>;

/** What a query returns. Rows for a plain query, a number for an aggregate, groups for a grouped aggregate. */
export type QueryResult =
  | { kind: "rows"; rows: EggRecord[] }
  | { kind: "value"; value: number | null }
  | { kind: "groups"; groups: { key: string | null; label: string; value: number | null }[] };

export type EggRecord = {
  id: string;
  collection: string;
  data: Record<string, unknown>;
  body?: unknown;
  createdAt: string;
  updatedAt: string;
  createdBy: string;
  deletedAt?: string | null;
};

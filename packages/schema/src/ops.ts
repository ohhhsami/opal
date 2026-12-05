// Ops: the one way to change data. The app, hatchlings and the cloud inbox all post the same batch.
import { z } from "zod";
import { CollectionId, FieldId, RecordId } from "./ids.ts";

export const Op = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("record.create"), collection: CollectionId, id: RecordId.optional(), data: z.record(z.string(), z.unknown()), body: z.unknown().optional() }),
  z.strictObject({ op: z.literal("record.update"), expectedRevision: z.string().optional(), id: RecordId, set: z.record(z.string(), z.unknown()), body: z.unknown().optional() }),
  z.strictObject({ op: z.literal("record.delete"), expectedRevision: z.string().optional(), id: RecordId }),
  z.strictObject({ op: z.literal("record.restore"), expectedRevision: z.string().optional(), id: RecordId }),
  z.strictObject({ op: z.literal("link.set"), expectedRevision: z.string().optional(), from: RecordId, field: FieldId, to: z.array(RecordId) }),
  z.strictObject({ op: z.literal("file.attach"), expectedRevision: z.string().optional(), record: RecordId, field: FieldId, file: z.strictObject({ id: z.string(), name: z.string() }) }),
]);
export type Op = z.infer<typeof Op>;
export type OpKind = Op["op"];

export const OpsBatch = z.strictObject({
  actor: z.string().min(1).max(64),
  run: z.string().optional(),
  reason: z.string().max(300).optional(),
  ops: z.array(Op).min(1).max(2000),
});
export type OpsBatch = z.infer<typeof OpsBatch>;

export type OpsResult = { batch: number; seq: number; created: string[] };

export type OpError = { index: number; code: "unknown_collection" | "unknown_field" | "bad_value" | "unknown_record" | "out_of_scope" | "invalid"; message: string };

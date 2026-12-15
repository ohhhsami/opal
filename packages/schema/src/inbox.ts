// The inbox a cloud half appends to. The cloud half proposes; only the local half changes the egg.
import { z } from "zod";
import { AppBinding } from "./app-access.ts";
import { Op } from "./ops.ts";

export const InboxKind = z.enum(["data-ops", "definition-patch", "finding", "file", "question"]);

export const InboxItem = z.strictObject({
  appBindings: z.array(AppBinding).optional(),
  appUses: z.array(AppBinding).optional(),
  request: z.object({ id:z.string(), text:z.string() }).optional(),
  seq: z.number().int().positive(),
  key: z.string().min(8),
  hatchling: z.string(),
  run: z.string(),
  at: z.string(),
  baseCommit: z.string().nullable(),
  kind: InboxKind,
  risk: z.enum(["auto", "ask"]),
  payload: z.unknown(),
  why: z.string().max(400),
  sources: z.array(z.string().url()).default([]),
});
export type InboxItem = z.infer<typeof InboxItem>;

export const DataOpsPayload = z.strictObject({ ops: z.array(Op).min(1) });
/** Whole-file replacements inside the definition repo. content null deletes the file. */
export const DefinitionPatchPayload = z.strictObject({ files: z.array(z.strictObject({ path: z.string(), content: z.string().nullable() })).min(1), summary: z.string().max(120) });
export const FindingPayload = z.strictObject({ title: z.string().max(80), card: z.unknown() });
export const FilePayload = z.strictObject({ name: z.string(), key: z.string(), snapshot: z.string().optional(), size: z.number().int().nonnegative(), mime: z.string().optional() });
export const QuestionPayload = z.strictObject({ question: z.string().max(160), options: z.array(z.string().max(60)).min(2).max(5) });

/** An item another Mac took: this Mac moves its cursor past it and changes nothing (plan/23-channels.md, "Several Macs"). */
export type InboxElsewhere = { seq: number; elsewhere: true };

export const InboxAck = z.strictObject({
  cursor: z.number().int().nonnegative(),
  /** The Mac that sends it: it records only what that Mac took. */
  mac: z.string().regex(/^[0-9a-f-]{36}$/).optional(),
  results: z.array(z.strictObject({ seq: z.number().int(), outcome: z.enum(["applied", "held", "rejected", "stale"]), note: z.string().max(300).optional() })),
});
export type InboxAck = z.infer<typeof InboxAck>;

/** What the local half sends up so the cloud half knows the egg, limited to the hatchling's read scope. */
export const Digest = z.strictObject({
  commit: z.string().nullable(),
  definition: z.record(z.string(), z.string()),
  extract: z.record(z.string(), z.array(z.record(z.string(), z.unknown()))),
  notes: z.string(),
  hatchling: z.unknown(),
  sentAt: z.string(),
});
export type Digest = z.infer<typeof Digest>;

// Turns what a run proposes into an inbox item, or says why not. A cloud half can only propose.
import { z } from "zod";
import {
  CARD_KINDS, CardContent, DataOpsPayload, DefinitionPatchPayload, FilePayload, InboxKind, QuestionPayload,
  type Hatchling, type InboxItem,
} from "@egg/schema";
import type { NewItem } from "./inbox.ts";

/** A finding is a card without an id. The local half places it. */
export const FindingCard = z.strictObject({ kind: z.enum(CARD_KINDS), content: CardContent });
const Finding = z.strictObject({ title: z.string().min(1).max(80), card: FindingCard });

export const Proposal = z.strictObject({
  kind: InboxKind,
  payload: z.unknown(),
  why: z.string().min(1).max(400),
  sources: z.array(z.string().url()).max(40).default([]),
  /** A run may raise the risk. It can never lower it. */
  risk: z.enum(["auto", "ask"]).optional(),
  key: z.string().min(8).max(80).optional(),
});
export type Proposal = z.infer<typeof Proposal>;

const PAYLOADS = {
  "data-ops": DataOpsPayload,
  "definition-patch": DefinitionPatchPayload,
  finding: Finding,
  file: FilePayload,
  question: QuestionPayload,
} as const;

export type Checked = { ok: true; item: NewItem } | { ok: false; errors: string[] };

export async function checkProposal(input: unknown, hatchling: Hatchling, run: { id: string; baseCommit: string | null }): Promise<Checked> {
  const outer = Proposal.safeParse(input);
  if (!outer.success) return { ok: false, errors: issues(outer.error) };
  const p = outer.data;
  const inner = PAYLOADS[p.kind].safeParse(p.payload);
  if (!inner.success) return { ok: false, errors: issues(inner.error, "payload") };

  const errors: string[] = [];
  if (p.kind === "finding" && hatchling.scope.internet !== false && p.sources.length === 0) {
    errors.push("sources: a finding needs at least one source URL");
  }
  if (p.kind === "definition-patch" && (hatchling.scope.definition === false || (Array.isArray(hatchling.scope.definition) && hatchling.scope.definition.length === 0))) {
    errors.push("kind: this hatchling may not change the definition");
  }
  if (p.kind === "data-ops") {
    for (const op of (inner.data as z.infer<typeof DataOpsPayload>).ops) {
      if (op.op === "record.create" && !mayWrite(hatchling.scope.write, op.collection)) errors.push(`payload: ${op.collection} is outside the write scope`);
    }
  }
  if (errors.length) return { ok: false, errors };

  const key = p.key ?? (await deriveKey(run.id, p.kind, inner.data));
  return {
    ok: true,
    item: { key, run: run.id, baseCommit: run.baseCommit, kind: p.kind, risk: p.risk === "ask" ? "ask" : riskOf(p.kind, inner.data, hatchling), payload: inner.data, why: p.why, sources: p.sources },
  };
}

/** A first guess only. The local half decides the final risk. */
export function riskOf(kind: InboxItem["kind"], payload: unknown, hatchling: Hatchling): InboxItem["risk"] {
  if (kind === "definition-patch" || kind === "question") return "ask";
  if (kind !== "data-ops") return "auto";
  const ops = (payload as z.infer<typeof DataOpsPayload>).ops;
  return ops.every((op) => hatchling.approval.auto.includes(op.op) && !hatchling.approval.ask.includes(op.op)) ? "auto" : "ask";
}

const mayWrite = (write: string[], collection: string): boolean =>
  write.some((r) => r === "*" || r === collection || r.startsWith(`${collection}.`));

/** The same proposal twice in one run gets the same key, so a retry cannot double it. */
export async function deriveKey(run: string, kind: string, payload: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(`${run}\n${kind}\n${stable(payload)}`);
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return `k_${[...hash.slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

const issues = (error: z.ZodError, prefix = ""): string[] =>
  error.issues.slice(0, 8).map((i) => `${[prefix, ...i.path].filter((s) => s !== "").join(".") || "proposal"}: ${i.message}`);

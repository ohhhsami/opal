// What a run may ask of its object from inside the machine. These are the only ways out, and none changes the egg.
import { ACCESS_ROWS, DataOpsPayload, levelOf, rowOfAction, type Approval } from "@egg/schema";
import type { Core } from "./core.ts";
import { errorText } from "./http.ts";
import { LIBRARY } from "./machine/env.ts";
import { keepInR2 } from "./machine/library.ts";
import { addSupervised, listSupervised, removeSupervised, startSupervised, stopSupervised, type Supervised } from "./machine/processes.ts";
import { deriveKey } from "./store/proposals.ts";
import { safeKey } from "./routes.ts";
import { expireApprovals, getApproval, requestApproval } from "./store/approvals.ts";
import { checkProposal } from "./store/proposals.ts";
import { activeRun } from "./store/runs.ts";
import { getBlob, getMeta, setMeta } from "./store/sql.ts";

const MEMORY_MAX = 8_000;
const NO_RUN = "No run is going. Proposals and approvals belong to a run.";

export type Proposed = { ok: true; seq: number; key: string; fresh: boolean } | { ok: false; errors: string[] };

export async function propose(core: Core, input: unknown): Promise<Proposed> {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { ok: false, errors: [NO_RUN] };
  let proposal = input;
  try {
    proposal = await withFile(core, input, run.id);
  } catch (cause) {
    return { ok: false, errors: [`payload: ${errorText(cause)}`] };
  }
  const checked = await checkProposal(proposal, core.identity().hatchling, { id: run.id, baseCommit: run.base_commit });
  if (!checked.ok) return checked;
  if (run.trigger === "schedule" && checked.item.kind === "data-ops") {
    const stored = getBlob(core.sql, `revisions:${run.id}`);
    const revisions: Record<string,string> = stored ? JSON.parse(stored) : getMeta<Record<string,string>>(core.sql, `revisions:${run.id}`) ?? {};
    const payload = DataOpsPayload.parse(checked.item.payload);
    for (const op of payload.ops) {
      if (op.op === "record.create") continue;
      const id = op.op === "link.set" ? op.from : op.op === "file.attach" ? op.record : op.id;
      if (!revisions[id]) return { ok: false, errors: [`No observed revision for ${id}`] };
      op.expectedRevision = revisions[id];
    }
    checked.item.payload = payload;
  }
  const appended = core.append(checked.item);
  if (appended.fresh) core.log("note", `Proposed ${checked.item.kind} #${appended.seq}: ${checked.item.why}`, run.id);
  return { ok: true, ...appended };
}

/** A file proposal names a path. The file is copied to R2 here, so the local half can fetch it while the machine sleeps. */
async function withFile(core: Core, input: unknown, run: string): Promise<unknown> {
  if (!input || typeof input !== "object" || (input as { kind?: unknown }).kind !== "file") return input;
  const payload = (input as {payload?: {path?: unknown; key?: unknown}}).payload;
  const given = payload?.path ?? payload?.key;
  if (typeof given !== "string") throw new Error("A file proposal needs its Library path");
  const key = safeKey(given.startsWith(`${LIBRARY}/`) ? given.slice(LIBRARY.length + 1) : given);
  if (!key) throw new Error("path: must be a file under /workspace/library");
  const snapshot = "snapshots/" + await deriveKey(run, "file", { key, proposal: (input as {key?: string}).key ?? null });
  const kept = await keepInR2(core.machine, core.env.WORKSPACES, core.object, key, snapshot);
  return { ...input, payload: { name: key.slice(key.lastIndexOf("/") + 1), key, snapshot, ...kept } };
}

export function askApproval(core: Core, action: string, detail: string): Approval | { error: string } {
  const run = activeRun(core.sql);
  if (!run || run.status !== "running") return { error: NO_RUN };
  if (!action.trim()) return { error: "action: say what you want to do" };
  // The helper's charter decides first: never is refused here, do needs no card (plan/56-helper-charter.md).
  const row = rowOfAction(action.trim());
  const level = row ? levelOf(core.identity().hatchling, row) : "ask";
  if (row && level === "never") return { error: `Not allowed: your access says never for ${ACCESS_ROWS[row].label.toLowerCase()}` };
  // Only the worker's verified app tools can grant automatic access. A matching title is free text.
  const allowed = level === "do" && row !== "apps.read" && row !== "signin";
  const card = requestApproval(core.sql, { run: run.id, action, detail, scheduled: run.trigger === "schedule", allowed }, new Date());
  core.log("approval", card.status === "always" ? `Allowed by rule: ${card.action}` : `Asked: ${card.action}`, run.id);
  return card;
}

export function approvalStatus(core: Core, id: string): Approval | null {
  expireApprovals(core.sql, new Date());
  return getApproval(core.sql, id);
}

/** The hatchling's own cloud memory. It outlives a machine reset and is read into every brief. */
export function remember(core: Core, text: string): { ok: boolean } {
  const line = text.trim().replace(/\s+/g, " ").slice(0, 500);
  if (!line) return { ok: false };
  const memory = `${getMeta<string>(core.sql, "memory") ?? ""}\n- ${line}`.trim();
  setMeta(core.sql, "memory", memory.length > MEMORY_MAX ? memory.slice(memory.indexOf("\n", memory.length - MEMORY_MAX) + 1) : memory);
  core.log("note", `Remembered: ${line}`, activeRun(core.sql)?.id ?? null);
  return { ok: true };
}

export async function supervise(core: Core, op: string, name: string, command: string): Promise<{ ok: boolean; error?: string; programs: Supervised[] }> {
  const { sql, machine } = core;
  let error: string | null = null;
  if (op === "add") {
    error = addSupervised(sql, name, command, new Date());
    if (!error) {
      core.log("command", `Supervise ${name}: ${command}`);
      await startSupervised(machine, sql);
    }
  } else if (op === "rm") {
    if (removeSupervised(sql, name)) await stopSupervised(machine, name);
    else error = `no supervised program named ${name}`;
  } else if (op !== "list") {
    error = "use add, rm or list";
  }
  return { ok: !error, ...(error ? { error } : {}), programs: listSupervised(sql) };
}

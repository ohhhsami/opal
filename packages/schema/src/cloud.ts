// The contract between the local half (the daemon) and a hatchling's cloud half (the Cloudflare worker).
// Every request carries "Authorization: Bearer <token>". Paths are under /h/<hatchling id>.
import { z } from "zod";
import { Hatchling } from "./hatchling.ts";

export const CLOUD_ROUTES = {
  provision: "POST /h/:id/provision",   // body Provision. Creates the object and its computer. Idempotent.
  digest: "PUT /h/:id/digest",          // body Digest. What the cloud half may know about the egg.
  state: "GET /h/:id/state",            // -> CloudState
  run: "POST /h/:id/run",               // body { task?: string }. Runs now. -> { run }
  stop: "POST /h/:id/stop",
  inbox: "GET /h/:id/inbox?after=N",    // -> { items: InboxItem[], cursor: number }. The pull is the source of truth.
  ack: "POST /h/:id/ack",               // body InboxAck
  activity: "GET /h/:id/activity?after=N", // -> { entries: ActivityEntry[] }
  library: "GET /h/:id/library",        // -> { files: LibraryFile[] }
  file: "GET /h/:id/files/:key",        // -> the bytes
  approvals: "GET /h/:id/approvals",    // -> { approvals: Approval[] }
  approve: "POST /h/:id/approvals/:approval", // body { decision: "once" | "always" | "deny" }
  terminal: "POST /h/:id/terminal",     // body { command } -> streamed output (text/event-stream)
  screen: "GET /h/:id/screen",          // WebSocket upgrade: the desktop stream. ?control=1 to take over.
  reset: "POST /h/:id/reset",           // rebuild the machine from the base image and the workspace
  remove: "DELETE /h/:id",
  vaultPut: "PUT /vault/:name",         // body { value, hosts: string[] }. The model never sees the value.
  vaultList: "GET /vault",              // -> { names: { name, hosts }[] }
  nudge: "GET /nudge",                  // WebSocket: a message whenever any inbox grows. Only a nudge.
} as const;

export const Provision = z.strictObject({ hatchling: Hatchling, egg: z.string(), model: z.string().optional() });
export type Provision = z.infer<typeof Provision>;

export type CloudState = {
  hatchling: string;
  status: "asleep" | "waking" | "idle" | "running" | "waiting-approval" | "over-budget" | "error";
  nextRun: string | null;
  lastRun: { id: string; at: string; outcome: string; tokens: number } | null;
  inboxSeq: number;
  ackedSeq: number;
  budget: { tokensToday: number; runsToday: number; tokensPerRun: number; runsPerDay: number };
  machine: { exists: boolean; snapshotAt: string | null; workspaceBackupAt: string | null };
};

export type ActivityEntry = { seq: number; at: string; run: string | null; kind: "command" | "visit" | "file" | "model" | "approval" | "note" | "error"; text: string };
export type LibraryFile = { key: string; name: string; size: number; at: string; mime?: string };
export type Approval = { id: string; at: string; run: string; action: string; detail: string; expiresAt: string; status: "waiting" | "once" | "always" | "deny" | "expired" };

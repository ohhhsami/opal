// A hatchling is a file: an agent with a job, a scope the daemon enforces, and a budget.
import { z } from "zod";
import { HatchlingId } from "./ids.ts";

export const HATCHLING_KINDS = ["first", "keeper", "tidier", "analyst", "reviewer", "grounder", "researcher"] as const;
export type HatchlingKind = (typeof HATCHLING_KINDS)[number];

/** "c_orders" for a whole collection, "c_orders.f_price" for one field, "*" for everything. */
const ScopeRef = z.string().regex(/^(\*|c_[a-z0-9_]+(\.f_[a-z0-9_]+)?)$/);

export const Scope = z.strictObject({
  read: z.array(ScopeRef).default([]),
  write: z.array(ScopeRef).default([]),
  /** May it change the definition, and where. true means everything but hatchlings and rules. */
  definition: z.union([z.boolean(), z.array(z.enum(["collections", "views", "pages", "recipes", "hatchlings", "rules", "migrations"]))]).default(false),
  internet: z.union([z.boolean(), z.array(z.string())]).default(false),
});
export type Scope = z.infer<typeof Scope>;

/**
 * What wakes a hatchling besides its schedule.
 * "records": its collections changed (local, at most hourly, a few minutes after the last change).
 * "webhook": a POST to its address in the cloud. Needs a cloud half. The address is derived from the cloud token.
 */
export const Watch = z.discriminatedUnion("kind", [
  z.strictObject({ id: z.string().regex(/^w_[a-z0-9_]{1,32}$/), kind: z.literal("records"), collections: z.array(z.string().regex(/^c_[a-z0-9_]+$/)).default([]) }),
  z.strictObject({ id: z.string().regex(/^w_[a-z0-9_]{1,32}$/), kind: z.literal("webhook"), name: z.string().min(1).max(40) }),
]);
export type Watch = z.infer<typeof Watch>;

export const OP_KINDS = ["record.create", "record.update", "record.delete", "record.restore", "link.set", "file.attach"] as const;

export const Hatchling = z.strictObject({
  id: HatchlingId,
  name: z.string().max(24).nullable().default(null),
  job: z.string().min(1).max(120),
  kind: z.enum(HATCHLING_KINDS),
  runs: z.enum(["local", "cloud+local"]).default("local"),
  /** "manual", "after-build", "hourly", "daily 07:00", "weekly mon 09:00". */
  schedule: z.string().regex(/^(manual|after-build|hourly|daily \d{2}:\d{2}|weekly (mon|tue|wed|thu|fri|sat|sun) \d{2}:\d{2})$/).default("manual"),
  scope: Scope,
  approval: z.strictObject({ auto: z.array(z.enum(OP_KINDS)).default([]), ask: z.array(z.enum(OP_KINDS)).default([]) }).default({ auto: [], ask: [] }),
  budget: z.strictObject({ tokensPerRun: z.number().int().positive(), runsPerDay: z.number().int().positive() }),
  model: z.string().optional(),
  agent: z.enum(["claude", "acp"]).optional(),
  /** The module it looks after. Every module has one keeper. */
  module: z.string().optional(),
  watch: z.array(Watch).max(8).optional(),
  createdBy: z.string(),
  why: z.string().min(1).max(200),
});
export type Hatchling = z.infer<typeof Hatchling>;

export const FIRST_HATCHLING: Hatchling = {
  id: "h_first",
  name: null,
  job: "Talk with you, plan and build the app",
  kind: "first",
  runs: "local",
  schedule: "manual",
  scope: { read: ["*"], write: ["*"], definition: ["collections", "views", "pages", "recipes", "migrations"], internet: false },
  approval: { auto: ["record.create", "record.update", "link.set"], ask: ["record.delete"] },
  budget: { tokensPerRun: 400000, runsPerDay: 200 },
  createdBy: "egg",
  why: "Every egg starts with one hatchling you talk to",
};

export function scopeAllows(refs: string[], collection: string, field?: string): boolean {
  return refs.some((r) => r === "*" || r === collection || (field !== undefined && r === `${collection}.${field}`));
}

/** Is `inner` no wider than `outer`? The stork refuses a newcomer with more reach than its requester. */
export function scopeWithin(inner: Scope, outer: Scope): boolean {
  const covers = (wide: string[], ref: string) => wide.includes("*") || wide.includes(ref) || wide.includes(ref.split(".")[0]!);
  const defs = (s: Scope) => (s.definition === true ? ["collections", "views", "pages", "recipes", "migrations"] : s.definition || []);
  return inner.read.every((r) => covers(outer.read, r)) &&
    inner.write.every((r) => covers(outer.write, r)) &&
    defs(inner).every((d) => defs(outer).includes(d as never));
}

/** When a schedule is next due after `after`. null for manual and after-build. */
export function nextDue(schedule: string, after: Date): Date | null {
  const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  if (schedule === "hourly") return new Date(after.getTime() + 3600_000);
  let m = /^daily (\d{2}):(\d{2})$/.exec(schedule);
  if (m) {
    const d = new Date(after.getFullYear(), after.getMonth(), after.getDate(), Number(m[1]), Number(m[2]));
    if (d <= after) d.setDate(d.getDate() + 1);
    return d;
  }
  m = /^weekly (\w{3}) (\d{2}):(\d{2})$/.exec(schedule);
  if (m) {
    const d = new Date(after.getFullYear(), after.getMonth(), after.getDate(), Number(m[2]), Number(m[3]));
    d.setDate(d.getDate() + ((days.indexOf(m[1]!) - d.getDay() + 7) % 7));
    if (d <= after) d.setDate(d.getDate() + 7);
    return d;
  }
  return null;
}

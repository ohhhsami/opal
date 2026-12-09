// A hatchling is a file: an agent with a job, a scope the daemon enforces, and a budget.
import { z } from "zod";
import { CREATURE_REF } from "./creature.ts";
import { HatchlingId } from "./ids.ts";
import { Charter } from "./charter.ts";
import { Lesson } from "./lesson.ts";
import { MANNER_MAX, PERSONALITY_ID } from "./personality.ts";

export const HATCHLING_KINDS = ["first", "keeper", "tidier", "analyst", "reviewer", "grounder", "researcher"] as const;
export type HatchlingKind = (typeof HATCHLING_KINDS)[number];

/** The creatures a hatchling can be. The same list as the shell's, which draws them. */
export const HATCHLING_SPECIES = ["chick", "puppy", "kitten", "duckling", "bunny", "penguin", "fox", "owl", "hamster", "bluebird"] as const;
export type HatchlingSpecies = (typeof HATCHLING_SPECIES)[number];

/** How its voice sounds: a pass over whichever voice speaks, on this computer. "plain" leaves it as it is. */
export const CUTE_TONES = ["cute", "chirpy", "soft", "tiny"] as const;
export const VOICE_TONES = [...CUTE_TONES, "plain", "goblin", "orc", "robot", "pixel", "glitch"] as const;
export type VoiceTone = (typeof VOICE_TONES)[number];
/** What a helper sounds like when neither a tone nor its personality says: `toneFor` in character.ts decides. Opal has no body and no tone: it speaks plainly. */
export const DEFAULT_TONE: VoiceTone = "cute";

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

/** A trigger's id. Also the last part of a webhook's address, so it never changes once made. */
const TriggerId = z.string().regex(/^w_[a-z0-9_]{1,32}$/);

/** A clock time a routine runs at: "hourly", "daily 07:00", "weekdays 07:00", "weekly mon 09:00", or once, "once 2026-12-01 15:00". */
export const EVERY = /^(hourly|(daily|weekdays) \d{2}:\d{2}|weekly (mon|tue|wed|thu|fri|sat|sun) \d{2}:\d{2}|once \d{4}-\d{2}-\d{2} \d{2}:\d{2})$/;

/**
 * What wakes a hatchling besides its schedule. Kept for hatchling files written before routines.
 * "records": its collections changed (local, at most hourly, a few minutes after the last change).
 * "webhook": a POST to its address in the cloud. Needs a cloud half. The address is derived from the cloud token.
 */
export const Watch = z.discriminatedUnion("kind", [
  z.strictObject({ id: TriggerId, kind: z.literal("records"), collections: z.array(z.string().regex(/^c_[a-z0-9_]+$/)).default([]) }),
  z.strictObject({ id: TriggerId, kind: z.literal("webhook"), name: z.string().min(1).max(40) }),
]);
export type Watch = z.infer<typeof Watch>;

/** Where app events come from (plan/41-app-events.md). A trigger names its source, so another can be added beside the first. */
export const SOURCES = ["composio"] as const;
export type SourceName = (typeof SOURCES)[number];
/** An app or one of its events, by the name its source gives it: "gmail", "GMAIL_NEW_GMAIL_MESSAGE". */
const SourceSlug = z.string().regex(/^[A-Za-z0-9_.-]{1,80}$/);
/** An event's few settings, as the owner filled them in. Never a secret: sign-ins are kept by the source. */
export const TriggerSettings = z.record(z.string().regex(/^[A-Za-z0-9_.-]{1,60}$/), z.union([z.string().max(400), z.number(), z.boolean()]))
  .refine((v) => Object.keys(v).length <= 12, "at most 12 settings");
export type TriggerSettings = z.infer<typeof TriggerSettings>;

/** What starts a routine: a time, its records changing, a webhook, an event in an app, or a build. A routine with none runs when asked. */
export const Trigger = z.discriminatedUnion("kind", [
  z.strictObject({ id: TriggerId, kind: z.literal("time"), every: z.string().regex(EVERY) }),
  z.strictObject({ id: TriggerId, kind: z.literal("records"), collections: z.array(z.string().regex(/^c_[a-z0-9_]+$/)).default([]) }),
  z.strictObject({ id: TriggerId, kind: z.literal("webhook"), name: z.string().min(1).max(40) }),
  z.strictObject({ id: TriggerId, kind: z.literal("build") }),
  /** Something happened in an app the owner connected. `name` is what the owner reads: "Gmail: New message". Needs a cloud half. */
  z.strictObject({ id: TriggerId, kind: z.literal("app"), source: z.enum(SOURCES).default("composio"), app: SourceSlug, event: SourceSlug, name: z.string().min(1).max(60), settings: TriggerSettings.optional() }),
]);
export type Trigger = z.infer<typeof Trigger>;

/** One job a hatchling does on its own: what it does, and what starts it. A hatchling has as many as it needs. */
export const Routine = z.strictObject({
  id: z.string().regex(/^r_[a-z0-9_]{1,32}$/),
  name: z.string().min(1).max(40),
  /** The instructions for each run, in the owner's words. */
  do: z.string().min(1).max(1000),
  /** The same as a few short steps, for the owner to read. Optional. */
  steps: z.array(z.string().min(1).max(80)).max(8).optional(),
  when: z.array(Trigger).max(6).default([]),
  paused: z.boolean().optional(),
  /** What it must always do, and what it must never do, in the owner's words. */
  dos: z.array(z.string().min(1).max(120)).max(8).optional(),
  donts: z.array(z.string().min(1).max(120)).max(8).optional(),
  /** What the owner showed it in its browser. Only a hatchling with a computer in the cloud has one. */
  lesson: Lesson.optional(),
});
export type Routine = z.infer<typeof Routine>;

export const OP_KINDS = ["record.create", "record.update", "record.delete", "record.restore", "link.set", "file.attach"] as const;
/** What an approval rule covers: one kind of op, any change to a money field, or a change that removes or retypes structure. */
export const APPROVAL_KINDS = [...OP_KINDS, "money", "structure"] as const;
export type ApprovalKind = (typeof APPROVAL_KINDS)[number];

export const Hatchling = z.strictObject({
  id: HatchlingId,
  name: z.string().max(24).nullable().default(null),
  /**
   * The creature it is, chosen by the owner: a reference (plan/37-creatures.md), one of the ten, a Monster, or
   * `own:<id>` for one made in this egg. Left out, it follows from the egg's name and the id.
   */
  species: z.string().regex(CREATURE_REF).optional(),
  /** How its voice sounds. Left out, cute. */
  tone: z.enum(VOICE_TONES).optional(),
  /** Its manner of speaking: an id from personality.ts, or "none". Left out, the one that goes with its body, and for Opal none. */
  personality: z.string().regex(PERSONALITY_ID).optional(),
  /** How it talks, in the owner's own words: said in place of its personality's manner. */
  manner: z.string().min(1).max(MANNER_MAX).optional(),
  job: z.string().min(1).max(120),
  kind: z.enum(HATCHLING_KINDS),
  runs: z.enum(["local", "cloud+local"]).default("local"),
  /** Before routines: "manual", "after-build", "hourly", "daily 07:00", "weekly mon 09:00". Read through `routinesOf`. */
  schedule: z.string().regex(/^(manual|after-build|hourly|daily \d{2}:\d{2}|weekly (mon|tue|wed|thu|fri|sat|sun) \d{2}:\d{2})$/).default("manual"),
  scope: Scope,
  approval: z.strictObject({ auto: z.array(z.enum(APPROVAL_KINDS)).default([]), ask: z.array(z.enum(APPROVAL_KINDS)).default([]) }).default({ auto: [], ask: [] }),
  /** Its charter: what is handed to it, its access, what it brings back, how far past the ask it goes (plan/56-helper-charter.md). Read through `charterOf`. */
  charter: Charter.optional(),
  budget: z.strictObject({ tokensPerRun: z.number().int().positive(), runsPerDay: z.number().int().positive() }),
  model: z.string().optional(),
  agent: z.enum(["claude", "acp"]).optional(),
  /** The module it looks after. Every module has one keeper. */
  module: z.string().optional(),
  /** Before routines. Read through `routinesOf`. */
  watch: z.array(Watch).max(8).optional(),
  /** Its jobs. When absent, one is made from `schedule` and `watch`. */
  routines: z.array(Routine).max(12).optional(),
  createdBy: z.string(),
  why: z.string().min(1).max(200),
});
export type Hatchling = z.infer<typeof Hatchling>;

const ROLE_NAMES: Record<HatchlingKind, string> = {
  first: "Opal", keeper: "Keeper", tidier: "Tidier", analyst: "Analyst",
  reviewer: "Reviewer", grounder: "Grounder", researcher: "Researcher",
};

export function assistantName(h: Pick<Hatchling, "name" | "kind"> | undefined): string {
  return h ? h.name ?? ROLE_NAMES[h.kind] : "Helper";
}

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
  why: "Opal is the main assistant for this workspace",
};

/**
 * A hatchling working on the owner's Mac may change anything in the egg: every collection's data and the whole
 * definition, as Opal may. Its module is what it looks after, not a fence: work there can need
 * changes elsewhere. What may leave the Mac still follows its file, and a cloud half keeps its file's scope.
 */
export function onThisMac(h: Hatchling): Hatchling {
  return { ...h, scope: { ...h.scope, read: ["*"], write: ["*"], definition: FIRST_HATCHLING.scope.definition } };
}

export function scopeAllows(refs: string[], collection: string, field?: string): boolean {
  return refs.some((r) => r === "*" || r === collection || (field !== undefined && r === `${collection}.${field}`));
}

/** Is `inner` no wider than `outer`? The bus refuses a newcomer with more reach than its requester. */
export function scopeWithin(inner: Scope, outer: Scope): boolean {
  const covers = (wide: string[], ref: string) => wide.includes("*") || wide.includes(ref) || wide.includes(ref.split(".")[0]!);
  const defs = (s: Scope) => (s.definition === true ? ["collections", "views", "pages", "recipes", "migrations"] : s.definition || []);
  return inner.read.every((r) => covers(outer.read, r)) &&
    inner.write.every((r) => covers(outer.write, r)) &&
    defs(inner).every((d) => defs(outer).includes(d as never));
}

/** When a schedule is next due after `after`. null for manual and after-build, and for a "once" already past. */
export function nextDue(schedule: string, after: Date): Date | null {
  const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  if (schedule === "hourly") return new Date(after.getTime() + 3600_000);
  let m = /^once (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(schedule);
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]));
    return d > after ? d : null;
  }
  m = /^(daily|weekdays) (\d{2}):(\d{2})$/.exec(schedule);
  if (m) {
    const d = new Date(after.getFullYear(), after.getMonth(), after.getDate(), Number(m[2]), Number(m[3]));
    if (d <= after) d.setDate(d.getDate() + 1);
    if (m[1] === "weekdays") while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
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

// A helper's charter, the same four parts for every helper (the owner, 2026-12-09, plan/56-helper-charter.md):
// what is handed to it, what it may do alone and what asks first, what it brings back and how, and how far past the
// ask it goes. Each part is the owner's own text. The app reads the access text into levels, one per row of the table
// below, and holds the helper to them wherever that kind of thing happens.
import { z } from "zod";
import type { Hatchling, HatchlingKind } from "./hatchling.ts";

/** How a helper may do one kind of thing: on its own, with the owner's yes, or not at all. */
export const ACCESS_LEVELS = ["do", "ask", "never"] as const;
export type AccessLevel = (typeof ACCESS_LEVELS)[number];

/**
 * The kinds of thing access is set for, each with the levels it may take and its level when nothing says.
 * The owner already granted access in Apps (E7, E9). Reading an existing connection
 * and opening a saved sign-in inherit that grant. Changes and payments have their own rules.
 */
export const ACCESS_ROWS = {
  "records.change": { label: "Add and change records", levels: ["do", "ask", "never"], default: "do" },
  "records.remove": { label: "Remove records", levels: ["do", "ask", "never"], default: "ask" },
  money: { label: "Money fields", levels: ["do", "ask", "never"], default: "ask" },
  structure: { label: "Remove or retype structure", levels: ["do", "ask", "never"], default: "ask" },
  "apps.read": { label: "Read connected apps", levels: ["do", "never"], default: "do" },
  "apps.change": { label: "Make changes in apps", levels: ["do", "ask", "never"], default: "ask" },
  signin: { label: "Use saved website sign-ins", levels: ["do", "never"], default: "do" },
  pay: { label: "Pay", levels: ["ask", "never"], default: "ask" },
  message: { label: "Message people", levels: ["ask", "never"], default: "ask" },
  publish: { label: "Publish", levels: ["ask", "never"], default: "ask" },
  post: { label: "Post in the world", levels: ["ask", "never"], default: "ask" },
} as const satisfies Record<string, { label: string; levels: readonly AccessLevel[]; default: AccessLevel }>;
export type AccessRow = keyof typeof ACCESS_ROWS;
export const ACCESS_ROW_IDS = Object.keys(ACCESS_ROWS) as AccessRow[];
export const SHARED_APP_ROWS = ["apps.read", "signin"] as const satisfies readonly AccessRow[];

/** The four parts, the same for every helper. What each says is the owner's own text. */
export const CHARTER_PARTS = ["responsibility", "access", "outcome", "proactive"] as const;
export type CharterPart = (typeof CHARTER_PARTS)[number];
export const CHARTER_PART_NAMES: Record<CharterPart, string> = { responsibility: "Responsibility", access: "Access", outcome: "Outcome", proactive: "Initiative" };

const Text = z.string().trim().min(1).max(1200);
const Levels = z.partialRecord(z.enum(ACCESS_ROW_IDS as [AccessRow, ...AccessRow[]]), z.enum(ACCESS_LEVELS)).transform(levels => {
  // Discard the old per-use prompts, including in older access objects. Never stays explicit.
  for (const row of SHARED_APP_ROWS) if (levels[row] === "ask") delete levels[row];
  return levels;
});

/** An older file kept topics, access levels, formats and a level number: its levels are kept, the rest falls to the kind's text. */
const fromOlder = (v: unknown): unknown => {
  if (!v || typeof v !== "object") return v;
  const o = { ...(v as Record<string, unknown>) };
  if (o.access && typeof o.access === "object") { o.levels = { ...(o.access as object), ...((o.levels as object) ?? {}) }; delete o.access; }
  for (const k of CHARTER_PARTS) if (o[k] !== undefined && typeof o[k] !== "string") delete o[k];
  return o;
};

export const Charter = z.preprocess(fromOlder, z.strictObject({
  /** What is handed to it. Opal reads it to choose who gets a piece of work. */
  responsibility: Text.optional(),
  /** What it may do alone, what asks first, what never. The app reads it into `levels`. */
  access: Text.optional(),
  /** What it brings back, how it presents it, and how much of the job. */
  outcome: Text.optional(),
  /** How far past the ask it goes, and whether it pushes back. */
  proactive: Text.optional(),
  /** What the app holds it to, row by row: read from the access text, or set by Always on a card. Only rows unlike the kind. */
  levels: Levels.default({}),
}));
export type Charter = z.infer<typeof Charter>;

/** A charter with every part filled in: what a run is briefed with and the helper window shows. */
export type FullCharter = Record<CharterPart, string> & { levels: Record<AccessRow, AccessLevel> };

type KindDefaults = { outcome: string; proactive: string; levels?: Partial<Record<AccessRow, AccessLevel>> };

const OFFERS = "Do the ask, then look further: research what would make it better, on the web too, and offer it. Never keep to yourself something the user would want to decide. When a better way than the one asked for shows, say so with the reason before building, and let the user choose.";
const FINISHES = "Finish what the ask plainly needs, the unsaid parts too. Offer something else only when it blocks the ask. Do it the way asked.";
const AS_ASKED = "Do exactly what was asked. Do not research past it or offer more. Do it the way asked.";

/** Each kind's own starting text and levels. A helper's file only keeps where it differs. */
const KIND_DEFAULTS: Record<HatchlingKind, KindDefaults> = {
  first: { outcome: "The whole job done, not a plan for it. Say what was done in a sentence or two, with a card when there is something to look at.", proactive: OFFERS },
  keeper: { outcome: "Records in the workspace and the page that shows them. One finished step at a time, then what comes next in a sentence.", proactive: OFFERS },
  tidier: { outcome: "The records tidied, the whole job, then a sentence on what changed.", proactive: FINISHES },
  analyst: { outcome: "A page of blocks, then the answer in a sentence or two. The answer to what was asked, not more.", proactive: OFFERS },
  reviewer: { outcome: "What it found, worst first, said briefly. It changes nothing.", proactive: AS_ASKED, levels: { "records.change": "never", "records.remove": "never", structure: "never" } },
  grounder: { outcome: "Records filled in from sources, each with where it came from. The whole job done.", proactive: FINISHES },
  researcher: { outcome: "Records with their sources, and a card for what stands out. The whole job done, not a plan for it.", proactive: OFFERS },
};

/** A row's level when nothing in the file says: the kind's, else the row's. */
export const baseLevel = (kind: HatchlingKind, row: AccessRow): AccessLevel => KIND_DEFAULTS[kind].levels?.[row] ?? ACCESS_ROWS[row].default;

/** Levels as words: the access text a helper has until the owner writes its own. */
export function accessWords(levels: Record<AccessRow, AccessLevel>): string {
  const of = (l: AccessLevel) => ACCESS_ROW_IDS.filter((r) => levels[r] === l).map((r) => ACCESS_ROWS[r].label.toLowerCase());
  const said = [["On its own", of("do")], ["Asks first", of("ask")], ["Never", of("never")]] as const;
  return said.filter(([, rows]) => rows.length).map(([head, rows]) => `${head}: ${rows.join(", ")}.`).join(" ");
}

/** The kinds of thing the older `approval` list waived, as access rows. */
const WAIVED_ROW = { "record.delete": "records.remove", money: "money", structure: "structure" } as const;

const allowed = (row: AccessRow, level: AccessLevel): boolean => (ACCESS_ROWS[row].levels as readonly AccessLevel[]).includes(level);

/** A helper's whole charter: its kind's text and levels, then its older approval list, then what its file sets. */
export function charterOf(h: Pick<Hatchling, "kind" | "job" | "approval"> & { charter?: Charter }): FullCharter {
  const kind = KIND_DEFAULTS[h.kind];
  const levels = Object.fromEntries(ACCESS_ROW_IDS.map((r) => [r, baseLevel(h.kind, r)])) as Record<AccessRow, AccessLevel>;
  for (const k of h.approval.auto) if (k in WAIVED_ROW) levels[WAIVED_ROW[k as keyof typeof WAIVED_ROW]] = "do";
  for (const [r, level] of Object.entries(h.charter?.levels ?? {}) as [AccessRow, AccessLevel][]) if (allowed(r, level)) levels[r] = level;
  return {
    responsibility: h.charter?.responsibility ?? (h.kind === "first" ? "Whatever the user asks. Each piece goes to the helper whose responsibility it is." : h.job),
    access: h.charter?.access ?? accessWords(levels),
    outcome: h.charter?.outcome ?? kind.outcome,
    proactive: h.charter?.proactive ?? kind.proactive,
    levels,
  };
}

/** How it may do one kind of thing. */
export const levelOf = (h: Parameters<typeof charterOf>[0], row: AccessRow): AccessLevel => charterOf(h).levels[row];

/** Where the owner wrote their own access text, the line a card's Always or their words in chat add to it. */
export const ROW_WORDS: Record<AccessLevel, (label: string) => string> = { do: (l) => `${l}: on its own.`, ask: (l) => `${l}: asks first.`, never: (l) => `${l}: never.` };

/** One row set to a level, kept in the file only where it differs from the kind. Own access text gets a line saying so. Unknown levels for a row are refused. */
export function withAccess(h: Pick<Hatchling, "kind"> & { charter?: Charter }, row: AccessRow, level: AccessLevel): Charter {
  if (!allowed(row, level)) throw new Error(`${ACCESS_ROWS[row].label}: ${level} is not offered`);
  const charter = Charter.parse(h.charter ?? {});
  const levels = { ...charter.levels };
  if (level === baseLevel(h.kind, row)) delete levels[row]; else levels[row] = level;
  const access = charter.access ? `${charter.access} ${ROW_WORDS[level](ACCESS_ROWS[row].label)}`.slice(-1200) : undefined;
  return { ...charter, ...(access ? { access } : {}), levels };
}

/** Only keep overrides the row supports. Unsupported choices fall back to its default. */
export function levelsFrom(kind: HatchlingKind, read: Partial<Record<AccessRow, AccessLevel>>): Charter["levels"] {
  const out: Charter["levels"] = {};
  for (const r of ACCESS_ROW_IDS) {
    let level = read[r];
    if (!level) continue;
    if (!allowed(r, level)) level = ACCESS_ROWS[r].default;
    if (level !== baseLevel(kind, r)) out[r] = level;
  }
  return out;
}

/** A new helper's access may be no wider than its requester's: each row is at most as free. */
export function accessWithin(inner: FullCharter["levels"], outer: FullCharter["levels"]): AccessRow[] {
  const rank: Record<AccessLevel, number> = { never: 0, ask: 1, do: 2 };
  return ACCESS_ROW_IDS.filter((r) => rank[inner[r]] > rank[outer[r]]);
}

/** Which row a cloud approval card's action falls under. null: no row, it always asks (taking over the screen, anything else). */
export function rowOfAction(action: string): AccessRow | null {
  if (/^Take over screen/i.test(action)) return null;
  if (/^Pay /.test(action)) return "pay";
  if (/^Sign in to /.test(action)) return "signin";
  if (/^Use [^:]+$/.test(action)) return "apps.read";
  if (/^[^:]{1,60}: \S/.test(action)) return "apps.change";
  return null;
}

/**
 * Does an op a cloud half proposed apply without a card? Only when its row is "do" and either the owner set that row
 * in the charter or the helper's older approval list lets that op through, so a cloud half keeps its file's rules.
 */
export function cloudAuto(h: Pick<Hatchling, "kind" | "job" | "approval"> & { charter?: Charter }, op: string): boolean {
  const row: AccessRow = op === "record.delete" ? "records.remove" : "records.change";
  if (levelOf(h, row) !== "do") return false;
  return h.charter?.levels[row] === "do" || (h.approval.auto.includes(op as never) && !h.approval.ask.includes(op as never));
}

/** Two helpers become one: both responsibilities, each row at the stricter of the two, the rest the one that stays. */
export function mergeCharters(into: Parameters<typeof charterOf>[0], from: Parameters<typeof charterOf>[0]): Charter {
  const a = charterOf(into), b = charterOf(from);
  const rank: Record<AccessLevel, number> = { never: 0, ask: 1, do: 2 };
  const levels = Object.fromEntries(ACCESS_ROW_IDS.map((r) => [r, rank[a.levels[r]] <= rank[b.levels[r]] ? a.levels[r] : b.levels[r]])) as Record<AccessRow, AccessLevel>;
  const own = [into.charter?.access, from.charter?.access].filter(Boolean);
  const responsibility = a.responsibility === b.responsibility ? a.responsibility : `${a.responsibility} ${b.responsibility}`;
  return Charter.parse({
    responsibility: responsibility.slice(0, 1200),
    ...(own.length ? { access: `${own.join(" ")} ${accessWords(levels)}`.slice(0, 1200) } : {}),
    ...(into.charter?.outcome ? { outcome: into.charter.outcome } : {}),
    ...(into.charter?.proactive ? { proactive: into.charter.proactive } : {}),
    levels: levelsFrom(into.kind, levels),
  });
}

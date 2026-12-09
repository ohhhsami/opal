// Which copy of each agent program a run starts: one the owner named, else the newest Opal kept, else the one that
// ships in Opal's folder. A kept copy older than the shipped one is passed over, so a release never goes back.
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PROGRAMS_DIR } from "../config.ts";
import { type Program, type ProgramId, PROGRAMS } from "./catalog.ts";

export type Copy = { version: string; file: string };
export type Kept = Copy & {
  previous?: Copy;
  at: number;
  /** The last look for a newer version, what it found, and why it failed if it did. */
  checked?: number; newest?: string; failed?: string;
  /** Versions that failed their check or that the owner went back from. Never fetched again. */
  bad?: string[];
};
type State = Partial<Record<ProgramId, Kept>>;
export type InUse = { file: string; version: string | null; from: "owner" | "kept" | "shipped" };

/** Tests keep nothing unless they name a folder. */
export const programsHome = (): string | null => (process.env.VITEST && !process.env.EGG_PROGRAMS_DIR ? null : (process.env.EGG_PROGRAMS_DIR ?? PROGRAMS_DIR));

const stateFile = (dir: string) => join(dir, "programs.json");
export function readState(dir: string | null): State {
  if (!dir) return {};
  try { return JSON.parse(readFileSync(stateFile(dir), "utf8")) as State; } catch { return {}; }
}
/** Reads, changes and writes one program's entry at once, so two checks never undo each other. */
export function changeKept(dir: string, id: ProgramId, change: (was: Kept | undefined) => Kept | undefined): Kept | undefined {
  const state = readState(dir);
  const next = change(state[id]);
  if (next) state[id] = next; else delete state[id];
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${stateFile(dir)}.part`, JSON.stringify(state, null, 2));
  renameSync(`${stateFile(dir)}.part`, stateFile(dir));
  return next;
}

const parts = (v: string): { nums: number[]; pre: string } => {
  const [main = "", pre = ""] = v.split(/-(.*)/s);
  return { nums: main.split(".").map((n) => Number.parseInt(n, 10) || 0), pre };
};
/** `a` is an older version than `b`. A pre-release is older than its release. */
export function older(a: string, b: string): boolean {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d < 0;
  }
  if (x.pre === y.pre) return false;
  if (!x.pre || !y.pre) return !!x.pre;
  return x.pre < y.pre;
}

export function inUse(p: Program, dir: string | null = programsHome()): InUse | null {
  const own = process.env[p.override];
  if (own) return { file: own, version: null, from: "owner" };
  const shipped = p.shipped();
  const kept = readState(dir)[p.id];
  if (kept && existsSync(kept.file) && (!shipped || !older(kept.version, shipped.version))) return { file: kept.file, version: kept.version, from: "kept" };
  return shipped ? { ...shipped, from: "shipped" } : null;
}

/** The program to start instead of the shipped one, or null to start the shipped one. */
export const chosenFile = (p: Program, dir: string | null = programsHome()): string | null => {
  const use = inUse(p, dir);
  return use && use.from !== "shipped" ? use.file : null;
};

export type ProgramStatus = { id: ProgramId; name: string; version: string | null; from: InUse["from"] | null; shipped: string | null; newest: string | null; previous: string | null; checked: number | null; failed: string | null };
export function programsStatus(dir: string | null = programsHome()): ProgramStatus[] {
  const state = readState(dir);
  return PROGRAMS.map((p) => {
    const use = inUse(p, dir), k = state[p.id];
    return { id: p.id, name: p.name, version: use?.version ?? null, from: use?.from ?? null, shipped: p.shipped()?.version ?? null, newest: k?.newest ?? null, previous: k?.previous?.version ?? null, checked: k?.checked ?? null, failed: k?.failed ?? null };
  });
}

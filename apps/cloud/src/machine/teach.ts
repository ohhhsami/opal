// Teaching: the owner takes the screen and shows a routine in the hatchling's own browser, while a small program
// in the machine notes each step. The steps come back raw; the owner's machine gives them their plain words and
// keeps them in the routine. Nothing runs while a lesson is on: two hands on one browser would spoil it.
import { type Routine, routinesOf } from "@egg/schema";
import type { Core } from "../core.ts";
import { activeRun } from "../store/runs.ts";
import { getMeta, setMeta } from "../store/sql.ts";
import { BIN, EGG_DIR } from "./env.ts";
import type { Machine } from "./machine.ts";

const KEY = "teach";
/** A lesson nobody ended is over after this long, so a closed laptop cannot hold the hatchling's runs back for good. */
const STALE_MS = 30 * 60_000;
const STEPS = `${EGG_DIR}/teach/steps.json`;

export function teaching(core: Pick<Core, "sql">, now = Date.now()): boolean {
  const since = getMeta<number>(core.sql, KEY);
  return !!since && now - since < STALE_MS;
}

/** The steps noted so far, as the recorder wrote them. */
async function steps(machine: Machine): Promise<unknown[]> {
  if (!machine.running) return [];
  try {
    const parsed: unknown = JSON.parse((await machine.sh(`cat ${STEPS} 2>/dev/null`)).out || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export type TeachResult = { ok: true } | { ok: false; status: number; error: string };

/** Starts noting. Answers at once: the machine wakes behind it, as it does for the screen the owner is opening. */
export function startTeaching(core: Core): TeachResult {
  if (core.identity().hatchling.scope.internet === false) return { ok: false, status: 400, error: "It has no internet, so no browser to be taught in" };
  if (activeRun(core.sql)) return { ok: false, status: 409, error: "It is working. Teach it when the run ends" };
  setMeta(core.sql, KEY, Date.now());
  core.log("note", "The owner started teaching");
  core.background(async () => {
    await core.machine.wake();
    core.machine.touch();
    await core.machine.detach([`${BIN}/egg-teach`, "start"]);
  });
  return { ok: true };
}

export async function taughtSoFar(core: Core): Promise<{ recording: boolean; steps: unknown[] }> {
  const recording = teaching(core);
  return { recording, steps: recording ? await steps(core.machine) : [] };
}

/** Ends the lesson and hands back what was noted. */
export async function stopTeaching(core: Core): Promise<{ steps: unknown[] }> {
  const { machine } = core;
  if (machine.running) await machine.detach([`${BIN}/egg-teach`, "stop"]).catch(() => undefined);
  const noted = await steps(machine);
  setMeta(core.sql, KEY, null);
  core.log("note", `Teaching ended: ${noted.length} steps`);
  return { steps: noted };
}

/** Puts every taught routine's steps where egg-replay reads them. */
export async function writeLessons(machine: Machine, routines: Routine[]): Promise<void> {
  for (const routine of routines) if (routine.lesson) await machine.write(`${EGG_DIR}/lessons/${routine.id}.json`, JSON.stringify(routine.lesson));
}

export const lessonsOf = (hatchling: Parameters<typeof routinesOf>[0]): Routine[] => routinesOf(hatchling).filter((r) => r.lesson);

// What the room shows of the hatchlings' day: what each is doing now, what each will do next, and who has been
// talking to whom in the last minute. The room draws it: a whiteboard, and a table for each talk.
import { routinesOf, routineTask } from "@egg/schema";
import { lineKey, type LineSource } from "./board-lines.ts";
import type { Services } from "../services.ts";

export type RoomNow = {
  /** Work under way. */
  now: { hatchling: string; text: string }[];
  /** Routines with a time ahead of them, soonest first. */
  next: { hatchling: string; routine: string; text: string; at: string }[];
  /** Talks between hatchlings, pairs and groups, with something said in the last minute. */
  talks: { id: string; members: string[] }[];
  /** Hatchlings whose computer in the cloud is at work, earliest first. Each gets a TV. */
  computers: { hatchling: string; since: string }[];
};

/** How long after the last word a talk still counts as going on. */
export const TALK_FRESH_MS = 60_000;
const ACTIVE = ["queued", "running", "checking", "waiting"];

/** A run's request in its first words, until the board's own line is written: a routine by its name, anything else by its first line. */
export function taskLabel(request: string): string {
  const routine = /^Routine "([^"]+)"/.exec(request)?.[1];
  const line = (routine ?? request.split("\n")[0] ?? "").trim();
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}

export function roomNow(s: Services, at = new Date()): RoomNow {
  // Chief has no body in the room: its work is not on the board and it has no TV. It still sits at a table.
  const everyone = Object.values(s.egg.definition.hatchlings);
  const hatchlings = everyone.filter((h) => h.kind !== "first");
  const here = new Set(hatchlings.map((h) => h.id));
  const known = new Set(everyone.map((h) => h.id));
  const working = s.working.list();
  const src = (hatchling: string, task: string, quick: string): LineSource => ({ key: lineKey(task), task, hatchling, quick });
  // Work on its computer is work under way too, listed after the work on this one.
  const now = [
    ...s.runs.running().filter((r) => ACTIVE.includes(r.status) && here.has(r.hatchling)).map((r) => src(r.hatchling, r.request, taskLabel(r.request))),
    ...working.filter((w) => here.has(w.hatchling)).map((w) => src(w.hatchling, w.task, w.text)),
  ];
  const ahead = hatchlings
    .flatMap((h) => routinesOf(h).map((r) => ({ hatchling: h.id, routine: r.id, name: r.name, task: routineTask(r), at: s.scheduler.next(h, r)?.toISOString() ?? null })))
    .filter((x): x is typeof x & { at: string } => !!x.at)
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  // Every line is written as one short sentence, with the others in sight so none reads like another.
  const lines = s.board.lines([...now, ...ahead.map((x) => src(x.hatchling, x.task, x.name))]);
  const talks = s.talks.list()
    .filter((t) => t.kind !== "helper" && at.getTime() - new Date(t.at).getTime() < TALK_FRESH_MS)
    .map((t) => ({ id: t.id, members: t.members.filter((m) => known.has(m)) }))
    .filter((t) => t.members.length > 1);
  return {
    now: now.map((x, i) => ({ hatchling: x.hatchling, text: lines[i]! })),
    next: ahead.map((x, i) => ({ hatchling: x.hatchling, routine: x.routine, text: lines[now.length + i]!, at: x.at })),
    talks,
    computers: working.filter((w) => here.has(w.hatchling)).map((w) => ({ hatchling: w.hatchling, since: w.since })),
  };
}

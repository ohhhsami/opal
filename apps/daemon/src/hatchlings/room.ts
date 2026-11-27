// What the room shows of the hatchlings' day: what each is doing now, what each will do next, and who has been
// talking to whom in the last minute. The room draws it: a whiteboard, and a table for each talk.
import { routinesOf } from "@egg/schema";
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

/** A run's request as a short label: a routine by its name, anything else by its first line. */
export function taskLabel(request: string): string {
  const routine = /^Routine "([^"]+)"/.exec(request)?.[1];
  const line = (routine ?? request.split("\n")[0] ?? "").trim();
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}

export function roomNow(s: Services, at = new Date()): RoomNow {
  const hatchlings = Object.values(s.egg.definition.hatchlings);
  const here = new Set(hatchlings.map((h) => h.id));
  const working = s.working.list();
  // Work on its computer is work under way too, listed after the work on this one.
  const now = [
    ...s.runs.running().filter((r) => ACTIVE.includes(r.status) && here.has(r.hatchling)).map((r) => ({ hatchling: r.hatchling, text: taskLabel(r.request) })),
    ...working.map((w) => ({ hatchling: w.hatchling, text: w.text })),
  ];
  const next = hatchlings
    .flatMap((h) => routinesOf(h).map((r) => ({ hatchling: h.id, routine: r.id, text: r.name, at: s.scheduler.next(h, r)?.toISOString() ?? null })))
    .filter((x): x is RoomNow["next"][number] => !!x.at)
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  const talks = s.talks.list()
    .filter((t) => t.kind !== "helper" && at.getTime() - new Date(t.at).getTime() < TALK_FRESH_MS)
    .map((t) => ({ id: t.id, members: t.members.filter((m) => here.has(m)) }))
    .filter((t) => t.members.length > 1);
  return { now, next, talks, computers: working.map((w) => ({ hatchling: w.hatchling, since: w.since })) };
}

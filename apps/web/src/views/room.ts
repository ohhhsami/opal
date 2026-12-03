// What the room shows of the hatchlings' day, from the daemon: the whiteboard's lines (work under way, then what
// each will do next), who is talking to whom at a table, and who has nothing ahead and sleeps.
import type { BoardRow, RoomMeeting } from "@egg/shell";
import { useEffect, useMemo, useState } from "react";
import { get } from "../api.ts";
import { getState, useStore } from "../state.ts";

type RoomNow = {
  now: { hatchling: string; text: string }[];
  next: { hatchling: string; routine: string; text: string; at: string }[];
  talks: { id: string; members: string[] }[];
  computers?: { hatchling: string; since: string }[];
};

/** The room object a hatchling is. Chief's is `egg`: the egg at first launch, then an orb at a table while it talks with helpers. */
export const roomId = (hatchling: string): string => (hatchling === "h_first" ? "egg" : `hatchling:${hatchling}`);
export const hatchlingOf = (object: string): string => (object === "egg" ? "h_first" : object.replace(/^hatchling:/, ""));

/** A time ahead, in as few words as place it: today by the clock, this week by the day, later by the date. */
export function whenText(at: string, now = new Date()): string {
  const d = new Date(at);
  const clock = d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  const days = Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return clock;
  if (days < 7) return `${d.toLocaleDateString(undefined, { weekday: "short" })} ${clock}`;
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** `computers`: hatchlings whose computer in the cloud is at work. Each sits at a TV. */
export function useRoom(on: boolean): { board: BoardRow[]; meetings: RoomMeeting[]; resting: Set<string>; computers: Set<string> } {
  const [room, setRoom] = useState<RoomNow | null>(null);
  const commit = useStore((s) => s.commit);
  const running = useStore((s) => s.running);
  const talks = useStore((s) => s.talks);
  const computers = useStore((s) => s.computers);
  const boardLines = useStore((s) => s.boardLines);
  const runningKey = JSON.stringify(running);
  // Asked again whenever work starts or ends, the egg changes, a talk is made or the board's lines are written, and every so often while the room
  // is in view, so a talk's table goes a minute after its last word.
  useEffect(() => {
    if (!on) return;
    let live = true;
    const ask = () => void get<RoomNow>("/api/room").then((r) => { if (live) setRoom(r); }).catch(() => undefined);
    ask();
    const again = setInterval(ask, 15_000);
    return () => { live = false; clearInterval(again); };
  }, [on, commit, runningKey, talks, computers, boardLines]);

  return useMemo(() => {
    if (!room) return { board: [], meetings: [], resting: new Set<string>(), computers: new Set<string>() };
    const busy = new Set(room.now.map((n) => n.hatchling));
    // Chief has no body in the room, so nothing of its work is on the board. It still sits at a table, as an orb.
    const helper = (id: string) => getState().definition.hatchlings[id]?.kind !== "first";
    const board: BoardRow[] = [
      ...room.now.filter((n) => helper(n.hatchling)).map((n): BoardRow => ({ id: `now:${n.hatchling}`, who: roomId(n.hatchling), text: n.text, now: true })),
      ...room.next.filter((n) => helper(n.hatchling)).map((n): BoardRow => ({ id: `${n.hatchling}/${n.routine}`, who: roomId(n.hatchling), text: n.text, when: whenText(n.at) })),
    ];
    const meetings = room.talks.map((t) => ({ id: t.id, who: t.members.map(roomId) }));
    const ahead = new Set(room.next.map((n) => n.hatchling));
    // One with nothing ahead of it sleeps until it is asked.
    const resting = new Set(Object.entries(getState().definition.hatchlings).filter(([id, h]) => h.kind !== "first" && !ahead.has(id) && !busy.has(id)).map(([id]) => id));
    return { board, meetings, resting, computers: new Set((room.computers ?? []).map((c) => c.hatchling).filter(helper)) };
  }, [room]);
}

import { useEffect, useLayoutEffect, useRef } from "react";
import type { ShellCore } from "./core.ts";
import type { BoardRow, RoomMeeting, Level, Moment, RoomObject, TravelTarget, TvScreens } from "./types.ts";

export type DriveProps = {
  objects: RoomObject[];
  accent: string;
  offsetY: number;
  dark: boolean;
  level: Level;
  focusKey: string;
  moment: Moment | null | undefined;
  arrivals: Moment[];
  onArrival?: ((arrival: Moment, animates: boolean) => void) | undefined;
  onFirstBus?: ((showing: boolean) => void) | undefined;
  reduced: boolean;
  onPick: ((objectId: string) => void) | undefined;
  onTravel: ((target: TravelTarget) => void) | undefined;
  board: BoardRow[];
  meetings: RoomMeeting[];
  onBoardPick: ((row: BoardRow) => void) | undefined;
  onScreenPick?: ((objectId: string) => void) | undefined;
  screens?: TvScreens | undefined;
};

/**
 * Feeds Room's props to an engine. These run as layout effects of the room, which React runs after
 * its panels' own, so a navigation sees the panels' new slots.
 */
export function useDrive(core: ShellCore, p: DriveProps): void {
  core.reduced = p.reduced;
  useLayoutEffect(() => {
    core.onPick = p.onPick;
    core.onTravel = p.onTravel;
    core.onBoardPick = p.onBoardPick;
    core.onScreenPick = p.onScreenPick;
    core.screens = p.screens;
  });
  useLayoutEffect(() => core.setBoard(p.board), [core, p.board]);
  // After the objects, so the ones who talk are already in the room.
  useLayoutEffect(() => core.setMeetings(p.meetings), [core, p.meetings, p.objects]);
  useLayoutEffect(() => core.setLook(p.objects, p.accent, p.dark), [core, p.objects, p.accent, p.dark]);
  useLayoutEffect(() => core.setOffset(p.offsetY), [core, p.offsetY]);
  useLayoutEffect(() => core.navigate(p.level, p.focusKey), [core, p.level, p.focusKey]);
  const momentKey = p.moment?.key;
  useEffect(() => {
    if (p.moment) core.startMoment(p.moment);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, momentKey]);
  // Each arrival plays once, however often the list is given again; those given together come on one bus.
  const played = useRef(new Set<string>());
  const arrivalsKey = p.arrivals.map((a) => a.key).join("|");
  useLayoutEffect(() => {
    for (const a of p.arrivals) {
      if (played.current.has(a.key)) continue;
      // The bus is announced before the definition loads. Start with the rider's first frame.
      if (!p.objects.some(o => o.id === a.object)) continue;
      played.current.add(a.key);
      core.startMoment({ ...a, kind: "arrival" });
      p.onArrival?.(a, core.path !== "flat" && !core.reduced);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, arrivalsKey, p.objects]);
  useEffect(() => {
    // A handle for the demo's self-check and for debugging. Development builds only.
    if (import.meta.env?.DEV) (window as unknown as { __eggShell?: ShellCore }).__eggShell = core;
  }, [core]);
}

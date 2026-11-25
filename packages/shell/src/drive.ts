import { useEffect, useLayoutEffect } from "react";
import type { ShellCore } from "./core.ts";
import type { Level, Moment, RoomObject, TravelTarget } from "./types.ts";

export type DriveProps = {
  objects: RoomObject[];
  accent: string;
  offsetY: number;
  dark: boolean;
  level: Level;
  focusKey: string;
  moment: Moment | null | undefined;
  reduced: boolean;
  onPick: ((objectId: string) => void) | undefined;
  onMenu?: ((objectId: string) => void) | undefined;
  onTravel: ((target: TravelTarget) => void) | undefined;
};

/**
 * Feeds Room's props to an engine. These run as layout effects of the room, which React runs after
 * its panels' own, so a navigation sees the panels' new slots.
 */
export function useDrive(core: ShellCore, p: DriveProps): void {
  core.reduced = p.reduced;
  useLayoutEffect(() => {
    core.onPick = p.onPick;
    core.onMenu = p.onMenu;
    core.onTravel = p.onTravel;
  });
  useLayoutEffect(() => core.setLook(p.objects, p.accent, p.dark), [core, p.objects, p.accent, p.dark]);
  useLayoutEffect(() => core.setOffset(p.offsetY), [core, p.offsetY]);
  useLayoutEffect(() => core.navigate(p.level, p.focusKey), [core, p.level, p.focusKey]);
  const momentKey = p.moment?.key;
  useEffect(() => {
    if (p.moment) core.startMoment(p.moment);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [core, momentKey]);
  useEffect(() => {
    // A handle for the demo's self-check and for debugging. Development builds only.
    if (import.meta.env?.DEV) (window as unknown as { __eggShell?: ShellCore }).__eggShell = core;
  }, [core]);
}

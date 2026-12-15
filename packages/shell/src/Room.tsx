import { Suspense, lazy, useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { FlatRoom } from "./FlatRoom.tsx";
import { detectPath } from "./detect.ts";
import type { DriveProps } from "./drive.ts";
import { shellCss } from "./styles.ts";
import type { BoardRow, RoomMeeting, Level, Moment, RoomObject, ShellPath, TravelTarget, TvScreens } from "./types.ts";

// The 3D paths pull in three.js. The flat path, and tests, never load it.
const SpatialRoom = lazy(() => import("./SpatialRoom.tsx"));

export type RoomProps = {
  path?: ShellPath;
  covered?:boolean;
  accent?: string;
  /** Shifts where panels rest, in CSS px. Negative lifts them, to leave room at the bottom. */
  offsetY?: number;
  dark?: boolean;
  /** Blue dawn (-1) through neutral (0) to warm sunset (1). */
  solarTint?: number;
  /** What lives in the room at room level: the egg at first, then the hatchlings. */
  objects: RoomObject[];
  /** What the hatchlings are doing and will do, listed on the room's whiteboard. */
  board?: BoardRow[];
  onBoardPick?: (row: BoardRow) => void;
  /** Hatchlings who talked to each other lately. Each talk gets a table outside the pen. */
  meetings?: RoomMeeting[];
  /** The live pictures for the TVs of hatchlings whose computer is at work, and what pressing a TV does. */
  screens?: TvScreens;
  onScreenPick?: (objectId: string) => void;
  /** A change of level or focusKey is travel: enter, back or sibling, inferred. */
  level: Level;
  focusKey: string;
  onPick?: (objectId: string) => void;
  /** Called when something inside the shell asks to travel, so the app can follow. */
  onTravel?: (target: TravelTarget) => void;
  moment?: Moment | null;
  /** New hatchlings brought by the bus, oldest first. Each new key plays once; several at once ride the one bus. */
  arrivals?: Moment[];
  /** A rider has been taken off the waiting list, with whether the room plays the ride. */
  onArrival?: (arrival: Moment, animates: boolean) => void;
  /** The first ride keeps the front of the room clear until the camera is back. */
  onFirstBus?: (showing: boolean) => void;
  /** The first cast and bus are ready to show. Flat and reduced-motion rooms can cut straight to the arrival. */
  onFirstBusReady?: (ready: boolean) => void;
  children: ReactNode;
};

const CHAIN: ShellPath[] = ["canvas", "css3d", "flat"];
const reducedQuery = "(prefers-reduced-motion: reduce)";
const subscribeReduced = (fn: () => void) => {
  const mq = matchMedia(reducedQuery);
  mq.addEventListener("change", fn);
  return () => mq.removeEventListener("change", fn);
};
const getReduced = () => matchMedia(reducedQuery).matches;

/** The white studio the whole app lives in. Children are <Panel> elements. */
export function Room(props: RoomProps) {
  const { accent = "#f2b84b", dark = false, offsetY = 0, objects, level, focusKey, moment } = props;
  const wanted = useMemo(() => props.path ?? detectPath(), [props.path]);
  // A path that fails at runtime steps down: canvas, then css3d, then flat.
  const [drop, setDrop] = useState(0);
  const path: ShellPath = CHAIN[Math.min(CHAIN.length - 1, CHAIN.indexOf(wanted) + drop)]!;
  const reduced = useSyncExternalStore(subscribeReduced, getReduced, () => false);
  const onFirstBusReady = props.onFirstBusReady;
  useLayoutEffect(() => {
    if (path === "flat") onFirstBusReady?.(true);
    return () => onFirstBusReady?.(false);
  }, [path, onFirstBusReady]);

  const objectsKey = JSON.stringify(objects);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableObjects = useMemo(() => objects, [objectsKey]);
  const boardKey = JSON.stringify(props.board ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const board = useMemo(() => props.board ?? [], [boardKey]);
  const meetingsKey = JSON.stringify(props.meetings ?? []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const meetings = useMemo(() => props.meetings ?? [], [meetingsKey]);
  const drive: DriveProps = { objects: stableObjects, accent, offsetY, dark, level, focusKey, moment, arrivals: props.arrivals ?? [], onArrival: props.onArrival, onFirstBus: props.onFirstBus, reduced, onPick: props.onPick, onTravel: props.onTravel, board, meetings, onBoardPick: props.onBoardPick, onScreenPick: props.onScreenPick, screens: props.screens };

  return (
    <>
      <style href="egg-shell" precedence="default">
        {shellCss}
      </style>
      {path === "flat" ? (
        <FlatRoom drive={drive}>{props.children}</FlatRoom>
      ) : (
        <Suspense fallback={<div className="egg-room" data-dark={dark || undefined} />}>
          <SpatialRoom key={path} path={path} solarTint={props.solarTint ?? 0} covered={props.covered} drive={drive} onFirstBusReady={onFirstBusReady} onFail={(error) => {
            console.warn("Opal is switching room renderers", error);
            setDrop((d) => d + 1);
          }}>
            {props.children}
          </SpatialRoom>
        </Suspense>
      )}
    </>
  );
}

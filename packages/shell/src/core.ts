import type { BoardRow, RoomMeeting, Level, Moment, RoomObject, ShellPath, Slot, TravelTarget, TvScreens } from "./types.ts";

/** `from` is the side a new panel comes in from, past the side panels. Left out, it unfolds from where panels fold to. */
export type PanelProps = { slot: Slot; width?: number; height?: number; from?: "left" | "right" };

export type Snapshot = { objects: RoomObject[]; accent: string; dark: boolean; level: Level; board: BoardRow[] };

/**
 * What Room, Panel and useShell need from whichever engine runs the room. The flat path's engine
 * implements it without three.js, so the flat path never loads it.
 */
export interface ShellCore {
  readonly path: ShellPath;
  reduced: boolean;
  onPick: ((id: string) => void) | undefined;
  onTravel: ((target: TravelTarget) => void) | undefined;
  onBoardPick: ((row: BoardRow) => void) | undefined;
  /** A TV pressed: the room object whose computer it shows. */
  onScreenPick?: ((objectId: string) => void) | undefined;
  /** Where the TVs' live pictures come from. */
  screens?: TvScreens | undefined;
  subscribe(fn: () => void): () => void;
  getSnapshot(): Snapshot;
  subscribeFps(fn: () => void): () => void;
  getFps(): number;
  setLook(objects: RoomObject[], accent: string, dark: boolean): void;
  /** What the whiteboard lists. */
  setBoard(rows: BoardRow[]): void;
  /** Who has been talking to whom. */
  setMeetings(meetings: RoomMeeting[]): void;
  /** Moves the centre the panels rest on, in CSS px, to leave room for what the app keeps on screen. */
  setOffset(y: number): void;
  navigate(level: Level, key: string): void;
  travel(target: TravelTarget): void;
  peek(panelId: string | null): void;
  startMoment(moment: Moment): void;
  addPanel(id: string, el: HTMLElement, props: PanelProps): () => void;
  updatePanel(id: string, props: PanelProps): void;
  measured(id: string, w: number, h: number): void;
}

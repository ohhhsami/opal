import type { Level, Moment, RoomObject, ShellPath, Slot, TravelTarget } from "./types.ts";

export type PanelProps = { slot: Slot; width?: number; height?: number };

export type Snapshot = { objects: RoomObject[]; accent: string; dark: boolean; level: Level };

/**
 * What Room, Panel and useShell need from whichever engine runs the room. The flat path's engine
 * implements it without three.js, so the flat path never loads it.
 */
export interface ShellCore {
  readonly path: ShellPath;
  reduced: boolean;
  onPick: ((id: string) => void) | undefined;
  /** A right click on an object: its own settings. */
  onMenu: ((id: string) => void) | undefined;
  onTravel: ((target: TravelTarget) => void) | undefined;
  subscribe(fn: () => void): () => void;
  getSnapshot(): Snapshot;
  subscribeFps(fn: () => void): () => void;
  getFps(): number;
  setLook(objects: RoomObject[], accent: string, dark: boolean): void;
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

import type { PanelProps, ShellCore, Snapshot } from "../core.ts";
import type { BoardRow, Level, RoomObject, TravelTarget } from "../types.ts";
import { applyPanelSize, defaultWidth } from "./sizing.ts";
import type { View } from "./sizing.ts";

type FlatPanel = { el: HTMLElement; props: PanelProps; w: number };

/**
 * The flat path's engine: no camera, no three.js. It sizes panels and keeps state; CSS does the
 * placing and the cross-fades.
 */
export class FlatEngine implements ShellCore {
  readonly path = "flat" as const;
  reduced = false;
  onPick: ((id: string) => void) | undefined;
  onTravel: ((target: TravelTarget) => void) | undefined;
  onBoardPick: ((row: BoardRow) => void) | undefined;
  roomEl: HTMLElement | null = null;
  /** Nothing is drawn per frame on the flat path. */
  readonly fps = 0;
  private view: View = { w: 1, h: 1, dpr: 1 };
  private panels = new Map<string, FlatPanel>();
  private snapshot: Snapshot = { objects: [], accent: "#f2b84b", dark: false, level: "room", board: [] };
  private listeners = new Set<() => void>();

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = (): Snapshot => this.snapshot;
  subscribeFps = (): (() => void) => () => {};
  getFps = (): number => this.fps;

  private emit(patch: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  setOffset(y: number): void {
    const room = this.roomEl ?? [...this.panels.values()][0]?.el.closest<HTMLElement>(".egg-room");
    room?.style.setProperty("--egg-offset-y", `${y}px`);
    this.offsetY = y;
  }
  private offsetY = 0;

  setLook(objects: RoomObject[], accent: string, dark: boolean): void {
    this.emit({ objects, accent, dark });
  }

  setMeetings(): void {}

  setBoard(board: BoardRow[]): void {
    this.emit({ board });
  }

  setViewport(w: number, h: number, dpr: number): void {
    if (w < 1 || h < 1) return;
    this.view = { w, h, dpr };
    for (const p of this.panels.values()) applyPanelSize(p.el, p.props, this.view);
  }

  navigate(level: Level): void {
    if (level !== this.snapshot.level) this.emit({ level });
  }

  travel(target: TravelTarget): void {
    this.navigate(target.level);
    this.onTravel?.(target);
  }

  peek(id: string | null): void {
    for (const [key, p] of this.panels) p.el.toggleAttribute("data-peek", key === id);
  }

  startMoment(): void {}

  addPanel(id: string, el: HTMLElement, props: PanelProps): () => void {
    if (this.view.w <= 1) {
      const room = el.closest<HTMLElement>(".egg-room");
      if (room) this.setViewport(room.clientWidth, room.clientHeight, window.devicePixelRatio || 1);
    }
    const p: FlatPanel = { el, props, w: props.width ?? 0 };
    this.panels.set(id, p);
    applyPanelSize(el, props, this.view);
    this.focusWidth();
    return () => {
      if (this.panels.get(id) === p) this.panels.delete(id);
      this.focusWidth();
    };
  }

  updatePanel(id: string, props: PanelProps): void {
    const p = this.panels.get(id);
    if (!p) return;
    p.props = props;
    applyPanelSize(p.el, props, this.view);
    this.focusWidth();
  }

  measured(id: string, w: number): void {
    const p = this.panels.get(id);
    if (!p || w < 1) return;
    p.w = w;
    this.focusWidth();
  }

  /** Side panels sit either side of the focus panel, so CSS needs its width. */
  private focusWidth(): void {
    let width = 0;
    for (const p of this.panels.values()) if (p.props.slot === "focus") width = Math.max(width, p.w);
    const room = this.roomEl ?? [...this.panels.values()][0]?.el.closest<HTMLElement>(".egg-room");
    room?.style.setProperty("--egg-focus-w", `${Math.round(width || defaultWidth("focus", this.view))}px`);
  }
}

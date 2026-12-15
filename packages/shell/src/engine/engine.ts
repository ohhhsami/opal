import { PerspectiveCamera, Quaternion, Vector3 } from "three";
import type { BoardRow, RoomMeeting, Level, Moment, RoomObject, ShellPath, Slot, TravelTarget, TvScreens } from "../types.ts";
import type { PanelProps, ShellCore, Snapshot } from "../core.ts";
import { DEPTH, DUR, FOV, MOMENT_MS } from "./constants.ts";
import { syncLabels, syncPanels } from "./dom.ts";
import { layoutObjects } from "./layout.ts";
import type { Table } from "../life/areas.ts";
import { ARRIVAL_S } from "./arrival.ts";
import type { RiderFrame } from "./arrival.ts";
import { Arrivals } from "./arrivals.ts";
import { firstBusApproach, frameFirstBus } from "./first-bus.ts";
import { stopFor } from "./back-row.ts";
import { placeFresh, takeOver } from "./fresh.ts";
import type { Left } from "./fresh.ts";
import { Living, reachFor } from "./living.ts";
import { makeEntry } from "./panels.ts";
import type { PanelEntry } from "./panels.ts";
import { copyPose, easeOut, makePose, mixPose, samePose } from "./pose.ts";
import { applyPanelSize, defaultWidth } from "./sizing.ts";
import type { View } from "./sizing.ts";
import { slotTarget } from "./slots.ts";
import { RoomFill, type BoothPlace, type TvPlace } from "./room-fill.ts";
import { Stations } from "./stations.ts";
import type { Station } from "./stations.ts";

/**
 * `reach` is how far to either side the room's areas spread. `boards` are the lines dealt out to each board, and
 * `tip` the line pointed at, counted through all the boards in order, or -1. `tvs` are the TVs set out.
 */
export type SceneSnapshot = Snapshot & { firstBus?: boolean; firstBusReady?: boolean; solarTint: number; panels: PanelEntry[]; reach: number; tip: number; tables: Table[]; boards: BoardRow[][]; tvs: TvPlace[]; booths: BoothPlace[] };

type RunningMoment = Moment & { t0: number; dur: number };

const before = makePose();

/**
 * The room's state and motion, with no rendering in it. It owns the camera, the panels and their
 * tweens, and keeps the DOM in step. The scene reads from it every frame.
 */
export class Engine implements ShellCore {
  covered=false;
  readonly path: ShellPath;
  reduced: boolean;
  readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 90);
  view: View = { w: 1, h: 1, dpr: 1 };
  level: Level = "room";
  key = "";
  station: Station;
  readonly panels = new Map<string, PanelEntry>();
  readonly labels = new Map<string, HTMLElement>();
  /** The hatchlings: where each is, what it is doing. */
  readonly living = new Living();
  tipEl: HTMLElement | null = null;
  readonly camVel = new Vector3();
  objectAt = new Map<string, Vector3>();
  canvas: HTMLCanvasElement | null = null;
  roomEl: HTMLElement | null = null;
  onPick: ((id: string) => void) | undefined;
  onTravel: ((target: TravelTarget) => void) | undefined;
  onBoardPick: ((row: BoardRow) => void) | undefined;
  onScreenPick: ((objectId: string) => void) | undefined;
  screens: TvScreens | undefined;
  moment: RunningMoment | null = null;
  /** The bus's visits: the newcomers it brings, and where it and they are. */
  readonly arrivals = new Arrivals();
  fps = 0;
  /** Development only: lets a test step and time frames by hand. */
  debug: { renderer: unknown; render(now: number): void } | null = null;
  /** Frames drawn since start. */
  frames = 0;
  camMoving = false;
  snapshot: SceneSnapshot = { solarTint: 0, panels: [], objects: [], accent: "#f2b84b", dark: false, level: "room", board: [], reach: 2.6, tip: -1, tables: [], boards: [[]], tvs: [], booths: [] };
  private fill = new RoomFill(this);

  private stations = new Stations();
  private camFrom = { pos: new Vector3(), quat: new Quaternion() };
  private camT0 = 0;
  private camDur = 0;
  private lastPos = new Vector3();
  private lastNow = 0;
  private peekId: string | null = null;
  /** Panels taken away since the last frame, by the element each was drawn in. */
  private left = new Map<HTMLElement, Left>();
  private started = false;
  private activeUntil = 0;
  private listeners = new Set<() => void>();
  private fpsListeners = new Set<() => void>();
  private labelsDirty = true;

  constructor(path: ShellPath, reduced: boolean) {
    this.path = path;
    this.reduced = reduced;
    this.station = this.stations.resolve("room", "", () => undefined, 0);
    this.camera.position.copy(this.station.pos);
    this.camera.quaternion.copy(this.station.quat);
    this.camFrom.pos.copy(this.station.pos);
    this.camFrom.quat.copy(this.station.quat);
    this.lastPos.copy(this.station.pos);
  }

  // ---- subscriptions -------------------------------------------------------------------------

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getSnapshot = (): SceneSnapshot => this.snapshot;
  subscribeFps = (fn: () => void): (() => void) => {
    this.fpsListeners.add(fn);
    return () => this.fpsListeners.delete(fn);
  };
  getFps = (): number => this.fps;
  setFps(fps: number): void {
    if (fps === this.fps) return;
    this.fps = fps;
    this.fpsListeners.forEach((fn) => fn());
  }
  private emit(patch: Partial<SceneSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((fn) => fn());
  }

  // ---- what the room shows -------------------------------------------------------------------

  offsetY = 0;
  setOffset(y: number): void {
    if (y === this.offsetY) return;
    this.offsetY = y;
    this.relayout(performance.now(), 0);
    this.touch(300);
  }

  setLook(objects: RoomObject[], accent: string, dark: boolean): void {
    this.objectAt = layoutObjects(objects);
    this.living.sync(objects, this.objectAt);
    this.labelsDirty = true;
    this.touch(600);
    this.emit({ objects, accent, dark, ...this.filled() });
  }

  setSolarTint(solarTint: number): void {
    if (this.snapshot.solarTint === solarTint) return;
    this.emit({ solarTint });
    this.touch(300);
  }

  setBoard(board: BoardRow[]): void {
    this.touch(300);
    this.fill.setRows(board);
    this.emit({ board, tip: -1, ...this.filled() });
    this.living.point = null;
  }

  setMeetings(meetings: RoomMeeting[]): void {
    this.living.life.meet(meetings);
    const f = this.filled();
    if (Object.keys(f).length) this.emit(f);
    this.touch(600);
  }

  /** What changed in the boards, the TVs and the tables. A redealt board drops the line pointed at. */
  private filled(): Partial<SceneSnapshot> {
    const f = this.fill.check();
    return f.boards ? { ...f, tip: -1 } : f;
  }

  /** The room's camera pans and draws back to fit what is in it. Already in the room, it glides there. */
  fitRoom(view: { cx: number; zoom: number }): void {
    if (!this.stations.fitRoom(view) || !this.started || this.level !== "room") return;
    const now = performance.now();
    this.camFrom.pos.copy(this.camera.position);
    this.camFrom.quat.copy(this.camera.quaternion);
    this.station = this.stations.resolve("room", this.key, (id) => this.objectAt.get(id), 0);
    this.camT0 = now;
    this.camDur = this.reduced ? 0 : 900;
    this.labelsDirty = true;
    this.touch(1400);
  }

  /** The pointer is on a hatchling, or has left it. Its name shows while it is. */
  hover(id: string | null): void {
    this.living.hover = id;
    this.labelsDirty = true;
  }

  /** The pointer is on a line of the board, or has left it: who does it lights up, and the line is spelled out. */
  pointRow(index: number): void {
    if (index === this.snapshot.tip) return;
    this.living.point = this.snapshot.boards.flat()[index]?.who ?? null;
    this.labelsDirty = true;
    this.emit({ tip: index });
  }

  setViewport(w: number, h: number, dpr: number): void {
    if (w < 1 || h < 1) return;
    this.view = { w, h, dpr };
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const p of this.panels.values()) this.applySize(p);
    this.relayout(performance.now(), 0);
    this.labelsDirty = true;
    this.living.life.setReach(reachFor(w / h));
    const reach = this.living.life.areas.reach;
    if (reach !== this.snapshot.reach) this.emit({ reach, tables: this.living.life.tables });
  }

  // ---- travel --------------------------------------------------------------------------------

  /** Go somewhere. A new call in mid-flight retargets from wherever the camera is. */
  navigate(level: Level, key: string, now = performance.now()): void {
    if (this.started && level === this.level && key === this.key) return;
    const first = !this.started;
    this.started = true;
    const dd = DEPTH[level] - DEPTH[this.level];
    const peekish = level === "record" || this.level === "record";
    let dur: number =
      dd === 0 ? DUR.sibling : dd < 0 ? (dd < -1 ? 500 : DUR.back) : dd > 1 ? DUR.jump : level === "module" ? DUR.enterModule : DUR.enterPage;
    if (peekish && Math.abs(dd) <= 1) dur = DUR.peek;
    const station = this.stations.resolve(level, key, (id) => this.objectAt.get(id), this.siblingDirection(now));
    this.camFrom.pos.copy(this.camera.position);
    this.camFrom.quat.copy(this.camera.quaternion);
    if (dd > 1 && !first) {
      // Search jump: cut to just short of the destination, then a short push.
      this.camFrom.pos.copy(station.pos).add(new Vector3(0, 0.15, 1.4));
      this.camFrom.quat.copy(station.quat);
    }
    if (first || this.reduced) dur = 0;
    if (this.reduced && !first) this.roomEl?.animate([{ opacity: 0.55 }, { opacity: 1 }], { duration: DUR.fade, easing: "ease-out" });
    this.station = station;
    this.level = level;
    this.key = key;
    this.camT0 = now;
    this.camDur = dur;
    // A panel that comes in from a side starts where the camera is now, so the row moves along as one.
    for (const p of this.panels.values()) if (p.fresh && (dd !== 0 || !p.props.from)) this.placeFresh(p);
    this.relayout(now, first ? 0 : Math.max(dur, DUR.peek));
    this.labelsDirty = true;
    this.touch(dur + 500);
    this.emit({ level });
  }

  travel(target: TravelTarget): void {
    this.navigate(target.level, target.key);
    this.onTravel?.(target);
  }

  /** Lift a panel forward, or pass null to let it settle back. The camera stays. */
  peek(id: string | null): void {
    if (id === this.peekId) return;
    this.peekId = id;
    for (const p of this.panels.values()) p.el.toggleAttribute("data-peek", p.id === id);
    this.relayout(performance.now(), DUR.peek);
    this.touch(DUR.peek + 300);
  }

  private siblingDirection(now: number): number {
    for (const p of this.panels.values()) {
      const from = p.cameFrom;
      if (p.props.slot === "focus" && from && now - from.at < 120) return from.slot === "left" ? -1 : from.slot === "right" ? 1 : 0;
    }
    return 1;
  }

  // ---- moments -------------------------------------------------------------------------------

  markFirstBusReady(): void {
    this.arrivals.firstBusReady = true;
    this.emit({ firstBusReady: true });
  }

  startMoment(m: Moment, now = performance.now()): void {
    if (this.reduced) return;
    const dur = MOMENT_MS[m.kind];
    if (m.kind === "arrival") return this.arrive(m.object, now, m.key, m.firstBus);
    this.moment = { ...m, t0: now, dur };
    if (m.kind === "first-launch" && this.level === "room") {
      this.camFrom.pos.copy(this.station.pos).add(new Vector3(0, 1.6, 7));
      this.camFrom.quat.copy(this.station.quat);
      this.camera.position.copy(this.camFrom.pos);
      this.camT0 = now;
      this.camDur = dur;
    }
    this.touch(dur + 300);
  }

  /** Progress 0..1 of a running moment for this object, or -1. */
  momentT(objectId: string, now: number): number {
    const m = this.moment;
    if (!m || m.object !== objectId) return -1;
    const t = (now - m.t0) / m.dur;
    return t >= 1 ? -1 : Math.max(0, t);
  }

  /** A click or a key skips a moment. Not an arrival: it blocks nothing, and the click may be approving the next. */
  skipMoment(): void {
    if (!this.moment) return;
    if (this.moment.kind === "first-launch") this.camDur = 0;
    this.moment = null;
  }

  /**
   * A newcomer comes by bus (engine/arrival.ts). Several at once ride the one bus and step off in turn; one asked
   * for while it stands there gets off it too. One already on its way is left to come.
   */
  arrive(object: string, now = performance.now(), key = object, firstBus = false): void {
    if (this.reduced) return;
    this.arrivals.ask(object, key, now / 1000, () => {
      const home = this.stations.resolve("room", "", () => undefined, 0);
      const route = stopFor(this.living.life.layout, home.pos, this.camera.aspect);
      return { ...route, firstBus, from: firstBus ? firstBusApproach(this.camera.aspect) : route.from };
    });
    this.touch(ARRIVAL_S * 1000 + 300);
  }

  /** Where one newcomer is while the bus has it, or null for one it has not. */
  arrivalOf(object: string): RiderFrame | null {
    return this.arrivals.of(object);
  }

  // ---- panels --------------------------------------------------------------------------------

  addPanel(id: string, el: HTMLElement, props: PanelProps): () => void {
    if (this.view.w <= 1) {
      // Panels mount before the room has been measured. Measure it now so they size once.
      const room = el.closest<HTMLElement>(".egg-room");
      if (room) this.setViewport(room.clientWidth, room.clientHeight, window.devicePixelRatio || 1);
    }
    const p = makeEntry(id, el, props);
    this.panels.set(id, p);
    this.applySize(p);
    p.w = el.offsetWidth || p.w;
    p.h = el.offsetHeight || p.h;
    if (!takeOver(p, this.slotOf(p), this.left.get(el))) this.placeFresh(p);
    this.relayout(performance.now(), this.started ? DUR.slot : 0);
    this.touch(DUR.slot + 300);
    this.emit({ panels: [...this.panels.values()] });
    return () => {
      if (this.panels.get(id) !== p) return;
      this.panels.delete(id);
      this.left.set(el, { slot: this.slotOf(p), pose: copyPose(makePose(), p.cur) });
      if (this.peekId === id) this.peekId = null;
      if (this.path === "canvas") (this.canvas as CanvasWithGeometry | null)?.clearElementGeometry?.(el);
      this.relayout(performance.now(), DUR.slot);
      this.emit({ panels: [...this.panels.values()] });
    };
  }

  updatePanel(id: string, props: PanelProps): void {
    const p = this.panels.get(id);
    if (!p) return;
    const now = performance.now();
    if (props.slot !== p.props.slot) p.cameFrom = { slot: p.props.slot, at: now };
    p.props = props;
    this.applySize(p);
    this.relayout(now, props.slot === "peek" ? DUR.peek : DUR.slot);
    this.touch(DUR.slot + 300);
  }

  /** The element's box changed (content grew, viewport shrank). */
  measured(id: string, w: number, h: number): void {
    const p = this.panels.get(id);
    // An element with no box (not rendered yet) keeps its last known size.
    if (!p || w < 1 || h < 1 || (Math.abs(p.w - w) < 0.01 && Math.abs(p.h - h) < 0.01)) return;
    p.w = w;
    p.h = h;
    this.relayout(performance.now(), 0);
    this.touch(200);
  }

  slotOf(p: PanelEntry): Slot {
    return this.peekId === p.id && p.props.slot !== "hidden" ? "peek" : p.props.slot;
  }

  private applySize(p: PanelEntry): void {
    applyPanelSize(p.el, p.props, this.view);
  }

  private placeFresh(p: PanelEntry): void {
    placeFresh(p, this.slotOf(p), this.context(0));
  }

  private context(index: number) {
    let peeking = false;
    let focusWidth = 0;
    let besideWidth = 0;
    for (const q of this.panels.values()) {
      const s = this.slotOf(q);
      if (s === "peek") peeking = true;
      if (s === "focus") focusWidth = Math.max(focusWidth, q.w);
      if (s === "beside") besideWidth = Math.max(besideWidth, q.w);
    }
    if (!focusWidth) focusWidth = defaultWidth("focus", this.view);
    return { station: this.station, view: this.view, level: this.level, peeking, focusWidth, besideWidth, offsetY: this.offsetY, index };
  }

  /** Recompute where every panel belongs. dur 0 snaps panels that are still. */
  private relayout(now: number, dur: number): void {
    const seen: Partial<Record<Slot, number>> = {};
    let focusWidth = 0;
    for (const p of this.panels.values()) {
      const slot = this.slotOf(p);
      const index = seen[slot] ?? 0;
      seen[slot] = index + 1;
      const c = this.context(index);
      focusWidth = c.focusWidth;
      copyPose(before, p.target.pose);
      const { left, top } = p.target;
      slotTarget(p.target, slot, p.w, p.h, c);
      const changed = !samePose(before, p.target.pose) || left !== p.target.left || top !== p.target.top;
      if (!changed && (p.moving || samePose(p.cur, p.target.pose))) continue;
      if (dur > 0) {
        copyPose(p.from, p.cur);
        p.t0 = now;
        p.dur = dur;
        p.moving = true;
      } else if (!p.moving) {
        copyPose(p.cur, p.target.pose);
        copyPose(p.from, p.cur);
      }
      p.atRest = false;
      p.lastTransform = "";
    }
    this.roomEl?.style.setProperty("--egg-focus-w", `${Math.round(focusWidth)}px`);
  }

  // ---- frame ---------------------------------------------------------------------------------

  touch(ms: number): void {
    this.activeUntil = Math.max(this.activeUntil, performance.now() + ms);
  }

  isActive(now: number): boolean {
    return now < this.activeUntil || this.camMoving || !!this.moment || this.arrivals.busy || this.living.led.size > 0 || this.anyPanelMoving();
  }

  /** Advance camera and panels to `now`. */
  update(now: number): void {
    const t = this.camDur <= 0 ? 1 : (now - this.camT0) / this.camDur;
    const e = easeOut(t);
    this.camera.position.lerpVectors(this.camFrom.pos, this.station.pos, e);
    this.camera.quaternion.slerpQuaternions(this.camFrom.quat, this.station.quat, e);
    this.arrivals.step(now / 1000, this.living, this.reduced);
    const shot = this.arrivals.firstBus();
    if (!!shot !== !!this.snapshot.firstBus) this.emit({ firstBus: !!shot });
    if (shot) frameFirstBus(this.camera, shot.visit, shot.seconds);
    this.camera.updateMatrixWorld();
    this.camMoving = t < 1 || !!shot;
    const dt = Math.max(1, now - this.lastNow) / 1000;
    this.camVel.copy(this.camera.position).sub(this.lastPos).divideScalar(dt);
    if (dt > 0.2) this.camVel.set(0, 0, 0);
    this.lastPos.copy(this.camera.position);
    this.lastNow = now;
    if (this.moment && now - this.moment.t0 >= this.moment.dur) this.moment = null;
    if (this.level === "room") {
      this.living.step(dt, this.reduced, this.objectAt);
      const f = this.filled();
      if (Object.keys(f).length) this.emit(f);
      if (this.living.hover || this.living.point) this.labelsDirty = true;
    }

    this.left.clear();
    for (const p of this.panels.values()) {
      p.fresh = false;
      if (p.moving) {
        const pt = p.dur <= 0 ? 1 : (now - p.t0) / p.dur;
        const ft = this.reduced ? (now - p.t0) / DUR.fade : pt;
        mixPose(p.cur, p.from, p.target.pose, this.reduced ? 1 : easeOut(pt), easeOut(ft));
        if (pt >= 1 && ft >= 1) {
          copyPose(p.cur, p.target.pose);
          p.moving = false;
        }
      }
      const rest = !p.moving && !this.camMoving && p.target.facing;
      if (rest !== p.atRest) {
        p.atRest = rest;
        p.lastTransform = "";
      }
    }
    if (this.camMoving) this.labelsDirty = true;
  }

  /** Put the DOM where the camera now sees it. */
  syncDom(): void {
    if (this.path === "flat") return;
    syncPanels(this);
    if (this.labelsDirty) {
      syncLabels(this);
      this.labelsDirty = this.camMoving;
    }
  }

  anyPanelMoving(): boolean {
    for (const p of this.panels.values()) if (p.moving) return true;
    return false;
  }
}

export type CanvasWithGeometry = HTMLCanvasElement & {
  updateElementGeometry?: (el: Element, init: { canvasTransform: DOMMatrix }) => void;
  clearElementGeometry?: (el: Element) => void;
  getElementImageDefaultSize?: (el: Element) => { width: number; height: number };
  requestPaint?: () => void;
};

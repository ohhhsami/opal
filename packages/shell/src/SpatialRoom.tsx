import { useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { ShellContext } from "./context.ts";
import { prefersReducedMotion } from "./detect.ts";
import { useDrive } from "./drive.ts";
import type { DriveProps } from "./drive.ts";
import { Engine } from "./engine/engine.ts";
import { mountScene } from "./scene/mount.tsx";
import type { ShellPath } from "./types.ts";

type Props = { solarTint: number; covered?:boolean; path: ShellPath; drive: DriveProps; onFirstBusReady?: ((ready: boolean) => void) | undefined; onFail: (error: unknown) => void; children: ReactNode };

/**
 * The 3D paths. HTML-in-Canvas: panels are children of the one canvas and are drawn into the scene.
 * CSS 3D: panels sit in a layer over the canvas and follow the same camera with CSS transforms.
 */
export default function SpatialRoom({ path, covered, solarTint, drive, onFirstBusReady, onFail, children }: Props) {
  const engine = useMemo(() => {
    const room = new Engine(path, prefersReducedMotion());
    room.arrivals.busReady = false;
    room.arrivals.firstBusReady = false;
    return room;
  }, [path]);
  useLayoutEffect(()=>{engine.covered=!!covered;},[engine,covered]);
  useDrive(engine, drive);
  useLayoutEffect(() => engine.setSolarTint(solarTint), [engine, solarTint]);
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  useLayoutEffect(() => {
    onFirstBusReady?.(!!snap.firstBusReady || drive.reduced);
  }, [snap.firstBusReady, drive.reduced, onFirstBusReady]);
  const firstBusPlaying = useRef(false);
  useLayoutEffect(() => {
    const active = !!snap.firstBus;
    if (firstBusPlaying.current === active) return;
    firstBusPlaying.current = active;
    drive.onFirstBus?.(active);
  }, [snap.firstBus, drive.onFirstBus]);
  const room = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const fail = useRef(onFail);
  fail.current = onFail;

  const tip = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    engine.roomEl = room.current;
    engine.canvas = canvas.current;
    engine.tipEl = tip.current;
  }, [engine]);
  const told = snap.boards.flat()[snap.tip];
  const who = told && snap.objects.find((o) => o.id === told.who)?.label;

  useEffect(() => mountScene(engine, canvas.current!, room.current!, (e) => fail.current(e)), [engine]);

  const label = (id: string) => (el: HTMLSpanElement | null) => {
    if (el) engine.labels.set(id, el);
    else engine.labels.delete(id);
  };

  return (
    <ShellContext value={engine}>
      <div
        ref={room}
        className="egg-room"
        data-path={engine.path}
        data-level={snap.level}
        data-dark={snap.dark || undefined}
        onPointerDownCapture={() => engine.skipMoment()}
        onKeyDownCapture={() => engine.skipMoment()}
      >
        {engine.path === "canvas" ? (
          <canvas ref={canvas} className="egg-canvas" content="drawable">
            {children}
          </canvas>
        ) : (
          <>
            <canvas ref={canvas} className="egg-canvas" />
            <div className="egg-layer">{children}</div>
          </>
        )}
        <div className="egg-room-labels">
          {snap.objects.map((o) => (
            <span key={o.id} ref={label(o.id)} className="egg-room-label">
              {o.label}
            </span>
          ))}
          <div ref={tip} className="egg-room-tip">
            {who ? <b>{who}</b> : null}
            <span>{told?.text}</span>
            {told?.when ? <small>{told.when}</small> : null}
          </div>
        </div>
      </div>
    </ShellContext>
  );
}

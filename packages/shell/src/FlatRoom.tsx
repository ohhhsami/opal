import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import { ShellContext } from "./context.ts";
import { useDrive } from "./drive.ts";
import type { DriveProps } from "./drive.ts";
import { shownRows } from "./engine/constants.ts";
import { FlatEngine } from "./engine/flatEngine.ts";
import { iconFor, iconSvg, loadIcon } from "./icons.ts";
import type { RoomObject } from "./types.ts";

/** An icon from the tile set. `bare` draws only the glyph, in the current colour; otherwise it sits on its tile. */
export function FlatIcon({ name, color, bare }: { name: string; color?: string; bare?: boolean }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void loadIcon(name).then((art) => live && setSvg(art ? iconSvg(art, 'width="24" height="24" fill="currentColor"') : null));
    return () => {
      live = false;
    };
  }, [name]);
  return <span className={bare ? "egg-tile-glyph" : "egg-flat-icon"} style={color && !bare ? { background: color } : undefined} aria-hidden dangerouslySetInnerHTML={{ __html: svg ?? "" }} />;
}

function FlatObject({ object, engine }: { object: RoomObject; engine: FlatEngine }) {
  return (
    <button
      type="button"
      className="egg-flat-object"
      data-kind={object.kind}
      data-stage={object.stage}
      data-busy={object.busy || undefined}
      onClick={() => engine.onPick?.(object.id)}
    >
      <FlatIcon name={iconFor(object)} color={object.color} />
      {object.dot ? <span className="egg-flat-growth-arrow" aria-hidden /> : null}
      <span>{object.label}</span>
    </button>
  );
}

/** The flat path: no canvas, no camera. Panels are placed by CSS and cross-fade. */
export function FlatRoom({ drive, children }: { drive: DriveProps; children: ReactNode }) {
  const engine = useMemo(() => new FlatEngine(), []);
  useDrive(engine, drive);
  const snap = useSyncExternalStore(engine.subscribe, engine.getSnapshot, engine.getSnapshot);
  const ref = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const el = ref.current!;
    engine.roomEl = el;
    const ro = new ResizeObserver(() => engine.setViewport(el.clientWidth, el.clientHeight, window.devicePixelRatio || 1));
    ro.observe(el);
    return () => ro.disconnect();
  }, [engine]);

  return (
    <ShellContext value={engine}>
      <div
        ref={ref}
        className="egg-room"
        data-path="flat"
        data-level={snap.level}
        data-dark={snap.dark || undefined}
        style={{ ["--egg-accent" as string]: snap.accent }}
      >
        <div className="egg-flat-objects">
          {snap.objects.map((o) => (
            <FlatObject key={o.id} object={o} engine={engine} />
          ))}
        </div>
        {snap.board.length > 0 && (
          <div className="egg-flat-board">
            {snap.board.slice(0, shownRows(snap.board.length)).map((row) => (
              <button key={row.id} type="button" data-now={row.now || undefined} onClick={() => engine.onBoardPick?.(row)}>
                <b>{snap.objects.find((o) => o.id === row.who)?.label}</b>
                <span>{row.text}</span>
                {row.when ? <small>{row.when}</small> : null}
              </button>
            ))}
            {snap.board.length > shownRows(snap.board.length) && <small className="egg-flat-more">+{snap.board.length - shownRows(snap.board.length)}</small>}
          </div>
        )}
        <div className="egg-layer">{children}</div>
      </div>
    </ShellContext>
  );
}

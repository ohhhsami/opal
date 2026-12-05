import { Icon } from "@egg/blocks";
import { useEffect, useRef, useState, type DragEvent, type PointerEvent } from "react";

export type Point = { x: number; y: number };
export type Appearance = { icon: string | null; image: string | null };
export type DesktopItem = { ref: string; name: string; kind: string; glyph: string; preview?: string; folder?: string };
export type DesktopSettings = {
  folder: string;
  positions: Record<string, Point>;
  icons: Record<string, Appearance>;
  background: string | null;
};
type Props = {
  items: DesktopItem[];
  grid: boolean;
  settings: DesktopSettings;
  selected: string;
  reveal: string;
  more: () => void;
  select: (ref: string) => void;
  open: (item: DesktopItem) => void;
  menu: (screen: Point, point: Point, item?: DesktopItem) => void;
  move: (item: DesktopItem, point: Point, into?: string) => void;
  files: (files: File[], point: Point, into?: string) => void;
};
const W = 104,
  H = 88,
  GAP = 8;
const fileUrl = (id: string) => "/api/files/" + encodeURIComponent(id);
const coords = (x: number, y: number) => ({ x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) });

// Only untouched icons are laid out automatically. A moved icon keeps its exact coordinates on resize.
function arrange(items: DesktopItem[], positions: Record<string, Point>, width: number) {
  const columns = Math.max(1, Math.floor((width - GAP) / (W + GAP)));
  const used = new Set<number>(),
    arranged = new Map<string, Point>();
  for (const item of items) {
    const p = positions[item.ref];
    if (!p) continue;
    arranged.set(item.ref, p);
    const left = Math.max(0, Math.floor((p.x - GAP) / (W + GAP))),
      right = Math.min(columns - 1, Math.floor((p.x + W - 1) / (W + GAP)));
    const top = Math.max(0, Math.floor((p.y - GAP) / (H + GAP))),
      bottom = Math.floor((p.y + H - 1) / (H + GAP));
    for (let r = top; r <= bottom; r++) for (let c = left; c <= right; c++) used.add(r * columns + c);
  }
  let slot = 0;
  for (const item of items) {
    if (arranged.has(item.ref)) continue;
    while (used.has(slot)) slot++;
    arranged.set(item.ref, { x: GAP + (slot % columns) * (W + GAP), y: GAP + Math.floor(slot / columns) * (H + GAP) });
    slot++;
  }
  return arranged;
}
export function DesktopSurface({ items, grid, settings, selected, reveal, more, select, open, menu, move, files }: Props) {
  const viewport = useRef<HTMLDivElement>(null),
    plane = useRef<HTMLDivElement>(null);
  const [width, resize] = useState(600),
    [drag, setDrag] = useState<{ ref: string; point: Point }>(),
    [over, setOver] = useState("");
  const gesture = useRef<{ item: DesktopItem; origin: Point; start: Point; active: boolean } | null>(null),
    suppress = useRef(false);
  const hold = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(hold.current), []);
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const observer = new ResizeObserver(() => resize(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const lastReveal = useRef("");
  useEffect(() => {
    if (!reveal) {
      lastReveal.current = "";
      return;
    }
    if (reveal === lastReveal.current) return;
    const entry = viewport.current?.querySelector<HTMLElement>('[data-entry="' + CSS.escape(reveal) + '"]');
    if (entry) {
      entry.scrollIntoView({ block: "nearest", inline: "nearest" });
      lastReveal.current = reveal;
    }
  }, [reveal, items.length, settings]);
  useEffect(() => {
    if (!settings.background || !viewport.current?.closest(".pw-surface[data-place=folders]")) return;
    const app = viewport.current.closest<HTMLElement>(".app");
    app?.style.setProperty("--folder-wallpaper", 'url("' + fileUrl(settings.background) + '")');
    return () => {
      app?.style.removeProperty("--folder-wallpaper");
    };
  }, [settings.background]);
  const layout = arrange(items, settings.positions, width);
  let height = 0,
    extent = width;
  for (const p of layout.values()) {
    height = Math.max(height, p.y + H + GAP);
    extent = Math.max(extent, p.x + W + GAP);
  }
  const at = (x: number, y: number) => {
    const r = plane.current!.getBoundingClientRect();
    return coords(x - r.left, y - r.top);
  };
  const hit = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-entry]")?.dataset.entry;
  const relative = (e: PointerEvent) => at(e.clientX, e.clientY);
  const dragPoint = (e: PointerEvent, g: NonNullable<typeof gesture.current>) => {
    const p = relative(e);
    return coords(g.origin.x + p.x - g.start.x, g.origin.y + p.y - g.start.y);
  };
  const cancel = () => {
    clearTimeout(hold.current);
    gesture.current = null;
    setDrag(undefined);
    setOver("");
  };
  const start = (e: PointerEvent<HTMLButtonElement>, item: DesktopItem) => {
    if (e.button !== 0) return;
    suppress.current = false;
    gesture.current = { item, origin: layout.get(item.ref)!, start: relative(e), active: false };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType === "touch") {
      const screen = { x: e.clientX, y: e.clientY }, point = relative(e);
      hold.current = setTimeout(() => {
        cancel();
        suppress.current = true;
        select(item.ref);
        menu(screen, point, item);
      }, 520);
    }
  };
  const moving = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const p = relative(e);
    if (!g.active && Math.hypot(p.x - g.start.x, p.y - g.start.y) < 6) return;
    clearTimeout(hold.current);
    g.active = true;
    select(g.item.ref);
    const under = hit(e.clientX, e.clientY);
    setOver(under !== g.item.ref && under?.startsWith("folder:") ? under : "");
    if (grid) setDrag({ ref: g.item.ref, point: dragPoint(e, g) });
  };
  const finish = (e: PointerEvent<HTMLButtonElement>) => {
    const g = gesture.current;
    if (!g) return;
    if (g.active) {
      const under = hit(e.clientX, e.clientY),
        into = under && under !== g.item.ref ? items.find((i) => i.ref === under)?.folder : undefined;
      if (grid || into !== undefined) move(g.item, dragPoint(e, g), into);
      suppress.current = true;
    } else if (e.pointerType === "touch") {
      suppress.current = true;
      open(g.item);
    }
    cancel();
  };
  const external = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    const id = hit(e.clientX, e.clientY);
    setOver(id?.startsWith("folder:") ? id : "");
    if (e.type === "drop") {
      files(Array.from(e.dataTransfer.files), at(e.clientX, e.clientY), items.find((i) => i.ref === id)?.folder);
      setOver("");
    }
  };
  return (
    <div
      ref={viewport}
      className="desk-viewport"
      onScroll={(e) => {
        const el = e.currentTarget;
        if (el.scrollHeight - el.clientHeight - el.scrollTop < 160) more();
      }}
      data-image={!!settings.background || undefined}
      style={settings.background ? { backgroundImage: 'url("' + fileUrl(settings.background) + '")' } : undefined}
    >
      <div
        ref={plane}
        className="desk-plane"
        data-grid={grid || undefined}
        aria-label="Folder contents"
        role="group"
        tabIndex={0}
        style={grid ? { width: extent, minHeight: "max(100%, " + height + "px)" } : undefined}
        onDragOver={external}
        onDrop={external}
        onDragLeave={() => setOver("")}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget) select("");
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          cancel();
          const ref = (e.target as HTMLElement).closest<HTMLElement>("[data-entry]")?.dataset.entry;
          if (ref) select(ref);
          menu(
            { x: e.clientX, y: e.clientY },
            at(e.clientX, e.clientY),
            items.find((i) => i.ref === ref),
          );
        }}
      >
        {items.map((item) => {
          const p = drag?.ref === item.ref ? drag.point : layout.get(item.ref)!;
          const appearance = settings.icons[item.ref];
          const image = appearance?.image ? fileUrl(appearance.image) : !appearance?.icon && item.preview;
          return (
            <button
              key={item.ref}
              type="button"
              className="desk-icon"
              data-entry={item.ref}
              data-target={over === item.ref || undefined}
              data-moving={drag?.ref === item.ref || undefined}
              data-kind={item.kind}
              title={item.name}
              aria-label={item.name}
              aria-pressed={selected === item.ref}
              style={grid ? { left: p.x, top: p.y, width: W, height: H } : undefined}
              onPointerDown={(e) => start(e, item)}
              onPointerMove={moving}
              onPointerUp={finish}
              onPointerCancel={cancel}
              onLostPointerCapture={cancel}
              onClick={(e) => {
                if (suppress.current) {
                  suppress.current = false;
                  return;
                }
                if (e.detail === 0) open(item);
                else select(item.ref);
              }}
              onDoubleClick={() => open(item)}
              onKeyDown={(e) => {
                if (e.key === "ContextMenu" || (e.shiftKey && e.key === "F10")) {
                  e.preventDefault();
                  const r = e.currentTarget.getBoundingClientRect();
                  menu({ x: r.left, y: r.bottom }, p, item);
                }
                if (grid && e.altKey && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
                  e.preventDefault();
                  const step = e.shiftKey ? 16 : 1;
                  move(
                    item,
                    coords(
                      p.x + step * (Number(e.key === "ArrowRight") - Number(e.key === "ArrowLeft")),
                      p.y + step * (Number(e.key === "ArrowDown") - Number(e.key === "ArrowUp")),
                    ),
                  );
                }
              }}
            >
              <span className="desk-glyph">
                {image ? (
                  <img src={image} alt="" draggable={false} loading="lazy" />
                ) : (
                  <Icon name={appearance?.icon ?? item.glyph} size={35} filled={item.folder !== undefined} />
                )}
              </span>
              <span className="desk-name">{item.name}</span>
              {!grid && <small>{item.kind}</small>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

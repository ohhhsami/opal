// The handles on the box around what is picked: one at each corner, and one on each side when the box is large
// enough on screen to hold it. They keep their size on screen however far the canvas is zoomed.
import type { Box, Handle } from "./resize.ts";

export function Handles({ box, zoom, handles }: { box: Box; zoom: number; handles: readonly Handle[] }) {
  const pad = 8 / zoom, x0 = box.x - pad, y0 = box.y - pad, x1 = box.x + box.w + pad, y1 = box.y + box.h + pad;
  const wide = (x1 - x0) * zoom >= 56, tall = (y1 - y0) * zoom >= 56;
  return (
    <>
      {handles.filter((h) => h.length === 2 || (h === "n" || h === "s" ? wide : tall)).map((h) => {
        const x = h.includes("w") ? x0 : h.includes("e") ? x1 : (x0 + x1) / 2, y = h.includes("n") ? y0 : h.includes("s") ? y1 : (y0 + y1) / 2;
        return <div key={h} className="board-handle" data-handle={h} aria-label="Resize" style={{ transform: `translate(${x}px, ${y}px) scale(${1 / zoom})` }} />;
      })}
    </>
  );
}

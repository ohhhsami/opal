// The address of a published thing as a code a phone's camera reads (plan/34-publishing.md). The library gives
// the bare modules; the drawing is Egg's own: runs of modules as round-ended strokes, three soft eyes.
import encodeQR from "qr";
import { toast } from "../../state.ts";

/** An eye is seven modules across. */
const EYE = 7;
/** How thick a run is drawn, in modules: a thread of white stays between rows. */
export const QR_STROKE = 0.9;
/** Always dark on white, whatever the theme: that is what a camera reads. */
const INK = "oklch(0.19 0.02 285)";
const ACCENT = "oklch(0.54 0.22 268)";

/** `runs`: each a row, its first module and its length. `eyes`: the top left corner of each. No border: the tile is the quiet zone. */
export type QrShape = { size: number; runs: [y: number, x: number, length: number][]; eyes: [x: number, y: number][] };

export function qrShape(text: string): QrShape {
  // The library always adds a border; one ring is asked for and cut off.
  const rows = encodeQR(text, "raw", { border: 1 }).slice(1, -1).map((row) => row.slice(1, -1));
  const size = rows.length;
  const eyes: QrShape["eyes"] = [[0, 0], [size - EYE, 0], [0, size - EYE]];
  const dark = (x: number, y: number): boolean => !!rows[y]![x] && !eyes.some(([ex, ey]) => x >= ex && x < ex + EYE && y >= ey && y < ey + EYE);
  const runs: QrShape["runs"] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!dark(x, y)) continue;
      const from = x;
      while (x + 1 < size && dark(x + 1, y)) x += 1;
      runs.push([y, from, x - from + 1]);
    }
  }
  return { size, runs, eyes };
}

/** The code as a picture, for pasting somewhere else. */
async function toPng(svg: SVGSVGElement, side = 1024): Promise<Blob> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await image.decode();
  const canvas = Object.assign(document.createElement("canvas"), { width: side, height: side });
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "white";
  pen.fillRect(0, 0, side, side);
  pen.drawImage(image, 0, 0, side, side);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("No picture"))), "image/png"));
}

/** Pressing it copies the code as a picture. */
export function Qr({ text }: { text: string }) {
  const { size, runs, eyes } = qrShape(text);
  // Two modules of white inside the picture itself, so a copy of it still reads on any background.
  const pad = 2;
  const copy = (svg: SVGSVGElement): void => {
    // The picture is promised inside the press itself: a browser lets a page write to the clipboard only then.
    void navigator.clipboard.write([new ClipboardItem({ "image/png": toPng(svg) })]).then(() => toast("Copied"), (e: Error) => toast(e.message));
  };
  return (
    <button type="button" className="share-qr" aria-label="Copy the code" data-tip="Copy" onClick={(e) => copy(e.currentTarget.querySelector("svg")!)}>
      <svg xmlns="http://www.w3.org/2000/svg" viewBox={`${-pad} ${-pad} ${size + pad * 2} ${size + pad * 2}`} role="img" aria-label="Code for the address">
        <path d={runs.map(([y, x, length]) => `M${x + 0.5} ${y + 0.5}h${length - 1}`).join("")} fill="none" stroke={INK} strokeWidth={QR_STROKE} strokeLinecap="round" />
        {eyes.map(([x, y]) => (
          <g key={`${x}:${y}`}>
            <rect x={x + 0.5} y={y + 0.5} width={EYE - 1} height={EYE - 1} rx={1.7} fill="none" stroke={INK} strokeWidth={1} />
            <rect x={x + 2} y={y + 2} width={EYE - 4} height={EYE - 4} rx={0.95} fill={ACCENT} />
          </g>
        ))}
      </svg>
    </button>
  );
}

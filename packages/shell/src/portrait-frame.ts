// Find the frame in the rendered pixels. A rig's bounding box omits the drawn positions
// of billboards and swarms and includes the invisible scaffold of a bare creature.
export function framedPortrait(canvas: HTMLCanvasElement, size: number): string | null {
  const copy = document.createElement("canvas");
  copy.width = canvas.width;
  copy.height = canvas.height;
  const ctx = copy.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0);
  const { width, height, data } = ctx.getImageData(0, 0, copy.width, copy.height);
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!data[(y * width + x) * 4 + 3]) continue;
      left = Math.min(x, left);
      right = Math.max(x, right);
      top = Math.min(y, top);
      bottom = y;
    }
  }
  if (right < left || left === 0 || right === width - 1 || top === 0 || bottom === height - 1) return null;
  const span = Math.max(right - left + 1, bottom - top + 1) / 0.88;
  const out = document.createElement("canvas");
  out.width = out.height = size;
  const pen = out.getContext("2d")!;
  pen.imageSmoothingQuality = "high";
  pen.drawImage(copy, (left + right + 1 - span) / 2, (top + bottom + 1 - span) / 2, span, span, 0, 0, size, size);
  return out.toDataURL("image/png");
}

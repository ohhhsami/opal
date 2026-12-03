// How far the app has blurred the room, in CSS px, from each thing that blurs it (someone in front, the tiles,
// the published side). The blurs add, as they do in the app's CSS. Under a heavy blur no detail of the room can
// be seen, so the loop draws it at a low pixel ratio and fewer times a second (loop.ts).
const by = new Map<string, number>();
let total = 0;

export function setRoomBlur(source: string, px: number): void {
  if (px > 0.05) by.set(source, px);
  else by.delete(source);
  total = 0;
  for (const v of by.values()) total += v;
}

export const roomBlur = (): number => total;

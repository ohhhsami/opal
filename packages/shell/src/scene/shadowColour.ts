// The colour a shadow takes. Plain, with no React in it, so anything that draws Egg's materials can use it.
import { Color } from "three/webgpu";

const hsl = { h: 0, s: 0, l: 0 };

/** The colour a shadow takes: the egg's accent, kept vivid and light enough to read as colour, not as grey. */
export function shadowColour(accent: string, out = new Color()): Color {
  out.set(accent).getHSL(hsl);
  // A colourless accent keeps colourless shadows. Any other is pushed toward full saturation.
  return out.setHSL(hsl.h, hsl.s < 0.08 ? 0 : Math.max(0.85, hsl.s), hsl.s < 0.08 ? 0.72 : 0.6);
}

/** The same colour moved round the wheel, for the spread of hues inside one shadow. */
export function shifted(accent: string, turn: number, out: Color): Color {
  out.set(accent).getHSL(hsl);
  return out.setHSL((hsl.h + turn + 1) % 1, hsl.s < 0.08 ? 0 : 0.95, hsl.s < 0.08 ? 0.7 : 0.64);
}

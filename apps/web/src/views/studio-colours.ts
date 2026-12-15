/** Read the studio accent as sRGB for the room and the account page. */
export function studioAccent(): string {
  const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!ctx) return "#4466dd";
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--egg-accent").trim() || "#4466dd";
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v!.toString(16).padStart(2, "0")).join("")}`;
}

/** A colour maker around an accent's hue. Hex, because that is what the shader library reads. */
function around(accent: string) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(accent);
  const [r, g, b] = m ? [m[1]!, m[2]!, m[3]!].map((x) => parseInt(x, 16) / 255) : [0.3, 0.4, 0.9];
  const max = Math.max(r!, g!, b!), min = Math.min(r!, g!, b!);
  const d = max - min;
  const h = d === 0 ? 250 : max === r ? ((g! - b!) / d) * 60 : max === g ? ((b! - r!) / d + 2) * 60 : ((r! - g!) / d + 4) * 60;
  const grey = d < 0.06;
  return (turn: number, sat: number, light: number) => {
    const hh = (((h + turn) % 360 + 360) % 360) / 360, ss = grey ? 0 : sat / 100, ll = light / 100;
    const q = ll < 0.5 ? ll * (1 + ss) : ll + ss - ll * ss, pp = 2 * ll - q;
    const ch = (t: number) => { t = (t + 1) % 1; const v = t < 1 / 6 ? pp + (q - pp) * 6 * t : t < 0.5 ? q : t < 2 / 3 ? pp + (q - pp) * (2 / 3 - t) * 6 : pp; return Math.round(v * 255).toString(16).padStart(2, "0"); };
    return `#${ch(hh + 1 / 3)}${ch(hh)}${ch(hh - 1 / 3)}`;
  };
}

/** The room's light around an accent hue: by day white with pastel pools, by night deep ink with slow glows. */
export function lightPalette(accent: string, dark: boolean): string[] {
  const c = around(accent);
  return dark
    ? [c(20, 45, 5), c(20, 45, 5), c(20, 50, 7), c(0, 80, 22), c(42, 75, 18), c(-48, 75, 14)]
    : ["#ffffff", "#ffffff", "#ffffff", c(0, 100, 93), c(38, 100, 94), c(-165, 100, 93), c(75, 100, 95)];
}

/** The vivid run of colour for a glow: the accent and its neighbours. */
export function glowPalette(accent: string, turn = 0): string[] {
  const c = around(accent);
  return [c(turn, 95, 62), c(turn + 45, 95, 68), c(turn - 40, 95, 64), c(turn + 90, 95, 72)];
}

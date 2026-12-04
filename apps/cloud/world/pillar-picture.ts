// A distant tower has just its pearl outline, the three lacquer bands and a soft highlight.
import { canvasOf, paperTexture } from "./draw.ts";
import { isDark } from "../frame/appearance.ts";

export function pillarPicture(colours: string[]) {
  const { g } = canvasOf(64, 128);
  return paperTexture(g, () => {
    const dark = isDark();
    const pearl = g.createLinearGradient(2, 0, 62, 0);
    pearl.addColorStop(0, dark ? "#38344f" : "#cecde7");
    pearl.addColorStop(0.24, dark ? "#515169" : "#faf8ff");
    pearl.addColorStop(0.61, dark ? "#34334a" : "#ede9f5");
    pearl.addColorStop(1, dark ? "#24243a" : "#d5d0e7");
    g.beginPath();
    g.roundRect(1, 1, 62, 126, [18, 18, 6, 6]);
    g.clip();
    g.fillStyle = pearl;
    g.fillRect(0, 0, 64, 128);
    const shoulder = g.createRadialGradient(25, 4, 0, 25, 4, 27);
    shoulder.addColorStop(0, dark ? "#c5daff70" : "#ffffffdd");
    shoulder.addColorStop(0.38, dark ? "#a5ace62a" : "#ffffff55");
    shoulder.addColorStop(1, "#ffffff00");
    g.save();
    g.scale(1, 0.45);
    g.fillStyle = shoulder;
    g.fillRect(0, 0, 64, 32);
    g.restore();
    for (const [i, colour] of colours.entries()) {
      g.fillStyle = colour;
      g.globalAlpha = dark ? 0.53 : 0.76;
      g.fillRect(0, 128 * (0.8 - i * 0.19), 64, 4 - i * 0.5);
    }
  });
}

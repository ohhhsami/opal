// A fixed sky map. The band continues across the longitude seam and stays still as the camera moves.
import { RepeatWrapping } from "three";
import { canvasOf, textureOf } from "./draw.ts";

export function galaxyMap() {
  const { canvas, g } = canvasOf(3072, 1536);
  const { width, height } = canvas;
  let state = 1087;
  const random = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296);
  const band = (x: number) => height * (0.32 + 0.14 * Math.sin(x / width * Math.PI * 2));
  g.fillStyle = "#0a0d20";
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = "screen";
  for (let i = 0; i < 250; i++) {
    const x = random() * width;
    const y = band(x) + (random() + random() - 1) * 95;
    const radius = 28 + random() * 86;
    const colour = i % 3 === 0 ? "72,118,182" : "108,75,157";
    for (const dx of [-width, 0, width]) {
      const centre = x + dx;
      if (centre + radius < 0 || centre - radius > width) continue;
      const glow = g.createRadialGradient(centre, y, 0, centre, y, radius);
      glow.addColorStop(0, `rgba(${colour},0.22)`);
      glow.addColorStop(1, `rgba(${colour},0)`);
      g.fillStyle = glow;
      g.fillRect(centre - radius, y - radius, radius * 2, radius * 2);
    }
  }
  for (let i = 0; i < 4300; i++) {
    const x = random() * width;
    const y = i % 3 ? random() * height / 2 : band(x) + (random() + random() - 1) * 95;
    g.fillStyle = `rgba(208,226,255,${0.18 + random() * 0.68})`;
    g.beginPath();
    g.arc(x, y, 0.4 + random() ** 4 * 1.7, 0, Math.PI * 2);
    g.fill();
  }
  const map = textureOf(canvas);
  map.wrapS = RepeatWrapping;
  return map;
}

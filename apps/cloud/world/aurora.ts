// A panorama of folded auroral curtains. Each column is a ray of light with a bright lower edge
// and a long, faint upper tail. Periodic folds meet at the longitude seam.
import { RepeatWrapping } from "three";
import { canvasOf, textureOf } from "./draw.ts";

export function auroraMap() {
  const { canvas, g } = canvasOf(3072, 1536);
  const { width, height } = canvas;
  const sky = g.createLinearGradient(0, 0, 0, height * 0.5);
  sky.addColorStop(0, "#080c22");
  sky.addColorStop(0.6, "#121831");
  sky.addColorStop(1, "#282341");
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);

  let seed = 1087;
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 2400; i++) {
    const x = random() * width, y = random() * height * 0.5;
    g.fillStyle = `rgba(203,219,255,${0.18 + random() * 0.66})`;
    g.beginPath();
    g.arc(x, y, 0.4 + random() ** 5 * 1.5, 0, Math.PI * 2);
    g.fill();
  }

  g.globalCompositeOperation = "screen";
  function curtain(phase: number, latitude: number, strength: number, green: boolean) {
    for (let x = 0; x < width; x++) {
      const a = x / width * Math.PI * 2 + phase;
      const fold = a + 0.50 * Math.sin(2 * a + 1) + 0.26 * Math.sin(4 * a);
      const pleat = Math.sin(7 * fold + 0.85 * Math.sin(11 * fold));
      const edge = height * (latitude + 0.037 * Math.sin(2 * fold) + 0.013 * pleat);
      const ray = 0.5 + 0.5 * Math.sin(171 * a + 14 * Math.sin(9 * a));
      const fine = 0.5 + 0.5 * Math.sin(391 * a + 10 * Math.sin(18 * fold));
      const length = height * (0.072 + 0.105 * (0.5 + 0.5 * Math.cos(3 * fold)) + 0.026 * ray);
      const light = strength * (0.54 + 0.46 * Math.cos(fold * 3) ** 2) * (0.61 + 0.27 * ray + 0.12 * fine);
      const gradient = g.createLinearGradient(0, edge - length, 0, edge + length * 0.16);
      const base = green ? "81,242,194" : "125,139,244";
      gradient.addColorStop(0, "rgba(86,94,203,0)");
      gradient.addColorStop(0.25, `rgba(127,105,212,${light * 0.16})`);
      gradient.addColorStop(0.57, `rgba(${green ? "64,184,208" : "157,119,218"},${light * 0.42})`);
      gradient.addColorStop(0.79, `rgba(${base},${light * 0.78})`);
      gradient.addColorStop(0.86, `rgba(${base},${light * 0.94})`);
      gradient.addColorStop(0.91, `rgba(${base},${light * 0.28})`);
      gradient.addColorStop(1, `rgba(${base},0)`);
      g.fillStyle = gradient;
      g.fillRect(x, edge - length, 1, length * 1.16 + 1);
    }
  }
  curtain(2.1, 0.373, 0.64, false);
  curtain(0.3, 0.430, 0.91, true);

  const map = textureOf(canvas);
  map.wrapS = RepeatWrapping;
  return map;
}

// The far scenery's shapes: the band of city outline that rings the horizon, the towers that float beyond the
// pillars, and the cloud. All of it is drawn here; no picture is loaded.
import * as THREE from "three";
import { STYLE, accent, accents, hash } from "./config.ts";
import type { Billboard, Ctx } from "./ctx.ts";
import { canvasOf, outlineOf, textureOf } from "./draw.ts";
import { flat, glow, type Flat } from "./standing.ts";

/** A row of thirty-four buildings with notched roofs, as one outline: white, edged in colour, with a faint glow behind. */
function bandSvg(seed: string, width: number, height: number): string {
  const edge = accent(seed, 0);
  const second = accent(seed, 2);
  const base = Math.round(height * 0.72);
  let cursor = 0;
  let path = `M 0 ${base}`;
  for (let i = 0; i < 34; i += 1) {
    const gap = 14 + (hash(`${seed}-gap-${i}`) % 38);
    const wide = 46 + (hash(`${seed}-width-${i}`) % 120);
    const tall = 88 + (hash(`${seed}-height-${i}`) % 236);
    const inset = 8 + (hash(`${seed}-roof-${i}`) % 20);
    const x0 = cursor + gap;
    const x1 = x0 + wide;
    const roof = base - tall;
    const left = x0 + wide * 0.18;
    const right = x1 - wide * 0.18;
    path += ` L ${x0} ${base} L ${x0} ${roof + inset} L ${left} ${roof + inset} L ${left} ${roof} L ${right} ${roof} L ${right} ${roof + inset} L ${x1} ${roof + inset} L ${x1} ${base}`;
    cursor = x1;
  }
  path += ` L ${width} ${base}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
<defs>
<linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff" stop-opacity="0.95"/><stop offset="100%" stop-color="#ffffff" stop-opacity="0.76"/></linearGradient>
<linearGradient id="glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${second}" stop-opacity="0.34"/><stop offset="100%" stop-color="${edge}" stop-opacity="0.08"/></linearGradient>
<filter id="blur" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.2"/></filter>
</defs>
<path d="${path}" fill="url(#glow)" opacity="0.16" filter="url(#blur)" transform="translate(0,-4)"/>
<path d="${path}" fill="url(#fill)" stroke="${edge}" stroke-width="6" stroke-linejoin="round" shape-rendering="geometricPrecision"/>
<path d="M 0 ${base} H ${width}" stroke="${second}" stroke-width="8" stroke-opacity="0.28"/>
</svg>`;
}

/** The band as a texture that repeats round a ring. It arrives a moment after it is asked for. */
export function bandTexture(ctx: Ctx, seed: string, repeat: number): THREE.Texture {
  const texture = new THREE.TextureLoader().load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(bandSvg(seed, 6144, 1024))}`);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.repeat.set(repeat, 1);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = ctx.renderer.capabilities.getMaxAnisotropy();
  return texture;
}

export type Tower = { group: THREE.Group; bodies: Flat[]; outlines: Flat[]; hoops: Flat[]; halo: Billboard };

/** Three see-through boxes stacked smaller and smaller, each outlined and hooped in colour, under a soft light. */
export function tower(ctx: Ctx, seed: string, width: number, depth: number, height: number): Tower {
  const c = accents(seed);
  const group = new THREE.Group();
  const bodies: Flat[] = [];
  const outlines: Flat[] = [];
  const hoops: Flat[] = [];
  let y = 0;
  [{ part: 0.52, scale: 1 }, { part: 0.28, scale: 0.78 }, { part: 0.18, scale: 0.58 }].forEach((segment, i) => {
    const tall = height * segment.part;
    const box = new THREE.BoxGeometry(width * segment.scale, tall, depth * segment.scale);
    const outline = outlineOf(box, accent(seed, i), 1.08);
    outline.position.y = y + tall / 2;
    const body = flat(box, STYLE.white, 0.22, { fog: true });
    body.position.copy(outline.position);
    const hoop = flat(new THREE.TorusGeometry(Math.max(width, depth) * segment.scale * 0.78, 0.46, 10, 36), accent(seed, i + 1), 0.28);
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = y + tall * 0.86;
    group.add(outline, body, hoop);
    outlines.push(outline);
    bodies.push(body);
    hoops.push(hoop);
    y += tall * 0.82;
  });
  const halo = ctx.billboard(glow("rgba(255, 255, 255, 0.52)", c.primary, `${c.secondary}33`), width * 1.6, width * 1.6, { opacity: 0.14, order: 3 });
  halo.position.y = y + 12;
  group.add(halo);
  return { group, bodies, outlines, hoops, halo };
}

let cloud: THREE.CanvasTexture | null = null;
/** A cartoon cloud: white, with a pale blue edge. One drawing for all of them. */
export function cloudTexture(): THREE.CanvasTexture {
  if (cloud) return cloud;
  const { canvas, g } = canvasOf(640, 320);
  g.beginPath();
  g.moveTo(98, 214);
  g.bezierCurveTo(66, 168, 118, 120, 172, 132);
  g.bezierCurveTo(188, 84, 260, 76, 316, 112);
  g.bezierCurveTo(342, 70, 420, 78, 444, 128);
  g.bezierCurveTo(506, 112, 560, 158, 544, 214);
  g.lineTo(544, 240);
  g.lineTo(98, 240);
  g.closePath();
  g.fillStyle = "rgba(255, 255, 255, 0.96)";
  g.fill();
  g.lineWidth = 10;
  g.strokeStyle = "rgba(190, 226, 255, 0.98)";
  g.stroke();
  return (cloud = textureOf(canvas));
}

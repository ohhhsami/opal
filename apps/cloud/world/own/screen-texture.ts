// A screen's page as a picture (plan/36-own-worlds.md). The page is HTML and CSS with no script: its places are
// filled from its state, it is laid out 1024 px wide inside an SVG, and the SVG is drawn like any image. A picture
// cannot run anything or fetch anything, so only what is written in the page itself shows.
import { STYLE } from "../config.ts";
import { FONT, canvasOf } from "../draw.ts";
import { fill } from "./template.ts";

const WIDE = 1024;
const OUT = "script, iframe, object, embed, link, meta, base, frame, frameset, applet, audio, video, source, track, form, input, button, textarea, select, noscript, title";

/** The size of the picture for a screen this wide and high. */
export function pictureSize(width: number, height: number): { width: number; height: number } {
  const tall = Math.max(64, Math.round((WIDE * Math.max(0.05, height)) / Math.max(0.05, width)));
  return tall <= 2048 ? { width: WIDE, height: tall } : { width: Math.max(128, Math.round((WIDE * 2048) / tall)), height: 2048 };
}

// The page's own typeface, carried inside the picture: an SVG drawn as an image can reach no file.
let face: Promise<string> | null = null;
function faceCss(): Promise<string> {
  face ??= fetch("/_egg/geist.woff2").then((r) => (r.ok ? r.blob() : Promise.reject(new Error("no font")))).then((blob) => new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(`@font-face{font-family:"Geist Variable";font-weight:100 900;src:url(${String(reader.result)}) format("woff2-variations")}`);
    reader.onerror = () => resolve("");
    reader.readAsDataURL(blob);
  })).catch(() => "");
  return face;
}

/** The page as well-formed markup with nothing in it that runs or reaches out, and its style sheets beside it. */
function tidy(html: string, width: number, height: number, css: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  for (const node of doc.querySelectorAll(OUT)) node.remove();
  const styles = [...doc.querySelectorAll("style")].map((s) => { const text = s.textContent ?? ""; s.remove(); return text.replace(/@import[^;]*;?/gi, ""); });
  for (const node of doc.querySelectorAll("*")) {
    for (const attr of [...node.attributes]) {
      const name = attr.name.toLowerCase(), value = attr.value.replace(/\s+/g, "").toLowerCase();
      const reaches = (name === "src" || name === "href" || name === "xlink:href" || name === "srcset" || name === "poster") && !value.startsWith("data:image/") && !value.startsWith("#");
      if (name.startsWith("on") || reaches || value.includes("javascript:")) node.removeAttribute(attr.name);
    }
  }
  const page = doc.createElement("div");
  page.setAttribute("style", `width:${width}px;height:${height}px;overflow:hidden;box-sizing:border-box;margin:0;background:${STYLE.white};color:${STYLE.ink};font:16px/1.4 ${FONT.replace(/"/g, "'")};`);
  const sheet = doc.createElement("style");
  sheet.textContent = `${css}\n*{box-sizing:border-box}\n${styles.join("\n")}`;
  page.append(sheet, ...doc.body.childNodes);
  return new XMLSerializer().serializeToString(page);
}

/** Draws a screen's page, filled from its state. Rejects when the page cannot be drawn. */
export async function drawPage(html: string, state: Record<string, unknown>, width: number, height: number): Promise<HTMLCanvasElement> {
  const markup = tidy(fill(html, state), width, height, await faceCss());
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><foreignObject x="0" y="0" width="${width}" height="${height}">${markup}</foreignObject></svg>`;
  const image = new Image();
  image.decoding = "async";
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () => reject(new Error("The page could not be drawn"));
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  const { canvas, g } = canvasOf(width, height);
  g.fillStyle = STYLE.white;
  g.fillRect(0, 0, width, height);
  g.drawImage(image, 0, 0, width, height);
  return canvas;
}

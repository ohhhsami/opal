// An HTML file a hatchling wrote, turned into a PDF, a picture or a motion graphic by Chrome on this computer.
// Video is made frame by frame on a controlled clock, so every frame is exact however long a frame takes to draw:
// timers, requestAnimationFrame and Date move one frame at a time, and CSS and Web Animations are set to the frame.
import type { RenderFormat } from "@egg/schema";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { delimiter, join } from "node:path";
import { pathToFileURL } from "node:url";

export type RenderOptions = { to: RenderFormat; out: string; width?: number; height?: number; seconds?: number; fps?: number; fullPage?: boolean; signal?: AbortSignal };

const clamp = (n: number | undefined, lo: number, hi: number, fallback: number) => (n === undefined || !Number.isFinite(n) ? fallback : Math.min(hi, Math.max(lo, Math.round(n))));

/** ffmpeg on this computer, or the copy Egg brings. */
export function ffmpegPath(): string | null {
  for (const dir of [...(process.env.PATH ?? "").split(delimiter), "/opt/homebrew/bin", "/usr/local/bin"]) {
    const p = join(dir, "ffmpeg");
    if (dir && existsSync(p)) return p;
  }
  try { const p = createRequire(import.meta.url)("ffmpeg-static") as string | null; return p && existsSync(p) ? p : null; } catch { return null; }
}

/** Frames of a video come in as PNGs on stdin; each format gets the encoding it plays best with. */
function encoder(to: "mp4" | "webm" | "gif", fps: number, width: number, out: string): string[] {
  const input = ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-i", "-"];
  if (to === "mp4") return [...input, "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out];
  if (to === "webm") return [...input, "-c:v", "libvpx-vp9", "-b:v", "0", "-crf", "30", "-row-mt", "1", "-pix_fmt", "yuv420p", out];
  const w = Math.min(width, 960);
  return [...input, "-vf", `fps=${Math.min(fps, 25)},scale=${w}:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`, "-loop", "0", out];
}

/** Sets every CSS and Web Animation to where it is at `t`, counted from when the page first had it. */
const SET_ANIMATIONS = `(t) => {
  const seen = (window.__eggSeen ??= new WeakMap());
  for (const a of document.getAnimations()) {
    if (!seen.has(a)) seen.set(a, t);
    a.pause();
    a.currentTime = t - seen.get(a);
  }
}`;

export async function renderHtml(htmlPath: string, o: RenderOptions): Promise<void> {
  const { chromium } = await import("playwright-core");
  const video = o.to === "mp4" || o.to === "webm" || o.to === "gif";
  const width = clamp(o.width, 200, 3840, video ? 1920 : 1280);
  const height = clamp(o.height, 200, 3840, video ? 1080 : 800);
  const ffmpeg = video ? ffmpegPath() : null;
  if (video && !ffmpeg) throw new Error("ffmpeg is missing");
  const browser = await chromium.launch({ channel: "chrome", headless: true }).catch(() => chromium.launch({ headless: true }));
  const stop = () => void browser.close().catch(() => undefined);
  o.signal?.addEventListener("abort", stop, { once: true });
  try {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: o.to === "png" ? 2 : 1 });
    // The clock stands still from the start: the page loads at time zero and moves only a frame at a time.
    if (video) { await page.clock.install({ time: 0 }); await page.clock.pauseAt(1000); }
    await page.goto(pathToFileURL(htmlPath).href, { waitUntil: "networkidle", timeout: 60_000 });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    if (o.to === "pdf") { await page.pdf({ path: o.out, printBackground: true, preferCSSPageSize: true }); return; }
    if (o.to === "png") { await page.screenshot({ path: o.out, fullPage: !!o.fullPage, type: "png" }); return; }
    const fps = clamp(o.fps, 1, 60, 30);
    const frames = Math.max(1, Math.round(clamp(o.seconds, 1, 120, 5) * fps));
    const step = 1000 / fps;
    const enc = spawn(ffmpeg!, encoder(o.to as "mp4", fps, width, o.out), { stdio: ["pipe", "ignore", "pipe"] });
    let err = "";
    enc.stderr.on("data", (d: Buffer) => { err = (err + d.toString()).slice(-2000); });
    const done = new Promise<void>((resolve, reject) => { enc.on("error", reject); enc.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg: ${err.trim() || code}`)))); });
    // An encoder that dies mid-video is told of by `done`, once: not by a broken pipe, nor before it is awaited.
    done.catch(() => undefined);
    enc.stdin.on("error", () => undefined);
    try {
      for (let i = 0; i < frames; i++) {
        if (o.signal?.aborted) throw new Error("Stopped");
        if (i > 0) await page.clock.runFor(step);
        await page.evaluate(`(${SET_ANIMATIONS})(${i * step})`);
        const png = await page.screenshot({ type: "png", animations: "allow", caret: "hide" });
        if (!enc.stdin.write(png)) await Promise.race([new Promise((r) => enc.stdin.once("drain", r)), done]);
      }
    } finally { enc.stdin.end(); }
    await done;
  } finally {
    o.signal?.removeEventListener("abort", stop);
    stop();
  }
}

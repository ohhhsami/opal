// The libraries Egg brings for making files (docx, exceljs, xlsx, pptxgenjs, pdfkit) and ffmpeg, put within reach of
// every agent process the daemon starts, so a hatchling can make any common format without installing anything.
// A CommonJS script finds them with a plain require(); an ES module uses createRequire(process.env.EGG_LIBRARIES).
import { createRequire } from "node:module";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { ffmpegPath } from "./render.ts";

export const LIBRARIES = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "node_modules");

export function offerLibraries(env: NodeJS.ProcessEnv = process.env): void {
  const add = (key: string, dir: string) => { if (!(env[key] ?? "").split(delimiter).includes(dir)) env[key] = [dir, env[key]].filter(Boolean).join(delimiter); };
  add("NODE_PATH", LIBRARIES);
  env.EGG_LIBRARIES = `${LIBRARIES}/`;
  // Only Egg's own copy needs a place on the path: one already on it is found as it is.
  const ffmpeg = ffmpegPath();
  if (ffmpeg) add("PATH", dirname(ffmpeg));
}

/** Whether each library loads, for the tests and for anyone checking the install. */
export function librariesPresent(): Record<string, boolean> {
  const req = createRequire(`${LIBRARIES}/`);
  return Object.fromEntries(["docx", "exceljs", "xlsx", "pptxgenjs", "pdfkit", "playwright-core"].map((name) => {
    try { req.resolve(name); return [name, true]; } catch { return [name, false]; }
  }));
}

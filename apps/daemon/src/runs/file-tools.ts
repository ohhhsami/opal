import { fileDelivery } from "../personal/filing.ts";
// Files a hatchling makes: any format it can write (a document, a sheet, slides, a PDF, a picture, a motion graphic),
// kept in the workspace and shown on the canvas as a preview of what it is. `render` turns an HTML file into a PDF, a
// picture or a video with Chrome, so anything the web can draw or animate can become a file.
import { RENDER_FORMATS, stripEmoji, type RenderFormat } from "@egg/schema";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";
import { z } from "zod";
import { keepFile, madePath, type KeptFile } from "../make/keep.ts";
import { renderHtml } from "../make/render.ts";
import { prepareScratch } from "../make/scratch.ts";
import type { Services } from "../services.ts";
import type { EggTool } from "./driver.ts";
import type { RunContext } from "./tools.ts";

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export function fileTools(s: Services, run: RunContext, cwd: string): EggTool[] {
  const h = run.hatchling;
  const scratch = prepareScratch(cwd);
  /** Puts the kept file on the canvas, unless the hatchling only wants its id for a page. */
  const shown = (kept: KeptFile, a: Record<string, unknown>): string => {
    s.egg.db.run("INSERT OR REPLACE INTO artifact_origins(file,run,request) VALUES(?,?,?)", kept.id, run.id, s.runs.requests.ofRun(run.id) ?? null);
    fileDelivery(s,h.id,kept.id,run.id,s.runs.requests.ofRun(run.id));
    s.personal.tell();
    const said = `Kept as ${kept.id} (${kept.name}, ${kb(kept.size)}). On a page beside other blocks: {"component":"File","file":"${kept.id}","size":"large"}. As a page of its own, shown full size like a website: a page whose only block is {"component":"File","file":"${kept.id}"}.`;
    if (a.show === false) return said;
    const topic = typeof a.topic === "string" && a.topic.trim() ? stripEmoji(a.topic).trim() : undefined;
    const title = stripEmoji(String(a.title ?? kept.name.replace(/\.[^.]+$/, ""))).slice(0, 60);
    const card = s.stage.card({ kind: "file", content: { title, file: kept.id }, ...(topic ? { topic } : {}), by: h.id }, undefined, run.here && !run.talk ? run.thread : undefined);
    if (topic) s.runs.named(run.id, topic);
    return `${said} Shown as card ${card.id}.`;
  };
  const showShape = {
    title: z.string().max(60).optional(),
    topic: z.string().max(40).optional(),
    show: z.boolean().optional(),
  };
  return [
    {
      name: "file", label: () => "handing over a file",
      description: "Keeps a file you made in the workspace. Opal previews it live wherever it is placed: PDF, Word, Excel, CSV, PowerPoint, pictures, GIF, SVG, video, audio, Lottie, HTML, Markdown, text and code; any other format is kept for download. Its lasting home is a page: a File block with a size beside other blocks, or a page whose only block is the File, which shows it full size like a website. show (default true) also puts it on the canvas as a card while you talk; show:false when it goes straight onto a page. Make files in .make/ in your working folder: git and the check never see it. path: the file there, elsewhere in your working folder, or in the temporary folder. name: what the owner sees, with its extension. Load the make-a-file skill for how to make each format.",
      shape: { path: z.string().max(1000), name: z.string().max(200).optional(), ...showShape },
      handler: async (a) => {
        const path = madePath(String(a.path), cwd);
        if (!path) return "Not kept. The file must be in your working folder or the temporary folder.";
        try { return shown(keepFile(s.egg, path, `hatchling:${h.id}`, typeof a.name === "string" && a.name.trim() ? a.name.trim() : undefined), a); }
        catch (e) { return `Not kept. ${(e as Error).message}`; }
      },
    },
    {
      name: "render", label: (a) => (a.to === "mp4" || a.to === "webm" || a.to === "gif" ? "rendering a motion graphic" : "rendering a file"),
      description: "Turns an HTML file you wrote into pdf (a printed document or a slide deck: set @page size in its CSS, one page per slide), png (a picture of the viewport, or fullPage), or mp4, webm or gif (a motion graphic or animated presentation, recorded frame by frame on a controlled clock: CSS animations, Web Animations, GSAP, Motion, canvas, WebGL, timers and requestAnimationFrame all land exactly). The page loads at time zero; make it play on its own from load, with no scrolling or clicking. Then keeps it and shows it, as the file tool does; keep:false only writes it to .make/ for you to look at (a test frame, a draft). width and height are the viewport (default 1920x1080 for video, 1280x800 otherwise); seconds up to 120 (default 5); fps up to 60 (default 30).",
      shape: { path: z.string().max(1000), to: z.enum(RENDER_FORMATS), name: z.string().max(200).optional(), width: z.number().int().optional(), height: z.number().int().optional(), seconds: z.number().optional(), fps: z.number().int().optional(), fullPage: z.boolean().optional(), keep: z.boolean().optional(), ...showShape },
      handler: async (a) => {
        const path = madePath(String(a.path), cwd);
        if (!path) return "Not rendered. The HTML must be in your working folder or the temporary folder.";
        if (!/\.html?$/i.test(path)) return "Not rendered. Give an .html file.";
        const to = a.to as RenderFormat;
        const name = typeof a.name === "string" && a.name.trim() ? a.name.trim().replace(/\.[^.]+$/, "") + `.${to}` : `${basename(path, extname(path))}.${to}`;
        // A test frame stays in .make/ for the hatchling to look at; what it hands over is kept in the egg.
        const out = join(a.keep === false ? scratch : mkdtempSync(join(tmpdir(), "egg-render-")), name.replace(/[/\\]/g, "-"));
        try {
          await renderHtml(path, { to, out, width: a.width as number | undefined, height: a.height as number | undefined, seconds: a.seconds as number | undefined, fps: a.fps as number | undefined, fullPage: a.fullPage as boolean | undefined });
          if (a.keep === false) return `Rendered to ${out}. Look at it; it is not kept in the workspace.`;
          return shown(keepFile(s.egg, out, `hatchling:${h.id}`, name), a);
        } catch (e) { return `Not rendered. ${(e as Error).message.slice(0, 400)}`; }
      },
    },
  ];
}

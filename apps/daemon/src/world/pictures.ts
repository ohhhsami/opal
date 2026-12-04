// Pictures in a screen's page (plan/36-own-worlds.md). A world is on the network and a picture is in the egg, so a
// picture goes into the page itself. Written, `picture:<file id>` becomes the picture, shrunk until the page fits.
// Read, a picture in a page is folded to a short name, so a scene stays small enough to read and goes back whole.
import { OWN_LIMITS, type SceneProblem } from "@egg/schema/own-world";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Egg } from "../egg.ts";
import { ffmpegPath } from "../make/render.ts";

const INSIDE = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]{400,}/g;
const NAMED = /picture:([A-Za-z0-9_-]+)/g;
const AS_IT_IS = /^image\/(png|jpeg|webp|gif|svg\+xml)$/;
const WIDTHS = [768, 640, 512, 384, 256, 160];
/** Tried in turn: an ffmpeg without the first still shrinks. */
const CODECS = [{ mime: "image/webp", args: ["-c:v", "libwebp", "-quality", "70"] }, { mime: "image/jpeg", args: ["-c:v", "mjpeg", "-q:v", "6"] }];

type Paged = { screens?: unknown };
type Page = { html: string };
const pagesOf = (scene: Paged): [number, Page][] => (Array.isArray(scene.screens) ? scene.screens : [])
  .map((x, i): [number, Page] => [i, x as Page]).filter(([, x]) => !!x && typeof x.html === "string");
const uri = (mime: string, bytes: Buffer): string => `data:${mime};base64,${bytes.toString("base64")}`;

function shrink(bytes: Buffer, width: number, codec: string[]): Promise<Buffer> {
  const ffmpeg = ffmpegPath();
  if (!ffmpeg) return Promise.reject(new Error("ffmpeg is missing"));
  return new Promise((resolve, reject) => {
    const run = spawn(ffmpeg, ["-hide_banner", "-loglevel", "error", "-i", "pipe:0", "-vf", `scale='min(${width},iw)':-2`, "-frames:v", "1", ...codec, "-f", "image2pipe", "pipe:1"], { stdio: ["pipe", "pipe", "ignore"], timeout: 20_000 });
    const out: Buffer[] = [];
    run.stdout.on("data", (c: Buffer) => out.push(c));
    run.on("error", reject);
    run.on("close", (code) => (code === 0 && out.length ? resolve(Buffer.concat(out)) : reject(new Error("could not be shrunk"))));
    run.stdin.on("error", () => undefined);
    run.stdin.end(bytes);
  });
}

/** One run's pictures: what each folded name stands for, and each file as it was last shrunk. */
export class Pictures {
  private readonly egg: Egg;
  private readonly folded = new Map<string, string>();
  private readonly shrunk = new Map<string, string>();
  constructor(egg: Egg) { this.egg = egg; }

  /** Every picture inside a page becomes `picture:kept-…`. */
  fold(scene: Paged): void {
    for (const [, page] of pagesOf(scene)) page.html = page.html.replace(INSIDE, (whole) => {
      const name = `kept-${createHash("sha1").update(whole).digest("hex").slice(0, 10)}`;
      this.folded.set(name, whole);
      return `picture:${name}`;
    });
  }

  /** Every `picture:<name>` in a page becomes the picture. One that cannot stays as written and is said, as is a page too long. */
  async unfold(scene: Paged): Promise<SceneProblem[]> {
    const problems: SceneProblem[] = [];
    for (const [i, page] of pagesOf(scene)) {
      const names = [...page.html.matchAll(NAMED)].map((m) => m[1]!);
      const fresh = names.filter((n) => !this.folded.has(n));
      const taken = page.html.replace(NAMED, "").length + names.reduce((sum, n) => sum + (this.folded.get(n)?.length ?? 0), 0);
      const room = Math.floor((OWN_LIMITS.html - taken - 16) / Math.max(1, fresh.length));
      const made = new Map<string, string>();
      for (const name of new Set(fresh)) {
        try { made.set(name, await this.file(name, room)); }
        catch (e) { problems.push({ where: `screens[${i}].html`, message: `picture:${name} ${(e as Error).message}` }); }
      }
      page.html = page.html.replace(NAMED, (whole, name: string) => this.folded.get(name) ?? made.get(name) ?? whole);
      // The network cuts a longer page without a word, and half a page is a broken one.
      if (page.html.length > OWN_LIMITS.html) problems.push({ where: `screens[${i}].html`, message: `${page.html.length} characters: a page is cut at ${OWN_LIMITS.html}` });
    }
    return problems;
  }

  private async file(id: string, room: number): Promise<string> {
    if (id.startsWith("kept-")) throw new Error("is not in this scene: read the scene again");
    const had = this.shrunk.get(id);
    if (had && had.length <= room) return had;
    const mime = this.egg.db.get<{ mime: string }>("SELECT mime FROM files WHERE id = ?", id)?.mime;
    if (!mime) throw new Error("is not a picture in the workspace: use the id the picture tool returned");
    if (!mime.startsWith("image/")) throw new Error("is not a picture");
    const bytes = readFileSync(join(this.egg.dir, "files", id));
    let out = AS_IT_IS.test(mime) && bytes.length * 1.34 + 40 <= room ? uri(mime, bytes) : null;
    for (const width of out ? [] : WIDTHS) {
      for (const codec of CODECS) {
        const small = await shrink(bytes, width, codec.args).then((b) => uri(codec.mime, b), () => null);
        if (small && small.length <= room) { out = small; break; }
        if (small) break;
      }
      if (out) break;
    }
    if (!out) throw new Error("does not fit this page: shorten the page or use fewer pictures in it");
    this.shrunk.set(id, out);
    return out;
  }
}

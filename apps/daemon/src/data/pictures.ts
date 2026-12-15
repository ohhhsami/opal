// Pictures a hatchling shows (plan/31-pictures.md): one taken from the web, with its source, or one made by the
// owner's image model. Either is kept in the egg's files, so a card or a design names it by id and the page
// never reaches out to another site.
import { newId, PICTURE_STYLES, type PictureStyle } from "@egg/schema";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Egg } from "../egg.ts";
import { codexPicture } from "../runs/codex-picture.ts";
import { hostAllowed } from "../runs/web.ts";
import { pageImage, USER_AGENT, type Want } from "./picture-search.ts";

const MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "image/svg+xml"];
/** Raster types the image model takes as a reference. */
const REFERENCE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
/** OpenAI's image models, newest first; checked 2026-11-30 (plan/16-technology-choices.md). */
export const IMAGE_MODELS = ["gpt-image-2.6-flare", "gpt-image-2.5-flare"];
export { PICTURE_STYLES, type PictureStyle };
export const PICTURE_SHAPES = ["wide", "square", "tall"] as const;
export type PictureShape = (typeof PICTURE_SHAPES)[number];

const STYLE: Record<PictureStyle, string> = {
  photo: "A natural photograph, soft daylight, calm composition, no text.",
  illustration: "A bright, flat editorial illustration with vibrant colour on white, soft light, no text, no frame.",
  vector: "A clean vector illustration with a few bold shapes in vibrant colour on white, no text.",
  logo: "A logo: one simple, memorable mark, flat vibrant colour, centred on a plain ground with generous space. No mockup, no shadow, no gradient mesh. Letters only for a name the prompt quotes, set cleanly; otherwise a mark with no letters.",
  identity: "A visual identity sheet on white, in a clean grid: the logo, a palette of four to six colour swatches, a type specimen, and two small applications such as a card and an app icon. Only the name the prompt quotes and short labels as text.",
  story: "One scene of an illustrated story: a warm, vibrant picture-book illustration, expressive characters, clear staging, soft light, no text, no frame, no speech bubbles.",
};
const SIZE: Record<PictureShape, string> = { wide: "1536x1024", square: "1024x1024", tall: "1024x1536" };
const DRAWN: PictureStyle[] = ["vector", "logo"];

export type Kept = { id: string; source: string };

function save(egg: Egg, bytes: Uint8Array, name: string, mime: string, source: string): string {
  const id = newId("file");
  mkdirSync(join(egg.dir, "files"), { recursive: true });
  writeFileSync(join(egg.dir, "files", id), bytes);
  egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES (?, ?, ?, ?, ?, ?)", id, name.slice(0, 200), mime, bytes.length, new Date().toISOString(), source.slice(0, 500));
  egg.stream.emit({ type: "personal" });
  return id;
}

/** A host that is this computer or its network is never fetched for a hatchling, whatever its scope says. */
function privateHost(host: string): boolean {
  return /^(localhost|.*\.local|.*\.localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|\[?f[cd])/i.test(host);
}

function webAddress(url: string, web: boolean | string[] | undefined): URL {
  let u: URL;
  try { u = new URL(url); } catch { throw new Error("Not an address"); }
  if (u.protocol !== "https:" || privateHost(u.hostname)) throw new Error("Only https pictures from the web");
  if (!hostAllowed(web, url)) throw new Error(`${u.hostname} is outside this helper's internet scope`);
  return u;
}

/**
 * Saves a picture from the web into the egg. Its address must be https and inside the hatchling's internet scope.
 * The address of a page takes the picture that page offers for itself, or its logo when `want` is logo.
 */
export async function pictureFromWeb(egg: Egg, url: string, web: boolean | string[] | undefined, fetcher: typeof fetch = fetch, want: Want = "any"): Promise<string> {
  let u = webAddress(url, web);
  let source = url;
  for (let hop = 0; ; hop++) {
    const res = await fetcher(u.toString(), { redirect: "follow", headers: { "user-agent": USER_AGENT, accept: "image/*,text/html;q=0.8" }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`The site answered ${res.status}`);
    const mime = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (mime === "text/html" && hop === 0) {
      const found = pageImage(await res.text(), u.toString(), want);
      if (!found) throw new Error(want === "logo" ? "That page names no logo" : "That page names no picture");
      u = webAddress(found, web);
      continue;
    }
    if (!IMAGE_TYPES.includes(mime)) throw new Error(`Not a picture (${mime || "unknown type"})`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_BYTES) throw new Error("The picture is over 8 MB");
    if (hop) source = `${u.toString()} from ${url}`;
    return save(egg, bytes, decodeURIComponent(u.pathname.split("/").pop() || "picture"), mime, source);
  }
}

/** Earlier pictures in the egg, as data addresses the image model reads, so a story's characters or a brand stay the same. */
function references(egg: Egg, ids: string[]): { image_url: string }[] {
  return ids.slice(0, 4).map((id) => {
    const row = egg.db.get<{ mime: string | null }>("SELECT mime FROM files WHERE id = ?", id);
    const path = join(egg.dir, "files", id.replace(/[^A-Za-z0-9_]/g, ""));
    if (!row || !existsSync(path)) throw new Error(`No picture ${id}`);
    if (!REFERENCE_TYPES.includes(row.mime ?? "")) throw new Error(`${id} is ${row.mime || "not a picture"}: only PNG, JPEG, WebP or GIF can be followed`);
    return { image_url: `data:${row.mime};base64,${readFileSync(path).toString("base64")}` };
  });
}

export type MakeOptions = { shape?: PictureShape; like?: string[] };

/**
 * Uses the saved OpenAI key first, then ChatGPT when there is no key. The Image API can return SVG
 * for logos and vectors, falling back to transparent PNG. Both routes follow earlier pictures with `like`.
 */
export async function pictureMade(egg: Egg, prompt: string, style: PictureStyle, key: string | undefined, fetcher: typeof fetch = fetch, options: MakeOptions = {}): Promise<string> {
  const like = options.like?.length ? references(egg, options.like) : [];
  const shape = options.shape ?? (style === "logo" ? "square" : "wide");
  const text = `${prompt.trim()}${like.length ? "\n\nKeep the characters, places, marks and colours of the reference pictures exactly the same." : ""}\n\n${STYLE[style]}`;
  if (!key) {
    const layout = `${shape}, ${SIZE[shape]}${DRAWN.includes(style) ? ", transparent background" : ""}`;
    const { bytes, format } = await codexPicture(`${text}\n\nFormat: ${layout}.`, like.map((ref) => ref.image_url));
    return save(egg, bytes, `${style}.${format}`, `image/${format}`, `made by ChatGPT via Codex: ${prompt.trim()}`);
  }
  const formats: ("svg" | "png" | "webp")[] = DRAWN.includes(style) ? ["svg", "png"] : ["webp"];
  let last = "";
  for (const model of IMAGE_MODELS) {
    for (const format of formats) {
      const body = {
        model, prompt: text, n: 1, size: SIZE[shape], quality: format === "svg" ? "auto" : "medium", output_format: format,
        ...(format === "png" ? { background: "transparent" } : {}),
        ...(format === "svg" ? {} : { complexity: "medium" }),
        ...(like.length ? { images: like } : {}),
      };
      const res = await fetcher(`https://api.openai.com/v1/images/${like.length ? "edits" : "generations"}`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(150_000),
      });
      const out = await res.json().catch(() => ({})) as { data?: { b64_json?: string }[]; error?: { message?: string } };
      const b64 = out.data?.[0]?.b64_json;
      if (res.ok && b64) {
        const mime = format === "svg" ? "image/svg+xml" : `image/${format}`;
        return save(egg, Uint8Array.from(Buffer.from(b64, "base64")), `${style}.${format}`, mime, `made by ${model}: ${prompt.trim()}`);
      }
      last = out.error?.message ?? `The image model answered ${res.status}`;
      // A model this key cannot use is skipped for the one before it.
      if (res.status === 404 || /model/i.test(last) && !/svg/i.test(last)) break;
      // SVG needs access some projects lack: the same model draws a PNG instead. Anything else is final.
      if (format !== "svg") throw new Error(last.slice(0, 200));
    }
  }
  throw new Error(last.slice(0, 200));
}

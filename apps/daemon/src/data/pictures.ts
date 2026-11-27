// Pictures for what a hatchling delivers (plan/29-delivered-records.md): one taken from the web, with its source,
// or one made by the owner's image model. Either is kept in the egg's files, so a design names it by id and the
// page never reaches out to another site.
import { newId } from "@egg/schema";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Egg } from "../egg.ts";
import { hostAllowed } from "../runs/web.ts";

const MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "image/svg+xml"];
/** OpenAI's image models, newest first; checked 2026-11-27 (plan/16-technology-choices.md). */
export const IMAGE_MODELS = ["gpt-image-2.6-flare", "gpt-image-2.5-flare"];
export type PictureStyle = "photo" | "illustration" | "vector";

const STYLE: Record<PictureStyle, string> = {
  photo: "A natural photograph, soft daylight, calm composition, no text.",
  illustration: "A bright, flat editorial illustration with vibrant colour on white, soft light, no text, no frame.",
  vector: "A clean vector illustration with a few bold shapes in vibrant colour on white, no text.",
};

function save(egg: Egg, bytes: Uint8Array, name: string, mime: string, source: string): string {
  const id = newId("file");
  mkdirSync(join(egg.dir, "files"), { recursive: true });
  writeFileSync(join(egg.dir, "files", id), bytes);
  egg.db.run("INSERT INTO files (id, name, mime, size, at, source) VALUES (?, ?, ?, ?, ?, ?)", id, name.slice(0, 200), mime, bytes.length, new Date().toISOString(), source.slice(0, 500));
  return id;
}

/** A host that is this computer or its network is never fetched for a hatchling, whatever its scope says. */
function privateHost(host: string): boolean {
  return /^(localhost|.*\.local|.*\.localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?|\[?f[cd])/i.test(host);
}

/** Saves a picture from the web into the egg. Its address must be https and inside the hatchling's internet scope. */
export async function pictureFromWeb(egg: Egg, url: string, web: boolean | string[] | undefined, fetcher: typeof fetch = fetch): Promise<string> {
  let u: URL;
  try { u = new URL(url); } catch { throw new Error("Not an address"); }
  if (u.protocol !== "https:" || privateHost(u.hostname)) throw new Error("Only https pictures from the web");
  if (!hostAllowed(web, url)) throw new Error(`${u.hostname} is outside this hatchling's internet scope`);
  const res = await fetcher(url, { redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`The site answered ${res.status}`);
  const mime = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (!IMAGE_TYPES.includes(mime)) throw new Error(`Not a picture (${mime || "unknown type"})`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error("The picture is over 8 MB");
  return save(egg, bytes, u.pathname.split("/").pop() || "picture", mime, url);
}

/** Makes a picture with the owner's OpenAI key. Vector comes back as SVG, shown only as an image, so it runs nothing. */
export async function pictureMade(egg: Egg, prompt: string, style: PictureStyle, key: string | undefined, fetcher: typeof fetch = fetch): Promise<string> {
  if (!key) throw new Error("No image model: add an OpenAI key in Settings, or use a visual, an icon or a picture from the web");
  const vector = style === "vector";
  let last = "";
  for (const model of IMAGE_MODELS) {
    const res = await fetcher("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
      body: JSON.stringify({ model, prompt: `${prompt.trim()}\n\n${STYLE[style]}`, n: 1, size: "1536x1024", quality: vector ? "auto" : "medium", output_format: vector ? "svg" : "webp", ...(vector ? {} : { complexity: "medium" }) }),
      signal: AbortSignal.timeout(120_000),
    });
    const body = await res.json().catch(() => ({})) as { data?: { b64_json?: string }[]; error?: { message?: string } };
    const b64 = body.data?.[0]?.b64_json;
    if (res.ok && b64) {
      const bytes = Uint8Array.from(Buffer.from(b64, "base64"));
      return save(egg, bytes, vector ? "picture.svg" : "picture.webp", vector ? "image/svg+xml" : "image/webp", `made by ${model}`);
    }
    last = body.error?.message ?? `The image model answered ${res.status}`;
    // A model this key cannot use is skipped for the one before it. Anything else is final.
    if (res.status !== 404 && !/model/i.test(last)) break;
  }
  throw new Error(last.slice(0, 200));
}

import type { Curio } from "@egg/schema";
import type { Db } from "../data/db.ts";
import { signature } from "./index.ts";

const limit = 2 * 1024 * 1024;
export async function cachePicture(db: Db, read: (url: string) => Promise<Response>, c: Curio): Promise<Curio | undefined> {
  const url = new URL(c.image);
  if (url.protocol !== "https:") return;
  if (url.hostname === "cdn.shopify.com" && url.pathname.startsWith("/s/files/1/0475/3663/6059/")) url.searchParams.set("width", "720");
  else if (!["i.guim.co.uk", "media.guim.co.uk"].includes(url.hostname)) return;
  const id = signature(url.href);
  if (!db.get("SELECT 1 FROM curio_media WHERE id=?", id)) {
    const response = await read(url.href);
    const mime = response.headers.get("content-type")?.split(";")[0];
    if (
      !mime ||
      !["image/jpeg", "image/webp", "image/png", "image/avif", "image/gif"].includes(mime) ||
      Number(response.headers.get("content-length")) > limit
    )
      return;
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.length;
      if (size > limit) return;
      chunks.push(chunk);
    }
    if (!size) return;
    db.run("INSERT OR IGNORE INTO curio_media VALUES(?,?,?)", id, mime, Buffer.concat(chunks));
  }
  return { ...c, image: "/api/personal/curio-image/" + id };
}

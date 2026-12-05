import { z } from "zod";
import { HttpError } from "../http/router.ts";
import type { Catalog } from "./folders.ts";

export const point = z.object({ x: z.number().int().min(0).max(1000000), y: z.number().int().min(0).max(1000000) });
const target = z.string().min(1).max(512);
export const desktopEdit = z.discriminatedUnion("op", [
  z.object({ op: z.literal("position"), ref: target, point }),
  z.object({ op: z.literal("background"), image: target.nullable() }),
  z.object({
    op: z.literal("icon"),
    ref: target,
    icon: z
      .string()
      .regex(/^[a-z0-9-]{1,60}$/)
      .nullable(),
    image: target.nullable(),
  }),
]);
export const imageMime = /^image\/(?:png|jpeg|webp|gif|avif|bmp|x-icon)$/i;

export function readDesktop(c: Catalog, folder: string) {
  const positions = c.db.all<{ ref: string; x: number; y: number }>("SELECT ref,x,y FROM desktop_positions WHERE folder=?", folder);
  const icons = c.db.all<{ ref: string; icon: string | null; image: string | null }>("SELECT ref,icon,image FROM desktop_icons");
  return {
    folder,
    positions: Object.fromEntries(positions.map(({ ref, x, y }) => [ref, { x, y }])),
    icons: Object.fromEntries(icons.map(({ ref, icon, image }) => [ref, { icon, image }])),
    background: c.db.get<{ image: string }>("SELECT image FROM desktop_backgrounds WHERE folder=?", folder)?.image ?? null,
  };
}

export function editDesktop(c: Catalog, folder: string, edit: z.infer<typeof desktopEdit>) {
  if (!c.isLocation(folder)) throw new HttpError(404, "Folder removed");
  if ("ref" in edit) {
    const exists = edit.ref.startsWith("folder:")
      ? c.isLocation(edit.ref.slice(7))
      : c.items().some((i) => i.kind + ":" + i.id === edit.ref);
    if (!exists) throw new HttpError(404, "Item unavailable");
  }
  if ("image" in edit && edit.image) {
    const file = c.db.get<{ mime: string }>("SELECT mime FROM files WHERE id=?", edit.image);
    if (!file || !imageMime.test(file.mime)) throw new HttpError(400, "Choose an image");
  }
  if (edit.op === "position") {
    c.db.run("INSERT OR REPLACE INTO desktop_positions(folder,ref,x,y) VALUES(?,?,?,?)", folder, edit.ref, edit.point.x, edit.point.y);
  } else if (edit.op === "background") {
    if (edit.image) c.db.run("INSERT OR REPLACE INTO desktop_backgrounds(folder,image) VALUES(?,?)", folder, edit.image);
    else c.db.run("DELETE FROM desktop_backgrounds WHERE folder=?", folder);
  } else if (edit.icon || edit.image) {
    c.db.run("INSERT OR REPLACE INTO desktop_icons(ref,icon,image) VALUES(?,?,?)", edit.ref, edit.icon, edit.image);
  } else c.db.run("DELETE FROM desktop_icons WHERE ref=?", edit.ref);
}

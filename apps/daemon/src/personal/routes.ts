import { z } from "zod";
import { places } from "@egg/schema";
import type { Services } from "../services.ts";
import { HttpError, type Router } from "../http/router.ts";
import { range } from "./time.ts";

const folderEdit = z.object({
  op: z.enum(["create", "rename", "remove", "reparent", "add", "move", "unlink"]),
  folder: z.string(),
  to: z.string().optional(),
  name: z.string().optional(),
  revision: z.number().int(),
  item: z.object({ kind: z.enum(["file", "view", "page", "record", "thread", "publication", "curio"]), id: z.string() }).optional(),
});
export function personalRoutes(r: Router, services: () => Services) {
  const p = () => services().personal;
  const window = (q: URLSearchParams) => {
    try {
      return range(q.get("zone") ?? Intl.DateTimeFormat().resolvedOptions().timeZone, q.get("start"), q.get("end"));
    } catch {
      throw new HttpError(400, "Invalid calendar range or time zone");
    }
  };
  r.post("/api/personal/interests", async (c) => {
    const b = z.object({ topic: z.string().min(1).max(80), on: z.boolean() }).parse(await c.body());
    p().curios.follow(b.topic, b.on);
  });
  r.get("/api/personal/curio-image/:id", (c) => {
    const image = services().egg.db.get<{ mime: string; bytes: Uint8Array }>(
      `SELECT mime,bytes FROM curio_media WHERE id=? AND EXISTS (SELECT 1 FROM curio_library l WHERE json_extract(l.json,'$.image')='/api/personal/curio-image/'||curio_media.id AND NOT EXISTS(SELECT 1 FROM personal_state WHERE facet='hidden' AND key='curio:'||l.id))`,
      c.params.id,
    );
    if (!image) throw new HttpError(404, "Image unavailable");
    c.res.writeHead(200, { "content-type": image.mime, "cache-control": "private, no-cache", "x-content-type-options": "nosniff" });
    c.res.end(image.bytes);
  });
  r.get("/api/personal", (c) => p().summary(window(c.query)));
  r.post("/api/personal/action", async (c) =>
    p().act(
      z
        .object({
          key: z.string(),
          op: z.string(),
          revision: z.string(),
          workspace: z.string().optional(),
          date: z.string().optional(),
          child: z.string().optional(),
          childRevision: z.string().optional(),
          childOccurrence: z.string().optional(),
          checked: z.boolean().optional(),
          rating: z.enum(["like", "dislike", "note", "clear"]).optional(),
          remark: z.string().max(2000).optional(),
          feedbackRevision: z.string().optional(),
        })
        .parse(await c.body()),
      window(c.query),
    ),
  );
  r.post("/api/personal/pin", async (c) => {
    const b = z.object({ place: z.enum(places), on: z.boolean() }).parse(await c.body());
    p().pin(b.place, b.on);
  });
  r.get("/api/personal/folders", () => {
    const catalog = p().catalog;
    catalog.imports();
    return { folders: catalog.roots(), items: catalog.items(), placements: catalog.placements(), revision: catalog.revision };
  });
  r.post("/api/personal/folders", async (c) => {
    p().catalog.edit(folderEdit.parse(await c.body()));
    p().tell();
  });
  r.get("/api/personal/thread", (c) => {
    const id = c.query.get("id") ?? "",
      limit = c.query.get("limit");
    return limit ? p().threadPage(id, z.coerce.number().int().min(1).max(1000000).parse(limit)) : p().thread(id);
  });
  r.post("/api/personal/seen", async (c) => {
    const b = z.object({ id: z.string(), messages: z.array(z.string()) }).parse(await c.body());
    p().seen(b.id, b.messages);
  });
  r.post("/api/personal/reply", async (c) => {
    const b = z.object({ id: z.string(), text: z.string().min(1).max(4000) }).parse(await c.body());
    return p().reply(b.id, b.text);
  });
}

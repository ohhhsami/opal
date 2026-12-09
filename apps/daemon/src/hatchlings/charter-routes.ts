// The owner writes a helper's four parts in its window (plan/56-helper-charter.md): one part per request, as text.
// Empty text goes back to the kind's. Access text is read into the levels the app holds the helper to.
import { assistantName, Charter, CHARTER_PART_NAMES, CHARTER_PARTS, charterOf, Hatchling, levelsFrom } from "@egg/schema";
import { z } from "zod";
import { HttpError, type Router } from "../http/router.ts";
import type { Services } from "../services.ts";
import { readAccess } from "./charter-read.ts";
import { save } from "./profile.ts";

/** What the older approval list waived that access rows now hold. */
const OLDER = ["record.delete", "money", "structure"];

const Change = z.strictObject({ part: z.enum(CHARTER_PARTS), text: z.string().max(1200) });

/** One part rewritten, the rest kept. `read` is false when access text was saved but the app could not read it. */
export async function setCharter(s: Services, h: Hatchling, body: unknown): Promise<{ hatchling: Hatchling; read: boolean }> {
  const { part, text } = Change.parse(body);
  const said = text.trim();
  const now = Charter.parse(h.charter ?? {});
  const next: Charter = { ...now };
  if (said) next[part] = said; else delete next[part];
  let read = true;
  if (part === "access") {
    // Back to the kind's text means back to the kind's levels; the older approval list goes with it, so one place decides.
    const levels = said ? await readAccess(s.judge, said) : {};
    if (levels) next.levels = levelsFrom(h.kind, levels); else read = false;
  }
  const old = (k: string) => !OLDER.includes(k);
  const approval = part === "access" && read ? { auto: h.approval.auto.filter(old), ask: h.approval.ask.filter(old) } : h.approval;
  const hatchling = await save(s, Hatchling.parse({ ...h, approval, charter: next }), `${assistantName(h)}: ${CHARTER_PART_NAMES[part].toLowerCase()}`);
  return { hatchling, read };
}

export function charterRoutes(r: Router, services: () => Services): void {
  r.post("/api/hatchlings/:id/charter", async (c) => {
    const h = services().egg.definition.hatchlings[c.params.id!];
    if (!h) throw new HttpError(404, "No such assistant");
    const { hatchling, read } = await setCharter(services(), h, await c.body()).catch((e: Error) => { throw new HttpError(400, e instanceof z.ZodError ? "Not a charter change" : e.message); });
    return { charter: charterOf(hatchling), read };
  });
}

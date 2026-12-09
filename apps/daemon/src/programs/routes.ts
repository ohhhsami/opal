// The agent programs in Settings: which version each run starts, a look for a newer one, and going back one.
import { computerWanted } from "../computer/here.ts";
import type { Router } from "../http/router.ts";
import { programsStatus } from "./store.ts";
import { checkPrograms, goBack } from "./update.ts";

export function programRoutes(r: Router, idle: () => boolean): void {
  r.get("/api/programs", async () => programsStatus());
  r.post("/api/programs/check", async () => { await checkPrograms({ idle, wants: (id) => id === "cua-driver" && computerWanted() }); return programsStatus(); });
  r.post("/api/programs/back", async (c) => { goBack((await c.body<{ id?: string }>()).id ?? ""); return programsStatus(); });
}

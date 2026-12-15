// The cloud from Settings: setting it up, and deploying the worker again when this copy of Egg carries another
// build (plan/09-cloud-halves.md, "Updating the worker"). Both run in the background; the app asks how it goes.
import { HttpError, type Router } from "../http/router.ts";
import type { CloudBuild } from "./build.ts";
import { codexSignIn } from "../runs/codex-sign-in.ts";
import type { CloudSetup } from "./setup.ts";

export type CloudDeps = {
  setup: CloudSetup;
  build: CloudBuild;
  status: () => Promise<Record<string, unknown>>;
  /** The worker changed: keys are sent again and every cloud hatchling is set up again as it is. */
  changed: () => void;
  /** Every hatchling with a cloud half, and what its machine is signed in to. Empty with no egg or no cloud. */
  signIns?: () => Promise<{ id: string; name: string; signedIn: string[] | null }[]>;
};

export function cloudRoutes(r: Router, d: CloudDeps): void {
  r.post("/api/cloud/setup", async () => {
    d.setup.start((ok) => { if (ok) { d.changed(); void d.build.check(); } });
    return d.status();
  });

  // Asks the worker which build it is. Settings calls this when it opens, and when a deploy has ended.
  r.get("/api/cloud/build", async () => {
    await d.build.check();
    return d.status();
  });

  // The same deploy as Set up, told to keep the address, the token and the vault key it finds.
  r.post("/api/cloud/update", async () => {
    if (!d.build.connected) throw new HttpError(409, "Set the cloud up first");
    if (d.setup.state.status !== "running") d.build.forget();
    d.setup.start((ok) => { if (ok) d.changed(); void d.build.check(); }, ["update"]);
    return d.status();
  });

  // Where the ChatGPT subscription is signed in: this Mac, and each cloud hatchling's own machine.
  r.get("/api/chatgpt", async () => ({ mac: (await codexSignIn()) === "chatgpt", cloud: ((await d.signIns?.()) ?? []).map((h) => ({ id: h.id, name: h.name, signedIn: h.signedIn?.includes("codex") ?? null })) }));
}

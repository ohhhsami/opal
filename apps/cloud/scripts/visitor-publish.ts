// Exercise the same visitor check as the staging app against a local worker.
import { verifyCandidate } from "../../daemon/src/publish/verify.ts";
import type { Site } from "@egg/schema";

export async function visitorPublish(base: string, bearer: Record<string,string>, settings: Record<string,unknown>, files: Record<string,string>) {
  const candidate = await fetch(base + "/sites/candidates", { method: "POST", headers: { ...bearer, "content-type": "application/json" },
    body: JSON.stringify({ ...settings, files: Object.keys(files) }) });
  if (!candidate.ok) throw new Error(await candidate.text());
  const { site } = await candidate.json() as {site: Site};
  const upload = (key: string) => fetch(base + "/sites/" + site.id + "/files/" + key + "?candidate=" + site.revision, { method: "PUT", headers: bearer, body: files[key] });
  const step = (operation: string) => fetch(base + "/sites/" + site.id + "/" + operation, { method: "POST", headers: { ...bearer, "content-type": "application/json" }, body: JSON.stringify({ revision: site.revision }) });
  const verify = () => verifyCandidate(base + "/s/" + site.id + "?candidate=" + site.revision, site, settings.verify as Parameters<typeof verifyCandidate>[2]);
  const ready = async () => {
    for (const key of Object.keys(files)) { const r = await upload(key); if (!r.ok) throw new Error(await r.text()); }
    for (const op of ["seal", "verified"]) {
      if (op === "verified") await verify();
      const r = await step(op); if (!r.ok) throw new Error(await r.text());
    }
  };
  const publish = async () => { await ready(); const r = await step("commit"); if (!r.ok) throw new Error(await r.text()); return site; };
  return { site, upload, step, verify, ready, publish };
}

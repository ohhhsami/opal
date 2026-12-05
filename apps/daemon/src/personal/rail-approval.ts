import { placeNames, type PersonalPlace, type Proposal, type WorkspaceSummary } from "@egg/schema";
import { viewFit, type ViewFit } from "./view-fit.ts";
import type { Services } from "../services.ts";

type Origin = { thread: string; run?: string; hatchling?: string; request?: string };

export function pendingRail(s: Services, place: PersonalPlace) {
  const row = s.egg.db.get<{id:string}>(
    "SELECT id FROM proposals WHERE status='waiting' AND json_extract(json,'$.kind')='rail-view' AND json_extract(json,'$.payload.place')=? LIMIT 1", place);
  return row && s.proposals.get(row.id);
}

export function offerRail(s: Services, place: PersonalPlace, fit: ViewFit, origin: Origin): Proposal | undefined {
  if (fit.kind !== "aggregate" || s.egg.db.get("SELECT 1 FROM personal_state WHERE key=? AND facet IN ('pin','declined-view')", place)) return;
  const pending = pendingRail(s, place);
  if (pending) {
    s.proposals.attach(pending.id, origin);
    return s.proposals.get(pending.id);
  }
  const title = `Add ${placeNames[place]} to your rail`;
  return s.proposals.create({ hatchling:origin.hatchling ?? "h_first", kind:"rail-view", title,
    why:fit.reason, payload:{place, workspace:s.personal.workspaceId, ...origin} });
}

export function syncRailApprovals(s: Services, summary: WorkspaceSummary) {
  const db = s.egg.db;
  for (const entry of db.all<{key:PersonalPlace;value:string}>("SELECT key,value FROM personal_state WHERE facet='view-request'")) {
    const origin = JSON.parse(entry.value) as Origin & {at:number};
    const current = origin.thread === s.stage.thread || origin.thread.startsWith("w.");
    const relevant = current && Date.now()-origin.at < 15*60_000 && s.stage.dialogue(origin.thread,1,"user")[0]?.id === origin.request;
    if (relevant) {
      const fit = viewFit(s,summary,entry.key);
      if (fit.kind === "empty") continue;
      offerRail(s,entry.key,fit,origin);
    }
    db.run("DELETE FROM personal_state WHERE key=? AND facet='view-request'",entry.key);
  }
  // Data changes can invalidate a card. A new card needs a relevant owner request.
  for (const p of s.proposals.list("waiting").filter(p => p.kind === "rail-view")) {
    const {place} = p.payload as {place:PersonalPlace};
    if (viewFit(s,summary,place).kind !== "aggregate") void s.proposals.withdraw(p.id);
  }
}

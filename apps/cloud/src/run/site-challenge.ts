// The saved website opened, but the provider wants the owner on that screen.
// Keep the same run and browser alive across ticks and object restarts (E8, E9).
import { assistantName, googleAppPath, siteLabel, TAKE_OVER } from "@egg/schema";
import type { Core } from "../core.ts";
import { getApproval, requestApproval } from "../store/approvals.ts";
import { getMeta, setMeta, type Sql } from "../store/sql.ts";

type Challenge = { site: string; card: string; remember?: boolean };
const key = (run: string) => "apps.screen." + run;
export const siteChallenge = (sql: Sql, run: string) => getMeta<Challenge>(sql, key(run));

export function showSite(core: Core, run: string, site: string, remember = false, mismatch = false) {
  const name = siteLabel(site) ?? site;
  const account = mismatch ? "Different account. Switch to the one saved in Apps." : "Use the account saved in Apps.";
  const detail = remember ? `${account} Choose Done to save this sign-in for later tasks.`
    : googleAppPath(site) ? `Choose Done when ${name} opens. To keep this sign-in, update it in Apps.`
    : `${account} Choose Done when ${name} opens.`;
  const card = requestApproval(core.sql, {
    run, scheduled: false, action: `${TAKE_OVER}: Finish signing in to ${name}`,
    detail,
  }, new Date());
  setMeta(core.sql, key(run), { site, card: card.id, remember });
  core.log("approval", card.action, run);
  const hub = core.hub();
  core.background(async () => {
    await Promise.allSettled([
      hub.nudge({ type: "approval", hatchling: core.id, id: card.id }),
      hub.channelApproval(core.id, assistantName(core.identity().hatchling), card),
    ]);
  });
}

export function screenStatus(sql: Sql, run: string) {
  const screen = siteChallenge(sql, run);
  if (!screen) return;
  const card = getApproval(sql, screen.card);
  return card?.run === run ? card.status : "expired";
}

export function screenFinished(sql: Sql, run: string) {
  sql.exec("DELETE FROM meta WHERE k = ?", key(run));
}
